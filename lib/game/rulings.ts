/**
 * The exact rules of one role, for the Advanced Rules page. They describe what
 * the game does, in the words of the role descriptions: "you" is the player
 * with the role. A line that names a role shows only where that role can be
 * dealt (lib/game/advanced-rules.ts).
 */
export type RoleRulings = {
  /** When it acts. */
  when: string;
  /** Whom it may choose, and whether choosing them is a visit. */
  choice?: string;
  /** Exactly what it does, or what its player learns. */
  does: string;
  /** The unusual cases, one line each. */
  rulings: string[];
};
