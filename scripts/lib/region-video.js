// A looping video lying on the ground of a circular region: a spell's
// picture of itself where it stands.
//
// Each client draws it itself for every region a registered test accepts, on
// the scene it is viewing, as lib/region-shader.js draws its shader: it
// appears with its region, fading in, follows the region as it changes —
// easing over to a grown circle — and fades out when the region is deleted;
// on loading a scene, a region already there shows its video at once.
// Nothing is saved: the region is the whole of it.
//
// The video is a sprite of Foundry's own primary canvas group, where the
// map, tiles and tokens are drawn: laid above the tiles and below the tokens,
// for something on the ground, or above the tokens, for a cloud they stand
// in. Either way the tokens' borders, bars and names, drawn in the interface
// group above, are left alone — Sequencer's effects below the tokens erase
// what lies over them in that group. A region shader drawn over the primary
// group is drawn over the video too.

import { MOD } from "../const.js";

const FADE_MS = 1200;
const EASE_MS = 1500;

// Where the video lies among the primary group's layers: on the ground, above
// tiles (500) and drawings (600) and below tokens (700); or over the tokens,
// below the weather (1000).
const SORT_LAYERS = { below: 650, above: 900 };

// Kinds of region with a video, and videos on the scene being viewed, by
// region id.
const kinds = [];
const shown = new Map();

let hooked = false;

// test(region): whether a region has the video. src: the video file. share:
// how much of the video's frame the region's circle spans across — the video
// is drawn that much larger, so a picture with margins or flares round it
// meets the region's edge where it should. opacity: how strongly it shows.
// layer: "below" the tokens, on the ground, or "above" them.
export function registerRegionVideo({ test, src, share = 1, opacity = 1, layer = "below" }) {
  kinds.push({ test, src, share, opacity, sortLayer: SORT_LAYERS[layer] ?? SORT_LAYERS.below });
  if (hooked) return;
  hooked = true;
  Hooks.on("canvasReady", rebuild);
  Hooks.on("canvasTearDown", clear);
  Hooks.on("createRegion", (region) => { if (region.parent === canvas.scene) add(region); });
  Hooks.on("updateRegion", changed);
  Hooks.on("deleteRegion", (region) => { const s = shown.get(region.id); if (s) s.endedAt ??= performance.now(); });
}

function circleOf(region) {
  const shape = region.shapes?.[0];
  return shape?.radius ? { x: shape.x, y: shape.y, radius: shape.radius } : null;
}

function rebuild() {
  clear();
  for (const region of canvas.scene?.regions ?? []) add(region, { quick: true });
}

function add(region, { quick = false } = {}) {
  const kind = kinds.find((k) => k.test(region));
  const circle = kind && circleOf(region);
  if (!circle || shown.has(region.id)) return;
  const s = {
    kind, circle, from: null, changedAt: -Infinity,
    bornAt: quick ? -Infinity : performance.now(), endedAt: null,
    mesh: null, video: null
  };
  shown.set(region.id, s);
  if (shown.size === 1) canvas.app.ticker.add(frame);
  dress(region.id, s).catch((err) => console.error(`${MOD} | region video`, err));
}

// The sprite, once the video has loaded: a copy of the video of its own, so
// that each plays by itself and can be stopped alone.
async function dress(id, s) {
  const texture = await foundry.canvas.loadTexture(s.kind.src);
  const source = texture ? game.video.getVideoSource(texture) : null;
  const own = source ? await game.video.cloneTexture(source) : texture;
  if (!own) return;
  if (shown.get(id) !== s) {
    if (source) own.destroy(true);
    return;
  }
  const mesh = new foundry.canvas.primary.PrimarySpriteMesh({ texture: own, name: `${MOD}.regionVideo.${id}` });
  mesh.anchor.set(0.5, 0.5);
  mesh.elevation = 0;
  mesh.sortLayer = s.kind.sortLayer;
  mesh.alpha = 0;
  canvas.primary.addChild(mesh);
  s.mesh = mesh;
  s.video = source ? game.video.getVideoSource(own) : null;
  if (s.video) game.video.play(s.video, { loop: true, volume: 0 });
}

// The region has changed: the video eases from where it is now to the new
// circle.
function changed(region) {
  const s = shown.get(region.id);
  if (!s) return;
  const now = performance.now();
  s.from = current(s, now);
  s.circle = circleOf(region) ?? s.circle;
  s.changedAt = now;
}

function current(s, now) {
  if (!s.from) return s.circle;
  const linear = Math.min((now - s.changedAt) / EASE_MS, 1);
  const t = linear * linear * (3 - 2 * linear);
  const mix = (a, b) => a + (b - a) * t;
  return { x: mix(s.from.x, s.circle.x), y: mix(s.from.y, s.circle.y), radius: mix(s.from.radius, s.circle.radius) };
}

function drop(id) {
  const s = shown.get(id);
  if (!s) return;
  shown.delete(id);
  if (s.video) game.video.stop(s.video);
  if (s.mesh) {
    s.mesh.parent?.removeChild(s.mesh);
    s.mesh.destroy({ texture: !!s.video, baseTexture: !!s.video });
  }
  if (!shown.size) canvas.app.ticker.remove(frame);
}

function clear() {
  for (const id of [...shown.keys()]) drop(id);
}

function frame() {
  const now = performance.now();
  for (const [id, s] of shown) {
    const fadeIn = Math.min((now - s.bornAt) / FADE_MS, 1);
    const fadeOut = s.endedAt === null ? 1 : 1 - (now - s.endedAt) / FADE_MS;
    if (fadeOut <= 0) {
      drop(id);
      continue;
    }
    if (!s.mesh) continue;
    const c = current(s, now);
    const size = (2 * c.radius) / s.kind.share;
    s.mesh.position.set(c.x, c.y);
    s.mesh.width = size;
    s.mesh.height = size;
    s.mesh.alpha = Math.max(Math.min(fadeIn, fadeOut), 0) * s.kind.opacity;
  }
}
