import { RITE_ART } from './art-assets.ts';
import { LAB_UNITS } from './lab.ts';

/**
 * How the laboratory draws a vial's saved shape. Four liquid layers only read
 * clearly in glass that is wide from bottom to top, so the narrow shapes are
 * drawn as the nearest wide one: the conical flask and bottle as the straight
 * jar, the test tube as the cylinder, the round flask as the wide jar. Saved
 * and generated vials keep their `shape`; only the drawing changes.
 */
export const DRAWN_VIAL_SHAPE = [0, 0, 6, 4, 4, 0, 6] as const;

/**
 * Where the liquid sits in each drawn shape, in the 60×106 vial box: a clip
 * just inside the painted glass, the bottom of the lowest layer and each
 * layer's height in a vial of four units. The wide jar's body is short and its shoulders curve in
 * under the rim, so its layers are thinner and stay below the rim.
 */
const LIQUID: Record<number, { clip: string; bottom: number; layer: number }> =
  {
    0: {
      clip: 'M13 13H47V85Q47 90 42 90H18Q13 90 13 85Z',
      bottom: 90,
      layer: 17,
    },
    4: {
      clip: 'M19 10H41V82Q41 87 36 87H24Q19 87 19 82Z',
      bottom: 87,
      layer: 17,
    },
    6: {
      clip: 'M14 42H46C49 43 51.5 50 51.5 60V73Q51.5 92.5 30 92.5Q8.5 92.5 8.5 73V60C8.5 50 11 43 14 42Z',
      bottom: 92,
      layer: 12.5,
    },
  };

/**
 * How to draw a vial of `shape` that holds `units`. A full vial fills to the
 * same level whatever it holds, so each layer is that level's equal share.
 */
export function vialDrawing(shape: number, units = LAB_UNITS) {
  const drawn = DRAWN_VIAL_SHAPE[shape] ?? 0;
  const { clip, bottom, layer } = LIQUID[drawn];
  const height = (layer * LAB_UNITS) / units;
  return {
    shape: drawn,
    /** The glass outline, for the selected vial's ring. */
    path: RITE_ART.vialPaths[drawn],
    /** The area the liquid fills. */
    clip,
    /** The glass's visible bottom, for standing the vial on its shelf. */
    baseline: RITE_ART.vialBottoms[drawn],
    /** The top edge and height of the layer at `index` (0 is the lowest). */
    layer: (index: number) => ({
      y: bottom - (index + 1) * height,
      height,
    }),
  };
}
