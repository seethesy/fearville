/**
 * The name other players see: the display name from the profile, or the
 * username until one is saved. The name of the Google or Apple account is
 * often a real one nobody chose to share, so no answer to another player
 * reads `accounts.name`.
 *
 * SQL for a row of `accounts` named `account` with its `account_profiles` row,
 * left joined, named `profile`.
 */
export const shownName = (account = 'a', profile = 'p') =>
  `COALESCE(NULLIF(TRIM(${profile}.lobby_name),''),${account}.handle,'Player')`;

/** Joins the profile that `shownName` and the picture are read from. */
export const withProfile = (account = 'a', profile = 'p') =>
  `LEFT JOIN account_profiles ${profile} ON ${profile}.account=${account}.id`;
