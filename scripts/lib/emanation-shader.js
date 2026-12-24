// A shader played once over a token's emanation, for the whole table: a pulse
// going out from a creature, say, over in seconds. It is only drawn: nothing
// is put on the map, and when it ends nothing is left.
//
// An emanation is not a circle. It reaches the same distance from every side
// of the creature's space, so its outline is that space with the distance
// added all round: a square with rounded corners, the same outline PF2e draws
// for the area. The shader is given each point's distance from the edge of
// the space, so whatever it draws by that distance keeps the emanation's
// shape by itself, for a creature of any size.
//
// A shader is a small program the graphics card runs for every pixel. Each
// one is registered on every client under an id; playing it sends only the
// id and the place over the module's socket, and each client viewing that
// scene draws it for itself. The place is where the token stood when it was
// played: the emanation does not follow it. Played again from the same token,
// it starts anew instead of lying over itself.
//
// It draws in two ways at once:
//
//   light  added to the picture over the scene's lighting, so it glows in the
//          dark, and under the fog, so it shows only where a user can see and
//          gives nothing away.
//   push   the map, tiles and tokens shifted away from the token, as by a
//          wave passing under them. A filter on the canvas group that draws
//          them, as in lib/region-shader.js.
//
// Neither canvas group is covered by a public API: should a version of
// Foundry draw them differently, the emanation may stop showing, and nothing
// else is affected.

import { MOD } from "../const.js";

const SOCKET = `module.${MOD}`;

// How far past the emanation's outline the light may still glow, in squares.
const MARGIN = 0.75;

// Above everything in the environment group: the map and its lighting.
const Z_INDEX = 1000;

const VERTEX = `
precision highp float;
attribute vec2 aVertexPosition;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
uniform float square;
varying vec2 vPlace;

void main() {
  vPlace = aVertexPosition / square;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}`;

// What every emanation's shader has to work with, all of it in grid squares
// and seconds.
const SHARED = `
precision highp float;
uniform vec2 space;
uniform float radius;
uniform float time;

float fromSpace(vec2 p) { return length(max(abs(p) - space, 0.0)); }
`;

const LIGHT = `
varying vec2 vPlace;

void main() {
  gl_FragColor = vec4(light(vPlace, fromSpace(vPlace)), 0.0);
}`;

const PUSH = `
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform vec4 inputClamp;
uniform mat3 toPlace;
uniform mat3 toScreen;

void main() {
  vec2 px = vTextureCoord * inputSize.xy + outputFrame.xy;
  vec2 p = (toPlace * vec3(px, 1.0)).xy;
  float d = fromSpace(p);
  float shift = d > 0.0 ? push(p, d) : 0.0;
  if (shift == 0.0) { gl_FragColor = texture2D(uSampler, vTextureCoord); return; }
  vec2 away = sign(p) * max(abs(p) - space, 0.0) / d;
  vec2 from = (toScreen * vec3(p - away * shift, 1.0)).xy;
  vec2 uv = (from - outputFrame.xy) * inputSize.zw;
  gl_FragColor = texture2D(uSampler, clamp(uv, inputClamp.xy, inputClamp.zw));
}`;

// Shaders by id, and what is playing on the scene being viewed.
const kinds = new Map();
const playing = new Set();

// id: a name of its own. durationMs: how long it plays. pushMs: how long of
// that the map is shifted, if not all of it — the filter shifting it covers
// the whole screen, and is taken off as soon as it is done. source: GLSL with
// the two functions
//
//   vec3  light(vec2 p, float d)   the light added at a point
//   float push(vec2 p, float d)    how far the map there is shifted outwards
//
// p: the point, from the token's centre; d: its distance from the edge of the
// token's space, 0 inside it. They may use the uniforms
//
//   float radius   how far the emanation reaches
//   vec2  space    half the token's width and height
//   float time     since it began
//
// with every length in grid squares and the time in seconds.
export function registerEmanationShader(id, { durationMs, pushMs = durationMs, source }) {
  kinds.set(id, { durationMs, pushMs, source });
  if (kinds.size > 1) return;
  Hooks.on("canvasTearDown", () => { for (const e of [...playing]) drop(e); });
  Hooks.once("ready", () => {
    game.socket.on(SOCKET, (message) => { if (message?.action === "emanation") playHere(message); });
  });
}

// Plays a registered shader over the emanation reaching that many feet from a
// token, on every client viewing the token's scene.
export function playEmanation(id, token, feet) {
  const { width, height } = token.getSize();
  const emanation = {
    id, feet, width, height,
    sceneId: token.parent.id,
    tokenId: token.id,
    x: token.x + width / 2,
    y: token.y + height / 2
  };
  game.socket.emit(SOCKET, { action: "emanation", ...emanation });
  playHere(emanation);
}

function playHere({ id, sceneId, tokenId, x, y, width, height, feet }) {
  const kind = kinds.get(id);
  const scene = canvas.ready ? canvas.scene : null;
  if (!kind || scene?.id !== sceneId) return;
  for (const e of [...playing]) if (e.id === id && e.tokenId === tokenId) drop(e);

  const square = scene.grid.size;
  const radius = feet / scene.grid.distance;
  const uniforms = { space: [width / 2 / square, height / 2 / square], radius, time: 0 };
  const now = performance.now();
  const e = {
    id, tokenId, x, y, square,
    startedAt: now,
    pushedUntil: now + kind.pushMs,
    endsAt: now + kind.durationMs,
    mesh: lightMesh(kind, uniforms, square),
    filter: new PIXI.Filter(undefined, SHARED + kind.source + PUSH,
      { ...uniforms, toPlace: new Float32Array(9), toScreen: new Float32Array(9) }),
    group: canvas.primary
  };
  e.mesh.position.set(x, y);
  canvas.environment.addChild(e.mesh);
  e.group.filters = [...(e.group.filters ?? []), e.filter];
  playing.add(e);
  update(e, e.startedAt);
  if (playing.size === 1) canvas.app.ticker.add(frame);
}

// A rectangle over the whole emanation, with the light drawn on it.
function lightMesh(kind, uniforms, square) {
  const w = (uniforms.space[0] + uniforms.radius + MARGIN) * square;
  const h = (uniforms.space[1] + uniforms.radius + MARGIN) * square;
  const geometry = new PIXI.Geometry()
    .addAttribute("aVertexPosition", [-w, -h, w, -h, w, h, -w, h], 2)
    .addIndex([0, 1, 2, 0, 2, 3]);
  const shader = PIXI.Shader.from(VERTEX, SHARED + kind.source + LIGHT, { ...uniforms, square });
  const mesh = new PIXI.Mesh(geometry, shader);
  mesh.blendMode = PIXI.BLEND_MODES.ADD;
  mesh.eventMode = "none";
  mesh.zIndex = Z_INDEX;
  return mesh;
}

function update(e, now) {
  const time = (now - e.startedAt) / 1000;
  e.mesh.shader.uniforms.time = time;
  if (now >= e.pushedUntil) stopPushing(e);
  if (!e.filter) return;
  e.filter.uniforms.time = time;
  // Between the screen's pixels and grid squares from the token's centre,
  // however the view is panned, zoomed or turned.
  const toScreen = canvas.stage.worldTransform.clone()
    .append(new PIXI.Matrix(e.square, 0, 0, e.square, e.x, e.y));
  e.filter.uniforms.toScreen = toScreen.toArray(true, new Float32Array(9));
  e.filter.uniforms.toPlace = toScreen.invert().toArray(true, new Float32Array(9));
}

function stopPushing(e) {
  if (!e.filter) return;
  e.group.filters = (e.group.filters ?? []).filter((f) => f !== e.filter);
  e.filter = null;
}

function drop(e) {
  if (!playing.delete(e)) return;
  stopPushing(e);
  e.mesh.parent?.removeChild(e.mesh);
  e.mesh.geometry.destroy();
  e.mesh.destroy();
  if (!playing.size) canvas.app.ticker.remove(frame);
}

function frame() {
  const now = performance.now();
  for (const e of [...playing]) {
    if (now >= e.endsAt) drop(e);
    else update(e, now);
  }
}
