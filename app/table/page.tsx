'use client';
import { useTableMusic } from '@/components/hub/soundtrack';
import { playsTableMusic } from '@/lib/sound/music';
import { useTableState } from './page/state';
import { tableDisplay } from './page/display';
import { TableScreen } from './page/screen';
import { TableEntry } from './page/entry';

export default function Table() {
  const state = useTableState();
  // With no seat or table here (the entry page) the music plays as on any
  // other page; until the view or that answer arrives nothing is decided.
  useTableMusic(
    state.authError || (state.game ? playsTableMusic(state.game) : undefined),
  );
  if (!state.game || state.authError) return <TableEntry {...state} />;
  return <TableScreen {...tableDisplay({ ...state, game: state.game })} />;
}
