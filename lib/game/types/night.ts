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
// Divine Celestials night orders. Steps that are not characters:
// minioninfo/demoninfo — evil introductions (7+ players)
// plague — resolve last night's Miasma infection before anyone acts
// nightmare — an executed Nightmare picks a player, or later redirects
// deaths — resolve queued Horror and other night deaths after the Insomniac
// FEAR-94 sets both orders. A Fractured player is told tonight's role before
// every other step (FEAR-88; hmsTasks adds that step).
export const HMS_FIRST = [
  'minioninfo',
  'demoninfo',
  'illomen',
  'sunspot',
  'blackhole',
  'stargazer',
  'astrologist',
  'astronaut',
  'prophet',
  'guardianangel',
  'asterism', // the Plus Constellation (FEAR-100)
  'quasar',
  'comet',
  'halo',
  'miasma',
  'grimreaper',
  'dreameater',
  'insomniac',
  'deaths',
];
export const HMS_OTHER = [
  'plague',
  'nightmare',
  'illomen',
  'sunspot',
  'blackhole',
  'eclipse',
  'nova', // FEAR-100
  'medium',
  'gravedigger',
  'priest',
  'necromancer',
  'quasar',
  'comet',
  'oracle',
  'halo',
  'astrologist', // to night 5
  'miasma',
  'grimreaper',
  'werewolf',
  'dreameater',
  'supernova', // FEAR-100
  'stargazer', // learns tonight's visitors to the watched player
  'insomniac',
  'deaths',
];
