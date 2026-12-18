// Split SQL text into its statements, so a fixture with several statements
// can run as one batch of prepared statements. A semicolon inside a quoted
// string, a quoted identifier or a comment does not end a statement. Trigger
// bodies (BEGIN ... END) are not supported.

/** The statements in `sql`, trimmed, without the semicolons between them. */
export function splitStatements(sql) {
  const statements = [];
  let start = 0;
  // Whether the text since `start` holds anything but whitespace and comments.
  let hasSql = false;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i];
    if (c === "'" || c === '"' || c === '`') {
      // Skip to the closing quote. A doubled quote closes here and reopens on
      // the next character, which ends at the same place.
      const end = sql.indexOf(c, i + 1);
      i = end < 0 ? sql.length : end;
      hasSql = true;
    } else if (c === '-' && sql[i + 1] === '-') {
      const end = sql.indexOf('\n', i);
      i = end < 0 ? sql.length : end;
    } else if (c === '/' && sql[i + 1] === '*') {
      const end = sql.indexOf('*/', i + 2);
      i = end < 0 ? sql.length : end + 1;
    } else if (c === ';') {
      if (hasSql) statements.push(sql.slice(start, i).trim());
      start = i + 1;
      hasSql = false;
    } else if (!/\s/.test(c)) hasSql = true;
  }
  if (hasSql) statements.push(sql.slice(start).trim());
  return statements;
}
