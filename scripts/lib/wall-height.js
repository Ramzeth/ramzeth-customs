// Walls with a height.
//
// Core v14 has none: a wall stands at every elevation, and stops what flies
// over it. The Wall Height module keeps a wall's vertical range in its flags,
// in scene distance units, and takes a wall without one as reaching from
// -Infinity to Infinity. Without that module nothing is written, and walls
// stay as core has them.

export const WALL_HEIGHT = "wall-height";

export function wallHeightActive() {
  return game.modules.get(WALL_HEIGHT)?.active ?? false;
}

// Flags for a wall reaching from bottom to top, to be spread among its own.
export function wallHeight(bottom, top) {
  return wallHeightActive() ? { [WALL_HEIGHT]: { bottom, top } } : {};
}
