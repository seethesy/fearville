'use client';
import {
  formatText,
  textFormat,
  uiText,
  type TextKey,
} from '@/lib/ui-text/registry';
import { MarkdownText } from './markdown-text';

/**
 * The words of a registry key (`lib/ui-text/registry.ts`). Markdown keys
 * render as blocks unless `inline` (inside a <p> or heading).
 */
export function UiText({
  id,
  values,
  fallback,
  inline,
}: {
  id: TextKey;
  values?: Record<string, string | number>;
  fallback?: string;
  inline?: boolean;
}) {
  const text = formatText(uiText(id, fallback), values);
  return textFormat(id) === 'markdown' ? (
    <MarkdownText text={text} inline={inline} />
  ) : (
    text
  );
}
