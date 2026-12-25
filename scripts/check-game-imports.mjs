// Follow runtime edges only. A script can depend on shared engine helpers,
// never on its sibling, the public facades or the composition root.
import { readFileSync, readdirSync } from 'node:fs';
import { dirname, join, normalize } from 'node:path';
import ts from 'typescript';

const edges = new Map();
function dependencies(file) {
  if (edges.has(file)) return edges.get(file);
  const source = ts.createSourceFile(
    file,
    readFileSync(file, 'utf8'),
    ts.ScriptTarget.Latest,
  );
  const result = [];
  for (const node of source.statements) {
    if (!ts.isImportDeclaration(node) && !ts.isExportDeclaration(node))
      continue;
    if (node.isTypeOnly || node.importClause?.isTypeOnly) continue;
    const named = node.importClause?.namedBindings ?? node.exportClause;
    if (
      !node.importClause?.name &&
      named?.elements?.length &&
      named.elements.every((e) => e.isTypeOnly)
    )
      continue;
    const path = node.moduleSpecifier?.text;
    if (path?.startsWith('.'))
      result.push(normalize(join(dirname(file), path)));
  }
  edges.set(file, result);
  return result;
}

for (const group of ['engine', 'hof', 'hms', 'rules', 'hof-view', 'hms-view']) {
  const seen = new Set();
  const stack = [];
  function check(file) {
    const index = stack.indexOf(file);
    if (index >= 0) {
      const cycle = [...stack.slice(index), file];
      if (
        cycle.some((f) =>
          /^lib\/game\/(engine|hof|hms|rules|hof-view|hms-view)\//.test(f),
        )
      )
        throw Error('Game import cycle: ' + cycle.join(' -> '));
      return;
    }
    if (seen.has(file)) return;
    seen.add(file);
    const family = file.match(/^lib\/game\/(hof|hms)(?:-view)?\//)?.[1];
    if (file === 'lib/game/scripts.ts' || (family && !group.startsWith(family)))
      throw Error('Script boundary: ' + [...stack, file].join(' -> '));
    stack.push(file);
    for (const dep of dependencies(file)) check(dep);
    stack.pop();
  }
  for (const name of readdirSync('lib/game/' + group))
    if (name.endsWith('.ts')) check('lib/game/' + group + '/' + name);
}
