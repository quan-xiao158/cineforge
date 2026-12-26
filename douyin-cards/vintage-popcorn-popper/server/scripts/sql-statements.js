const fs = require('node:fs');

// Stream large files; keep at most one bounded statement in worker memory.
// SQL batches larger than 1 MiB must be split by the generator, not silently cut.
async function* readSqlStatements(file) {
  const input = fs.createReadStream(file, { encoding: 'utf8', highWaterMark: 64 * 1024 });
  let tail = '', statement = '', bytes = 0, quote = '', escaped = false;
  let lineComment = false, blockComment = false;
  const append = text => {
    statement += text;
    bytes += Buffer.byteLength(text);
    if (bytes > 1024 * 1024) throw new Error('SQL statement exceeds 1 MiB; split seed/import into smaller batches');
  };
  async function* chunks() {
    yield* input;
    // Flush the final lookahead with whitespace outside the source file.
    yield '\n\n';
  }
  try {
    for await (const chunk of chunks()) {
      const text = tail + chunk;
      let i = 0;
      // Retain lookahead across stream chunks for comments and doubled quotes.
      for (; i < text.length - 2; i += 1) {
        const char = text[i], next = text[i + 1];
        if (lineComment) {
          if (char === '\n') { lineComment = false; append('\n'); }
          continue;
        }
        if (blockComment) {
          if (char === '*' && next === '/') { blockComment = false; i += 1; append(' '); }
          continue;
        }
        if (quote) {
          append(char);
          if (escaped) escaped = false;
          else if (char === '\\') escaped = true;
          else if (char === quote) {
            if (next === quote) { append(next); i += 1; }
            else quote = '';
          }
          continue;
        }
        if (char === '#' || (char === '-' && next === '-' && /\s/.test(text[i + 2]))) {
          lineComment = true;
          continue;
        }
        if (char === '/' && next === '*') {
          if (text[i + 2] === '!' || text[i + 2] === '+') throw new Error('Executable SQL comments are unsupported; use explicit statements');
          blockComment = true; i += 1; continue;
        }
        if (char === "'" || char === '"' || char === '`') quote = char;
        if (char === ';') {
          if (statement.trim()) yield statement.trim();
          statement = ''; bytes = 0;
        } else append(char);
      }
      tail = text.slice(i);
    }
    if (quote || blockComment) throw new Error('SQL file contains an unterminated quote or comment');
    if (statement.trim()) yield statement.trim();
  } finally {
    input.destroy();
  }
}

module.exports = { readSqlStatements };
