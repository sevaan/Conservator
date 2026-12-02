// What the renderer needs to know about a painting as a physical surface.
// Written by the asset pipeline next to the tile pyramid.

export interface Surface {
  schema: 1;
  support: 'canvas' | 'panel';
  /** Relief inferred from the photograph. See tools/lib/surface.ts. */
  relief: { file: string; width: number; height: number };
  /** Canvas weave density. 0 for a panel. */
  threadsPerCm: number;
  /** Recipe for the generated crack network. */
  craquelure: {
    seed: number;
    /** Island size in centimetres, across and along the grain. */
    cellCm: [number, number];
    /** 0 is none, 1 is heavily cracked. */
    amount: number;
  };
}
