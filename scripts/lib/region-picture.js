// A moving picture lying on the ground of a circular region: a spell's
// picture of itself where it stands — a looping video, or a shader.
//
// Each client draws it itself for every region a registered test accepts, on
// the scene it is viewing, as lib/region-shader.js draws its shader: it
// appears with its region, fading in, follows the region as it changes —
// easing over to a grown circle — and fades out when the region is deleted;
// on loading a scene, a region already there shows its picture at once.
// Nothing is saved: the region is the whole of it.
//
// The picture is a sprite of Foundry's own primary canvas group, where the
// map, tiles and tokens are drawn: laid above the tiles and below the tokens,
// for something on the ground, or above the tokens, for a cloud they stand
// in. Either way the tokens' borders, bars and names, drawn in the interface
// group above, are left alone — Sequencer's effects below the tokens erase
// what lies over them in that group. A region shader drawn over the primary
// group is drawn over the picture too.
//
// Where lib/region-shader.js changes the map itself, bending or draining it,
// tokens and all, a shader here paints a thing of its own on the ground, from
// nothing, and the tokens stand on it.
//
// Each video is its region's own. A shader paints regions of its kind that
// overlap together, in one picture, and is told of all their circles, so that
// it can run them into one: two pools into a larger one.

import { MOD } from "../const.js";

const FADE_MS = 1200;
const EASE_MS = 1500;

// Where the picture lies among the primary group's layers: on the ground,
// above tiles (500) and drawings (600) and below tokens (700); or over the
// tokens, below the weather (1000).
const SORT_LAYERS = { below: 650, above: 900 };

// A shader is painted onto a texture, this many pixels to a grid square and
// no more than so many across, this often, and the texture is what lies on
// the map: enough for a thing a few squares wide, and no strain on a laptop's
// graphics.
const PIXELS_PER_SQUARE = 128;
const TEXTURE_MAX = 2048;
const PAINT_MS = 40;

// How many overlapping regions a shader paints as one, at most.
const JOINED_MAX = 8;

// The age given to a shader whose region was there before the scene loaded.
const LONG_AGO = 1000;

const VERTEX = `
precision highp float;
attribute vec2 aVertexPosition;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
uniform vec4 frame;
varying vec2 vPlace;

void main() {
  vPlace = frame.xy + aVertexPosition * frame.zw;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}`;

// What every shader is given, put before its own source.
const FRAGMENT_HEAD = `precision highp float;
#define CIRCLES ${JOINED_MAX}
varying vec2 vPlace;
uniform vec4 circles[CIRCLES];
uniform vec2 lives[CIRCLES];
uniform float time;
`;

// Kinds of region with a picture, and pictures on the scene being viewed, by
// region id.
const kinds = [];
const shown = new Map();

let hooked = false;

// test(region): whether a region has the picture. One of
//   src        a video file, looped
//   fragment   a shader's source, with uniforms its settings
// share: how much of the picture's frame the region's circle spans across —
// the picture is drawn that much larger, so one with margins or flares round
// it meets the region's edge where it should. opacity: how strongly it shows.
// layer: "below" the tokens, on the ground, or "above" them. fadeInMs: how
// long it takes to appear.
//
// A shader gives its colour premultiplied by its alpha. Besides its own
// settings it has, declared already and in grid squares measured from the
// canvas's corner, so that a pattern goes on unbroken from one region's
// circle into the next:
//   vec2  vPlace              the place painted
//   vec4  circles[CIRCLES]    the overlapping regions, one after another: the
//                             centre x, y, the radius z — 0 past the last of
//                             them — and w a number of the region's own, 0 to
//                             100, so that no two look alike
//   vec2  lives[CIRCLES]      for each, x the seconds since it appeared, or
//                             long ago, and y its strength, 0 to 1: how far
//                             it is faded in or out next to the strongest of
//                             them, the picture as a whole fading with that
//   float time                seconds, for animation
export function registerRegionPicture({
  test, src = null, fragment = null, uniforms = {},
  share = 1, opacity = 1, layer = "below", fadeInMs = FADE_MS
}) {
  kinds.push({
    test, src, fragment, uniforms, share, opacity, fadeInMs,
    sortLayer: SORT_LAYERS[layer] ?? SORT_LAYERS.below
  });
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
  const bottom = region.elevation?.bottom;
  const s = {
    kind, circle, from: null, changedAt: -Infinity,
    bornAt: quick ? -Infinity : performance.now(), endedAt: null,
    elevation: Number.isFinite(bottom) ? bottom : 0,
    seed: [...region.id].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 10007, 7) / 100,
    mesh: null, picture: null
  };
  shown.set(region.id, s);
  if (shown.size === 1) canvas.app.ticker.add(frame);
  dress(region.id, s).catch((err) => console.error(`${MOD} | region picture`, err));
}

// The sprite, once its picture is ready.
async function dress(id, s) {
  const picture = s.kind.fragment ? shaderPicture(s.kind) : await videoPicture(s.kind);
  if (!picture) return;
  if (shown.get(id) !== s) {
    picture.destroy();
    return;
  }
  const mesh = new foundry.canvas.primary.PrimarySpriteMesh({ texture: picture.texture, name: `${MOD}.regionPicture.${id}` });
  mesh.anchor.set(0.5, 0.5);
  mesh.elevation = s.elevation;
  mesh.sortLayer = s.kind.sortLayer;
  mesh.visible = false;
  canvas.primary.addChild(mesh);
  s.mesh = mesh;
  s.picture = picture;
  picture.start?.();
}

// A copy of the video of the region's own, so that each plays by itself and
// can be stopped alone.
async function videoPicture({ src }) {
  const texture = await foundry.canvas.loadTexture(src);
  const source = texture ? game.video.getVideoSource(texture) : null;
  const own = source ? await game.video.cloneTexture(source) : texture;
  if (!own) return null;
  const video = source ? game.video.getVideoSource(own) : null;
  return {
    texture: own,
    start: () => { if (video) game.video.play(video, { loop: true, volume: 0 }); },
    destroy: () => {
      if (!video) return;
      game.video.stop(video);
      own.destroy(true);
    }
  };
}

// A texture the shader is painted onto afresh as it moves, as large as what
// it is to show. rect is in pixels of the canvas.
function shaderPicture({ fragment, uniforms }) {
  const texture = PIXI.RenderTexture.create({ width: 1, height: 1 });
  const geometry = new PIXI.Geometry()
    .addAttribute("aVertexPosition", [0, 0, 1, 0, 1, 1, 0, 1], 2)
    .addIndex([0, 1, 2, 0, 2, 3]);
  const quad = new PIXI.Mesh(geometry, PIXI.Shader.from(VERTEX, FRAGMENT_HEAD + fragment, {
    ...uniforms,
    frame: new Float32Array(4),
    circles: new Float32Array(JOINED_MAX * 4),
    lives: new Float32Array(JOINED_MAX * 2),
    time: 0
  }));
  return {
    texture,
    paintedAt: -Infinity,
    paint: (now, rect, circles, lives) => {
      const square = canvas.grid.size;
      const scale = Math.min(PIXELS_PER_SQUARE / square, TEXTURE_MAX / Math.max(rect.width, rect.height));
      const width = Math.max(Math.round(rect.width * scale), 1);
      const height = Math.max(Math.round(rect.height * scale), 1);
      if (texture.width !== width || texture.height !== height) texture.resize(width, height);
      quad.scale.set(width, height);
      const u = quad.shader.uniforms;
      u.frame = [rect.x, rect.y, rect.width, rect.height].map((v) => v / square);
      u.circles.fill(0);
      u.circles.set(circles);
      u.lives.fill(0);
      u.lives.set(lives);
      u.time = now / 1000;
      canvas.app.renderer.render(quad, { renderTexture: texture, clear: true });
    },
    destroy: () => {
      quad.destroy();
      geometry.destroy();
      texture.destroy(true);
    }
  };
}

// The region has changed: the picture eases from where it is now to the new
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
  if (s.mesh) {
    s.mesh.parent?.removeChild(s.mesh);
    s.mesh.destroy();
  }
  s.picture?.destroy();
  if (!shown.size) canvas.app.ticker.remove(frame);
}

function clear() {
  for (const id of [...shown.keys()]) drop(id);
}

function frame() {
  const now = performance.now();
  const painted = [];
  for (const [id, s] of shown) {
    const fadeIn = Math.min((now - s.bornAt) / s.kind.fadeInMs, 1);
    const fadeOut = s.endedAt === null ? 1 : 1 - (now - s.endedAt) / FADE_MS;
    if (fadeOut <= 0) {
      drop(id);
      continue;
    }
    if (!s.mesh) continue;
    const look = { s, circle: current(s, now), strength: Math.max(Math.min(fadeIn, fadeOut), 0) };
    if (s.kind.fragment) painted.push(look);
    else showVideo(look);
  }
  for (const group of overlapping(painted)) showShader(group, now);
}

function lay({ mesh, kind }, { x, y, width, height }, strength) {
  mesh.position.set(x + width / 2, y + height / 2);
  mesh.width = width;
  mesh.height = height;
  mesh.alpha = strength * kind.opacity;
  mesh.visible = true;
}

// The frame round a circle, larger than it by the kind's margins.
function frameOf({ s, circle }) {
  const half = circle.radius / s.kind.share;
  return { x: circle.x - half, y: circle.y - half, width: 2 * half, height: 2 * half };
}

function showVideo(look) {
  lay(look.s, frameOf(look), look.strength);
}

// Regions of a kind at one height whose circles overlap, gathered: each group
// is painted as one.
function overlapping(looks) {
  const groups = [];
  const left = [...looks];
  while (left.length) {
    const group = [left.shift()];
    for (let i = 0; i < group.length; i++) {
      for (let j = 0; j < left.length && group.length < JOINED_MAX;) {
        if (overlap(group[i], left[j])) group.push(...left.splice(j, 1));
        else j++;
      }
    }
    groups.push(group);
  }
  return groups;
}

// Circles only touching do not overlap: half a pixel is let go.
function overlap(a, b) {
  if (a.s.kind !== b.s.kind || a.s.elevation !== b.s.elevation) return false;
  return Math.hypot(a.circle.x - b.circle.x, a.circle.y - b.circle.y) < a.circle.radius + b.circle.radius - 0.5;
}

// A group lies on the map as the picture of the first of it; the others'
// are put away until they are first themselves.
function showShader(group, now) {
  const [{ s: first }, ...others] = group;
  for (const { s } of others) s.mesh.visible = false;

  const frames = group.map(frameOf);
  const x = Math.min(...frames.map((f) => f.x));
  const y = Math.min(...frames.map((f) => f.y));
  const rect = {
    x, y,
    width: Math.max(...frames.map((f) => f.x + f.width)) - x,
    height: Math.max(...frames.map((f) => f.y + f.height)) - y
  };
  const strongest = Math.max(...group.map((g) => g.strength));

  // Painted at once where it covers another place than before.
  const covers = [rect.x, rect.y, rect.width, rect.height].join();
  const { picture } = first;
  if (!first.mesh.visible || picture.covers !== covers || now - picture.paintedAt >= PAINT_MS) {
    const square = canvas.grid.size;
    picture.covers = covers;
    picture.paintedAt = now;
    picture.paint(now, rect,
      group.flatMap(({ s, circle }) => [circle.x / square, circle.y / square, circle.radius / square, s.seed]),
      group.flatMap(({ s, strength }) => [
        Math.min((now - s.bornAt) / 1000, LONG_AGO),
        strongest > 0 ? strength / strongest : 0
      ]));
  }
  lay(first, rect, strongest);
}
