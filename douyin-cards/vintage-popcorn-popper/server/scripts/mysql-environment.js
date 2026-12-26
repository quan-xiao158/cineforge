const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const keys = [
  'DATABASE_TYPE',
  'MYSQL_ADDRESS', 'MYSQL_USERNAME', 'MYSQL_PASSWORD', 'HAS_CALLED_DATABASE_INIT_TOOL',
  'DATABASE_INIT_ERROR_CODE', 'DATABASE_INIT_FAILED_REASON',
  'RESOURCE_INIT_ERROR_CODE', 'RESOURCE_INIT_FAILED_REASON',
];

// Only the sandbox's trusted shell configuration is evaluated. Output stays in
// this process; never log credentials or accept shell text from a request.
function reloadSandboxEnvironment() {
  if (!fs.existsSync(path.join(process.env.HOME || os.homedir(), '.bashrc'))) return;
  const format = `${keys.map(() => '%s').join('\\0')}\\0`;
  const args = keys.map(key => `"\${${key}-}"`).join(' ');
  const output = execFileSync('bash', ['-c',
    `if [ -f "$HOME/.bashrc" ]; then source "$HOME/.bashrc" >/dev/null 2>&1 || true; fi; printf "${format}" ${args}`,
  ], { encoding: 'utf8', env: process.env, timeout: 3000 });
  const values = output.split('\0');
  keys.forEach((key, index) => {
    if (values[index]) process.env[key] = values[index];
    else delete process.env[key];
  });
}

module.exports = { reloadSandboxEnvironment };
