import { Fragment, type ReactNode } from 'react';
import type { Inline } from '@/lib/ui-text/markdown';

type Term = Extract<Inline, { t: 'term' }>;

/**
 * The safe Markdown subset's inline nodes as React elements (no HTML).
 * `term` renders a glossary term; without it a term is its words.
 */
export function inlineNodes(
  nodes: Inline[],
  term?: (node: Term, key: number) => ReactNode,
): ReactNode[] {
  return nodes.map((n, i) => {
    switch (n.t) {
      case 'text':
        return <Fragment key={i}>{n.v}</Fragment>;
      case 'br':
        return <br key={i} />;
      case 'b':
        return <strong key={i}>{inlineNodes(n.c, term)}</strong>;
      case 'i':
        return <em key={i}>{inlineNodes(n.c, term)}</em>;
      case 'link':
        return n.href.startsWith('/') ? (
          <a key={i} href={n.href}>
            {inlineNodes(n.c, term)}
          </a>
        ) : (
          <a key={i} href={n.href} target="_blank" rel="noopener noreferrer">
            {inlineNodes(n.c, term)}
          </a>
        );
      case 'term':
        return term ? term(n, i) : <Fragment key={i}>{n.text}</Fragment>;
    }
  });
}
