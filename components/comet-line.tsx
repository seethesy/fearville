import { cometParts, type CometNews } from '@/lib/game/comet';

/** What a Comet found out, with the alignment in its own color. */
export function CometLine({ found }: { found: CometNews }) {
  const { lead, word } = cometParts(found);
  return (
    <p className="comet-line">
      {lead}
      <strong data-side={found.alignment}>{word}</strong>.
    </p>
  );
}
