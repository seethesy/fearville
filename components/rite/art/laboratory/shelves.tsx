'use client';
import { useRef, type CSSProperties } from 'react';
import type { Vial } from '@/lib/rite/types';
import { RITE_ART } from '@/lib/rite/art-assets';
import { pour, vialLocked, vialUnits, type Pour } from '@/lib/rite/lab';
import { vialName } from '@/lib/rite/vials';
import type { GlassOutline } from './glass';
import { SHELF_MARGIN, SHELF_OVERHANG } from './shelf';
import { usePour } from './use-pour';
import { useShelf, useShelfLayout } from './use-shelf';

/** A vial's outline: the picked vial, or one that can take the pour. */
function outline(vials: Vial[], vial: Vial, selected: string): GlassOutline {
  if (vial.id === selected) return 'picked';
  const takes = selected && pour(vials, { from: selected, to: vial.id });
  return takes ? 'marked' : 'plain';
}

/**
 * The laboratory's shelves: the vials drawn on one canvas over a painted
 * room, with a button over each vial that names it and takes the taps. The
 * field's height comes from CSS, and the whole board is sized to fit it.
 */
export function LaboratoryShelves({
  vials,
  selected,
  disabled,
  onSelect,
  takePour,
  watching = false,
  onRest,
}: {
  vials: Vial[];
  selected: string;
  disabled: boolean;
  onSelect: (vial: Vial) => void;
  /** Hands over the pour this device just made (`useVialTaps`), which sounds. */
  takePour: () => Pour | null;
  /** Also plays, without sound, the pours of others. */
  watching?: boolean;
  /** Called with the vials once every pour into them has played. */
  onRest?: (vials: Vial[]) => void;
}) {
  const field = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const layout = useShelfLayout(field, vials.length, vialUnits(vials[0] ?? {}));
  const shelf = useShelf(
    field,
    canvas,
    layout,
    vials.map((vial) => ({
      id: vial.id,
      layers: vial.layers,
      locked: vialLocked(vial),
      outline: outline(vials, vial, selected),
    })),
  );
  usePour({
    field,
    shelf,
    layout,
    vials,
    selected,
    takePour,
    watching,
    onRest,
  });
  const { glass, spots, target, scene } = layout;
  const box = {
    '--shelf-height': `${layout.field.height}px`,
    '--glass-left': `${-target.x - 3}px`,
    '--glass-top': `${-target.y - 1}px`,
    '--glass-width': `${glass.width + 6}px`,
    '--glass-height': `${glass.height + 3}px`,
  } as CSSProperties;
  return (
    <section className="lab-viewport" aria-label="Laboratory shelves">
      <div
        className="lab-shelves"
        ref={field}
        style={layout.measured ? box : undefined}
      >
        <div className="lab-room" aria-hidden="true">
          {layout.measured && (
            <div
              className="lab-room-art"
              style={{
                left: scene.left,
                top: scene.top,
                width: scene.width,
                height: scene.height,
                backgroundImage: `url(${RITE_ART.scenes[RITE_ART.lab[scene.name].scene]})`,
              }}
            />
          )}
        </div>
        <canvas
          ref={canvas}
          className="lab-canvas"
          aria-hidden="true"
          style={{
            top: -SHELF_OVERHANG,
            left: -SHELF_MARGIN,
            width: layout.field.width + 2 * SHELF_MARGIN,
            height: layout.field.height + SHELF_OVERHANG,
          }}
        />
        {vials.map((vial, index) => (
          <button
            className={'vial ' + (selected === vial.id ? 'selected' : '')}
            key={vial.id}
            disabled={disabled}
            aria-pressed={selected === vial.id}
            data-vial={vial.id}
            aria-label={vialName(vial, index + 1, selected === vial.id)}
            style={{
              left: spots[index].x + target.x,
              top: spots[index].y + target.y,
              width: target.width,
              height: target.height,
            }}
            onClick={() => onSelect(vial)}
          />
        ))}
      </div>
    </section>
  );
}
