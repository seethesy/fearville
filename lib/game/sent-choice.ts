// A night choice as its player sent it, shared by the choice form and the
// Tonight card that shows it once sent.

/** A choice as the player sent it: the server's copy, or this device's
 * while the view no longer carries it. */
export type SentChoice = {
  target?: string;
  target2?: string;
  target3?: string;
  pass?: boolean;
  text?: string;
  flag?: boolean;
  pick?: string;
  also?: string[];
  guesses?: { player: string; role: string }[];
  sends?: { visitor: string; to: string }[];
  /** An ability Wukong uses, beside the visit or in place of it. */
  use?: {
    role: string;
    target?: string;
    guesses?: { player: string; role: string }[];
    also?: string[];
  };
};

/** The players a sent choice names, in the order picked. */
export function chosenPlayers(choice: SentChoice): string[] {
  if (choice.pass) return [];
  const picked = [choice.target, choice.target2, choice.target3];
  for (const g of choice.guesses ?? []) picked.push(g.player);
  picked.push(...(choice.also ?? []));
  return [...new Set(picked.filter((id): id is string => !!id))];
}

/** One string per distinct choice, so sending the same choice again is
 * the same event and a changed choice is a new one. */
export function choiceSignature(choice: SentChoice) {
  return JSON.stringify([
    chosenPlayers(choice),
    !!choice.pass,
    choice.text ?? '',
    !!choice.flag,
    choice.pick ?? '',
    choice.guesses ?? [],
    ...(choice.sends?.length ? [choice.sends] : []),
    ...(choice.use ? [choice.use] : []),
  ]);
}
