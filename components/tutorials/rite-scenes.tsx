// Night Rite guide pictures: small static scenes built from the live Night
// Rite art components, so a guide always shows the pieces, vials, places,
// altar and grimoire the puzzle shows. Nothing here is interactive; the
// caller labels each scene (DIAGRAM_ALT) and hides it from assistive tech.
import type { ReactNode } from 'react';
import type { Block, Vial } from '@/lib/rite/types';
import type { RiteDiagram } from '@/lib/tutorials/diagrams';
import { LOCATIONS } from '@/lib/rite/grid/vocabulary';
import { RITE_ART } from '@/lib/rite/art-assets';
import {
  AltarArt,
  PlaceArt,
  SymbolArt,
  VialArt,
  Wreckage,
} from '@/components/rite/art';
import { EscapeFrame, OmensTablet } from '@/components/rite/art/surfaces';
import { PaintedArt } from '@/components/rite/art/painted';

const n = (v: number) => Number(v.toFixed(2));

// An arrowhead pointing along (dx, dy) with its tip at (x, y).
function head(x: number, y: number, dx: number, dy: number, size: number) {
  const len = Math.hypot(dx, dy),
    ux = dx / len,
    uy = dy / len;
  const bx = x - ux * size,
    by = y - uy * size;
  return [
    [x, y],
    [bx - uy * size * 0.6, by + ux * size * 0.6],
    [bx + uy * size * 0.6, by - ux * size * 0.6],
  ]
    .map(([px, py]) => `${n(px)},${n(py)}`)
    .join(' ');
}

// --- Escape Fearville --------------------------------------------------------

// Wreckage on the board around the red carriage, which leaves through the
// gap in the fence in the third row.
const ESCAPE_BLOCKS: Block[] = [
  {
    id: 'carriage',
    kind: 'carriage',
    x: 0,
    y: 2,
    len: 2,
    horiz: true,
    key: true,
  },
  { id: 'wood', kind: 'wood', x: 0, y: 0, len: 2, horiz: false },
  { id: 'log', kind: 'tree', x: 3, y: 1, len: 3, horiz: false },
  { id: 'crates', kind: 'crates', x: 4, y: 0, len: 2, horiz: true },
  { id: 'car', kind: 'car', x: 5, y: 1, len: 2, horiz: false },
  { id: 'coach', kind: 'coach', x: 0, y: 3, len: 3, horiz: false },
  { id: 'rubble', kind: 'brick', x: 1, y: 4, len: 3, horiz: true },
];

// Guide marks over the board, in cell units: the way out, and the track of
// one upright and one sideways piece.
function Track({ d, ends }: { d: string; ends: [number, number, number][] }) {
  return (
    <g>
      <path d={d} />
      {ends.map(([x, y, angle], i) => (
        <polygon
          key={i}
          points={head(x, y, Math.cos(angle), Math.sin(angle), 0.28)}
        />
      ))}
    </g>
  );
}

function EscapeGoal() {
  return (
    <div className="rite-scene-board">
      <EscapeFrame>
        <div className="escape-board">
          {ESCAPE_BLOCKS.map((b) => (
            <span
              key={b.id}
              className="rite-scene-piece"
              style={{
                left: `${(b.x / 6) * 100}%`,
                top: `${(b.y / 6) * 100}%`,
                width: `${((b.horiz ? b.len : 1) / 6) * 100}%`,
                height: `${((b.horiz ? 1 : b.len) / 6) * 100}%`,
              }}
            >
              <Wreckage block={b} />
            </span>
          ))}
          <svg className="rite-scene-marks" viewBox="0 0 6 6">
            <g className="rite-scene-exit">
              <Track d="M2.1 2.5H6.2" ends={[[6.45, 2.5, 0]]} />
            </g>
            <Track
              d="M3.5 1.35V3.65"
              ends={[
                [3.5, 1.1, -Math.PI / 2],
                [3.5, 3.9, Math.PI / 2],
              ]}
            />
            <Track
              d="M1.35 4.5H3.65"
              ends={[
                [1.1, 4.5, Math.PI],
                [3.9, 4.5, 0],
              ]}
            />
          </svg>
        </div>
      </EscapeFrame>
    </div>
  );
}

// --- Turn order (Escape and Laboratory) --------------------------------------

// Seats sit on a ring at 12, 3, 6 and 9 o'clock; arrows run clockwise.
const RING = 38;
const point = (deg: number, r = RING) => {
  const a = (deg * Math.PI) / 180;
  return [50 + r * Math.cos(a), 50 + r * Math.sin(a)];
};
const SEATS = [-90, 0, 90, 180];
const ARCS = SEATS.map((seat) => {
  const from = seat + 24,
    to = seat + 66;
  const [x1, y1] = point(from),
    [x2, y2] = point(to);
  const t = (to * Math.PI) / 180;
  return {
    d: `M${n(x1)} ${n(y1)}A${RING} ${RING} 0 0 1 ${n(x2)} ${n(y2)}`,
    head: head(
      x2 - Math.sin(t) * 3,
      y2 + Math.cos(t) * 3,
      -Math.sin(t),
      Math.cos(t),
      5,
    ),
  };
});

function TurnRing({ children }: { children: ReactNode }) {
  const [passX, passY] = point(-45, RING + 13);
  return (
    <div className="rite-scene-ring">
      <svg className="rite-scene-ring-track" viewBox="0 0 100 100">
        <circle cx="50" cy="50" r={RING} />
        {ARCS.map((arc, i) => (
          <g key={i}>
            <path d={arc.d} />
            <polygon points={arc.head} />
          </g>
        ))}
      </svg>
      {SEATS.map((deg, i) => {
        const [x, y] = point(deg);
        return (
          <span
            key={deg}
            className={'rite-scene-seat' + (i === 0 ? ' is-you' : '')}
            style={{ left: `${n(x)}%`, top: `${n(y)}%` }}
          >
            {i === 0 ? 'You' : i + 1}
          </span>
        );
      })}
      <span
        className="rite-scene-pass"
        style={{ left: `${n(passX)}%`, top: `${n(passY)}%` }}
      >
        Pass
      </span>
      <span className="rite-scene-ring-centre">{children}</span>
    </div>
  );
}

// --- Alchemist's Laboratory --------------------------------------------------

const vial = (id: string, layers: number[]): Vial => ({ id, shape: 0, layers });

function LabPour() {
  return (
    <div className="rite-scene-pour">
      <div className="rite-scene-step">
        <div className="rite-scene-vials">
          <VialArt vial={vial('from', [2, 1, 1])} />
          <svg className="rite-scene-pour-arrow" viewBox="0 0 40 24">
            <path d="M4 20Q20 -4 34 14" />
            <polygon points={head(36, 18, 0.4, 1, 6)} />
          </svg>
          <VialArt vial={vial('to', [3, 1])} />
        </div>
        <small>Pour</small>
      </div>
      <span className="rite-scene-then">→</span>
      <div className="rite-scene-step">
        <div className="rite-scene-vials">
          <VialArt vial={vial('from', [2])} />
          <VialArt vial={vial('to', [3, 1, 1, 1])} />
        </div>
        <small>After</small>
      </div>
    </div>
  );
}

// --- The Sphinx's Riddles ----------------------------------------------------

function RiddleMap() {
  return (
    <div className="rite-scene-street">
      <div className="rite-scene-places">
        {LOCATIONS.map((name, place) => (
          <div className="rite-scene-place" key={name}>
            <PlaceArt place={place} />
            <strong>{name}</strong>
            <span className="rite-scene-spots">
              <i className="rite-scene-person" />
              <i className="rite-scene-activity" />
            </span>
          </div>
        ))}
      </div>
      <div className="rite-scene-road">
        <PaintedArt art={RITE_ART.surfaces['sphinx/street']} />
        <span>← West</span>
        <span>East →</span>
      </div>
    </div>
  );
}

// Example clues name places and activities only.
function RiddleCards() {
  return (
    <div className="rite-clues">
      <span className="rite-scene-title">Your clues</span>
      <div className="rite-clue">
        <b>1</b>
        <span>The reader spent the night next door to the Garden.</span>
      </div>
      <div className="rite-clue">
        <b>2</b>
        <span>Nobody at the Market was sleeping.</span>
      </div>
      <div className="rite-clue">
        <b>3</b>
        <span className="hidden-clue">
          🔒 Revealed on the Rite’s second night
        </span>
      </div>
      <div className="rite-clue">
        <b>4</b>
        <span className="hidden-clue">
          🔒 Revealed on the Rite’s third night
        </span>
      </div>
    </div>
  );
}

const TERMS: { label: string; marks: Record<number, string> }[] = [
  { label: 'A is next door to B', marks: { 1: 'A', 2: 'B' } },
  { label: 'A is directly west of B', marks: { 2: 'A', 3: 'B' } },
  { label: 'A is somewhere west of B', marks: { 0: 'A', 3: 'B' } },
  { label: 'At one end of the street', marks: { 0: '', 4: '' } },
];

function RiddleTerms() {
  return (
    <div className="rite-scene-terms">
      <div className="rite-scene-term">
        <span />
        <span className="rite-scene-compass">
          <span>West</span>
          <span>East</span>
        </span>
      </div>
      {TERMS.map(({ label, marks }) => (
        <div className="rite-scene-term" key={label}>
          <span>{label}</span>
          <span className="rite-scene-term-row">
            {LOCATIONS.map((name, place) => (
              <span
                key={name}
                className={
                  'rite-scene-term-place' + (place in marks ? ' is-marked' : '')
                }
              >
                <PlaceArt place={place} />
                {marks[place] ? <b>{marks[place]}</b> : null}
              </span>
            ))}
          </span>
        </div>
      ))}
    </div>
  );
}

// --- Ritual of Divination ----------------------------------------------------

// Three omen sets, each with one symbol from three look-alike pairs.
const OMENS = [
  [0, 3, 4],
  [2, 5, 7],
  [1, 6, 4],
];

function RitualRoles() {
  return (
    <div className="rite-scene-ritual">
      <div className="rite-scene-part">
        <OmensTablet omens={OMENS} />
        <small>Omens, read aloud</small>
      </div>
      <span className="rite-scene-then">→</span>
      <div className="rite-scene-part">
        <PaintedArt
          art={RITE_ART.surfaces['grimoire/closed-cover']}
          className="rite-scene-cover"
        />
        <small>Grimoire finds the setting</small>
      </div>
      <span className="rite-scene-then">→</span>
      <div className="rite-scene-part">
        <AltarArt control="candles" value={5} />
        <small>Altar, set and performed</small>
      </div>
    </div>
  );
}

function RitualBook() {
  return (
    <div className="rite-scene-book">
      <div className="grimoire-page rite-scene-page">
        <span className="rite-scene-omen">
          <SymbolArt symbol={0} />
          <SymbolArt symbol={3} />
          <SymbolArt symbol={4} />
        </span>
        <span className="rite-scene-down">↓</span>
        <AltarArt control="chalice" value={2} />
        <small>Chalice · Full</small>
      </div>
      <div className="rite-scene-lookalike">
        <span className="rite-scene-omen">
          <SymbolArt symbol={0} />
          <SymbolArt symbol={1} />
        </span>
        <small>Look-alikes never share a set</small>
      </div>
    </div>
  );
}

function EscapeTurns() {
  return (
    <TurnRing>
      <Wreckage block={ESCAPE_BLOCKS[0]} />
    </TurnRing>
  );
}

function LabTurns() {
  return (
    <TurnRing>
      <VialArt vial={vial('turns', [1, 1, 2])} />
    </TurnRing>
  );
}

const SCENES: Record<RiteDiagram, () => ReactNode> = {
  'escape-goal': EscapeGoal,
  'escape-turns': EscapeTurns,
  'lab-pour': LabPour,
  'lab-turns': LabTurns,
  'riddle-map': RiddleMap,
  'riddle-cards': RiddleCards,
  'riddle-terms': RiddleTerms,
  'ritual-roles': RitualRoles,
  'ritual-book': RitualBook,
};

export function RiteScene({ name }: { name: RiteDiagram }) {
  const Scene = SCENES[name];
  return (
    <div className={`rite-scene rite-scene-${name}`}>
      <Scene />
    </div>
  );
}
