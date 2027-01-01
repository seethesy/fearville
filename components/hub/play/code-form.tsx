'use client';
import { ActionLabel } from '@/components/action-label';
import { UiText } from '@/components/ui-text';
import { labelText } from '@/lib/ui-text/registry';
import { Stones } from './stones';

/** Six places for a table's code, and the button that looks it up. */
export function CodeForm({
  code,
  onCode,
  onJoin,
  busy,
  pending,
  error,
}: {
  code: string;
  onCode: (code: string) => void;
  onJoin: () => void;
  busy: boolean;
  /** Busy with this code. */
  pending: boolean;
  /** Why the last way in stayed shut. */
  error: string;
}) {
  return (
    <section className="play-code" aria-labelledby="code-title">
      <h2 id="code-title">
        <UiText id="lobby.code" />
      </h2>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6 && !busy) onJoin();
        }}
      >
        <div className="code-stones">
          <Stones code={code} />
          <input
            aria-labelledby="code-title"
            aria-describedby="code-hint"
            value={code}
            onChange={(e) =>
              onCode(
                e.target.value
                  .replace(/[^a-z0-9]/gi, '')
                  .toUpperCase()
                  .slice(0, 6),
              )
            }
            // The figures stand on the stones, so there is no place inside
            // the code to type at.
            onSelect={({ currentTarget: field }) => {
              const end = field.value.length;
              if (
                field.selectionStart === field.selectionEnd &&
                field.selectionEnd !== end
              )
                field.setSelectionRange(end, end);
            }}
            inputMode="numeric"
            enterKeyHint="go"
            autoComplete="off"
            spellCheck={false}
            required
          />
          <span id="code-hint" className="sr-only">
            {labelText('lobby.codeHint')}
          </span>
        </div>
        <button
          className={pending ? 'primary full action-pending' : 'primary full'}
          disabled={busy || code.length !== 6}
        >
          <ActionLabel
            state={pending ? 'sending' : 'idle'}
            sending="One moment…"
          >
            <UiText id="home.join" />
          </ActionLabel>
        </button>
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}
      </form>
    </section>
  );
}
