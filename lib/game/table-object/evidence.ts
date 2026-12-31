import { logTableFault } from '../../http/response.ts';
import { mayInfluence } from '../signals/gate.ts';
import {
  GRAPH_SETTINGS,
  project,
  TRIAL_SETTINGS,
  type Projection,
} from '../signals/graph.ts';
import { listeningScope } from '../signals/hearing.ts';
import type { TableContext } from './context.ts';

/**
 * What was said to everyone, as this night's clue choices may use it, or
 * null: not released, the switch off or unread, an agreement that does not
 * cover it, or by day. Then, and whenever working it out fails, the
 * mechanics decide alone. It is worked out for each turn from what is still
 * agreed to, and kept nowhere.
 */
export function evidenceNow(
  this: Pick<TableContext, 'game' | 'meta' | 'signals' | 'influence'>,
  open?: boolean,
): Projection | null {
  if (this.influence === 'closed' || !open) return null;
  const { game: g } = this;
  const d = this.meta?.director;
  try {
    const scope = listeningScope(g, d);
    return g && d && scope && mayInfluence(g, d)
      ? project(
          g,
          this.signals.of(scope),
          this.influence === 'trial' ? TRIAL_SETTINGS : GRAPH_SETTINGS,
        )
      : null;
  } catch (error) {
    logTableFault(error, 'GameTable.evidence', g?.code);
    return null;
  }
}
