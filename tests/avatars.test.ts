import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { newGame, newPlayer } from '../lib/game/types.ts';
import { execute } from '../lib/game/engine.ts';
import { view } from '../lib/game/view.ts';
import { returnToLobby } from '../lib/game/lobby.ts';
import { recapOf } from '../lib/game/lobby.ts';
import { savedGame } from '../lib/game/saved-state.ts';
import {
  validAvatar,
  defaultAvatar,
  AVATARS,
  AVATAR_BACKDROPS,
  AVATAR_COLORS,
  backdropImage,
  hostBackdrop,
  parsePreset,
  readPicture,
  samePicture,
  savedPicture,
  LEGACY_AVATARS,
  availableAvatar,
  isPresetAvatar,
  normalizeAvatar,
  resolvedAvatars,
  assignAvatars,
  avatarChoices,
} from '../lib/game/avatars.ts';
import { backdropSvg } from '../scripts/avatar-backdrops.mjs';
import { ITEM_CATALOG, RETIRED_ITEMS } from '../lib/admin/catalog.ts';

import { DEATH_EFFECTS } from '../lib/game/cosmetics.ts';

void test('cosmetics are validated atomically, public, and preserved between rounds', () => {
  const g = newGame('TEST', 'Host');
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
  ];
  const actor = { id: g.players[0].id, host: false };
  for (const effect of DEATH_EFFECTS) {
    execute(
      g,
      actor,
      {
        action: 'setAvatar',
        avatar: 'horned:sky',
        deathEffect: effect.id,
      },
      1,
    );
    const p = view(g, { id: g.players[1].id, host: false }, 1, 1).players[0];
    assert.equal(p.deathEffect, effect.id);
  }
  const before = structuredClone(g.players[0]);
  for (const invalid of [{ deathEffect: 'bogus' }]) {
    assert.throws(
      () =>
        execute(
          g,
          actor,
          { action: 'setAvatar', avatar: 'scarf:moss', ...invalid },
          2,
        ),
      /Choose a/,
    );
    assert.deepEqual(g.players[0], before);
  }
  execute(g, actor, { action: 'setAvatar', avatar: 'scarf:moss' }, 3);
  returnToLobby(g, 4);
  assert.equal(g.players[0].deathEffect, before.deathEffect);
});

void test('public death signal remains private even in host view until announcement', () => {
  const g = newGame('TEST', 'Host');
  g.players = [newPlayer('Same name', 1), newPlayer('Same name', 2)];
  g.phase = 'night';
  g.night = 2;
  g.players[1].alive = false;
  g.players[1].nightDeath = 2;
  const host = { id: 'host', host: true };
  assert.equal(view(g, host, 1, 1).players[1].publicAlive, true);
  execute(g, host, { action: 'dawn', override: true }, 2);
  const result = view(g, host, 2, 2);
  assert.equal(result.players[1].publicAlive, false);
  assert.deepEqual(result.dawnAnnouncement?.playerIds, [g.players[1].id]);
  assert.equal(result.players[0].publicAlive, true);
});

void test('avatars update only the authenticated seat and survive the next lobby', () => {
  const g = newGame('TEST', 'Host');
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
  ];
  const actor = { id: g.players[0].id, host: false };
  execute(
    g,
    actor,
    { action: 'setAvatar', avatar: 'wizard:gold', player: g.players[1].id },
    1,
  );
  assert.equal(g.players[0].avatar, 'wizard:gold');
  assert.equal(g.players[1].avatar, 'witch:rose');
  assert.equal(
    view(g, { id: g.players[1].id, host: false }, 1, 1).players[0].avatar,
    'wizard:gold',
  );
  assert.equal(g.history.length, 0);
  returnToLobby(g, 2);
  assert.equal(g.players[0].avatar, 'wizard:gold');
  g.players[0].departed = true;
  assert.throws(
    () => execute(g, actor, { action: 'setAvatar', avatar: 'witch:rose' }, 4),
    /no longer available/,
  );
});

void test('avatar validation rejects URLs, active content, and oversized photos', () => {
  for (const value of [
    'https://example.com/photo.jpg',
    'data:image/svg+xml;base64,PHN2Zz4=',
    'missing',
    'wizard',
    'wizard:teal',
    'wizard:gold:extra',
    null,
    123,
    'data:image/jpeg;base64,/9j/' + 'A'.repeat(16000),
  ]) {
    assert.equal(validAvatar(value), false);
  }
  assert.equal(validAvatar('data:image/jpeg;base64,/9j/AA=='), true);
  assert.ok(validAvatar('witch:lilac'));
  assert.ok(validAvatar('raven'), 'retired presets still load');
  assert.ok(isPresetAvatar(defaultAvatar('old-seat')));
});

void test('cosmetic changes never expose hidden deaths or roles', () => {
  const g = newGame('TEST', 'Host');
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
  ];
  g.phase = 'night';
  g.players[1].alive = false;
  const actor = { id: g.players[0].id, host: false };
  execute(g, actor, { action: 'setAvatar', avatar: 'scarf:sea' }, 1);
  const result = view(g, actor, 1, 1);
  assert.notEqual(result.players[0].avatar, 'wizard:gold');
  assert.equal(result.players[1].alive, true);
  assert.equal(result.dawnAnnouncement, null);
  assert.ok(result.players.every((p) => !('role' in p)));
});

void test('four avatars on eight colors allocate uniquely, preserving explicit choices and photos', () => {
  assert.equal(AVATARS.length, 4);
  assert.equal(AVATAR_COLORS.length, 8);
  const players = Array.from({ length: 32 }, (_, i) => ({
    id: `seat-${String(i).padStart(2, '0')}`,
    avatar: i < 2 ? 'horned:sky' : undefined,
  }));
  const result = resolvedAvatars(players);
  assert.equal(new Set(result.values()).size, 32);
  assert.equal(result.get('seat-00'), 'horned:sky');
  // The duplicate keeps its avatar and takes a free color.
  assert.match(result.get('seat-01')!, /^horned:/);
  assert.deepEqual(resolvedAvatars([...players].reverse()), result);
  assignAvatars(players);
  assert.deepEqual(resolvedAvatars(players), result);
  players[0].avatar = 'data:image/jpeg;base64,/9j/AA==';
  assert.equal(resolvedAvatars(players).get('seat-00'), players[0].avatar);
});

void test('players may share an avatar in different colors, never the same pair', () => {
  const g = newGame('TEST', 'Host');
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
  ];
  const bea = { id: g.players[1].id, host: false };
  execute(g, bea, { action: 'setAvatar', avatar: 'wizard:ember' }, 1);
  assert.equal(g.players[1].avatar, 'wizard:ember');
  const before = structuredClone(g);
  assert.throws(
    () => execute(g, bea, { action: 'setAvatar', avatar: 'wizard:gold' }, 2),
    /already taken/,
  );
  assert.deepEqual(g, before);
  // An older client sending a retired preset id saves its mapped pair.
  execute(g, bea, { action: 'setAvatar', avatar: 'raven' }, 3);
  assert.equal(g.players[1].avatar, 'scarf:periwinkle');
});

void test('a joiner with a taken pair keeps the avatar and gets a free color; nobody else changes', () => {
  const players = [
    { id: 'one', avatar: 'witch:gold' },
    { id: 'two', avatar: 'witch:ember' },
    { id: 'three', avatar: 'data:image/jpeg;base64,/9j/AA==' },
  ];
  const before = structuredClone(players);
  const result = availableAvatar('witch:gold', players);
  assert.equal(result, 'witch:rose');
  assert.deepEqual(players, before);
  const joined = [...players, { id: 'four', avatar: result }];
  assignAvatars(joined);
  assert.deepEqual(joined.slice(0, 3), before);
  assert.equal(joined[3].avatar, 'witch:rose');
  // A retired preset default is mapped before the check: moon is witch:gold.
  assert.equal(availableAvatar('moon', players), 'witch:rose');
  assert.equal(availableAvatar('wizard:gold', players), 'wizard:gold');
});

void test('the stored avatar and color ids stay the same under their display names', () => {
  assert.deepEqual(
    AVATARS.map((a) => [a.id, a.name, a.image]),
    [
      ['wizard', 'Theo', '/avatars/wizard.webp'],
      ['horned', 'Edward', '/avatars/horned.webp'],
      ['witch', 'Gwendolyn', '/avatars/witch.webp'],
      ['scarf', 'Silia', '/avatars/scarf.webp'],
    ],
  );
  assert.deepEqual(
    AVATAR_COLORS.map((c) => [c.id, c.name]),
    [
      ['gold', 'Amber'],
      ['ember', 'Ember'],
      ['rose', 'Garnet'],
      ['lilac', 'Amethyst'],
      ['periwinkle', 'Sapphire'],
      ['sky', 'Ash'],
      ['sea', 'Teal'],
      ['moss', 'Moss'],
    ],
  );
  for (const c of AVATAR_COLORS)
    for (const value of [c.base, c.glow, c.edge, c.rim])
      assert.match(value, /^#[0-9a-f]{6}$/, c.id);
  for (const a of AVATARS) assert.ok(a.base > 340 && a.base <= 384, a.id);
});

void test('admin grants name the avatars by their display names', () => {
  assert.deepEqual(
    ITEM_CATALOG.filter((item) => item.kind === 'avatar').map((i) => i.name),
    ['Theo', 'Edward', 'Gwendolyn', 'Silia'],
  );
  const retiredNames = new Set(
    RETIRED_ITEMS.filter((item) => item.kind === 'avatar').map((i) => i.name),
  );
  assert.deepEqual([...retiredNames].sort(), [
    'Edward',
    'Gwendolyn',
    'Silia',
    'Theo',
  ]);
});

void test('the 20 retired presets map evenly to the 4 avatars and keep their pair', () => {
  assert.equal(LEGACY_AVATARS.length, 20);
  for (const avatar of AVATARS)
    assert.equal(
      LEGACY_AVATARS.filter((legacy) => legacy.avatar === avatar.id).length,
      5,
    );
  const expected = {
    raven: 'scarf:periwinkle',
    ghost: 'scarf:sea',
    moon: 'witch:gold',
    cat: 'witch:lilac',
    skull: 'horned:ember',
    flame: 'scarf:ember',
    rose: 'witch:rose',
    eye: 'scarf:sky',
    bat: 'horned:periwinkle',
    spider: 'horned:rose',
    wolf: 'horned:sky',
    crown: 'wizard:gold',
    dagger: 'witch:sky',
    lantern: 'scarf:ember',
    key: 'wizard:ember',
    book: 'wizard:lilac',
    hourglass: 'wizard:sea',
    gem: 'horned:lilac',
    mushroom: 'wizard:rose',
    mask: 'witch:ember',
  };
  assert.deepEqual(
    Object.fromEntries(
      LEGACY_AVATARS.map((l) => [l.id, normalizeAvatar(l.id)]),
    ),
    expected,
  );
  assert.equal(normalizeAvatar('missing'), undefined);
  assert.equal(normalizeAvatar('wizard:moss'), 'wizard:moss');
});

void test('the picker keeps the chosen color, locks taken swatches and names their holders', () => {
  const holders: Record<string, string> = {
    'witch:ember': 'Otto',
    'witch:sea': 'Ivy',
    'wizard:rose': 'Max',
  };
  const choices = avatarChoices('witch:rose', (pair) => holders[pair]);
  assert.equal(choices.current?.avatar.name, 'Gwendolyn');
  assert.deepEqual(
    choices.swatches.filter((s) => s.holder).map((s) => [s.color.id, s.holder]),
    [
      ['ember', 'Otto'],
      ['sea', 'Ivy'],
    ],
  );
  assert.equal(
    choices.takenLine,
    'Taken with Gwendolyn: Ember (Otto), Teal (Ivy).',
  );
  // Switching character keeps Garnet unless that pair is held.
  assert.deepEqual(
    choices.characters.map((c) => c.pair),
    ['wizard:gold', 'horned:rose', 'witch:rose', 'scarf:rose'],
  );
});

void test('a character with all eight colors held cannot be picked', () => {
  const held = new Set(AVATAR_COLORS.map((c) => `horned:${c.id}`));
  const choices = avatarChoices('wizard:gold', (pair) =>
    held.has(pair) ? 'Someone' : undefined,
  );
  assert.equal(choices.characters[1].pair, undefined);
  assert.ok(choices.characters.filter((_, i) => i !== 1).every((c) => c.pair));
  assert.equal(choices.takenLine, 'Every color is free for Theo.');
});

void test('without a table every swatch is free', () => {
  const choices = avatarChoices('scarf:sea', () => undefined);
  assert.ok(choices.swatches.every((s) => s.pair && !s.holder));
  assert.equal(choices.takenLine, 'Every color is free for Silia.');
  assert.equal(
    avatarChoices('data:image/jpeg;base64,/9j/AA==', () => undefined).takenLine,
    '',
  );
});

void test('saved tables and recaps with retired presets load as their mapped pair', () => {
  const game = newGame('SAVED', 'Host');
  game.players = [
    { ...newPlayer('Ada', 1), avatar: 'raven' },
    { ...newPlayer('Bea', 2), avatar: 'data:image/jpeg;base64,/9j/AA==' },
  ];
  game.recaps = [recapOf(game, 10)];
  const loaded = savedGame(JSON.stringify(game));
  assert.equal(loaded.players[0].avatar, 'scarf:periwinkle');
  assert.equal(loaded.recaps![0].players[0].avatar, 'scarf:periwinkle');
  assert.equal(loaded.players[1].avatar, game.players[1].avatar);
  // flame and lantern share a pair; the view keeps both seats distinct.
  game.players[1].avatar = 'lantern';
  game.players[0].avatar = 'flame';
  const seats = view(
    savedGame(JSON.stringify(game)),
    { id: 'host', host: true },
    1,
    1,
  ).players.map((p) => p.avatar);
  assert.equal(new Set(seats).size, 2);
  assert.ok(seats.every((avatar) => avatar?.startsWith('scarf:')));
});

void test('taken presets cannot be claimed; switching to a photo frees the preset', () => {
  const g = newGame('TEST', 'Host');
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
  ];
  const ada = { id: g.players[0].id, host: false };
  const bea = { id: g.players[1].id, host: false };
  const before = structuredClone(g);
  assert.throws(
    () => execute(g, bea, { action: 'setAvatar', avatar: 'wizard:gold' }, 1),
    /already taken/,
  );
  assert.deepEqual(g, before);
  const photo = 'data:image/jpeg;base64,/9j/AA==';
  execute(g, ada, { action: 'setAvatar', avatar: photo }, 2);
  execute(g, bea, { action: 'setAvatar', avatar: 'wizard:gold' }, 3);
  assert.equal(g.players[1].avatar, 'wizard:gold');
  execute(g, bea, { action: 'setAvatar', avatar: photo }, 4);
  assert.equal(g.players[0].avatar, g.players[1].avatar);
});

void test('a player changes their picture in every phase, with the same checks', () => {
  const photo = 'data:image/jpeg;base64,/9j/AA==';
  for (const phase of [
    'lobby',
    'night',
    'discovery',
    'discussion',
    'nomination',
    'defense',
    'voting',
    'dayReview',
    'ended',
  ] as const) {
    const g = newGame('TEST', 'Host');
    g.players = [
      { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
      { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
    ];
    g.phase = phase;
    const [ada, bea] = g.players;
    const actor = { id: ada.id, host: false };
    const change = (avatar: string) =>
      execute(g, actor, { action: 'setAvatar', avatar }, 1);
    assert.throws(() => change('witch:rose'), /already taken/, phase);
    assert.throws(() => change('https://example.com/me.jpg'), /small JPEG/);
    change(photo);
    // Everyone at the table sees it, the Storyteller too.
    for (const viewer of [
      { id: bea.id, host: false },
      { id: 'host', host: true },
    ])
      assert.equal(view(g, viewer, 1, 1).players[0].avatar, photo, phase);
  }
});

void test('a restored decision keeps the pictures the players have now', () => {
  const g = newGame('TEST', 'Host');
  g.players = [{ ...newPlayer('Ada', 1), avatar: 'wizard:gold' }];
  g.phase = 'night';
  g.history.push({
    id: 'h1',
    at: 1,
    text: 'A decision',
    before: JSON.stringify(g),
  });
  const actor = { id: g.players[0].id, host: false };
  execute(g, actor, { action: 'setAvatar', avatar: 'witch:rose' }, 2);
  const now = g.players[0].avatar;
  execute(g, { id: 'host', host: true }, { action: 'undo', history: 'h1' }, 3);
  assert.equal(g.players[0].avatar, now);
});

void test('Sandbox joins reserve unique avatars without changing existing seats', () => {
  const g = newGame('TEST', 'Host');
  g.sandbox = true;
  g.script = 'horrorsPlus'; // seats 20
  const host = { id: 'host', host: true };
  for (let i = 0; i < 15; i++) {
    const previous = g.players.map((p) => p.avatar);
    execute(g, host, { action: 'addDummy', name: `Player ${i}` }, i);
    assert.deepEqual(
      g.players.slice(0, -1).map((p) => p.avatar),
      previous,
    );
    assert.equal(
      new Set(g.players.map((p) => p.avatar)).size,
      g.players.length,
    );
  }
});

void test('an account saves a picture in one value, with and without a scene', () => {
  for (const avatar of AVATARS)
    for (const color of AVATAR_COLORS)
      for (const backdrop of AVATAR_BACKDROPS) {
        const picture = { avatar: `${avatar.id}:${color.id}`, backdrop };
        const read = readPicture(savedPicture(picture));
        assert.equal(read.avatar, picture.avatar);
        assert.ok(samePicture(read, picture));
        // What clients get beside the scene is the form every page can read.
        assert.ok(parsePreset(read.avatar));
      }
  assert.equal(
    savedPicture({ avatar: 'witch:gold', backdrop: 'lake' }),
    'witch:gold:lake',
  );
  // The first scene, or none, keeps the two-part value as it is.
  assert.equal(
    savedPicture({ avatar: 'witch:gold', backdrop: 'moonrise' }),
    'witch:gold',
  );
  assert.deepEqual(readPicture('witch:gold'), { avatar: 'witch:gold' });
  assert.deepEqual(readPicture('witch:gold:lake'), {
    avatar: 'witch:gold',
    backdrop: 'lake',
  });
  assert.deepEqual(readPicture('raven'), { avatar: 'scarf:periwinkle' });
  const photo = 'data:image/jpeg;base64,/9j/AA==';
  assert.equal(savedPicture({ avatar: photo, backdrop: 'lake' }), photo);
  assert.deepEqual(readPicture(photo), { avatar: photo });
  // A scene this build doesn't know leaves the character and color.
  assert.deepEqual(readPicture('witch:gold:sea'), { avatar: 'witch:gold' });
  for (const value of [null, '', 'lake', 'witch:gold:lake:x'])
    assert.deepEqual(readPicture(value), { avatar: 'scarf:sea' });
});

void test('a scene goes with its seat to every view, the recap and the next lobby', () => {
  const g = newGame('TEST', 'Host', {
    avatar: 'scarf:gold',
    backdrop: 'gate',
  });
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose' },
  ];
  const ada = { id: g.players[0].id, host: false };
  const bea = { id: g.players[1].id, host: false };
  const seen = () => {
    const { avatar, backdrop } = view(g, bea, 1, 1).players[0];
    return { avatar, backdrop };
  };
  assert.deepEqual(seen(), { avatar: 'wizard:gold', backdrop: undefined });
  const pick = (part: Record<string, unknown>) =>
    execute(g, ada, { action: 'setAvatar', ...part } as never, 1);
  pick({ avatar: 'wizard:gold', backdrop: 'library' });
  assert.deepEqual(seen(), { avatar: 'wizard:gold', backdrop: 'library' });
  // A page that knows no scenes changes the color and keeps the scene.
  pick({ avatar: 'wizard:sea' });
  assert.deepEqual(seen(), { avatar: 'wizard:sea', backdrop: 'library' });
  const before = structuredClone(g);
  assert.throws(
    () => pick({ avatar: 'wizard:moss', backdrop: 'beach' }),
    /backgrounds shown/,
  );
  assert.deepEqual(g, before);
  // Only the two-part value is an avatar on its own.
  assert.equal(validAvatar('wizard:sea:library'), false);
  assert.equal(recapOf(g, 5).players[0].backdrop, 'library');
  assert.equal(recapOf(g, 5).hostBackdrop, 'gate');
  assert.deepEqual(savedGame(JSON.stringify(g)).players, g.players);
  returnToLobby(g, 6);
  assert.deepEqual(seen(), { avatar: 'wizard:sea', backdrop: 'library' });
  assert.equal(view(g, bea, 1, 1).hostBackdrop, 'gate');
  pick({ avatar: 'wizard:sea', backdrop: 'moonrise' });
  assert.equal(seen().backdrop, 'moonrise');
  assert.equal(
    hostBackdrop({ hostBackdrop: 'gate', automatic: {} }),
    undefined,
  );
});

void test('a character and color is taken whatever the scenes', () => {
  const g = newGame('TEST', 'Host');
  g.players = [
    { ...newPlayer('Ada', 1), avatar: 'wizard:gold', backdrop: 'lake' },
    { ...newPlayer('Bea', 2), avatar: 'witch:rose', backdrop: 'pines' },
  ];
  assert.throws(
    () =>
      execute(
        g,
        { id: g.players[1].id, host: false },
        { action: 'setAvatar', avatar: 'wizard:gold', backdrop: 'gate' },
        1,
      ),
    /already taken/,
  );
  assert.equal(availableAvatar('wizard:gold', g.players), 'wizard:ember');
  // Two seats saved with one pair and two scenes: one of them moves.
  g.players[1].avatar = 'wizard:gold';
  assert.equal(new Set(resolvedAvatars(g.players).values()).size, 2);
});

void test('the drawings on disk are every scene in every color', () => {
  const files = readdirSync('public/avatars/backdrops').sort();
  const expected = AVATAR_BACKDROPS.flatMap((backdrop) =>
    AVATAR_COLORS.map((color) => {
      const path = `public${backdropImage(backdrop, color.id)}`;
      // Regenerate with scripts/generate-avatar-backdrops.mjs.
      assert.equal(
        readFileSync(path, 'utf8'),
        backdropSvg(backdrop, color),
        path,
      );
      return path.split('/').at(-1)!;
    }),
  ).sort();
  assert.deepEqual(files, expected);
});
