'use client';
// An Oracle's three questions before a night: proposed by the app, and theirs
// only once the Storyteller approves them. Each can be swapped for another,
// and every blank changed. A named player is always the Storyteller's to pick.
import { useState } from 'react';
import { Check } from 'lucide-react';
import { BubblePicker } from '@/components/bubble-picker';
import { postAction } from '@/hooks/use-live-save';
import { useTableActions } from '@/hooks/use-table-actions';
import {
  blanksOf,
  questionKey,
  questionsProblem,
  questionText,
  type OracleBlank,
  type OracleQuestion,
  type OracleSheet,
} from '@/lib/game/oracle';
import { CURSES, role, type Option } from '@/lib/game/types';
import { type TableContext } from './display.tsx';

const LABELS: Record<OracleBlank, string> = {
  role: 'Role',
  curse: 'Curse',
  count: 'How many',
  player: 'Player',
  other: 'Second player',
};

export function OracleQuestions({
  sheet,
  game,
  refresh,
  socket,
}: { sheet: OracleSheet } & Pick<TableContext, 'game' | 'refresh' | 'socket'>) {
  const actionFetch = useTableActions();
  const [draft, setDraft] = useState<OracleQuestion[] | null>(null);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const seat = (id: string) => game.players.find((p) => p.id === id);
  const nameOf = (id: string) => seat(id)?.name ?? '…';
  const questions = draft ?? sheet.questions;
  if (sheet.approved && !draft)
    return (
      <div className="oracle-questions">
        <ol className="oracle-approved">
          {questions.map((q) => (
            <li key={questionKey(q)}>{questionText(q, nameOf)}</li>
          ))}
        </ol>
        <button
          type="button"
          className="secondary"
          onClick={() => setDraft(sheet.questions)}
        >
          Change
        </button>
      </div>
    );
  const problem = questionsProblem(sheet, questions, nameOf);
  const change = (i: number, q: OracleQuestion) => {
    setError('');
    setDraft(questions.map((x, at) => (at === i ? q : x)));
  };
  const optionsFor = (q: OracleQuestion, blank: OracleBlank): Option[] =>
    blank === 'role'
      ? sheet.roles
          .filter((r) => (r.side === 'neutral') === (q.id === 'traveler'))
          .map((r) => ({ value: r.id, label: role(r.id)?.name ?? r.id }))
      : blank === 'curse'
        ? CURSES.map((k) => ({ value: k.id, label: k.name }))
        : blank === 'count'
          ? ['2', '3', '4'].map((n) => ({ value: n, label: n }))
          : sheet.players.map((id) => ({ value: id, label: nameOf(id) }));
  const kinds = sheet.kinds.map((k) => ({
    value: k.id,
    label: questionText({ id: k.id }, nameOf),
  }));
  async function approve() {
    setSaving(true);
    setError('');
    try {
      await postAction(
        actionFetch,
        {
          action: 'approveQuestions',
          player: sheet.player,
          questions,
          version: game.version,
        },
        'Could not approve the questions.',
      );
      setDraft(null);
    } catch (e) {
      setError(
        e instanceof Error ? e.message : 'Could not approve the questions.',
      );
    } finally {
      await refresh();
      setSaving(false);
    }
  }
  return (
    <div className="oracle-questions">
      {questions.map((q, i) => (
        <fieldset className="oracle-question" key={i} disabled={saving}>
          <legend className="sr-only">Question {i + 1}</legend>
          <p>{questionText(q, nameOf)}</p>
          <div>
            {blanksOf(q.id).map((blank) => (
              <BubblePicker
                key={blank}
                label={LABELS[blank]}
                options={optionsFor(q, blank)}
                value={q[blank] ?? ''}
                players={game.players}
                script={game.script}
                storyteller
                dropdown={blank === 'player' || blank === 'other'}
                onChange={(value) => change(i, { ...q, [blank]: value })}
              />
            ))}
            {kinds.length > 1 && (
              <BubblePicker
                label={`Another question instead of question ${i + 1}`}
                hideLabel
                placeholder="Ask something else"
                options={kinds.filter((k) => k.value !== q.id)}
                value=""
                kind="plain"
                dropdown
                onChange={(id) =>
                  change(i, sheet.kinds.find((k) => k.id === id) ?? q)
                }
              />
            )}
          </div>
        </fieldset>
      ))}
      {(problem || error) && (
        <p className="oracle-problem" role={error ? 'alert' : undefined}>
          {error || problem}
        </p>
      )}
      <button
        type="button"
        className="primary full"
        disabled={!!problem || saving || !socket.connected}
        onClick={() => void approve()}
      >
        <Check aria-hidden="true" />
        Approve the questions
      </button>
    </div>
  );
}

/** Each Oracle's questions in the day's last step, before the next night. */
export function NightQuestions({
  game,
  refresh,
  socket,
}: Pick<TableContext, 'game' | 'refresh' | 'socket'>) {
  return (game.oracleSheets ?? []).map((sheet) => {
    const name = game.players.find((p) => p.id === sheet.player)?.name;
    return (
      <section
        key={`${sheet.player}:${sheet.night}`}
        className="need-questions"
        aria-label={`Night ${sheet.night} questions for ${name}`}
      >
        <h3>
          Night {sheet.night} questions for {name}, the Oracle
        </h3>
        <OracleQuestions {...{ sheet, game, refresh, socket }} />
      </section>
    );
  });
}
