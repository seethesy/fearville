// What the Comet tells the whole town at dawn. Pure, so the engine, the
// Storyteller's dawn page and everyone's phone say the same sentence.

export type Allegiance = 'good' | 'evil' | 'neutral';
/** The words the Storyteller picks from, and the ones the town reads. */
export const ALLEGIANCES = ['Good', 'Evil', 'Neutral'];

/** One result, as announced. It never says who the Comet is. */
export type CometNews = { player: string; name: string; alignment: Allegiance };

/** What the town is told at dawn beside who died. */
export type DawnNews = { comets?: CometNews[] };

/** "The Comet has identified Silas as ", and the word that ends it. */
export const cometParts = ({ name, alignment }: Omit<CometNews, 'player'>) => ({
  lead: `The Comet has identified ${name} as `,
  word: ALLEGIANCES.find((a) => a.toLowerCase() === alignment)!,
});

export const cometLine = (news: Omit<CometNews, 'player'>) => {
  const { lead, word } = cometParts(news);
  return `${lead}${word}.`;
};
