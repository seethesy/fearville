// Horrors of Fearville night orders. Steps that are not characters:
// minioninfo/demoninfo — evil introductions (7+ players)
// fear — Banshee and Monster fear carried from the day or previous night
//        takes effect (automatic, no Storyteller task)
// deaths — resolve queued night deaths
// fractured — the Storyteller tells each Fractured player which of their two
//             roles they have tonight, before they choose
// The Nightstalker's glimpse (role id 'sphinx') is an automatic popup during the
// night-choice window. The Medium acts before every role it could
// wake, so a woken player acts in their own slot. The Body Double is the
// redirect step: it resolves before every visit it can redirect, the
// Basilisk's included. The Succubus visits every night,
// after the Lost Wanderer slot; the Revenant kills with the Monster and Wraith.
// The Lamplighter resolves after fear is applied and the Tracker after every
// other visit is known. The Voodoo Doctor and then the Exorcist act
// before any information role, so a curse placed or broken affects that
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
// Divine Celestials night orders (the Standard and Plus script).
// Steps that are not characters:
// minioninfo/demoninfo — evil introductions (7+ players)
// plague — last night's Miasma infection: fear the victim's Good neighbors
//   and queue their protectable death
// nightmare — an executed Nightmare's redirect, before anyone visits
// vayu — chosen after everybody else, and before any visit takes effect. For
//   one whose ability fails, the Storyteller's step of what their list shows
//   comes first (hmsTasks adds it)
// nightmarediscovery — an executed Nightmare looking for a player to haunt
// deaths — resolve queued Horror and other night deaths after the Insomniac
// Roles absent from the table are skipped. A Fractured player is told
// tonight's role before every other step (hmsTasks adds that step).
// Carried fear (the Red Giant, the Sunspot) is applied when the night
// begins; revivals, Gravedigger adoption, marks and the Comet resolve at
// dawn.
export const HMS_FIRST = [
  'minioninfo',
  'demoninfo',
  'vayu', // before any visit takes effect
  'phobos', // before anyone else visits
  'solareclipse', // feared before they learn anything
  'sunspot',
  'blackhole', // before anyone learns something
  'wukong', // before whatever their visit opens (hms/wukong.ts)
  'illomen',
  'stargazer',
  'astrologist',
  'astronaut',
  'guardianangel',
  'starcrossed',
  'asterism', // the Plus Constellation
  'prophet',
  'comet',
  'oracle',
  'halo',
  'miasma',
  'grimreaper',
  'insomniac',
  'quasar', // after every visit of the night
  'deaths',
];
export const HMS_OTHER = [
  'plague',
  'nightmare',
  'vayu', // before any visit takes effect
  'phobos',
  'solareclipse',
  'sunspot',
  'blackhole',
  'wukong',
  'illomen',
  'nightmarediscovery',
  'medium',
  'eclipse',
  'nova',
  'gravedigger',
  'priest',
  'necromancer',
  'loki',
  'prophet',
  'comet',
  'oracle',
  'halo',
  'astrologist',
  'starcrossed', // told of their role for the first time only now
  'miasma',
  'grimreaper',
  'werewolf',
  'dreameater',
  'supernova',
  'stargazer', // learns tonight's visitors to the watched player
  'insomniac',
  'quasar', // after every visit of the night
  'deaths',
];
/** The Prophet's three roles, on the Storyteller's form. */
export const NAMED = ['g1role', 'g2role', 'g3role'];
