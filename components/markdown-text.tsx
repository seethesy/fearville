'use client';
import { type Inline, parseMarkdown } from '@/lib/ui-text/markdown';
import { glossaryId } from '@/lib/ui-text/registry';
import { DefinitionTerm } from './glossary-text';
import { inlineNodes } from './markdown-inline';

// Renders the safe markdown subset as React elements (no HTML). A glossary
// term opens its definition.
const inline = (nodes: Inline[]) =>
  inlineNodes(nodes, (n, i) => (
    <DefinitionTerm key={i} text={n.text} termId={n.id} />
  ));

/**
 * `inline` renders a single paragraph without a wrapping <p>, for places that
 * already sit inside a paragraph or heading.
 */
export function MarkdownText({
  text,
  inline: asInline,
}: {
  text: string;
  inline?: boolean;
}) {
  const blocks = parseMarkdown(text, glossaryId);
  if (asInline && blocks.length === 1 && blocks[0].t === 'p')
    return <>{inline(blocks[0].c)}</>;
  return (
    <>
      {blocks.map((b, i) =>
        b.t === 'p' ? (
          <p key={i}>{inline(b.c)}</p>
        ) : (
          <ul key={i}>
            {b.items.map((item, j) => (
              <li key={j}>{inline(item)}</li>
            ))}
          </ul>
        ),
      )}
    </>
  );
}
