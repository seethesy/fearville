'use client';
// A role's or a curse's pips for the Storyteller, on pages that players open
// too. The ratings load only once it is rendered, so a player's page never
// fetches them. Render it only where `game.host` is true.
import { lazy, Suspense, type ComponentProps } from 'react';

const Loaded = lazy(() =>
  import('./strength-pips').then((pips) => ({ default: pips.RoleStrength })),
);

export const RoleStrength = (props: ComponentProps<typeof Loaded>) => (
  <Suspense fallback={null}>
    <Loaded {...props} />
  </Suspense>
);
