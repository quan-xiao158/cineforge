const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash } = require('node:crypto');
const { createDatabaseTarget, getServiceDatabaseTarget } = require('./mysql-target');

function statusFile(target = createDatabaseTarget()) {
  const project = createHash('sha256').update(path.resolve(__dirname, '..')).digest('hex').slice(0, 16);
  const base = process.env.MYSQL_INIT_STATUS_FILE || path.join(os.tmpdir(), `microapp-mysql-${project}.json`);
  // An override selects the base location, not a way to share readiness across
  // databases. Locks use the same target-specific path as their state file.
  return `${base}.${target.identity}.json`;
}

function readStatus(target = createDatabaseTarget()) {
  try {
    const status = JSON.parse(fs.readFileSync(statusFile(target), 'utf8'));
    if (status.databaseIdentity === target.identity) return status;
  } catch {}
  return { state: 'pending', completedFiles: [] };
}

function writeStatus(status, target = createDatabaseTarget()) {
  const file = statusFile(target);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify({ ...status, databaseIdentity: target.identity,
    updatedAt: new Date().toISOString() }), { mode: 0o600 });
  fs.renameSync(temporary, file);
}

function assertInitialized(files) {
  if (!Array.isArray(files) || files.length === 0 || files.some(file =>
    typeof file !== 'string' || path.basename(file) !== file || !file.endsWith('.sql'))) {
    throw new Error('Declare the SQL filenames required by this database operation');
  }
  const status = readStatus(getServiceDatabaseTarget());
  // Optional imports may still be running or may have failed. Only these files
  // decide whether the operation is ready, including after the full run ends.
  if (files.every(file => status.completedFiles?.includes(file))) return;
  const error = new Error(status.state === 'failed'
    ? 'Database initialization failed' : 'Database initialization is in progress');
  error.code = status.state === 'failed' ? 'DATABASE_INITIALIZATION_FAILED' : 'DATABASE_INITIALIZING';
  error.statusCode = 503;
  throw error;
}

module.exports = { statusFile, readStatus, writeStatus, assertInitialized };
