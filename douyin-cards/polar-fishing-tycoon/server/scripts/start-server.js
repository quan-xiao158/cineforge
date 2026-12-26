const { spawn, execFileSync } = require('node:child_process');
const path = require('node:path');
const fs = require('node:fs');
const { readStatus, writeStatus } = require('./mysql-init-state');

const root = path.resolve(__dirname, '..');
const args = process.argv.slice(2);
const separator = args.indexOf('--');
const command = separator >= 0 ? args.slice(separator + 1) : args.includes('--dev')
  ? [process.execPath, require.resolve('@nestjs/cli/bin/nest.js'), 'start', '--watch']
  : [process.execPath, path.join(root, 'dist/main')];
if (command.length === 0) throw new Error('A server command is required after --');

let stopping = false;
const children = [];
// Production can manage whole child groups without relying on `ps`. In dev,
// inherit the CLI's group so its SIGKILL cleanup also reaches our descendants.
const detached = process.env.VIBECODING_DEV_SUPERVISED !== '1';
function processTree(pid) {
  const pairs = [];
  try {
    if (process.platform === 'linux') {
      for (const entry of fs.readdirSync('/proc')) {
        if (!/^\d+$/.test(entry)) continue;
        try {
          const stat = fs.readFileSync(`/proc/${entry}/stat`, 'utf8');
          pairs.push([Number(entry), Number(stat.slice(stat.lastIndexOf(')') + 2).split(' ')[1])]);
        } catch {}
      }
    } else {
      const lines = execFileSync('ps', ['-axo', 'pid=,ppid='], { encoding: 'utf8', timeout: 1000 }).trim().split('\n');
      for (const line of lines) pairs.push(line.trim().split(/\s+/).map(Number));
    }
  } catch {}
  const result = [];
  const visit = parent => {
    for (const [child, owner] of pairs) if (owner === parent) visit(child);
    result.push(parent);
  };
  visit(pid);
  return result;
}
function stop(code) {
  if (stopping) return;
  stopping = true;
  const active = children.filter(child => child.pid && child.exitCode === null);
  const pids = detached ? active.map(child => -child.pid)
    : active.flatMap(child => processTree(child.pid));
  for (const pid of pids) {
    try { process.kill(pid, 'SIGTERM'); } catch {}
  }
  // Give workers a chance to release their local initialization lock.
  const finish = () => { clearTimeout(timer); clearInterval(drain); process.exit(code); };
  const timer = setTimeout(() => {
    for (const pid of pids) {
      try { process.kill(pid, 'SIGKILL'); } catch {}
    }
    finish();
  }, 2000);
  const drain = setInterval(() => {
    const alive = pids.some(pid => {
      try { process.kill(pid, 0); return true; } catch { return false; }
    });
    if (!alive) finish();
  }, 20);
}

for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) {
  process.on(signal, () => stop(code));
}

function isOpenServerEmpty() {
  try {
    const routing = JSON.parse(fs.readFileSync(
      path.join(root, '..', 'config', 'card-routing.json'), 'utf8',
    ));
    return routing?.serverArtifacts?.serverFileEmpty === true;
  } catch {
    return false;
  }
}

if (!isOpenServerEmpty() && fs.existsSync(path.join(root, 'sql'))) {
  try { writeStatus({ state: 'pending', completedFiles: [] }); } catch (error) {
    console.error(`[mysql-init] Cannot write initialization status: ${error.message}`);
  }
  const worker = spawn(process.execPath, [path.join(__dirname, 'init-mysql-db.js'), '--background-worker'], {
    cwd: root, env: process.env, stdio: 'inherit', detached,
  });
  children.push(worker);
  worker.on('error', error => {
    try { writeStatus({ ...readStatus(), state: 'failed', code: 'WORKER_START_FAILED' }); } catch {}
    console.error(`[mysql-init] Worker could not start: ${error.message}`);
  });
  worker.on('exit', (code, signal) => {
    if (!stopping && (code !== 0 || signal)) {
      // The worker publishes failure against its resolved database target.
      // This parent's environment may predate resource injection; do not
      // overwrite a different target or a newer verifier's result here.
      console.error(`[mysql-init] Background initialization failed (${signal || code}); service remains running`);
    }
  });
}

// Never wait for SQL, environment provisioning or the initialization worker.
const server = spawn(command[0], command.slice(1), {
  cwd: root, env: process.env, stdio: 'inherit', detached,
});
children.push(server);
server.on('error', error => { console.error(`[server] ${error.message}`); stop(1); });
server.on('exit', (code, signal) => stop(signal ? 1 : code || 0));
