// The kind of every role's ability, for the mark it plays on the player's
// own night choice card (app/table/page/ability-card.tsx) and shows still on
// their character reveal. Eight kinds share eight marks
// (components/ability-mark.tsx), so a mark says what an ability does, never
// whose side it is on: a Good and an Evil ability of one kind play the same
// mark. This is not the Storyteller's strength grouping in
// lib/game/hof/strength.ts, and it is drafted from each role's ability text.
//
// `card` is the ability that opens a night choice card (choiceSpec in
// lib/game/hms/choices.ts and lib/game/hof/night.ts); `later` is a second
// card ability of another kind; `other` is the ability that opens no card,
// whose mark shows still on the character reveal of a role with no card.

import { MOTION } from '../motion.ts';

export const ABILITY_KINDS = [
  'learn',
  'protect',
  'harm',
  'curse-or-control',
  'start-knowledge',
  'declaration',
  'triggered',
  'passive',
] as const;
export type AbilityKind = (typeof ABILITY_KINDS)[number];

type RoleKinds = {
  card?: AbilityKind;
  later?: AbilityKind;
  other?: AbilityKind;
};

// prettier-ignore
export const ROLE_KINDS: Record<string, RoleKinds> = {
  // Horrors of Fearville (Plus roles marked +)
  doctor:        { card: 'protect' },                        // visit a player to save them
  detective:     { card: 'learn' },                          // visit two: is one a Horror?
  watchman:      { card: 'learn' },                          // learn who visits a player
  judge:         { card: 'learn' },                          // learn if two share an alignment
  mortician:     { card: 'learn' },                          // learn which roles visited a dead player
  vigilante:     { other: 'declaration' },                   // + declare a kill by day
  hoflibrarian:  { other: 'start-knowledge' },               // one of two players is a Villager
  teacher:       { other: 'start-knowledge' },               // a neighbor is a particular role
  carpenter:     { other: 'start-knowledge' },               // how far apart the closest Evil sit
  mayor:         { other: 'start-knowledge' },               // + three Villager roles, one a mask
  hunter:        { other: 'triggered' },                     // killed at night: a Haunt dies
  apothecary:    { card: 'learn' },                          // learn if feared
  tracker:       { card: 'learn' },                          // learn whom a player visits
  hofmedium:     { card: 'curse-or-control' },               // + a dead player may act as if alive
  bodydouble:    { card: 'protect' },                        // + Evil visits to them come to you
  pastor:        { other: 'passive' },                       // + neighbors can't be killed at night
  magistrate:    { other: 'declaration' },                   // + pardon by day
  exorcist:      { card: 'curse-or-control' },               // + break a curse, learn which
  executioner:   { other: 'start-knowledge' },               // told your target
  jester:        { other: 'triggered' },                     // executed: the game ends and they win
  guardian:      { other: 'triggered' },                     // + die in your ward's place
  juror:         { other: 'passive' },                       // + win by voting yes on two executions
  banshee:       { other: 'triggered' },                     // executed: every Villager is feared
  basilisk:      { card: 'curse-or-control' },               // fear a player
  sphinx:        { other: 'learn' },                         // a nightly glimpse of every role
  succubus:      { card: 'curse-or-control' },               // + take over a player's votes
  hexer:         { card: 'curse-or-control' },               // + curse a Villager
  monster:       { card: 'harm' },                           // kill a player
  wraith:        { card: 'harm' },                           // kill a player, maybe unseen
  ghoul:         { card: 'harm' },                           // + kill one, or two after no execution
  // Horrors of Fearville, retired (saved tables)
  bodyguard:     { other: 'triggered' },                     // may die in a victim's place
  psychic:       { other: 'learn' },                         // visit a player the Storyteller picks
  sheriff:       { other: 'start-knowledge' },               // one of two players is a Haunt
  researcher:    { other: 'declaration' },                   // declare three players' roles
  drifter:       { other: 'passive' },                       // win by staying alive
  drunk:         { other: 'passive' },                       // believes they hold another role
  hag:           { other: 'triggered' },                     // killed: declare another to die
  lostwanderer:  { card: 'curse-or-control' },               // redirect a player's visitors

  // Divine Celestials (Plus roles marked +)
  astrologist:   { other: 'learn' },                         // learn a Villager role in play
  astronaut:     { other: 'start-knowledge' },               // seats to the nearest Evil
  stargazer:     { card: 'start-knowledge', other: 'learn' },// visit one at the start, then learn their visitors
  prophet:       { card: 'learn' },                          // + name three roles, learn who has one
  insomniac:     { other: 'learn' },                         // learn who visited you
  medium:        { card: 'curse-or-control' },               // a dead Villager may act tonight
  gravedigger:   { card: 'learn' },                          // + adopt a dead Villager's ability
  priest:        { card: 'protect' },                        // + a dead Villager returns to life
  celestial:     { other: 'passive' },                       // + other Good players can't die by day
  starcrossed:   { other: 'passive' },                       // + can't die before their lover, then take on their ability
  quasar:        { card: 'learn' },                          // once per game, learn who every player visited
  oracle:        { card: 'learn' },                          // one of three yes or no questions a night
  halo:          { card: 'learn' },                          // learn how many neighbors are Evil
  comet:         { card: 'learn' },                          // everyone learns a player's alignment
  guardianangel: { other: 'triggered' },                     // your Villager returns once after dying
  eclipse:       { card: 'protect' },                        // save a player
  polestar:      { other: 'declaration' },                   // declare a player who can't be executed
  amaterasu:     { other: 'curse-or-control' },              // + secretly skip tonight
  redtulip:      { other: 'triggered' },                     // + killed by the Horror: break a curse
  aurora:        { other: 'triggered' },                     // + executed: how many Evil players voted for them
  loki:          { card: 'curse-or-control', other: 'learn' }, // see the dead's roles, then become one of them
  vayu:          { card: 'curse-or-control', other: 'learn' }, // see tonight's visitors, then send them elsewhere
  isis:          { other: 'passive' },                       // + the first three to die return, and die with her
  wukong:        { card: 'learn' },                          // + gain the ability of a player, and use one a night
  necromancer:   { card: 'protect' },                        // + a dead Haunt returns to life
  nightmare:     { card: 'learn', later: 'curse-or-control' },// + learn a role; later redirect a visit
  asterism:      { other: 'start-knowledge' },               // + three players, exactly one Evil
  nova:          { card: 'protect' },                        // + save both neighbors
  sunspot:       { card: 'curse-or-control' },               // fear a neighbor
  blackhole:     { card: 'curse-or-control' },               // a chosen Villager is Sinful
  phobos:        { card: 'curse-or-control' },               // everyone else who visits a player is feared
  dyingstar:     { other: 'declaration' },                   // + declare a supernova: both die
  illomen:       { card: 'curse-or-control' },               // curse a Villager
  redgiant:      { other: 'triggered' },                     // + executed: fear a player
  astrophage:    { other: 'curse-or-control' },              // secretly end the day
  grimreaper:    { card: 'harm' },                           // mark players to reap
  solareclipse:  { card: 'harm' },                           // fear, then kill by day
  werewolf:      { card: 'harm' },                           // + kill on full moons
  dreameater:    { card: 'harm' },                           // + guess a role; a right guess kills
  miasma:        { card: 'harm' },                           // infect a player with plague
  supernova:     { card: 'harm' },                           // + kill a player, once two
  // Divine Celestials, retired (saved tables)
  mystic:        { other: 'start-knowledge' },               // a neighbor's possible links
  diviner:       { other: 'learn' },                         // ask the Storyteller a question
  spirit:        { other: 'learn' },                         // learn the alignments of visitors
  fateweaver:    { other: 'triggered' },                     // redirect a neighbor's death
  atheist:       { other: 'passive' },                       // everyone is Good
  constellation: { other: 'start-knowledge' },               // link three players
  lostsoul:      { other: 'passive' },                       // acts as an unknown Villager
  zealot:        { other: 'triggered' },                     // dying grants the Storyteller an ability
  dazed:         { other: 'passive' },                       // drunk, believes they are a Villager
  moonshiner:    { other: 'passive' },                       // adds a drunk Fool
};

/**
 * The kind of the ability a night choice card belongs to. `later` picks a
 * role's second card ability (the Nightmare's redirect). Null for a role
 * with no card.
 */
export function cardKind(role: string, later = false): AbilityKind | null {
  const kinds = ROLE_KINDS[role];
  return (later ? kinds?.later : kinds?.card) ?? null;
}

/** The kind whose mark shows still on the character reveal of a role with
 * no night choice card; null for a role with a card. */
export function revealKind(role: string): AbilityKind | null {
  const kinds = ROLE_KINDS[role];
  return kinds && !kinds.card ? (kinds.other ?? null) : null;
}

/** How long each kind's mark plays on a sent card, in ms. */
export const MARK_LENGTH: Record<AbilityKind, number> = {
  learn: 1300,
  protect: 900,
  harm: 600,
  'curse-or-control': 900,
  'start-knowledge': 700,
  declaration: 700,
  triggered: 800,
  passive: 800,
};

/** A mark's length, never over MOTION.abilityMark; 0 for no mark. */
export const markLength = (kind: AbilityKind | null | undefined) =>
  kind ? Math.min(MARK_LENGTH[kind], MOTION.abilityMark) : 0;
