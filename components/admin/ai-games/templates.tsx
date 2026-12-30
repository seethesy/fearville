'use client';
import { useEffect, useState } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { draftIssue, runOf, type Draft } from '@/lib/ai-games/draft';
import { reopened } from '@/lib/ai-games/reopen';
import type { Template } from '@/lib/ai-games/templates';
import { Choose } from './controls';
import { ask, reason, Refused } from './request';

type All = { id?: string; templates: Template[] };
/** What is asked before it is done, and the name it is done under. */
type Asked = 'save' | 'rename' | 'delete';
const TITLES = {
  save: () => 'Save as template',
  rename: (name: string) => `Rename ${name}`,
  delete: (name: string) => `Delete ${name}?`,
} as const;
const DO = { save: 'Save', rename: 'Rename', delete: 'Delete' } as const;

function AskTemplate({
  what,
  name,
  onClose,
  onDo,
}: {
  what: Asked;
  name: string;
  onClose: () => void;
  /** Answers with what went wrong, or ''. */
  onDo: (name: string) => Promise<string>;
}) {
  const [typed, setTyped] = useState(what === 'rename' ? name : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function done() {
    setBusy(true);
    setError('');
    const wrong = await onDo(typed);
    setError(wrong);
    setBusy(false);
  }
  return (
    <Dialog open onOpenChange={(open) => !open && onClose()}>
      <DialogContent className="action-dialog ai-dialog">
        <DialogHeader>
          <DialogTitle>{TITLES[what](name)}</DialogTitle>
        </DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            void done();
          }}
        >
          {what === 'delete' ? (
            <p>It is gone for every admin. The games it started stay.</p>
          ) : (
            <label className="field">
              Name
              <input
                value={typed}
                maxLength={60}
                autoComplete="off"
                onChange={(e) => setTyped(e.target.value)}
              />
            </label>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <div className="actions">
            <button type="button" className="secondary" onClick={onClose}>
              Cancel
            </button>
            <button
              type="submit"
              className={what === 'delete' ? 'danger' : 'primary'}
              disabled={busy || (what !== 'delete' && !typed.trim())}
            >
              {DO[what]}
            </button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Setups under a name: use one, or keep what the form has as one. */
export function Templates({
  draft,
  setDraft,
}: {
  draft: Draft;
  setDraft: (draft: Draft) => void;
}) {
  const [all, setAll] = useState<Template[] | null>(null);
  const [id, setId] = useState('');
  const [asked, setAsked] = useState<Asked | null>(null);
  const [said, setSaid] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    let here = true;
    void ask<All>('/templates')
      .then((t) => here && setAll(t.templates))
      .catch((e: unknown) => here && setError(reason(e)));
    return () => {
      here = false;
    };
  }, []);
  const chosen = all?.find((t) => t.id === id);

  /** Asks for a change. Answers with what went wrong, or ''. */
  async function change(
    action: Asked | 'update',
    words: string,
    name?: string,
  ): Promise<string> {
    setSaid('');
    setError('');
    try {
      const next = await ask<All>('/templates', {
        action,
        ...(action !== 'save' && { id, revision: chosen?.revision }),
        ...(name !== undefined && { name }),
        ...((action === 'save' || action === 'update') && {
          settings: runOf(draft),
        }),
      });
      setAll(next.templates);
      setId(action === 'delete' ? '' : (next.id ?? ''));
      setAsked(null);
      setSaid(words);
      return '';
    } catch (e) {
      // Everything about it is out of date: how it is now is looked up.
      if (e instanceof Refused && e.code === 'AI_TEMPLATE_CHANGED')
        void ask<All>('/templates').then(
          (t) => setAll(t.templates),
          () => {},
        );
      return reason(e);
    }
  }
  return (
    <section className="panel">
      <h3>Templates</h3>
      <div className="ai-row ai-templates">
        {!!all?.length && (
          <>
            <Choose
              label="Template"
              value={id}
              options={[
                ['', 'Choose a template'],
                ...all.map((t) => [t.id, t.name] as const),
              ]}
              onChange={(next) => {
                setId(next);
                setSaid('');
                setError('');
              }}
            />
            {chosen && (
              <>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => {
                    const { draft: opened, notes } = reopened(chosen.settings);
                    setDraft({ ...opened, notes });
                    setSaid(`The form is as in ${chosen.name}.`);
                    setError('');
                  }}
                >
                  Use
                </button>
                <button
                  type="button"
                  className="secondary"
                  disabled={!!draftIssue(draft)}
                  onClick={() =>
                    void change('update', `${chosen.name} is updated.`).then(
                      setError,
                    )
                  }
                >
                  Update
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => setAsked('rename')}
                >
                  Rename
                </button>
                <button
                  type="button"
                  className="danger"
                  onClick={() => setAsked('delete')}
                >
                  Delete
                </button>
              </>
            )}
          </>
        )}
        <button
          type="button"
          className="secondary"
          disabled={!!draftIssue(draft)}
          onClick={() => setAsked('save')}
        >
          Save as template
        </button>
      </div>
      <output className="hint">{said}</output>
      {error && (
        <p role="alert" className="error">
          {error}
        </p>
      )}
      {asked && (
        <AskTemplate
          what={asked}
          name={chosen?.name ?? ''}
          onClose={() => setAsked(null)}
          onDo={(name) =>
            asked === 'delete'
              ? change(asked, `${chosen?.name} is deleted.`)
              : change(
                  asked,
                  asked === 'save'
                    ? 'The template is saved.'
                    : 'It is renamed.',
                  name,
                )
          }
        />
      )}
    </section>
  );
}
