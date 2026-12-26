const { createHash } = require('node:crypto');
const { reloadSandboxEnvironment } = require('./mysql-environment');

// One config resolver for the SQL worker, dependency guard and connection pool.
// Keep incomplete targets addressable so provisioning failures can be reported.
function readDatabaseConfig(defaultDatabase = 'myapp') {
  const address = process.env.MYSQL_ADDRESS || '';
  const separator = address.lastIndexOf(':');
  return {
    host: separator < 0 ? '' : address.slice(0, separator),
    port: separator < 0 ? NaN : Number(address.slice(separator + 1)),
    user: process.env.MYSQL_USERNAME || '',
    password: process.env.MYSQL_PASSWORD || '',
    database: process.env.MYSQL_DATABASE || defaultDatabase,
  };
}

function isDatabaseConfigured(config) {
  return Boolean(config.host && Number.isInteger(config.port) && config.port > 0 && config.port <= 65535 &&
    config.user && config.password);
}

function assertDatabaseConfigured(config) {
  if (!isDatabaseConfigured(config)) {
    throw new Error('数据库资源初始化失败：请检查 MYSQL_ADDRESS、MYSQL_USERNAME 和 MYSQL_PASSWORD');
  }
}

function createDatabaseTarget(config = readDatabaseConfig()) {
  const identity = createHash('sha256').update(JSON.stringify([
    (process.env.APP_ENV || '').trim().toUpperCase(), config.host, config.port, config.user, config.database,
  ])).digest('hex');
  // Passwords never enter state files, filenames or identity hashes.
  return Object.freeze({ identity, config: Object.freeze({ ...config }) });
}

let serviceTarget;
function getServiceDatabaseTarget() {
  if (serviceTarget) return serviceTarget;
  // Provisioning can finish after startup. Do not pin an incomplete target.
  reloadSandboxEnvironment();
  const target = createDatabaseTarget();
  if (isDatabaseConfigured(target.config)) serviceTarget = target;
  // The guard and the pool keep this exact snapshot for the service lifetime;
  // later shell/env changes cannot switch the guard away from an existing pool.
  return target;
}

module.exports = { readDatabaseConfig, assertDatabaseConfigured, createDatabaseTarget, getServiceDatabaseTarget };
