// The only changes the server may make to a game it runs. Each one is a
// named step that calls the same engine code a human Storyteller's command
// reaches, with no Storyteller login and no override. Anything that is not
// one of these steps cannot be applied.
import {
  automaticWinner,
  dawn,
  finishDay,
  requireThat,
  setPhase,
  tasks,
} from '../engine.ts';
import { hmsAction, hmsResolve, pendingDeath, resolveDeath } from '../hms.ts';
import { recapOfDeath } from '../rules/death.ts';
import { waitingClaims } from '../rules/shared.ts';
import { giveTarget } from '../rules/target.ts';
import { settleOnline } from '../online.ts';
import { uuid, type Command, type Game } from '../types.ts';

/** A value a step may pass to the engine. An override is never one. */
export type StepFields = Record<string, string | boolean>;
export type Step =
  | { kind: 'night-task'; task: string; fields: StepFields }
  | { kind: 'death'; death: string; fields: StepFields }
  | { kind: 'dawn' }
  | {
      kind: 'declaration';
      claim: string;
      role: string;
      player: string;
      target: string;
    }
  /** An Executioner whose target is gone gets another. */
  | { kind: 'target'; player: string; target: string }
  /** Its roles are the Fractured players' for the night it begins. */
  | { kind: 'day-end'; roles?: StepFields };
export type StepKind = Step['kind'];

/** The name a server step is recorded under in the game's own history. */
export const AUTOMATIC_ACTOR = 'Automatic Storyteller';

// The engine reads `override` to relax a soft rule. A step can never carry
// one, whatever built its fields.
function command(action: string, fields: StepFields = {}): Command {
  requireThat(
    !Object.hasOwn(fields, 'override'),
    'A server step cannot override a rule.',
  );
  return { ...fields, action };
}

/**
 * Applies one step to `g` and returns the engine's summary. It throws
 * exactly where the Storyteller's command would be refused, leaving the
 * caller to discard the copy.
 */
export function applyStep(g: Game, step: Step, now: number): string {
  const day = g.day,
    night = g.night;
  const involved: string[] = [];
  let summary: string;
  let kept: string | undefined;
  switch (step.kind) {
    case 'night-task': {
      requireThat(g.phase === 'night', 'It is not night.');
      const task = tasks(g).find((t) => !t.done);
      requireThat(
        task && task.key === step.task,
        'The active night task changed.',
      );
      if (task.player) involved.push(task.player);
      summary = hmsResolve(
        g,
        task,
        command('night', { ...step.fields, task: task.key }),
        now,
      );
      break;
    }
    case 'death': {
      const d = pendingDeath(g);
      requireThat(d && d.id === step.death, 'The pending death changed.');
      involved.push(d.player);
      const before = g.log.length;
      summary = resolveDeath(
        g,
        command('resolveDeath', { ...step.fields, death: d.id }),
        now,
      );
      kept = recapOfDeath(d, g.log.slice(before))?.join('\n');
      break;
    }
    case 'dawn': {
      summary = dawn(g, command('dawn'), now);
      // The win check runs after everything dawn owes and before any
      // daytime action. The engine names the winner; nothing else can.
      const winner = automaticWinner(g);
      if (winner) {
        g.winner = winner;
        setPhase(g, 'ended', now);
      }
      break;
    }
    case 'declaration': {
      // Never use the host's transcription path. Only the declaration that
      // has waited longest is authorized, with the engine's own outcome.
      const pending = waitingClaims(g)[0];
      requireThat(
        pending &&
          pending.id === step.claim &&
          pending.player === step.player &&
          pending.target === step.target,
        'The declaration changed.',
      );
      const result = hmsAction(
        g,
        { id: 'host', host: true },
        command('ruleClaim', { claim: pending.id }),
        now,
      );
      requireThat(result !== null, 'The declaration is unavailable.');
      involved.push(pending.player, pending.target);
      summary = result;
      break;
    }
    case 'target':
      involved.push(step.player, step.target);
      summary = giveTarget(
        g,
        command('newTarget', { player: step.player, target: step.target }),
        now,
      );
      break;
    case 'day-end':
      summary = finishDay(g, now, command('finishDay', step.roles));
      break;
    default:
      throw Error('Unknown server step.');
  }
  const text = kept ?? summary;
  // The recap has no line for a step only the private log tells of.
  if (text)
    (g.decisions ??= []).push({
      id: uuid(),
      at: now,
      actor: AUTOMATIC_ACTOR,
      text,
      playerIds: involved,
      day,
      night,
    });
  settleOnline(g, now);
  return summary;
}
