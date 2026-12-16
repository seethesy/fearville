import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import {
  anchors,
  check,
  codePaths,
  covers,
  links,
  pathExists,
} from '../scripts/check-repo-map.mjs';

function fixture(files: Record<string, string>) {
  const root = mkdtempSync(join(tmpdir(), 'repo-map-'));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}

const PATHED_DOCS = {
  'AGENTS.md': '# Agents\n',
  'docs/architecture.md': '# Architecture\n',
  'docs/design-standards.md': '# Design standards\n',
  'docs/game-engine.md': '# Engine\n',
  'docs/server-foundations.md': '# Foundations\n',
};

void test('anchors follow GitHub slugs, skip code fences and number duplicates', () => {
  const a = anchors(
    '# Night Rite: v2 (draft 1)\n```\n# not a heading\n```\n## Same\n## Same\n',
  );
  assert.deepEqual([...a], ['night-rite-v2-draft-1', 'same', 'same-1']);
});

void test('links ignore inline code and fenced blocks', () => {
  const found = links(
    '[a](x.md) `[b](y.md)`\n```\n[c](z.md)\n```\n[d](w.md#top)',
  );
  assert.deepEqual(
    found.map((l: { target: string }) => l.target),
    ['x.md', 'w.md#top'],
  );
});

void test('code paths need a real top-level folder and no placeholders', () => {
  const paths = codePaths(
    '`lib/game/x.ts` `engine/` `tests/<name>.test.ts` `npm run check` `node_modules/x`',
    new Set(['lib', 'tests', 'node_modules']),
  );
  assert.deepEqual(
    paths.map((p: { path: string }) => p.path),
    ['lib/game/x.ts'],
  );
});

void test('pathExists supports wildcards in any segment', () => {
  const root = fixture({
    'tests/trust-a.test.ts': '',
    'app/api/x/route.ts': '',
  });
  try {
    assert.equal(pathExists(root, 'tests/trust-*.test.ts'), true);
    assert.equal(pathExists(root, 'app/api/*/route.ts'), true);
    assert.equal(pathExists(root, 'tests/rite-*.test.ts'), false);
  } finally {
    rmSync(root, { recursive: true });
  }
});

void test('covers matches a folder or anything inside it, not a prefix twin', () => {
  assert.equal(covers(['lib/game/engine.ts'], 'lib/game'), true);
  assert.equal(covers(['lib/games/'], 'lib/game'), false);
});

void test('check reports broken links, anchors, paths and unmapped folders', () => {
  const root = fixture({
    ...PATHED_DOCS,
    'REPO_MAP.md':
      '[ok](docs/a.md#intro) [gone](docs/missing.md) [bad](docs/a.md#nope)\n`lib/game/` `lib/game/nothing.ts` `app/` `components/`\n',
    'docs/a.md': '# Intro\n',
    'lib/game/engine.ts': '',
    'lib/social/x.ts': '',
    'app/api/game/route.ts': '',
    'components/ui/button.tsx': '',
  });
  try {
    const { problems } = check(root);
    assert.deepEqual(problems.sort(), [
      'REPO_MAP.md: folder `app/api/` is not in the map',
      'REPO_MAP.md: folder `app/api/game/` is not in the map',
      'REPO_MAP.md: folder `components/ui/` is not in the map',
      'REPO_MAP.md: folder `lib/social/` is not in the map',
      'REPO_MAP.md:1: broken link docs/missing.md',
      'REPO_MAP.md:1: missing anchor #nope in docs/a.md',
      'REPO_MAP.md:2: path not found `lib/game/nothing.ts`',
    ]);
  } finally {
    rmSync(root, { recursive: true });
  }
});

void test('check passes a consistent fixture', () => {
  const root = fixture({
    ...PATHED_DOCS,
    'REPO_MAP.md':
      '[a](docs/a.md#intro)\n`lib/game/` `app/api/game/` `components/ui/`\n',
    'docs/a.md': '# Intro\n[map](../REPO_MAP.md)\n',
    'lib/game/engine.ts': '',
    'app/api/game/route.ts': '',
    'components/ui/button.tsx': '',
  });
  try {
    assert.deepEqual(check(root).problems, []);
  } finally {
    rmSync(root, { recursive: true });
  }
});
