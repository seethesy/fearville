import {
  blanksOf,
  questionKey,
  type OracleQuestion,
  type OracleSheet,
} from '../game/oracle.ts';
import { oracles, oracleSheet } from '../game/hms/oracle.ts';
import { isHms } from '../game/rules/shared.ts';
import type { Command, Game } from '../game/types.ts';

/** Approves each Oracle's questions as the app proposes them, as a
 * Storyteller would: every player a question names is filled in with the first
 * that makes it one the Oracle hasn't been shown. */
export const approvals = (sheets: readonly OracleSheet[] = []): Command[] =>
  sheets
    .filter((s) => !s.approved)
    .map((s) => {
      const shown = [...s.asked];
      const questions = s.questions.map((q) => {
        const named = blanksOf(q.id).filter(
          (b) => b === 'player' || b === 'other',
        );
        const filled = named.reduce<OracleQuestion[]>(
          (all, b) =>
            all.flatMap((x) =>
              s.players
                .filter((id) => id !== x.player)
                .map((id) => ({ ...x, [b]: id })),
            ),
          [q],
        );
        const chosen =
          filled.find((x) => !shown.includes(questionKey(x))) ?? filled[0];
        shown.push(questionKey(chosen));
        return chosen;
      });
      return { action: 'approveQuestions', player: s.player, questions };
    });

/** The same for a game in memory, before the night that is about to begin. */
export const oracleApprovals = (g: Game): Command[] =>
  isHms(g) ? approvals(oracles(g).map((p) => oracleSheet(g, p))) : [];
