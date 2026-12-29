'use client';
import { roleTips } from '@/lib/game/role-tips';
import { catalogScript } from '@/lib/game/types/setup';
import { UiText } from './ui-text';
import { useId } from 'react';
import { SettingSwitch, useSetting } from './hub/setting-switch';

/** The saved tips setting, in Help and Settings. */
export function RoleTipsToggle() {
  return <SettingSwitch setting="showTips" label="Show role tips" />;
}

export function RoleTipsPanel({
  tips,
  script,
  roleId,
}: {
  tips: string[];
  /** With script and role, each tip is editable official text. */
  script?: string;
  roleId?: string;
}) {
  // The button switches the saved tips setting, the same one as the
  // "Show role tips" checkbox in Settings and Help. The tips sit inline in
  // the panel around them, so with the setting off only the button remains.
  const { on: enabled, ready, set, error } = useSetting('showTips');
  const id = useId();
  if (!tips.length) return null;
  return (
    <section className="role-tips" aria-label="Role tips">
      <div className="role-tips-header">
        <button
          type="button"
          className="secondary"
          aria-expanded={enabled}
          aria-controls={id}
          disabled={!ready}
          onClick={() => void set(!enabled)}
        >
          {enabled ? 'Hide tips' : 'Show tips'}
        </button>
      </div>
      <div id={id} hidden={!enabled}>
        <ul>
          {tips.map((tip, i) => (
            <li key={tip}>
              <UiText
                id={`tips.${script}.${roleId}.${i}`}
                fallback={tip}
                inline
              />
            </li>
          ))}
        </ul>
      </div>
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}

/** A role's or curse's tips where any player can open it, such as the Rules
 * page: they say nothing about who holds it. */
export function RoleTipsList({ id, script }: { id: string; script: string }) {
  const tips = roleTips(script, id);
  if (!tips.length) return null;
  return (
    <section>
      <h3>Tips</h3>
      <ul>
        {tips.map((tip, i) => (
          <li key={tip}>
            <UiText
              id={`tips.${catalogScript(script)}.${id}.${i}`}
              fallback={tip}
              inline
            />
          </li>
        ))}
      </ul>
    </section>
  );
}
