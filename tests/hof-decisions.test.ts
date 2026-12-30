import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import ts from 'typescript';
import {
  CURSES,
  HOF_FIRST,
  HOF_OTHER,
  HOF_RETIRED_ROLES,
  HOF_ROLES,
  newGame,
  newPlayer,
  phaseName,
  scriptRoles,
  type Game,
} from '../lib/game/types.ts';
import { choiceSpec, enqueueDeath, hms, taskFor } from '../lib/game/hms.ts';
import { hmsNightFields } from '../lib/game/hms-view.ts';
import {
  AUTOMATIC_SETUPS,
  PLUS_SETUPS,
} from '../lib/game/storyteller/setups.ts';
import { controls } from '../lib/game/view.ts';

const CELESTIALS_ACTIONS = [
  'astrophage',
  'amaterasu',
  'reap',
  'wukongGuess',
  'polestar',
  'dyingStar',
  'eclipseFalls',
  'redTulip',
  'tulipHolder',
  'newLover',
  'isisRevives',
  'fateweaverPref',
  'approveQuestions',
];
const source = (path: string) =>
  readFileSync(new URL('../' + path, import.meta.url), 'utf8');
const cells = source('docs/horrors-decisions.md')
  .split(/\r?\n/)
  .filter((line) => line.startsWith('|'))
  .map((line) =>
    line
      .split('|')
      .slice(1, -1)
      .map((s) => s.trim()),
  )
  .filter(([scope]) => scope !== 'Script' && !scope.startsWith('-'));
const split = (text: string) => (text === '-' ? [] : text.split(', '));
const catalog = cells.filter((c) => c.length === 4);
const rows = cells
  .filter((c) => c.length === 10)
  .map(([scope, phase, task, fields, owner]) => ({
    scope,
    phase,
    task,
    fields: split(fields),
    owner,
  }));
const sorted = (ids: readonly string[]) => [...ids].sort();

void test('every roster entry and curse has a status and a rule in the right script', () => {
  const active = catalog.filter(([, status]) => status !== 'Retired');
  // Check each list against its own coverage row.
  const controlled = catalog.find(([, status]) => status === 'Controlled')!;
  const plusRoles = new Set(PLUS_SETUPS.flatMap((s) => s.roles));
  for (const id of split(controlled[2])) assert.ok(plusRoles.has(id), id);
  const standard = catalog.find(([, status]) => status === 'Standard')!;
  assert.deepEqual(
    sorted(split(standard[2])),
    sorted([...new Set(AUTOMATIC_SETUPS.flatMap((s) => s.roles))]),
  );
  assert.deepEqual(
    sorted(split(standard[3])),
    sorted([...new Set(AUTOMATIC_SETUPS.flatMap((s) => s.curses))]),
  );
  assert.deepEqual(
    sorted(active.flatMap((c) => split(c[3]))),
    sorted(CURSES.map((c) => c.id)),
  );
  for (const [script, scope] of [
    ['horrors', 'Both'],
    ['horrorsPlus', 'Plus'],
  ] as const) {
    const roles = active
      .filter(([s]) => s === 'Both' || s === scope)
      .flatMap((c) => split(c[2]));
    assert.deepEqual(
      sorted(roles),
      sorted(scriptRoles(script).map((r) => r.id)),
    );
  }
  const retired = catalog.filter(([, status]) => status === 'Retired');
  assert.deepEqual(
    sorted(retired.flatMap((c) => split(c[2]))),
    sorted(HOF_RETIRED_ROLES.map((r) => r.id)),
  );
  for (const [scope, status, roles, curses] of catalog) {
    assert.ok(['Standard', 'Controlled', 'Retired'].includes(status));
    assert.equal(status === 'Retired', scope === 'Saved');
    for (const task of [
      ...split(roles),
      ...split(curses).map((id) => 'curse.' + id),
    ])
      assert.ok(
        rows.some((r) => r.task === task && r.scope === scope),
        scope + ' ' + task,
      );
  }
});

void test('decision keys have one owner, legal effect, audience, impact and recovery policy', () => {
  const keys = new Set<string>();
  for (const row of cells) {
    if (row.length === 4) continue;
    assert.equal(row.length, 10, row.join(' '));
    assert.ok(row.every(Boolean), row.join(' '));
    const [scope, phase, task, fields, owner, , , , , policy] = row;
    assert.ok(['Both', 'Plus', 'Saved'].includes(scope));
    assert.ok(
      phase in phaseName || ['day', 'death', 'running', 'any'].includes(phase),
    );
    assert.ok(
      ['player', 'engine', 'manual', 'neutral', 'favored', 'scored'].includes(
        owner,
      ),
      task,
    );
    assert.ok(
      [
        'Host',
        'Pick',
        'Rule',
        'Choice',
        'Optional',
        'Window',
        'Ballot',
        'Owed',
      ].includes(policy),
      task,
    );
    for (const field of fields.split(', ')) {
      const key = [scope, phase, task, field].join('/');
      assert.ok(!keys.has(key), key);
      keys.add(key);
    }
  }
  const owner = (task: string, field: string, scope = 'Both') =>
    rows.find(
      (r) => r.scope === scope && r.task === task && r.fields.includes(field),
    )?.owner;
  assert.equal(owner('monster', 'target'), 'player');
  assert.equal(owner('resolveDeath', 'monsterFear'), 'favored');
  assert.equal(owner('resolveDeath', 'hunterHaunt', 'Plus'), 'favored');
  assert.equal(owner('detective', 'info'), 'engine');
  assert.equal(owner('hoflibrarian', 'reveal'), 'scored');
});

function fixture(script: 'horrors' | 'horrorsPlus', roles: string[]) {
  const g = newGame('MATRIX', 'Host');
  g.script = script;
  g.players = roles.map((role, i) => ({
    ...newPlayer('P' + i, i + 1),
    role,
    shown: role,
  }));
  return g;
}

void test('each night slot classifies the actual host fields and player choices separately', () => {
  for (const [night, order] of [
    [1, HOF_FIRST],
    [2, HOF_OTHER],
  ] as const) {
    for (const role of order) {
      const scope = HOF_RETIRED_ROLES.some((r) => r.id === role)
        ? 'Saved'
        : HOF_ROLES.find((r) => r.id === role)?.plus
          ? 'Plus'
          : 'Both';
      const rules = rows.filter(
        (r) => r.scope === scope && r.phase === 'night' && r.task === role,
      );
      assert.ok(rules.length, 'Unclassified night task ' + role);
      const g = fixture(scope === 'Plus' ? 'horrorsPlus' : 'horrors', [
        role,
        'doctor',
        'monster',
      ]);
      g.phase = 'night';
      g.night = night;
      hms(g).nightStartDead = [g.players[1].id];
      const task = taskFor(role, g.players[0], []);
      const check = (field: string, player = false) => {
        const rule = rules.find((r) => r.fields.includes(field));
        assert.ok(rule, 'Unclassified ' + role + '.' + field);
        if (player) assert.equal(rule.owner, 'player', role + '.' + field);
      };
      for (const field of hmsNightFields(g, task, []).fields) check(field.key);
      const spec = choiceSpec(g, task);
      if (!spec) continue;
      for (let i = 0; i < spec.count; i++)
        check('target' + (i ? i + 1 : ''), true);
      if (spec.optional) check('pass', true);
      for (const k of ['flag', 'pick', 'text', 'guesses'] as const)
        if (spec[k]) check(k, true);
    }
  }
});

function checkControls(g: Game) {
  const actors = [
    { id: 'host', host: true },
    ...g.players.map(({ id }) => ({ id, host: false })),
  ];
  for (const actor of actors) {
    for (const { action, fields } of controls(g, actor)) {
      const slot =
        action === 'night'
          ? String(fields.find((f) => f.key === 'task')?.value).split(':')[0]
          : undefined;
      const rules = rows.filter(
        (r) =>
          (r.scope === 'Both' ||
            (r.scope === 'Plus' && g.script === 'horrorsPlus')) &&
          (r.task === action || r.task === slot),
      );
      assert.ok(rules.length, 'Unclassified control ' + action);
      for (const { key } of fields) {
        if (key === 'phaseToken' || key === 'override') continue;
        const field = key.replace(/^(charge|traveler|fractured)_.*/, '$1_*');
        assert.ok(
          rules.some((r) => r.fields.includes(field)),
          'Unclassified ' + action + '.' + key,
        );
      }
    }
  }
}

void test('setup, player declarations, day controls and conditional death fields are covered', () => {
  for (const script of ['horrors', 'horrorsPlus'] as const) {
    const g = fixture(script, [
      ...(script === 'horrors'
        ? ['vigilante', 'monster', 'succubus']
        : ['hunter', 'monster', 'sphinx']),
      'detective',
      'executioner',
      ...(script === 'horrors'
        ? ['watchman', 'teacher', 'jester']
        : ['guardian', 'vigilante', 'magistrate']),
    ]);
    checkControls(g);
    const [first, monster, haunt, detective] = g.players;
    detective.curse = 'vengeful';
    const s = hms(g);
    s.hag = { [detective.id]: true };
    g.day = 1;
    g.ballots = [
      {
        id: 'b',
        by: first.id,
        target: haunt.id,
        threshold: 4,
        count: 4,
        votes: {},
      },
    ];
    for (const phase of [
      'nomination',
      'voting',
      'dayReview',
      'ended',
    ] as const) {
      g.phase = phase;
      g.active = phase === 'voting' ? g.ballots[0] : null;
      checkControls(g);
    }
    g.night = 2;
    g.phase = 'night';
    if (script === 'horrorsPlus') g.players[5].charge = first.id;
    enqueueDeath(g, first.id, 'Monster', { by: monster.role, ready: true });
    checkControls(g);
  }
});

// Command has a string index signature. Also inspect the handlers so a
// command-only branch cannot silently acquire a field outside the forms.
void test('command handlers and saved choice and death shapes cannot add unclassified fields', () => {
  const actions = new Set(rows.map((r) => r.task));
  const fields = new Set(rows.flatMap((r) => r.fields));
  // Dynamic form keys, the shared death handler’s Celestials-only fields, and
  // `comms`, which the table drops from a client's command and states itself.
  const exceptions: Record<string, string[]> = {
    'table-object/actions': ['comms'],
    'engine/ending': ['travelerKey(id)'],
    'engine/execute': ['key'],
    'engine/ruling': ['fateweaver'],
    'engine/setup': [
      'team',
      'key',
      "'charge_' + p.id",
      'SECOND_ROLES[copy]',
      'together',
    ],
    'engine/status': ["'shown_' + p.id", "'acts_' + p.id", "'charge_' + p.id"],
    'rules/setup': [
      'key',
      "curseKey('fractured', copy)",
      'SECOND_ROLES[copy]',
      'FIRST_NIGHTS[copy]',
      "'charge_' + p.id",
      "'charge_' + holder.id",
    ],
    'rules/curses': ["'fractured_' + p.id"],
    'hof/actions': ["'player' + i", "'role' + i"],
    'rules/resolve': ['k'],
    'hms/death': [
      'zealotRole',
      'redGiantFear',
      'celestialDrunk',
      "'link_' + m",
    ],
    'rules/death': [
      'fateweaver',
      'zealotRole',
      'redGiantFear',
      'celestialDrunk',
      "'link_' + m",
    ],
  };
  const scripts = [
    'engine/execute',
    'engine/seats',
    'engine/setup',
    'engine/status',
    'engine/chat',
    'engine/ending',
    'engine/phases',
    'engine/ballots',
    'engine/clock',
    'engine/nominations',
    'engine/ruling',
    'hof/night',
    'hof/death',
    'hof/actions',
    'rules/setup',
    'rules/choices',
    'rules/vengeful',
    'rules/claims',
    'hof/claims',
    'rules/curses',
    'hof/plugin',
    'hms/death',
    'hms/choices',
    'rules/resolve',
    'rules/actions',
    'hms/actions',
    'rules/death',
    'types/state',
    'table-object/actions',
    '../rite/engine/actions',
  ];
  for (const file of scripts) {
    const tree = ts.createSourceFile(
      file + '.ts',
      source('lib/game/' + file + '.ts'),
      ts.ScriptTarget.Latest,
      true,
    );
    const action = (name: string) => {
      // Divine Celestials alone has these.
      if (CELESTIALS_ACTIONS.includes(name)) return;
      assert.ok(actions.has(name), file + ': unclassified action ' + name);
    };
    function visit(node: ts.Node, task?: string) {
      if (
        ts.isTypeAliasDeclaration(node) &&
        ['NightChoice', 'DeathItem'].includes(node.name.text)
      ) {
        assert.ok(ts.isTypeLiteralNode(node.type));
        const expected = rows
          .filter((r) => r.task === node.name.text)
          .flatMap((r) => r.fields);
        assert.deepEqual(
          sorted(node.type.members.map((m) => m.name!.getText())),
          sorted(expected),
          node.name.text,
        );
      }
      if (
        ts.isCaseClause(node) &&
        ts.isSwitchStatement(node.parent.parent) &&
        node.parent.parent.expression.getText() === 'c.action' &&
        ts.isStringLiteral(node.expression)
      ) {
        action(node.expression.text);
        task = node.expression.text;
      }
      if (
        file === 'hof/night' &&
        ts.isCaseClause(node) &&
        ts.isStringLiteral(node.expression)
      )
        task = node.expression.text;
      if (
        ts.isBinaryExpression(node) &&
        node.left.getText() === 'c.action' &&
        ts.isStringLiteral(node.right)
      )
        action(node.right.text);
      if (
        ts.isVariableDeclaration(node) &&
        node.name.getText() === 'hostActions' &&
        node.initializer &&
        ts.isArrayLiteralExpression(node.initializer)
      )
        for (const item of node.initializer.elements)
          if (ts.isStringLiteral(item)) action(item.text);
      if (
        (ts.isPropertyAccessExpression(node) ||
          ts.isElementAccessExpression(node)) &&
        node.expression.getText() === 'c'
      ) {
        const key = ts.isPropertyAccessExpression(node)
          ? node.name.text
          : ts.isStringLiteral(node.argumentExpression)
            ? node.argumentExpression.text
            : node.argumentExpression.getText();
        if (!exceptions[file]?.includes(key)) {
          const known =
            task && actions.has(task)
              ? rows.some(
                  (r) =>
                    (r.task === task || r.task === 'dispatch') &&
                    r.fields.includes(key),
                )
              : fields.has(key);
          assert.ok(
            known,
            file + ': unclassified ' + (task ? task + '.' : '') + key,
          );
        }
      }
      ts.forEachChild(node, (child) => visit(child, task));
    }
    visit(tree);
  }
});
