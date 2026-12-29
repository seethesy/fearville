'use client';

import { useId, createContext, useContext } from 'react';
import { glossarySegments, glossaryTerm } from '@/lib/game/glossary';
import {
  Popover,
  PopoverTrigger,
  PopoverContent,
  PopoverTitle,
  PopoverDescription,
} from './ui/popover';
import { useLiveText } from './text-context';
import { parseInlineOnly } from '@/lib/ui-text/markdown';
import { glossaryId } from '@/lib/ui-text/registry';
import { inlineNodes } from './markdown-inline';

// A definition and its example are Markdown. Inside the popover they show
// their emphasis and links, and a term they mention stays plain words: a
// definition never opens another definition.
const formatted = (text: string) =>
  inlineNodes(parseInlineOnly(text, glossaryId));

// The declaration example names a role that only appears in Plus.
export const GlossaryExamples = createContext(true);

export function DefinitionTerm({
  text,
  termId,
}: {
  text: string;
  termId: string;
}) {
  const descriptionId = useId();
  const examples = useContext(GlossaryExamples);
  const term = glossaryTerm(termId);
  const live = useLiveText();
  if (!term) return text;
  return (
    <Popover>
      <PopoverTrigger
        type="button"
        className="glossary-trigger"
        aria-describedby={descriptionId}
      >
        {text}
      </PopoverTrigger>
      <PopoverContent className="glossary-bubble" sideOffset={8}>
        <PopoverTitle>
          {live(`glossary.${term.id}.term`, term.term)}
        </PopoverTitle>
        <PopoverDescription id={descriptionId}>
          {formatted(live(`glossary.${term.id}.definition`, term.definition))}
        </PopoverDescription>
        {examples && term.example && (
          <p className="glossary-example">
            Example:{' '}
            {formatted(live(`glossary.${term.id}.example`, term.example))}
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function GlossaryText({
  text = '',
  excludeId,
}: {
  text?: string;
  excludeId?: string;
}) {
  return (
    <>
      {glossarySegments(text, excludeId).map((part, i) =>
        typeof part === 'string' ? (
          part
        ) : (
          <DefinitionTerm
            key={`${part.id}:${i}`}
            text={part.text}
            termId={part.id}
          />
        ),
      )}
    </>
  );
}
