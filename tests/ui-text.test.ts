import test from 'node:test';
import assert from 'node:assert/strict';
import {
  UI_TEXT,
  formatText,
  glossaryId,
  labelText,
  textFormat,
  uiText,
} from '../lib/ui-text/registry.ts';
import {
  parseInlineOnly,
  parseMarkdown,
  type Inline,
} from '../lib/ui-text/markdown.ts';
import { ALL_ROLES } from '../lib/game/types/roles.ts';
import { GLOSSARY, glossaryTerm } from '../lib/game/glossary.ts';
import { TUTORIALS } from '../lib/tutorials/content.ts';
import { ROLE_TIPS } from '../lib/game/role-tips.ts';

void test('the registry holds every catalog text under its own key', () => {
  assert.equal(new Set(ALL_ROLES.map((r) => r.id)).size, ALL_ROLES.length);
  for (const r of ALL_ROLES) {
    assert.equal(UI_TEXT[`role.${r.id}.name`], r.name);
    assert.equal(UI_TEXT[`role.${r.id}.ability`], r.description);
  }
  for (const g of GLOSSARY) {
    assert.equal(UI_TEXT[`glossary.${g.id}.definition`], g.definition);
    assert.equal(glossaryId(g.term), g.id);
  }
  for (const t of TUTORIALS) {
    assert.equal(UI_TEXT[`tutorial.${t.id}.summary`], t.summary);
    t.steps.forEach((s, i) =>
      assert.equal(UI_TEXT[`tutorial.${t.id}.${i}.body`], s.body),
    );
  }
  for (const [script, roles] of Object.entries(ROLE_TIPS))
    for (const [role, tips] of Object.entries(roles))
      tips.forEach((tip, i) =>
        assert.equal(UI_TEXT[`tips.${script}.${role}.${i}`], tip),
      );
});

void test('long content is markdown; names and labels stay plain', () => {
  assert.equal(textFormat('tutorial.guide.board.0.body'), 'markdown');
  assert.equal(textFormat('glossary.fear.definition'), 'markdown');
  assert.equal(textFormat('glossary.fear.term'), 'plain');
  assert.equal(textFormat('role.monster.ability'), 'plain');
  assert.equal(textFormat('home.join'), 'plain');
});

void test('shipped markdown links only to safe places and known glossary terms', () => {
  for (const [key, value] of Object.entries(UI_TEXT)) {
    if (textFormat(key) !== 'markdown') continue;
    for (const [, href] of value.matchAll(/\[[^\]]*\]\(([^)\s]*)\)/g))
      if (href.startsWith('glossary:'))
        assert.ok(glossaryTerm(href.slice(9)), `${key}: ${href}`);
      else assert.match(href, /^(https:\/\/|\/(?!\/))/, key);
    for (const [, term] of value.matchAll(/\[\[([^\]]+)\]\]/g))
      assert.ok(glossaryId(term), `${key}: ${term}`);
  }
});

void test('a label fills its placeholders, and a key outside the registry uses the fallback', () => {
  assert.equal(labelText('lobby.players', { count: 8 }), '8 players');
  assert.equal(formatText('{count} of {total}', { count: 2 }), '2 of {total}');
  assert.equal(uiText('role.monster.name', 'Other'), 'Monster');
  assert.equal(uiText('role.not-a-role.name', 'Other'), 'Other');
  assert.equal(uiText('toString'), '');
});

void test('markdown parses to safe blocks', () => {
  const ids = (t: string) => glossaryId(t);
  const blocks = parseMarkdown(
    'Hello **bold** *it* [[Fear]] [a](/x) [b](javascript:x)\nline\n\n- one\n- two',
    ids,
  );
  assert.equal(blocks.length, 2);
  assert.equal(blocks[0].t, 'p');
  const p = blocks[0].t === 'p' ? blocks[0].c : [];
  assert.deepEqual(
    p.map((n) => n.t),
    [
      'text',
      'b',
      'text',
      'i',
      'text',
      'term',
      'text',
      'link',
      'text',
      'text',
      'br',
      'text',
    ],
  );
  // The unsafe link keeps only its words.
  assert.ok(p.some((n) => n.t === 'text' && n.v === 'b'));
  assert.deepEqual(blocks[1], {
    t: 'ul',
    items: [[{ t: 'text', v: 'one' }], [{ t: 'text', v: 'two' }]],
  });
});

void test('a glossary definition shows its formatting and never links another term', () => {
  const ids = (t: string) => glossaryId(t);
  const nodes = parseInlineOnly(
    'A **strong** word, an *aside* with [[Fear]] in **bold [[Fear]]**, [a link](/rules) and [the term](glossary:fear).\n\n- one *item*\n- two',
    ids,
  );
  const walk = (list: Inline[]): Inline[] =>
    list.flatMap((n) => ('c' in n ? [n, ...walk(n.c)] : [n]));
  const all = walk(nodes);
  // No raw markers reach the reader, and nothing opens a second popover.
  const words = all.flatMap((n) => (n.t === 'text' ? [n.v] : [])).join('');
  assert.doesNotMatch(words, /[*[\]]/);
  assert.ok(!all.some((n) => n.t === 'term'));
  assert.deepEqual(
    nodes.map((n) => n.t),
    [
      'text',
      'b',
      'text',
      'i',
      'text',
      'text',
      'text',
      'b',
      'text',
      'link',
      'text',
      'text',
      'text',
      'br',
      'text',
      'text',
      'i',
      'br',
      'text',
      'text',
    ],
  );
  assert.equal(
    words,
    'A strong word, an aside with Fear in bold Fear, a link and the term.• one item• two',
  );
  // Every definition and example reads clean this way.
  for (const [key, value] of Object.entries(UI_TEXT))
    if (/^glossary\..+\.(definition|example)$/.test(key))
      assert.doesNotMatch(
        walk(parseInlineOnly(value, ids))
          .flatMap((n) => (n.t === 'text' ? [n.v] : []))
          .join(''),
        /\*\*|\[\[/,
        key,
      );
});
