import type { SealBoard } from '../boards/boards.ts';
import { isStep, type Cell } from '../boards/mask.ts';
import { isSealed, sealOf } from './rules.ts';
import { wardsFor, wardState, type Wards } from './ward.ts';

// The first stone identifies a group until it is erased or lifted. A stone
// can only belong to one group and traversal never changes its membership.
export type StoneGroup = { id: Cell; cells: Cell[]; formed: boolean };
export type SealPlay = { groups: StoneGroup[]; focus?: Cell };

const boards = new WeakMap<SealBoard, Wards>();
export function wardList(board: SealBoard) {
  let list = boards.get(board);
  if (!list) {
    list = wardsFor(sealOf(board));
    boards.set(board, list);
  }
  return list;
}

export function startSeal(board: SealBoard): SealPlay {
  wardList(board);
  return { groups: [] };
}
export const formedWards = (state: SealPlay) =>
  state.groups.filter((group) => group.formed).map((group) => group.cells);
export const focusedGroup = (state: SealPlay) =>
  state.groups.find((group) => group.id === state.focus);
export const groupAt = (state: SealPlay, cell: Cell) =>
  state.groups.find((group) => group.cells.includes(cell));
export const liftedWards = (before: SealPlay, after: SealPlay) =>
  before.groups
    .filter(
      (group) =>
        group.formed &&
        !after.groups.some((other) => other.formed && other.id === group.id),
    )
    .map((group) => group.id);
export const sealSolved = (board: SealBoard, state: SealPlay) =>
  isSealed(wardList(board).seal, formedWards(state));

export function barrierProgress(board: SealBoard, state: SealPlay) {
  const { seal } = wardList(board);
  const formed = formedWards(state);
  if (isSealed(seal, formed)) return 1;
  const total =
    board.sigils?.[0]?.cells.length ??
    (board.shapes?.from === 'set' ? board.shapes.list.length : undefined);
  // Equal size wards also have equal area shares.
  const share = total
    ? formed.length / total
    : formed.flat().length / seal.grid.cells.length;
  return Math.min(share, 0.99);
}

export function mayForm(board: SealBoard, state: SealPlay) {
  const group = focusedGroup(state);
  if (!group || group.formed) return false;
  const status = wardState(wardList(board), group.cells, formedWards(state));
  return status === 'ready' || status === 'formed';
}

function replace(state: SealPlay, group: StoneGroup) {
  return {
    groups: state.groups.map((old) => (old.id === group.id ? group : old)),
    focus: group.id,
  };
}

/**
 * wA selects an occupied stone or starts a separate draft. wA>B extends
 * through a shared edge, including from a branch away from the last edit.
 * wf, wl and we act only on the selected group. Crossing an owned stone
 * while dragging needs no step at all.
 */
export function moveSeal(
  board: SealBoard,
  state: SealPlay,
  step: string,
): SealPlay | null {
  const group = focusedGroup(state);
  if (step === 'wf')
    return group && mayForm(board, state)
      ? replace(state, { ...group, formed: true })
      : null;
  if (step === 'we' || step === 'wl') {
    if (!group || group.formed !== (step === 'wl')) return null;
    return { groups: state.groups.filter((old) => old !== group) };
  }
  if (!step.startsWith('w')) return null;
  const list = wardList(board);
  const { grid } = list.seal;
  const [from, to, rest] = step.slice(1).split('>');
  if (!grid.has(from) || rest !== undefined) return null;
  const owner = groupAt(state, from);
  if (to === undefined) {
    if (owner)
      return state.focus === owner.id ? null : { ...state, focus: owner.id };
    const cells = [from];
    const formed = wardState(list, cells, formedWards(state)) === 'formed';
    return {
      groups: [...state.groups, { id: from, cells, formed }],
      focus: from,
    };
  }
  if (
    !group ||
    group !== owner ||
    group.formed ||
    !grid.has(to) ||
    !isStep(grid, from, to) ||
    groupAt(state, to)
  )
    return null;
  const cells = [...group.cells, to];
  const status = wardState(list, cells, formedWards(state));
  if (status === 'invalid' || status === 'unsure') return null;
  return replace(state, { ...group, cells, formed: status === 'formed' });
}
