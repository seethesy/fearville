export type Team = 'townsfolk' | 'outsider' | 'traveler' | 'minion' | 'demon';
export type RoleDef = {
  id: string;
  name: string;
  team: Team;
  description: string;
  // Only in the Plus version of its script.
  plus?: boolean;
  // Never dealt at smaller tables (Divine Celestials).
  minPlayers?: number;
};
// Divine Celestials Plus-only roles; Standard deals the rest.
const DC_PLUS = [
  'prophet',
  'quasar',
  'gravedigger',
  'starcrossed',
  'amaterasu',
  'redtulip',
  'aurora',
  'isis',
  'wukong',
  'necromancer',
  'dyingstar',
  'dreameater',
];
// Never dealt, offered as a mask or Fractured role at smaller tables.
const DC_MIN: Record<string, number> = {
  phobos: 7,
  comet: 8,
  prophet: 8,
  dreameater: 8,
  gravedigger: 10,
  starcrossed: 10,
  necromancer: 11,
  isis: 11,
  wukong: 11,
};
// Divine Celestials characters (the Standard script id stays 'holyMoonStars'
// so saved tables load; Plus is 'celestialsPlus'). Wording follows the
// Fearville script sheet.
export const HMS_ROLES: RoleDef[] = [
  [
    'astronaut',
    'Astronaut',
    'townsfolk',
    'At the start of the game, learn how many seats away the nearest Evil player sits.',
  ],
  [
    'astrologist',
    'Astrologist',
    'townsfolk',
    'Every night, learn another Villager role in play, until you know them all.',
  ],
  [
    'stargazer',
    'Stargazer',
    'townsfolk',
    'At the start of the game, visit a player. Every night after, learn the names of the players who visit them.',
  ],
  [
    'insomniac',
    'Insomniac',
    'townsfolk',
    'Every night, learn which players visited you and how many of your living neighbors visited someone else.',
  ],
  [
    'halo',
    'Halo',
    'townsfolk',
    'Every night, visit a player. Learn how many of their living neighbors are Evil.',
  ],
  [
    'oracle',
    'Oracle',
    'townsfolk',
    'Every night, choose 1 of 3 yes or no questions and learn the answer. You never see the same question twice.',
  ],
  // The Constellation. Its id is 'asterism' because the retired
  // Holy Moon and Stars Constellation keeps 'constellation'.
  [
    'asterism',
    'Constellation',
    'townsfolk',
    'At the start of the game, learn 3 players. Exactly 1 of them is Evil.',
  ],
  [
    'comet',
    'Comet',
    'townsfolk',
    'Once per game, at night, visit a player. At dawn, the Storyteller announces that player’s alignment to everyone.',
  ],
  [
    'polestar',
    'Sunlight',
    'townsfolk',
    'Once per game, during the day, declare another player that cannot be executed today.',
  ],
  [
    'priest',
    'Priest',
    'townsfolk',
    'Once per game, at night after the first, visit a dead Villager to revive them.',
  ],
  [
    'celestial',
    'Celestial',
    'townsfolk',
    'While you are alive, other Good players can’t die during the day. If you are executed, the Storyteller makes one Villager Drunk. Evil knows if a Celestial is in play, and 2 more Villagers start the game cursed.',
  ],
  [
    'prophet',
    'Prophet',
    'townsfolk',
    'Once per game, at night, name 3 Villager roles you think are in play. If you are right about any, learn who has one of them.',
  ],
  [
    'quasar',
    'Quasar',
    'townsfolk',
    'Once per game, at night, learn who every player visited tonight.',
  ],
  [
    'gravedigger',
    'Gravedigger',
    'townsfolk',
    'Once per game, at night, visit a dead Villager. From tomorrow, you have their ability for the rest of the game.',
  ],
  [
    'starcrossed',
    'Star-crossed',
    'townsfolk',
    'At the start of the game, learn another player, your lover, and their role. You can’t die until they do. When they die, you gain their ability.',
  ],
  [
    'amaterasu',
    'Amaterasu',
    'townsfolk',
    'Once per game, during the day, secretly skip tonight. Nobody acts and dawn comes at once.',
  ],
  [
    'redtulip',
    'Red Tulip',
    'townsfolk',
    'If the Horror kills you, learn which curses are in play and choose one to break.',
  ],
  [
    'aurora',
    'Aurora',
    'townsfolk',
    'If you are executed, everyone learns how many Evil players voted for you.',
  ],
  [
    'loki',
    'Loki',
    'traveler',
    'You see the role of every dead player. On Night 3, choose a dead player and become their role, win condition included. If no one is dead, you become the role of the first player to die.',
  ],
  [
    'vayu',
    'Vayu',
    'traveler',
    'Every night, learn who is visiting you. You may send each of them to another player, but not to themselves. You win if you are alive on Day 4, or Day 5 with 11 or more players.',
  ],
  [
    'isis',
    'Isis',
    'traveler',
    'The first 3 players to die are revived. When you die, they all die too. You win if all 3 are alive at once.',
  ],
  [
    'wukong',
    'Wukong',
    'traveler',
    'Every night, visit a player to gain their ability and an extra life. You can use one ability each night and one each day, this one included. You win if you correctly guess every player’s role.',
  ],
  [
    'astrophage',
    'Astrophage',
    'minion',
    'Once per game, during the day, you may secretly end the day at once. You can’t do this with 4 or fewer living players.',
  ],
  [
    'blackhole',
    'Black Hole',
    'minion',
    'At the start of the game, choose 1 Villager, or 2 in Plus. They are Sinful while you are alive.',
  ],
  [
    'phobos',
    'Phobos',
    'minion',
    'Every night, visit a player. Anyone else who visits them tonight is feared, your own team included.',
  ],
  [
    'necromancer',
    'Necromancer',
    'minion',
    'Once per game, at night after the first, visit a dead Haunt to revive them.',
  ],
  [
    'dyingstar',
    'Dying Star',
    'minion',
    'Once per game, during the day, you may declare a supernova: you and a player you choose both die. You can’t do this with 4 or fewer living players.',
  ],
  [
    'grimreaper',
    'Shinigami',
    'demon',
    'Every night, visit a player to mark them. During the day, you may secretly reap: every marked player dies. You may also mark any revived player without using your visit.',
  ],
  [
    'solareclipse',
    'Solar Eclipse',
    'demon',
    'Every night, visit a player. They are feared until they die during tomorrow’s Discovery.',
  ],
  [
    'dreameater',
    'Dreameater',
    'demon',
    'Every night after the first, visit any number of players and guess each one’s role. Everyone you guess correctly dies. After 3 wrong guesses in the game, you die and Evil loses.',
  ],
].map(([id, name, team, description]) => ({
  id,
  name,
  team: team as Team,
  description,
  ...(DC_PLUS.includes(id) ? { plus: true } : {}),
  ...(DC_MIN[id] ? { minPlayers: DC_MIN[id] } : {}),
}));
const DC_LEFT_PLUS = ['nova', 'nightmare', 'redgiant', 'werewolf', 'supernova'];
// Divine Celestials roles that left the script. Never dealt, offered or
// listed, but a table that was dealt one plays it to the end of the game, so
// their abilities, night slots and hints stay.
export const HMS_LEFT_ROLES: RoleDef[] = [
  [
    'eclipse',
    'Eclipse',
    'townsfolk',
    'Every night after the first, visit another player. Save them tonight.',
  ],
  [
    'medium',
    'Medium',
    'townsfolk',
    'Once per game, at night after the first, visit a dead Villager. Tonight they may use an eligible night ability as if alive. You share a private chat with them until dawn.',
  ],
  [
    'redgiant',
    'Red Giant',
    'minion',
    'If you are executed, privately choose another living player. They are feared until the following dawn.',
  ],
  [
    'illomen',
    'Ill Omen',
    'minion',
    'Once per game, at night, visit a player and choose a Curse. If they are an eligible uncursed Villager, they carry it for the rest of the game.',
  ],
  [
    'sunspot',
    'Sunspot',
    'minion',
    'Every night, visit one of your living neighbors. They are feared tonight and tomorrow.',
  ],
  [
    'guardianangel',
    'Guardian Angel',
    'townsfolk',
    'At the start of the game, the Storyteller chooses another Villager and tells you their role. The first time they die while you are alive, they return at the next dawn.',
  ],
  [
    'nova',
    'Nova',
    'townsfolk',
    'Once per game, at night after the first, you may save both of your living neighbors tonight.',
  ],
  [
    'nightmare',
    'Nightmare',
    'minion',
    'If you are executed, visit a player the next night. If they have an active night ability that selects players, learn their role and your Horror learns their identity and role. Once, on a later night, you may redirect one of their submitted visits to a player you choose. They are not told.',
  ],
  [
    'werewolf',
    'Werewolf',
    'demon',
    'Every full moon night, visit up to two players to kill them in games of 8–10 players, or up to three in games of 11 or more. Full moons occur on Nights 3, 6, 9 and so on.',
  ],
  [
    'miasma',
    'Miasma',
    'demon',
    'Each night, visit a player to infect them with plague. The next night, they face death and their actual Good neighbors are feared that night.',
  ],
  [
    'supernova',
    'Supernova',
    'demon',
    'Every night after the first, visit a player to kill them. Once per game, you may visit a second player to kill them that same night.',
  ],
].map(([id, name, team, description]) => ({
  id,
  name,
  team: team as Team,
  description,
  ...(DC_LEFT_PLUS.includes(id) ? { plus: true } : {}),
}));
// Every retired Divine Celestials role, with those that no ability works for
// any more: the Atheist, Spirit, Mystic, Diviner and Fateweaver, and the Fools
// and the Moonshiner, whose place the curses took. Kept so that recaps and
// tables saved with one still load and show the role.
export const HMS_RETIRED_ROLES: RoleDef[] = [
  ...HMS_LEFT_ROLES,
  ...[
    [
      'mystic',
      'Mystic',
      'townsfolk',
      'At the start of the game, choose 1 of your neighbors. You learn up to 3 other players they may be connected to.',
    ],
    [
      'diviner',
      'Diviner',
      'townsfolk',
      'Each night, ask the Storyteller a question. They answer with the name of a player you should speak to the next day.',
    ],
    [
      'spirit',
      'Spirit',
      'townsfolk',
      'Each night, choose a player. Learn how many of their visitors are good and evil. If nobody visited, learn “0 people.” If you die, learn only the number of visitors.',
    ],
    [
      'fateweaver',
      'Fateweaver',
      'townsfolk',
      'The first time either of your living neighbors dies, you may redirect their death. The Storyteller may or may not follow your choice.',
    ],
    [
      'atheist',
      'Atheist',
      'townsfolk',
      'If the Atheist is in play, every player is good. Good wins by executing the Storyteller; evil wins when two players remain. The Storyteller may break any rule.',
    ],
    [
      'constellation',
      'Constellation',
      'outsider',
      'At the start of the game, choose 3 players to link. If one dies, the others may die too. Once per game, at night, guess all their characters: if correct, revive one or give one an extra life; if wrong, the link breaks and you and another member may die.',
    ],
    [
      'lostsoul',
      'Lost Soul',
      'outsider',
      'You secretly act as an out-of-play Villager, but you do not know which. Its ability does not work, and information is given only as unlabeled names or values.',
    ],
    [
      'zealot',
      'Zealot',
      'outsider',
      'When you die, the Storyteller gains a character ability from this script of their choice.',
    ],
    [
      'dazed',
      'Dazed',
      'outsider',
      'You are drunk and believe you are a Villager. Whenever another player targets you with an ability, the Storyteller may redirect it to one of your living neighbors or to a player of your choice.',
    ],
    [
      'moonshiner',
      'Moonshiner',
      'minion',
      'Adds a Fool to the game. Every Fool is drunk and believes they are a Villager, though their own Fool ability still works. After you die, the Fools may sober up and learn their real characters.',
    ],
  ].map(([id, name, team, description]) => ({
    id,
    name,
    team: team as Team,
    description,
  })),
];
// Horrors of Fearville characters. Wording follows the script sheet; the
// Vigilante acts once per game by day. Curses take the place of Fools.
// Horrors of Fearville Plus-only roles; every other Horrors role
// is in both Standard and Plus.
// The Medium's id is 'hofmedium' because Divine Celestials already has a
// 'medium' (role ids are unique across ALL_ROLES), like 'hoflibrarian'.
export const HOF_PLUS = [
  'hunter',
  'tracker',
  'guardian',
  'mayor',
  'hofmedium',
  'bodydouble',
  'sphinx',
  'magistrate',
  'juror',
  'ghoul',
  'exorcist',
  'hexer',
];
export const HOF_ROLES: RoleDef[] = [
  [
    'doctor',
    'Doctor',
    'townsfolk',
    'Every night after the first, visit a player to save them.',
  ],
  [
    'detective',
    'Detective',
    'townsfolk',
    'Every night, visit two players to investigate them. You are told “Yes” if one of them is a Horror, or “No” if neither are. At the start of the game, the Storyteller makes one Villager Sinful. They count as a Horror for you.',
  ],
  [
    'watchman',
    'Watchman',
    'townsfolk',
    'Every night after the first, visit a player to stay on lookout for them. You learn the names of all players who visit them.',
  ],
  [
    'judge',
    'Judge',
    'townsfolk',
    'Every night, visit two players. You learn if they are the same alignment.',
  ],
  [
    'mortician',
    'Mortician',
    'townsfolk',
    'Every night after the first, visit a dead player. Learn which roles have visited them in this game.',
  ],
  [
    'vigilante',
    'Vigilante',
    'townsfolk',
    'Once per game, during the day, you may declare a player you want to kill and they will die instantly.',
  ],
  [
    'hoflibrarian',
    'Librarian',
    'townsfolk',
    'At the start of the game, learn that one of two players is a particular Villager.',
  ],
  [
    'teacher',
    'Teacher',
    'townsfolk',
    'At the start of the game, learn that one of your neighbors is a particular role.',
  ],
  [
    'carpenter',
    'Carpenter',
    'townsfolk',
    'At the start of the game, learn how many seats apart the two closest Evil players sit.',
  ],
  [
    'mayor',
    'Mayor',
    'townsfolk',
    'At the start of the game, learn 3 Villager roles. 2 belong to Good players, and 1 is a Horror mask.',
  ],
  [
    'hunter',
    'Hunter',
    'townsfolk',
    'If you are killed at night, a Haunt will die the same night if any are alive.',
  ],
  [
    'apothecary',
    'Lamplighter',
    'townsfolk',
    'Every night, visit a player. Learn if they are feared tonight.',
  ],
  [
    'tracker',
    'Tracker',
    'townsfolk',
    'Every night after the first, visit a player. Learn the names of the players they visit tonight.',
  ],
  [
    'hofmedium',
    'Medium',
    'townsfolk',
    'Every night, visit a dead player. Until the end of tomorrow, they can use their ability as if they were alive.',
  ],
  [
    'bodydouble',
    'Body Double',
    'townsfolk',
    'Every night after the first, visit a player. Any Evil player who visits them tonight visits you instead.',
  ],
  [
    'pastor',
    'Pastor',
    'townsfolk',
    'While you are alive, Evil players can’t kill your living neighbors at night.',
  ],
  [
    'magistrate',
    'Magistrate',
    'townsfolk',
    'Once per game, during the day, you may declare a pardon for the player about to be executed. They are not executed today.',
  ],
  [
    'exorcist',
    'Exorcist',
    'townsfolk',
    'Once per game, at night, visit a player. If they are cursed, break the curse and learn which curse it was.',
  ],
  [
    'executioner',
    'Executioner',
    'traveler',
    'At the start of the game, the Storyteller picks your target, who is never the Horror. You win if your target is executed. If your target dies another way, the Storyteller gives you a new one.',
  ],
  [
    'jester',
    'Jester',
    'traveler',
    'You win if you are executed. The game ends at once, and you are the only winner.',
  ],
  [
    'guardian',
    'Guardian',
    'traveler',
    'At the start of the game, the Storyteller picks your ward, who is never the Horror. Whenever your ward would die, you die in their place. You win if your ward is alive at the end of the game.',
  ],
  [
    'juror',
    'Juror',
    'traveler',
    'You win if you vote yes on the execution of 2 other players.',
  ],
  [
    'banshee',
    'Banshee',
    'minion',
    'If you are executed, every Villager is feared that night.',
  ],
  [
    'basilisk',
    'Basilisk',
    'minion',
    'Every night, visit one player to fear them that night.',
  ],
  // The Nightstalker keeps the id 'sphinx' so saved tables still load.
  [
    'sphinx',
    'Nightstalker',
    'minion',
    'Every night, receive a glimpse of every player’s role for the game.',
  ],
  [
    'succubus',
    'Succubus',
    'minion',
    'Every night, visit a player. Tomorrow, their vote on each nomination is replaced by yours. If they are dead, a replaced yes spends their ghost vote.',
  ],
  [
    'hexer',
    'Voodoo Doctor',
    'minion',
    'Once per game, at night, visit a Villager who is not cursed and choose a curse. They carry it for the rest of the game.',
  ],
  [
    'monster',
    'Monster',
    'demon',
    'Every night after the first, visit one player to kill them that night. If they die, the Storyteller picks one of their living neighbors to be feared the following night.',
  ],
  [
    'wraith',
    'Wraith',
    'demon',
    'Every night after the first, visit one player to kill them that night. You may choose whether or not you are detected visiting this player.',
  ],
  [
    'ghoul',
    'Revenant',
    'demon',
    'Every night after the first, visit a player to kill them. If no one was executed today, visit a second player to kill them too.',
  ],
].map(([id, name, team, description]) => ({
  id,
  name,
  team: team as Team,
  description,
  ...(HOF_PLUS.includes(id) ? { plus: true } : {}),
}));
// Retired Horrors of Fearville roles: the Bodyguard, Psychic, Sheriff,
// Researcher and Drifter and the Fools. Never dealt or listed, but
// kept resolvable so tables saved mid-game with one still load and resolve.
export const HOF_RETIRED_ROLES: RoleDef[] = [
  [
    'bodyguard',
    'Bodyguard',
    'townsfolk',
    'After the Storyteller confirms that someone will die at night, learn their name and choose whether to die in their place.',
  ],
  [
    'psychic',
    'Psychic',
    'townsfolk',
    'Every night, the Storyteller chooses another player for you to visit. After the first night, that player’s role type will be different from the player you visited the previous night. You will not know their roles.',
  ],
  [
    'sheriff',
    'Sheriff',
    'townsfolk',
    'At the start of the game, learn that one of two players is a particular Haunt.',
  ],
  [
    'researcher',
    'Researcher',
    'traveler',
    'Once per game, even while dead, you may declare the role of 3 living players. You win if you are correct about all of them.',
  ],
  [
    'drifter',
    'Drifter',
    'traveler',
    'You win if you are alive at the end of the game.',
  ],
  [
    'drunk',
    'Drunk',
    'outsider',
    'You do not know you are the Drunk. Instead, you are shown a random Villager role that you believe yourself to be. That role’s ability will not work as intended, but you will not know that.',
  ],
  [
    'hag',
    'Hag',
    'outsider',
    'If you are killed, declare another player to die. If they are Good, they may die that night.',
  ],
  [
    'lostwanderer',
    'Lost Wanderer',
    'outsider',
    'Every night, visit a player. Anyone else who visits them may be redirected to one of their neighbors.',
  ],
].map(([id, name, team, description]) => ({
  id,
  name,
  team: team as Team,
  description,
}));
export const ALL_ROLES: RoleDef[] = [
  ...HMS_ROLES,
  ...HMS_RETIRED_ROLES,
  ...HOF_ROLES,
  ...HOF_RETIRED_ROLES,
];
// Horrors of Fearville curses: afflictions the Storyteller places on
// Villagers at setup. A cursed Villager keeps their role, team and win
// condition. Only the Storyteller ever sees a hidden curse; a known curse is
// told to the player who carries it.
export type Curse = 'drunk' | 'vengeful' | 'sinful' | 'fractured' | 'amnesiac';
export type CurseDef = {
  id: Curse;
  name: string;
  hidden: boolean;
  description: string;
};
export const CURSES: CurseDef[] = [
  {
    id: 'drunk',
    name: 'Drunk',
    hidden: true,
    description:
      'Your ability works as if you were feared for the whole game. It fails without telling you, and what you learn may be false.',
  },
  {
    id: 'vengeful',
    name: 'Vengeful',
    hidden: false,
    description:
      'When you die, you must declare a player. After a night death you declare the next morning; after a day death you declare at once. A Good target dies instantly. Otherwise, everyone sees only that no one died.',
  },
  {
    id: 'sinful',
    name: 'Sinful',
    hidden: true,
    description:
      'Abilities that check you see a Haunt or a Horror. The Storyteller decides which. Your team and win condition do not change.',
  },
  {
    id: 'fractured',
    name: 'Fractured',
    hidden: false,
    description:
      'At the start of the game, learn 2 roles. Each night, the Storyteller tells you which one you have. Only one of them is truly yours.',
  },
  {
    id: 'amnesiac',
    name: 'Amnesiac',
    hidden: false,
    description:
      'You never see your role’s name. Prompts tell you only how many players to choose and whether they are alive or dead, and results give only the answer.',
  },
];
export const curseDef = (id: string | undefined) =>
  CURSES.find((c) => c.id === id);
export const role = (id: string) => ALL_ROLES.find((r) => r.id === id);
/** Other names that saved recaps and messages hold for a role, and its id. */
const SAVED_NAMES: Record<string, string> = {
  'Grim Reaper': 'grimreaper',
  Polestar: 'polestar',
  Apothecary: 'apothecary',
  Gargoyle: 'sphinx',
  Hexer: 'hexer',
  Ghoul: 'ghoul',
};
/** The name a role goes by, from any name it was saved under. */
export const roleNameNow = (saved: string) =>
  role(SAVED_NAMES[saved] ?? '')?.name ?? saved;
