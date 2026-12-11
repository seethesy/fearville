// Death animations were removed (FEAR-45). The ids stay so that accounts,
// saved tables and older clients that still hold or send one load without
// errors, and so old admin grants keep a readable name. Nothing plays them.
export const DEATH_EFFECTS = [
  { id: 'spirit', name: 'Departing spirit' },
  { id: 'embers', name: 'Last ember' },
  { id: 'petals', name: 'Fallen petals' },
  { id: 'mist', name: 'Into the fog' },
  { id: 'none', name: 'Quiet farewell' },
] as const;

export type DeathEffectId = (typeof DEATH_EFFECTS)[number]['id'];
export function validDeathEffect(value: unknown): value is DeathEffectId {
  return DEATH_EFFECTS.some((item) => item.id === value);
}
