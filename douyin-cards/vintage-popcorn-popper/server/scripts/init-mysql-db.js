const fs = require('fs');
const path = require('path');
const { createHash } = require('node:crypto');
const { reloadSandboxEnvironment } = require('./mysql-environment');
const { readSqlStatements } = require('./sql-statements');
const { statusFile, readStatus, writeStatus } = require('./mysql-init-state');
const { readDatabaseConfig, assertDatabaseConfigured, createDatabaseTarget } = require('./mysql-target');

const backgroundWorker = process.argv.includes('--background-worker');
let status = { state: 'pending', completedFiles: [] };
let target;
const updateStatus = patch => {
  status = { ...status, ...patch };
  writeStatus(status, target);
};
const invalidateFile = filename => {
  const completedFileHashes = { ...status.completedFileHashes };
  delete completedFileHashes[filename];
  updateStatus({ completedFiles: status.completedFiles.filter(file => file !== filename), completedFileHashes });
};
let lockOwned = false;
let lockFile;
const releaseLock = () => {
  if (!lockOwned) return;
  try { fs.unlinkSync(lockFile); } catch {}
  lockOwned = false;
};
process.on('exit', releaseLock);
for (const [signal, code] of [['SIGTERM', 143], ['SIGINT', 130], ['SIGHUP', 129]]) {
  process.on(signal, () => {
    if (lockOwned) {
      if (status.currentFile) invalidateFile(status.currentFile);
      updateStatus({ state: 'failed', code: 'INTERRUPTED' });
    }
    process.exit(code);
  });
}

/**
 * 抖音云开通时机：按沙盒 env 决定 skip / 等待 / 迁库 / 失败。
 *
 * 环境变量（均为 SCREAMING_SNAKE_CASE）：
 * - DATABASE_TYPE（mysql 执行迁库；cloud_database 跳过 MySQL 等待和迁库）
 * - HAS_CALLED_DATABASE_INIT_TOOL（后台 worker 在未置位时继续轮询；显式迁库则跳过）
 * - DATABASE_INIT_ERROR_CODE / DATABASE_INIT_FAILED_REASON
 * - RESOURCE_INIT_ERROR_CODE / RESOURCE_INIT_FAILED_REASON
 * - MYSQL_ADDRESS / MYSQL_USERNAME / MYSQL_PASSWORD（可连）
 *
 * 平台数字码 → 产品对用户文案（打进 [mysql-gate] reason=）：
 * 抖音云 RESOURCE_INIT_ERROR_CODE:
 *   4010018  账号已欠费，请充值后重试或联系平台客服处理
 *   407004   兴趣卡开通已达上限，请联系平台处理
 *   407005   账号实名信息异常，请修改后继续使用
 *   407006   账号未完成实名，请先完成实名后继续使用
 *   407007   账号实名信息异常，请修改后继续使用
 *   407008   账号属于未成年用户，不支持使用平台
 * 数据库 DATABASE_INIT_ERROR_CODE:
 *   4010018  账号已欠费，请充值后重试或联系平台客服处理
 *   4010030  系统异常，可联系平台客服处理
 *   407009   系统异常，可联系平台客服处理
 * 未知码 / 等待 MYSQL_* 超时：系统异常，可联系平台客服处理
 */

console.log('[DEBUG] Script started');
console.log('[DEBUG] __dirname:', __dirname);

const OPENING_WAIT_MS = 5 * 60 * 1000;
const OPENING_POLL_MS = 5 * 1000;

/** 产品对用户文案。未知码走兜底，不把平台原始 reason 直接给用户。 */
const GENERIC_PLATFORM_USER_MESSAGE = '系统异常，可联系平台客服处理';

const CLOUD_USER_MESSAGES = {
  '4010018': '账号已欠费，请充值后重试或联系平台客服处理',
  '407004': '兴趣卡开通已达上限，请联系平台处理',
  '407005': '账号实名信息异常，请修改后继续使用',
  '407006': '账号未完成实名，请先完成实名后继续使用',
  '407007': '账号实名信息异常，请修改后继续使用',
  '407008': '账号属于未成年用户，不支持使用平台',
};

const DATABASE_USER_MESSAGES = {
  '4010018': '账号已欠费，请充值后重试或联系平台客服处理',
  '4010030': '系统异常，可联系平台客服处理',
  '407009': '系统异常，可联系平台客服处理',
};

const resolvePlatformUserMessage = (kind, code) => {
  const table = kind === 'cloud' ? CLOUD_USER_MESSAGES : DATABASE_USER_MESSAGES;
  return table[code] || GENERIC_PLATFORM_USER_MESSAGE;
};

const sleep = milliseconds => new Promise(resolve => setTimeout(resolve, milliseconds));

const readEnv = key => {
  const value = process.env[key];
  return typeof value === 'string' ? value.trim() : '';
};

const isTruthyEnv = key => {
  const flag = readEnv(key).toLowerCase();
  return flag === '1' || flag === 'true' || flag === 'yes';
};



const hasMysqlReady = () => {
  reloadSandboxEnvironment();
  return Boolean(readEnv('MYSQL_ADDRESS') && readEnv('MYSQL_USERNAME') && readEnv('MYSQL_PASSWORD'));
};

const readCloudError = () => {
  reloadSandboxEnvironment();
  const code = readEnv('RESOURCE_INIT_ERROR_CODE');
  const platformReason = readEnv('RESOURCE_INIT_FAILED_REASON');
  if (!code && !platformReason) {
    return null;
  }
  return {
    type: 'cloud',
    code: code || 'UNKNOWN',
    reason: resolvePlatformUserMessage('cloud', code),
  };
};

const readDatabaseError = () => {
  reloadSandboxEnvironment();
  const code = readEnv('DATABASE_INIT_ERROR_CODE');
  const platformReason = readEnv('DATABASE_INIT_FAILED_REASON');
  if (!code && !platformReason) {
    return null;
  }
  return {
    type: 'database',
    code: code || 'UNKNOWN',
    reason: resolvePlatformUserMessage('database', code),
  };
};

const hasCalledDatabaseInitTool = () => {
  reloadSandboxEnvironment();
  return isTruthyEnv('HAS_CALLED_DATABASE_INIT_TOOL');
};

const logInitError = error => {
  console.error(`[mysql-gate] type=${error.type} code=${error.code} reason=${error.reason}`);
};

const resolveStorageGate = () => {
  reloadSandboxEnvironment();
  const databaseType = process.env.DATABASE_TYPE ?? '';
  if (databaseType === 'mysql') {
    return null;
  }
  if (databaseType === 'cloud_database') {
    console.log('[mysql-gate] DATABASE_TYPE=cloud_database，跳过 MySQL 等待和迁库');
    return { action: 'skip', terminal: true };
  }
  if (!databaseType && !isTruthyEnv('HAS_CALLED_DATABASE_INIT_TOOL') &&
      !readEnv('MYSQL_ADDRESS') && !readEnv('MYSQL_USERNAME') && !readEnv('MYSQL_PASSWORD')) {
    console.log('[mysql-gate] 未配置数据库且未调用初始化工具，跳过 init-mysql-db');
    return { action: 'skip' };
  }
  const error = {
    type: 'database',
    code: 'INVALID_DATABASE_TYPE',
    reason: 'DATABASE_TYPE 必须为 mysql 或 cloud_database',
  };
  logInitError(error);
  return { action: 'fail', error };
};

const resolveMysqlGate = async () => {
  const cloudError = readCloudError();
  if (cloudError) {
    logInitError(cloudError);
    return { action: 'fail', error: cloudError };
  }

  const databaseError = readDatabaseError();
  if (databaseError) {
    logInitError(databaseError);
    return { action: 'fail', error: databaseError };
  }

  const storageGate = resolveStorageGate();
  if (storageGate) {
    return storageGate;
  }

  if (hasMysqlReady()) {
    return { action: 'migrate' };
  }

  if (hasCalledDatabaseInitTool()) {
    console.log(
      `[mysql-gate] HAS_CALLED_DATABASE_INIT_TOOL=true，等待 MYSQL_* 就绪（最长 ${OPENING_WAIT_MS / 1000}s）`,
    );
    const deadline = Date.now() + OPENING_WAIT_MS;
    while (Date.now() < deadline) {
      const openingCloudError = readCloudError();
      if (openingCloudError) {
        logInitError(openingCloudError);
        return { action: 'fail', error: openingCloudError };
      }
      const openingDbError = readDatabaseError();
      if (openingDbError) {
        logInitError(openingDbError);
        return { action: 'fail', error: openingDbError };
      }
      const openingStorageGate = resolveStorageGate();
      if (openingStorageGate) {
        return openingStorageGate;
      }
      if (hasMysqlReady()) {
        console.log('[mysql-gate] MYSQL_* 已就绪，开始迁库');
        return { action: 'migrate' };
      }
      await sleep(OPENING_POLL_MS);
    }
    const timeoutError = {
      type: 'database',
      code: '4010030',
      reason: resolvePlatformUserMessage('database', '4010030'),
    };
    logInitError(timeoutError);
    return { action: 'fail', error: timeoutError };
  }

  console.log('[mysql-gate] HAS_CALLED_DATABASE_INIT_TOOL 未置位且 MYSQL_* 未就绪，跳过 init-mysql-db');
  return { action: 'skip' };
};

const dbName = 'myapp';
let databaseName;
const sqlDir = path.join(__dirname, '..', 'sql');
let fileHashes = {};

const BENIGN_DDL_ERROR_CODES = new Map([
  [1007, 'database already exists'],
  [1050, 'table already exists'],
  [1060, 'column already exists'],
  [1061, 'index/key already exists'],
  [1091, 'column/index does not exist, nothing to drop'],
  [1826, 'foreign key name already exists'],
]);

console.log('[DEBUG] SQL directory:', sqlDir);
console.log('[DEBUG] SQL directory exists:', fs.existsSync(sqlDir));

async function getSqlFiles() {
  try {
    const files = await fs.promises.readdir(sqlDir);
    return files.filter(file => file.endsWith('.sql')).sort((a, b) => a.localeCompare(b));
  } catch (error) {
    if (error.code === 'ENOENT') return [];
    throw new Error(`Error reading SQL directory: ${error.message}`);
  }
}

async function hashSqlFile(filename) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(path.join(sqlDir, filename))) hash.update(chunk);
  return hash.digest('hex');
}

async function prepareRun(sqlFiles) {
  // This runs after acquiring the lock, so a verifier sees the readiness just
  // published by the preceding worker. Hash files as streams, never in memory.
  fileHashes = {};
  const databaseIdentity = target.identity;
  const previous = readStatus(target);
  const completedFiles = [];
  if (previous.databaseIdentity === databaseIdentity) {
    for (const filename of sqlFiles) {
      if (!previous.completedFiles?.includes(filename) || !previous.completedFileHashes?.[filename]) continue;
      fileHashes[filename] = await hashSqlFile(filename);
      if (previous.completedFileHashes[filename] === fileHashes[filename]) completedFiles.push(filename);
    }
  }
  updateStatus({
    state: 'running', databaseIdentity, completedFiles,
    completedFileHashes: Object.fromEntries(completedFiles.map(file => [file, fileHashes[file]])),
    // Current replay progress is distinct from still-valid dependency readiness.
    runCompletedFiles: [], currentFile: null, code: undefined,
  });
}

async function executeSqlFile(connection, filename, replaceDatabaseName = false) {
  let appliedCount = 0;
  let skippedCount = 0;
  try {
    // On first initialization, fingerprint each file only when it is needed;
    // a huge optional import must not delay an earlier schema file's readiness.
    fileHashes[filename] ||= await hashSqlFile(filename);
    for await (const statement of readSqlStatements(path.join(sqlDir, filename))) {
      try {
        // Preserve legacy custom-db support only in the creation phase. The
        // streaming parser still bounds memory and handles chunk boundaries.
        const sql = replaceDatabaseName
          ? statement.replace(/`myapp`/g, () => `\`${databaseName.replace(/`/g, '``')}\``) : statement;
        await connection.query(sql);
        appliedCount += 1;
      } catch (error) {
        const skipReason = BENIGN_DDL_ERROR_CODES.get(error.errno);
        if (!skipReason) throw error;
        skippedCount += 1;
        console.log(`  - skip idempotent DDL (errno=${error.errno}, ${skipReason})`);
      }
    }
    if (await hashSqlFile(filename) !== fileHashes[filename]) {
      throw new Error('SQL file changed during initialization; run initialization again');
    }
    updateStatus({
      completedFiles: [...new Set([...status.completedFiles, filename])],
      completedFileHashes: { ...status.completedFileHashes, [filename]: fileHashes[filename] },
      runCompletedFiles: [...status.runCompletedFiles, filename], currentFile: null,
    });
    console.log(`  ✓ Executed: ${filename}, ${appliedCount} statements applied, ${skippedCount} skipped`);
  } catch (error) {
    // A real replay failure can invalidate this dependency; unrelated ready
    // files remain usable, even if the failed file used to be complete.
    invalidateFile(filename);
    throw new Error(`Failed to execute ${filename}: ${error.message}`);
  }
}

async function migrateDatabase() {
  const mysql = require('mysql2/promise');
  let connection;

  try {
    const { database, ...baseConfig } = target.config;

    console.log('[DEBUG] Database config:', {
      host: baseConfig.host,
      port: baseConfig.port,
      user: baseConfig.user,
      database,
      password: baseConfig.password ? '***' : '(empty)',
    });

    console.log('Starting database initialization...\n');

    const sqlFiles = await getSqlFiles();
    await prepareRun(sqlFiles);
    if (sqlFiles.length === 0) {
      console.log('No SQL files found in server/sql directory.');
      return;
    }

    console.log(`Found ${sqlFiles.length} SQL file(s):`);
    sqlFiles.forEach(file => console.log(`  - ${file}`));
    console.log('');

    const createDbFiles = sqlFiles.filter(
      f => f.includes('create_database') || f.includes('database'),
    );
    const otherFiles = sqlFiles.filter(f => !createDbFiles.includes(f));

    if (createDbFiles.length > 0) {
      console.log('Step 1: Creating database...');
      connection = await mysql.createConnection(baseConfig);

      for (const filename of createDbFiles) {
        updateStatus({ currentFile: filename });
        await executeSqlFile(connection, filename, true);
      }

      await connection.end();
      connection = undefined;
      console.log('');
    } else {
      console.log('Step 1: No create-database SQL file found, ensuring default database exists...');
      connection = await mysql.createConnection(baseConfig);
      await connection.query(
        `CREATE DATABASE IF NOT EXISTS \`${database.replace(/`/g, '``')}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci`,
      );
      await connection.end();
      connection = undefined;
      console.log(`  ✓ Ensured database ${database} exists\n`);
    }

    if (otherFiles.length > 0) {
      console.log('Step 2: Executing remaining SQL files...');
      const dbConfig = { ...baseConfig, database };
      connection = await mysql.createConnection(dbConfig);

      for (const filename of otherFiles) {
        updateStatus({ currentFile: filename });
        await executeSqlFile(connection, filename);
      }

      console.log('');
    }

    console.log('Database initialization completed successfully!');
  } finally {
    if (connection) {
      await connection.end();
    }
  }
}

async function main() {
  // Dev callers explicitly defer SQL to the server worker. Retain the legacy
  // supervised precheck for older CLIs; current init/verify always pass --wait.
  if (!backgroundWorker && !process.argv.includes('--wait') &&
    (process.argv.includes('--startup-precheck') || process.env.VIBECODING_DEV_SUPERVISED === '1')) {
    console.log('[mysql-init] Initialization is owned by the background server worker');
    return;
  }
  let gate = await resolveMysqlGate();
  while (backgroundWorker && gate.action === 'skip' && !gate.terminal) {
    await sleep(OPENING_POLL_MS);
    gate = await resolveMysqlGate();
  }
  if (gate.action === 'skip') {
    return;
  }
  if (gate.action === 'fail') {
    updateStatus({ state: 'failed', code: gate.error.code });
    process.exit(1);
  }

  try {
    // Resolve only after resource injection, and retain the exact connection
    // target for the lock, every status write and every SQL connection.
    target = createDatabaseTarget(readDatabaseConfig(dbName));
    databaseName = target.config.database;
    lockFile = `${statusFile(target)}.lock`;
    // Serialize background initialization and explicit verify in one runtime.
    // This lock is process-local to a container, not a cross-replica DB lock.
    fs.mkdirSync(path.dirname(lockFile), { recursive: true });
    const deadline = Date.now() + OPENING_WAIT_MS;
    while (!lockOwned) {
      try {
        const fd = fs.openSync(lockFile, 'wx', 0o600);
        fs.writeFileSync(fd, String(process.pid));
        fs.closeSync(fd);
        lockOwned = true;
      } catch (error) {
        if (error.code !== 'EEXIST') throw error;
        try {
          const owner = Number(fs.readFileSync(lockFile, 'utf8'));
          if (owner > 0) process.kill(owner, 0);
          else if (Date.now() - fs.statSync(lockFile).mtimeMs > 30000) fs.unlinkSync(lockFile);
        } catch (checkError) {
          if (checkError.code === 'ESRCH') {
            try { fs.unlinkSync(lockFile); } catch {}
          } else if (checkError.code !== 'ENOENT') throw checkError;
        }
        if (Date.now() >= deadline) throw new Error('Timed out waiting for the current database initialization');
        await sleep(100);
      }
    }
    assertDatabaseConfigured(target.config);
    await migrateDatabase();
    updateStatus({ state: 'ready', currentFile: null });
  } catch (error) {
    // Do not replace another worker's status if this caller failed to get its lock.
    if (lockOwned) updateStatus({ state: 'failed', code: 'SQL_EXECUTION_FAILED' });
    console.error('\nDatabase initialization failed:', error.message);
    process.exitCode = 1;
  } finally {
    releaseLock();
  }
}

main().catch(error => {
  try { updateStatus({ state: 'failed', code: 'INITIALIZATION_ERROR' }); } catch {}
  console.error(`[mysql-init] ${error.message}`);
  process.exitCode = 1;
});
