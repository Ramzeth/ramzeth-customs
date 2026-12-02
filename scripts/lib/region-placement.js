// One wrapper around the region layer's placeRegion, shared by every spell
// that shapes its own template.
//
// libWrapper allows a package a single wrapper per target, so spells cannot
// each register their own. They register a handler here instead, keyed by
// the roll option that identifies the spell, and the wrapper hands each
// placement to the matching handler.
//
// placeRegion is the only seam available: it receives the data the placement
// preview is drawn from, so correcting the data here fixes the preview and
// the region that gets created at once. The PF2e method that assembles that
// data, #onClickInlineTemplate, is private and cannot be wrapped.

import { MOD } from "../const.js";

const handlers = new Map();

// handler:
//   shape(data)        data for one placement — required
//   accepts(data)      whether this placement is the handler's at all —
//                      default yes. A spell with an area of its own also has
//                      PF2e's template for it, carrying the same roll option,
//                      which is to be left alone.
//   limit(data)        how many placements one click allows — default 1
//   prepare(data)      async, once before placing, when there is anything to
//                      place: data for the run — a choice the player makes
//                      first, written into its flags, say — or null to call
//                      the run off. Default unchanged.
//   options(options)   placement options — default unchanged
//   done(placed, limit) called once the run ends
export function handlePlacement(rollOption, handler) {
  handlers.set(rollOption, handler);
}

function handlerFor(data) {
  const rollOptions = data?.flags?.pf2e?.origin?.rollOptions ?? [];
  for (const [option, handler] of handlers) {
    if (rollOptions.includes(option) && (handler.accepts?.(data) ?? true)) return handler;
  }
  return null;
}

// A template choosing one grid square, for spells that conjure something into
// a square of the player's choosing: a square the size of the cell, or of
// share of it across — the size of what is conjured — anchored at its corner
// and placed with squarePlacement's options, which keep its centre on the
// centre of a cell. Where the thing ends up is still worked out from that
// centre and snapped again on the GM's side (placedCell), so a template that
// lands off the grid cannot put it off the grid.
//
// It shows no measurements. PF2e's region layer takes over the placement of
// any template that does — its own snapping and aiming, put in place of the
// callbacks it is given — and squarePlacement's would never be called; a
// single square has nothing to measure anyway.
export function squareTemplate(data, { color, share = 1 } = {}) {
  const size = canvas.grid.size * share;
  const shaped = foundry.utils.deepClone(data);
  shaped.displayMeasurements = false;
  shaped.shapes = [{
    type: "rectangle",
    x: data.shapes[0].x ?? 0,
    y: data.shapes[0].y ?? 0,
    width: size,
    height: size,
    anchorX: 0,
    anchorY: 0,
    rotation: 0,
    hole: false
  }];
  if (color) shaped.color = color;
  return shaped;
}

// The centre of the grid square under a placed square template.
export function placedCell(region) {
  const scene = region.parent;
  const s = region.shapes[0];
  const centre = {
    x: s.x + s.width * (0.5 - (s.anchorX ?? 0)),
    y: s.y + s.height * (0.5 - (s.anchorY ?? 0))
  };
  return scene.grid.getSnappedPoint(centre, {
    mode: CONST.GRID_SNAPPING_MODES.CENTER,
    resolution: 1
  });
}

// Placement options for a square template. It cannot be turned, and the
// cursor holds it by its centre, which snaps to the centre of the cell under
// the cursor — or follows the cursor freely while Shift is held — so the
// square covers the cell pointed at. Left to itself, Foundry would hold it by
// its anchor, the corner. The callback taking over the move is the layer's
// own placement option.
export function squarePlacement(options) {
  return {
    ...options,
    allowRotation: false,
    onMove: ({ shape, position, snap }) => {
      const centre = snap
        ? canvas.grid.getSnappedPoint(position, { mode: CONST.GRID_SNAPPING_MODES.CENTER, resolution: 1 })
        : position;
      shape.updateSource({ x: centre.x - shape.width / 2, y: centre.y - shape.height / 2 });
      return false;
    }
  };
}

// A template for a straight line between two points of the player's
// choosing — a wall, say: a thin line shape, placed with linePlacement's
// options. Like the square, it shows no measurements, so that PF2e leaves
// those options alone.
export function lineTemplate(data, { color, width } = {}) {
  const shaped = foundry.utils.deepClone(data);
  shaped.displayMeasurements = false;
  shaped.shapes = [{
    type: "line",
    x: data.shapes[0].x ?? 0,
    y: data.shapes[0].y ?? 0,
    length: 1,
    width: width ?? canvas.grid.size * 0.2,
    rotation: 0,
    hole: false
  }];
  if (color) shaped.color = color;
  return shaped;
}

// Placement options for a line template drawn out between two points. The
// first click fixes its start, where the cursor is; the cursor then pulls
// the line out to its end, turning it to follow, no longer than maxLength
// pixels however far the cursor goes; the second click fixes the end. Both
// ends follow the cursor freely, off the grid. The callbacks taking over the
// move and the confirming click are the layer's own placement options.
export function linePlacement(options, { maxLength = Infinity } = {}) {
  let start = null;
  return {
    ...options,
    allowRotation: false,
    onMove: ({ shape, position }) => {
      if (!start) {
        shape.updateSource({ x: position.x, y: position.y, length: 1, rotation: 0 });
        return false;
      }
      const dx = position.x - start.x;
      const dy = position.y - start.y;
      const length = Math.max(Math.min(Math.hypot(dx, dy), maxLength), 1);
      const rotation = (Math.atan2(dy, dx) * 180) / Math.PI;
      shape.updateSource({ x: start.x, y: start.y, length, rotation });
      return false;
    },
    // The first click only fixes the start; the second places the line.
    preConfirm: ({ shape }) => {
      if (start) return true;
      start = { x: shape.x, y: shape.y };
      return false;
    }
  };
}

// One click on the link starts a run of placements rather than a single one:
// a wall is two dozen sections, a spell may conjure six blocks, and clicking
// back into the chat card between each of them is unusable at the table.
//
// The loop is ours rather than the layer's own multi-shape mode on purpose.
// placeRegion and placeRegions can both walk through several shapes, but they
// return null when the dismiss key is pressed, and it is not documented
// whether that discards what was already placed. Here every iteration is a
// finished call that has already created its region, so stopping early —
// right-click or Escape — cannot lose anything.
//
// Registered at "ready" because the target path resolves through
// canvas.regions, which does not exist before the canvas is up.
//
// Registered as MIXED, not WRAPPER: a run that has nothing to place — the
// limit already reached — or that the player calls off returns without
// calling placeRegion at all, and libWrapper unregisters a WRAPPER that does
// that, after which every template would be placed unshaped until reload.
export function registerRegionPlacement() {
  Hooks.once("ready", () => {
    libWrapper.register(MOD,
      "canvas.regions.constructor.prototype.placeRegion",
      async function (wrapped, data, options) {
        const handler = data?.shapes?.[0] ? handlerFor(data) : null;
        if (!handler) return wrapped(data, options);

        const limit = handler.limit?.(data) ?? 1;
        if (limit > 0 && handler.prepare) {
          data = await handler.prepare(data);
          if (!data) {
            handler.done?.(0, limit);
            return null;
          }
        }
        const placementOptions = handler.options?.(options) ?? options;
        let last = null;
        let placed = 0;

        while (placed < limit) {
          const region = await wrapped(handler.shape(data), placementOptions);
          if (!region) break;
          last = region;
          placed++;
        }

        handler.done?.(placed, limit);
        return last;
      }, "MIXED");
  });
}
