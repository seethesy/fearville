// Repo map validator: `npm run check:map`. Read-only; exits 1 on problems.
// 1. Relative Markdown links (and #anchors) in agent and project docs resolve.
// 2. Backticked repo paths in the map and architecture docs exist.
// 3. Every folder under the COVERED roots appears in REPO_MAP.md.
// See REPO_MAP.md "Tooling and validation".
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, normalize, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

export const MAP = 'REPO_MAP.md';
// Links are checked in these files and every Markdown file under docs/.
const LINKED = [
  'REPO_MAP.md',
  'AGENTS.md',
  'CLAUDE.md',
  'README.md',
  'mobile/README.md',
];
// Backticked paths are checked only where they are navigation, not prose.
const PATHED = [
  'REPO_MAP.md',
  'AGENTS.md',
  'docs/architecture.md',
  'docs/design-standards.md',
  'docs/game-engine.md',
  'docs/server-foundations.md',
];
// Each direct subfolder of these must be named in REPO_MAP.md.
const COVERED = ['app', 'app/api', 'components', 'lib'];
// Local-only or generated folders that docs mention but Git does not hold.
const IGNORED = new Set([
  'node_modules',
  'dist',
  '.next',
  '.vinext',
  '.wrangler',
  'outputs',
  'work',
  'artifacts',
  'Claude outputs',
]);

// GitHub heading anchors: lowercase, drop punctuation, spaces to hyphens,
// duplicates get -1, -2 ...
export function anchors(markdown) {
  const seen = new Map();
  const out = new Set();
  let fence = false;
  for (const line of markdown.split('\n')) {
    if (/^\s*(```|~~~)/.test(line)) fence = !fence;
    const m = !fence && /^#{1,6}\s+(.*?)\s*#*\s*$/.exec(line);
    if (!m) continue;
    const base = m[1]
      .replace(/`/g, '')
      .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s_-]/gu, '')
      .replace(/\s/g, '-');
    const n = seen.get(base) ?? 0;
    seen.set(base, n + 1);
    out.add(n ? `${base}-${n}` : base);
  }
  return out;
}

// Text outside fenced code blocks, keeping line numbers.
function prose(markdown) {
  let fence = false;
  return markdown.split('\n').map((line) => {
    if (/^\s*(```|~~~)/.test(line)) {
      fence = !fence;
      return '';
    }
    return fence ? '' : line;
  });
}

export function links(markdown) {
  const out = [];
  prose(markdown).forEach((line, i) => {
    const text = line.replace(/`[^`]*`/g, '');
    for (const m of text.matchAll(/\]\(([^)\s]+)(?:\s+"[^"]*")?\)/g))
      out.push({ target: m[1], line: i + 1 });
  });
  return out;
}

// Backticked tokens that look like repository paths: no spaces or
// placeholders, and the first segment is a real top-level entry.
export function codePaths(markdown, topLevel) {
  const out = [];
  prose(markdown).forEach((line, i) => {
    for (const m of line.matchAll(/`([^`\s<>]+)`/g)) {
      const token = m[1].replace(/[,.:;]+$/, '');
      const first = token.split('/')[0];
      if (!token.includes('/') || IGNORED.has(first) || !topLevel.has(first))
        continue;
      out.push({ path: token, line: i + 1 });
    }
  });
  return out;
}

// True when `path` (which may contain * in any segment) names something.
export function pathExists(root, path) {
  const parts = path.replace(/\/$/, '').split('/');
  let candidates = [root];
  for (const part of parts) {
    const next = [];
    for (const dir of candidates) {
      if (!part.includes('*')) {
        if (existsSync(join(dir, part))) next.push(join(dir, part));
        continue;
      }
      if (!isDir(dir)) continue;
      const pattern = new RegExp(
        '^' +
          part.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*') +
          '$',
      );
      for (const name of readdirSync(dir))
        if (pattern.test(name)) next.push(join(dir, name));
    }
    candidates = next;
    if (!candidates.length) return false;
  }
  return true;
}

function isDir(path) {
  try {
    return statSync(path).isDirectory();
  } catch {
    return false;
  }
}

function markdownUnder(root, dir) {
  const out = [];
  for (const name of readdirSync(join(root, dir)).sort()) {
    const rel = `${dir}/${name}`;
    if (isDir(join(root, rel))) out.push(...markdownUnder(root, rel));
    else if (name.endsWith('.md')) out.push(rel);
  }
  return out;
}

export function covers(tokens, folder) {
  return tokens.some(
    (t) => t === folder || t === `${folder}/` || t.startsWith(`${folder}/`),
  );
}

export function check(root) {
  const problems = [];
  const read = (file) => readFileSync(join(root, file), 'utf8');
  const topLevel = new Set(readdirSync(root));
  const anchorCache = new Map();
  const anchorsOf = (file) => {
    if (!anchorCache.has(file)) anchorCache.set(file, anchors(read(file)));
    return anchorCache.get(file);
  };
  const files = [
    ...LINKED.filter((f) => existsSync(join(root, f))),
    ...markdownUnder(root, 'docs'),
  ];
  let linkCount = 0;
  for (const file of files) {
    for (const { target, line } of links(read(file))) {
      if (/^[a-z][a-z0-9+.-]*:/i.test(target)) continue; // http:, mailto:, ...
      linkCount++;
      const [rawPath, anchor] = target.split('#');
      const path = decodeURIComponent(rawPath.split('?')[0]);
      const resolved = path ? normalize(join(dirname(file), path)) : file;
      if (resolved.startsWith('..') || !existsSync(join(root, resolved))) {
        problems.push(`${file}:${line}: broken link ${target}`);
        continue;
      }
      if (
        anchor &&
        resolved.endsWith('.md') &&
        !anchorsOf(resolved).has(anchor)
      )
        problems.push(
          `${file}:${line}: missing anchor #${anchor} in ${resolved}`,
        );
    }
  }
  let pathCount = 0;
  for (const file of PATHED) {
    if (!existsSync(join(root, file))) {
      problems.push(`${file}: listed in PATHED but missing`);
      continue;
    }
    for (const { path, line } of codePaths(read(file), topLevel)) {
      pathCount++;
      if (!pathExists(root, path))
        problems.push(`${file}:${line}: path not found \`${path}\``);
    }
  }
  const mapTokens = codePaths(read(MAP), topLevel).map((p) => p.path);
  const mapLinks = links(read(MAP)).map((l) =>
    normalize(l.target.split('#')[0]),
  );
  let folderCount = 0;
  for (const base of COVERED) {
    for (const name of readdirSync(join(root, base)).sort()) {
      const folder = `${base}/${name}`;
      if (!isDir(join(root, folder))) continue;
      folderCount++;
      if (!covers([...mapTokens, ...mapLinks], folder))
        problems.push(`${MAP}: folder \`${folder}/\` is not in the map`);
    }
  }
  return { problems, linkCount, pathCount, folderCount, files: files.length };
}

const isMain =
  process.argv[1] &&
  relative(process.argv[1], fileURLToPath(import.meta.url)) === '';
if (isMain) {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const result = check(root);
  if (result.problems.length) {
    console.log(result.problems.join('\n'));
    console.log(`repo map: ${result.problems.length} problem(s)`);
    process.exit(1);
  }
  console.log(
    `repo map: ok (${result.files} docs, ${result.linkCount} links, ${result.pathCount} paths, ${result.folderCount} folders)`,
  );
}
