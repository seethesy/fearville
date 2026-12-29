// The order role lists are shown in, as the app's build passes it in
// (vite.config.ts): import this before a test reads a list.
import { rankedRoles } from '../lib/game/hof/role-ranks.ts';

Object.assign(globalThis, { __FEARVILLE_ROLE_ORDER__: rankedRoles() });
