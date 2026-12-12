export type Team = 'townsfolk' | 'outsider' | 'traveler' | 'minion' | 'demon';
export type RoleDef = {
  id: string;
  name: string;
  team: Team;
  description: string;
  // Only in the Plus version of its script (Horrors FEAR-35, Divine
  // Celestials FEAR-96).
  plus?: boolean;
  // Never dealt at smaller tables (Divine Celestials, FEAR-91, FEAR-96).
  minPlayers?: number;
};
// Divine Celestials Plus-only roles (FEAR-96); Standard deals the rest.
const DC_PLUS = [
  'prophet',
  'gravedigger',
  'celestial',
  'priest',
  'necromancer',
  'nightmare',
  'werewolf',
  'dreameater',
];
// Never dealt, offered as a mask or Fractured role at smaller tables
// (the Comet, FEAR-91; the rest, FEAR-96).
const DC_MIN: Record<string, number> = {
  comet: 8,
  prophet: 8,
  werewolf: 8,
  dreameater: 8,
  gravedigger: 10,
  celestial: 10,
  necromancer: 11,
};
// Divine Celestials characters (the Standard script id stays 'holyMoonStars'
// so saved tables load; Plus is 'celestialsPlus'). Wording follows the
// Fearville script sheet.
export const HMS_ROLES: RoleDef[] = [
  [
    'astrologist',
    'Astrologist',
    'townsfolk',
    'Each of the first 5 nights, the Storyteller shows you a different Villager role that is in play, other than your own.',
  ],
  [
    'astronaut',
    'Astronaut',
    'townsfolk',
    'At the start of the game, learn how many seats away the nearest Evil player sits.',
  ],
  [
    'stargazer',
    'Stargazer',
    'townsfolk',
    'At the start of the game, visit a player. Each night after, learn the names of the players who visit them.',
  ],
  [
    'prophet',
    'Prophet',
    'townsfolk',
    'At the start of the game, learn which Haunts and Horror are in play. If the Storyteller judges that you revealed them, you and a neighbor of their choice die that night.',
  ],
  [
    'insomniac',
    'Insomniac',
    'townsfolk',
    'Each night, learn which players visited you and how many of your neighbors visited another player.',
  ],
  [
    'medium',
    'Medium',
    'townsfolk',
    'Every night after the first, visit a dead player. Tonight they may use their night ability, and you share a private chat with them until dawn.',
  ],
  [
    'gravedigger',
    'Gravedigger',
    'townsfolk',
    'Once per game, at night, visit a dead player. At dawn you may take their role and alignment.',
  ],
  [
    'priest',
    'Priest',
    'townsfolk',
    'Once per game, at night, visit a dead player. At dawn they return: a Villager as themselves, and a Haunt as a Villager not in play, picked by the Storyteller. If you die at night before using this, you return at the next dawn as a Villager not in play.',
  ],
  [
    'celestial',
    'Celestial',
    'townsfolk',
    'While you are alive, the first time another Good player would die during the day, they survive instead. If you are executed, the Storyteller makes one Villager Drunk, and every other player is feared that night. Evil knows whether a Celestial is in the game.',
  ],
  // FEAR-91
  [
    'quasar',
    'Quasar',
    'townsfolk',
    'Twice per game, at night, visit a player. Learn whether they are a Villager.',
  ],
  [
    'oracle',
    'Oracle',
    'townsfolk',
    'Every night after the first, visit a dead player. Learn their alignment.',
  ],
  [
    'halo',
    'Halo',
    'townsfolk',
    'Every night, visit a player. Learn how many of their living neighbors are Evil.',
  ],
  [
    'comet',
    'Comet',
    'townsfolk',
    'Once per game, at night, visit a player. At dawn, everyone learns whether that player is Evil.',
  ],
  // FEAR-92
  [
    'guardianangel',
    'Guardian Angel',
    'townsfolk',
    'At the start of the game, the Storyteller picks a Villager and tells you their role. The first time they die while you are alive, they return the next day.',
  ],
  [
    'eclipse',
    'Eclipse',
    'townsfolk',
    'Every night after the first, visit another player. If they would die tonight, they survive.',
  ],
  [
    'polestar',
    'Polestar',
    'townsfolk',
    'Once per game, during the day, declare a player. They can’t be executed today.',
  ],
  [
    'necromancer',
    'Necromancer',
    'minion',
    'Once per game, at night, visit a dead player. At dawn they return as Evil: a Haunt as themselves, and anyone else as a Haunt not in play, picked by the Storyteller.',
  ],
  [
    'nightmare',
    'Nightmare',
    'minion',
    'If you are executed, visit a player the next night. If they have a night ability that picks players, you learn their role and your Horror learns who they are. Once, on a later night, you may send their visit to a player you choose. They aren’t told.',
  ],
  // FEAR-93
  [
    'sunspot',
    'Sunspot',
    'minion',
    'Every night, visit one of your living neighbors. They are feared tonight and tomorrow.',
  ],
  [
    'blackhole',
    'Black Hole',
    'minion',
    'Every night, visit a player. Every Good player who visits them tonight is feared.',
  ],
  [
    'illomen',
    'Ill Omen',
    'minion',
    'Once per game, at night, visit a Villager and choose a curse. They carry it for the rest of the game.',
  ],
  [
    'astrophage',
    'Astrophage',
    'minion',
    'Once per game, during the day, you may secretly end the day. Nominations stop at once. You can’t do this with 4 or fewer living players.',
  ],
  [
    'grimreaper',
    'Grim Reaper',
    'demon',
    'Each night, visit a player to mark them. Marks take effect at dawn. During the day you may secretly reap: every marked player dies and all marks clear. You can hold at most 3 marks.',
  ],
  [
    'werewolf',
    'Werewolf',
    'demon',
    'Every full moon night, visit up to 3 players to kill them. Full moons fall on nights 3, 6, 9 and so on.',
  ],
  [
    'dreameater',
    'Dreameater',
    'demon',
    'Each night, guess any number of players’ roles. Each player whose role you guess correctly dies. If you reach 3 wrong guesses in total, you die and Evil loses, and that night’s correct guesses don’t count.',
  ],
  [
    'miasma',
    'Miasma',
    'demon',
    'Each night, visit a player to infect them with plague. The next night, they die and their Good neighbors are feared that night.',
  ],
].map(([id, name, team, description]) => ({
  id,
  name,
  team: team as Team,
  description,
  ...(DC_PLUS.includes(id) ? { plus: true } : {}),
  ...(DC_MIN[id] ? { minPlayers: DC_MIN[id] } : {}),
}));
// Retired Divine Celestials roles: the Atheist, Spirit, Mystic, Diviner and
// Fateweaver (FEAR-87), and the Fools and the Moonshiner, replaced by curses
// (FEAR-88). Never dealt, offered or listed, but kept so tables saved with
// one still load and show the role. None has a night slot.
export const HMS_RETIRED_ROLES: RoleDef[] = [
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
}));
// Horrors of Fearville characters. Wording follows the script sheet; the
// Vigilante acts once per game by day. FEAR-33 replaced the Fools with curses.
// Horrors of Fearville Plus-only roles (FEAR-35); every other Horrors role
// is in both Standard and Plus.
// The Medium's id is 'hofmedium' because Divine Celestials already has a
// 'medium' (role ids are unique across ALL_ROLES), like 'hoflibrarian'.
export const HOF_PLUS = [
  'vigilante',
  'guardian',
  'mayor',
  'hofmedium',
  'bodydouble',
  'pastor',
  // FEAR-42
  'succubus',
  'magistrate',
  'juror',
  'ghoul',
  // FEAR-43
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
    'Apothecary',
    'townsfolk',
    'Every night, visit a player. Learn if they are feared or Drunk tonight.',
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
    'Once per game, during the day, you may pardon the player about to be executed. They are not executed today.',
  ],
  [
    'exorcist',
    'Exorcist',
    'townsfolk',
    'Once per game, at night, visit a player. If they are cursed, the curse is lifted and you learn which curse it was.',
  ],
  [
    'executioner',
    'Executioner',
    'traveler',
    'At the start of the game, the Storyteller picks your execution target. You win if this player is executed. This player will never be the Horror.',
  ],
  [
    'drifter',
    'Drifter',
    'traveler',
    'You win if you are alive at the end of the game.',
  ],
  [
    'guardian',
    'Guardian',
    'traveler',
    'At the start of the game, the Storyteller picks your ward. This player will never be the Horror. Any time this player is meant to die, you will die in their place. Your win condition is for your ward to live to the end of the game.',
  ],
  [
    'juror',
    'Juror',
    'traveler',
    'Your win condition is to successfully vote yes on the execution of 2 other players.',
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
  // The Gargoyle keeps the id 'sphinx' so saved tables still load.
  [
    'sphinx',
    'Gargoyle',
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
    'Hexer',
    'minion',
    'Once per game, at night, visit a Villager and choose a curse. They carry it for the rest of the game.',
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
    'Ghoul',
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
// Retired Horrors of Fearville roles: the Bodyguard, Psychic, Sheriff and
// Researcher (FEAR-38) and the Fools (FEAR-33). Never dealt or listed, but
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
// Horrors of Fearville curses (FEAR-33): afflictions the Storyteller places on
// Villagers at setup. A cursed Villager keeps their role, team and win
// condition. Only the Storyteller ever sees a hidden curse; a shown curse is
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
      'When you die, you must declare a player. After a night death you declare the next morning; after an execution you declare at once. A Good target dies instantly. An Evil or Neutral target survives, and everyone sees it.',
  },
  {
    id: 'sinful',
    name: 'Sinful',
    hidden: true,
    description:
      'You register as Evil to every alignment check and as a Horror to the Detective. Your team and win condition do not change.',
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
