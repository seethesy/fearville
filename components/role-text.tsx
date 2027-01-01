'use client';
import { uiText } from '@/lib/ui-text/registry';
import { GlossaryText } from './glossary-text';
import { UiText } from './ui-text';

export function RoleName({ id, fallback }: { id: string; fallback?: string }) {
  return <UiText id={`role.${id}.name`} fallback={fallback} />;
}

/** A role's ability text, with its glossary terms linked. */
export function RoleAbility({
  id,
  fallback,
}: {
  id?: string;
  fallback?: string;
}) {
  return <GlossaryText text={uiText(`role.${id}.ability`, fallback)} />;
}

/** A role's name as a string (for titles, aria labels). */
export const roleLabel = (id: string, fallback = '') =>
  uiText(`role.${id}.name`, fallback);
