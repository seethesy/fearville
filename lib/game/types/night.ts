// Horrors of Fearville night orders. Steps that are not characters:
// minioninfo/demoninfo — evil introductions (7+ players)
// fear — Banshee and Monster fear carried from the day or previous night
//        takes effect (automatic, no Storyteller task)
// deaths — resolve queued night deaths
// fractured — the Storyteller tells each Fractured player which of their two
//             roles they have tonight, before they choose
// The Gargoyle's glimpse (role id 'sphinx') is an automatic popup during the
// night-choice window. The Medium (FEAR-41) acts before every role it could
// wake, so a woken player acts in their own slot. The Body Double is the
// redirect step: it resolves before every visit it can redirect, the
// Basilisk's included (FEAR-40). The Succubus (FEAR-42) visits every night,
// after the Lost Wanderer slot; the Ghoul kills with the Monster and Wraith.
// The Apothecary resolves after fear is applied and the Tracker after every
// other visit is known. The Hexer and then the Exorcist (FEAR-43) act
// before any information role, so a curse placed or lifted affects that
// night's information. Retired roles (Lost Wanderer, Sheriff, Psychic) keep
// their slots only for tables saved mid-game.
export const HOF_FIRST = [
  'fractured',
  'minioninfo',
  'demoninfo',
  'basilisk',
  'lostwanderer',
  'succubus',
  'hexer',
  'exorcist',
  'sheriff',
  'hoflibrarian',
  'teacher',
  'carpenter',
  'mayor',
  'psychic',
  'detective',
  'judge',
  'apothecary',
  'sphinx',
  'deaths',
];
export const HOF_OTHER = [
  'fear',
  'fractured',
  'hofmedium',
  'bodydouble',
  'basilisk',
  'lostwanderer',
  'hexer',
  'exorcist',
  'doctor',
  'monster',
  'wraith',
  'ghoul',
  'succubus',
  'detective',
  'judge',
  'psychic',
  'apothecary',
  'mortician',
  'sphinx',
  'watchman',
  'tracker',
  'deaths',
];
// Holy Moon and Stars night orders. Steps that are not characters:
// minioninfo/demoninfo — evil introductions (7+ players; none with an Atheist)
// plague — resolve last night's Miasma infection before anyone acts
// nightmare — an executed Nightmare binds to a player (once)
// guess — the Constellation's once-per-game guess (never on Night 1)
// deaths — resolve queued Horror and other night deaths after Spirit/Insomniac
export const HMS_FIRST = [
  'minioninfo',
  'demoninfo',
  'constellation',
  'stargazer',
  'astrologist',
  'mystic',
  'astronaut',
  'prophet',
  'diviner',
  'miasma',
  'grimreaper',
  'werewolf',
  'dreameater',
  'spirit',
  'insomniac',
  'deaths',
];
export const HMS_OTHER = [
  'plague',
  'nightmare',
  'medium',
  'gravedigger',
  'priest',
  'necromancer',
  'guess',
  'diviner',
  'miasma',
  'grimreaper',
  'werewolf',
  'dreameater',
  'spirit',
  'insomniac',
  'deaths',
];
