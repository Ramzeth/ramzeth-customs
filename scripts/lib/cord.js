// A plaited leather cord drawn from a token over the map, moving, for the
// whole table: a whip, a rope, a lasso. It is only drawn: nothing is put on
// the map, and when it is over nothing is left.
//
// How a cord moves is registered on every client under an id, as a function
// of time that gives the line it lies along. Playing it sends only the id,
// the place and the function's own data over the module's socket, and each
// client viewing that scene works the motion out for itself. The place is
// where the token stood when it was played.
//
// The line is drawn in Foundry's primary canvas group, above the tokens and
// below the weather, so the scene lights and darkens it as it does them. It
// is made of
//
//   the cord     a strip along the line, thinner towards its end, shaded round
//   its shadow   the same strip, fallen further off the higher the cord is
//   its smear    what the cord has just swept across, faintly: at its fastest
//                it crosses a square between two frames
//   a snap       a burst of light, where and when the motion says
//
// A client that does not see the token does not see its cord.

import { MOD } from "../const.js";

const SOCKET = `module.${MOD}`;

// Among the primary group's layers: tokens are at 700, the weather at 1000.
const SORT_LAYER = 910;

// The line is given in this many points. The smear is drawn through this many
// moments before now, this far apart.
const POINTS = 80;
const SMEAR_STEPS = 8;
const SMEAR_STEP_S = 0.007;

// Which way the shadow falls, in squares for a cord one square up.
const SHADOW = { x: 0.35, y: 0.55 };

const VERTEX = `
precision highp float;
attribute vec2 aVertexPosition;
attribute vec3 aCord;
attribute vec2 aSide;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
varying vec3 vCord;
varying vec2 vSide;

void main() {
  vCord = aCord;
  vSide = aSide;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}`;

// vCord: how far along the cord, in squares; how far across it, -1 to 1 from
// edge to edge; and half its thickness there, in squares.
const CORD = `
precision highp float;
varying vec3 vCord;
varying vec2 vSide;
uniform float strength;
uniform float handle;
uniform float reach;
uniform float pixel;

void main() {
  float a = vCord.y;
  float edge = clamp((1.0 - abs(a)) * vCord.z / pixel + 0.5, 0.0, 1.0);

  // the thong: plaited, strands meeting in a chevron along its middle
  float strand = abs(fract(vCord.x / 0.085 + abs(a) * 0.6) - 0.5) * 2.0;
  vec3 c = vec3(0.47, 0.27, 0.12) * (0.55 + 0.45 * smoothstep(0.05, 0.45, strand));

  // the handle: darker, bound round, with a knot where the thong begins
  float binding = abs(fract(vCord.x / 0.05) - 0.5) * 2.0;
  vec3 grip = vec3(0.23, 0.12, 0.06) * (0.7 + 0.3 * smoothstep(0.1, 0.5, binding));
  c = mix(grip, c, smoothstep(handle - 0.01, handle + 0.01, vCord.x));
  float knot = smoothstep(0.035, 0.02, abs(vCord.x - handle)) + smoothstep(0.045, 0.03, vCord.x);
  c = mix(c, vec3(0.72, 0.52, 0.26), min(knot, 1.0) * 0.85);

  // the last of it frays out pale
  c = mix(c, vec3(0.86, 0.74, 0.52), smoothstep(0.9, 0.97, vCord.x / reach));

  // round, and lit from the upper left
  float up = sqrt(max(1.0 - a * a, 0.0));
  float lit = 0.35 + 0.65 * up + 0.4 * dot(vSide * a, vec2(-0.6, -0.75));
  c = c * lit + vec3(0.9, 0.8, 0.6) * pow(max(up - 0.15 * a, 0.0), 14.0) * 0.12;

  float alpha = edge * strength;
  gl_FragColor = vec4(c * alpha, alpha);
}`;

const SHADE = `
precision highp float;
varying vec3 vCord;
uniform float strength;

void main() {
  float a = max(1.0 - abs(vCord.y), 0.0);
  gl_FragColor = vec4(0.0, 0.0, 0.0, a * (2.0 - a) * strength);
}`;

// Here vCord is how far along, 0 to 1, how long ago, 0 to 1, and nothing.
const SMEAR = `
precision highp float;
varying vec3 vCord;
uniform float strength;

void main() {
  float ago = 1.0 - vCord.y;
  float alpha = 0.30 * ago * ago * smoothstep(0.1, 0.9, vCord.x) * strength;
  gl_FragColor = vec4(vec3(0.93, 0.82, 0.62) * alpha, alpha);
}`;

// Here vCord is the place, -1 to 1 either way, and how far the snap has gone.
const SNAP = `
precision highp float;
varying vec3 vCord;

void main() {
  vec2 p = vCord.xy;
  float age = vCord.z, r = length(p), turn = atan(p.y, p.x);
  float left = 1.0 - age;
  float core = exp(-r * r / (0.012 + 0.02 * left)) * left * left * 1.6;
  float rays = pow(abs(cos(turn * 3.0 + 0.6)), 26.0) + 0.6 * pow(abs(cos(turn * 2.5 - 0.9)), 40.0);
  float reaching = 0.25 + 0.75 * sqrt(age);
  rays *= smoothstep(reaching, reaching * 0.3, r) * smoothstep(0.02, 0.12, r) * left;
  float ring = exp(-pow((r - 0.85 * sqrt(age)) / 0.05, 2.0)) * left * left * 0.55;
  vec3 c = vec3(1.0, 0.96, 0.84) * (core + ring) + vec3(1.0, 0.82, 0.5) * rays;
  gl_FragColor = vec4(c, 0.0);
}`;

// Motions by id, and what is playing on the scene being viewed.
const kinds = new Map();
const playing = new Set();

// id: a name of its own. handle: how much of the cord is its handle, in
// squares, 0 for none. thickness: half of it, in squares, at the handle, just
// past it and at the end. motion(time, data): the cord that many seconds
// after it began — called for moments just past as well, never before 0 — or
// null once it is over:
//
//   points    line(count) calls back for that many points along the cord,
//             evenly spaced, each [x, y] in squares from the token's centre
//   strength  how solid it is, 0 to 1
//   height    how far up it is, in squares: where its shadow falls
//   snap      a burst of light: x, y, size in squares and age, 0 to 1; or null
//
// It must come out the same on every client, so nothing in it is random.
export function registerCord(id, { motion, handle = 0, thickness = [0.05, 0.035, 0.012] }) {
  kinds.set(id, { motion, handle, thickness });
  if (kinds.size > 1) return;
  Hooks.on("canvasTearDown", () => { for (const e of [...playing]) drop(e); });
  Hooks.once("ready", () => {
    game.socket.on(SOCKET, (message) => { if (message?.action === "cord") playHere(message); });
  });
}

// Plays a registered motion from a token, on every client viewing its scene.
// data: what the motion is to know, plain values only. elevation: how high
// up, if not where the token is: among things at one height the cord lies
// over the tokens.
export function playCord(id, token, { data = {}, elevation = token.elevation } = {}) {
  const { width, height } = token.getSize();
  const cord = {
    id, data, elevation,
    sceneId: token.parent.id,
    tokenId: token.id,
    x: token.x + width / 2,
    y: token.y + height / 2
  };
  game.socket.emit(SOCKET, { action: "cord", ...cord });
  playHere(cord);
}

function playHere({ id, data, elevation, sceneId, tokenId, x, y }) {
  const kind = kinds.get(id);
  const scene = canvas.ready ? canvas.scene : null;
  if (!kind || scene?.id !== sceneId) return;

  const strip = stripGeometry(POINTS, 2);
  const smear = stripGeometry(POINTS, SMEAR_STEPS);
  const quad = stripGeometry(2, 2);
  const e = {
    kind, data, tokenId,
    square: scene.grid.size,
    startedAt: performance.now(),
    group: new PIXI.Container(),
    shade: mesh(strip, SHADE, { strength: 0 }),
    smear: mesh(smear, SMEAR, { strength: 0 }),
    cord: mesh(strip, CORD, { strength: 0, handle: kind.handle, reach: 1, pixel: 0.01 }),
    snap: mesh(quad, SNAP, {}, PIXI.BLEND_MODES.ADD)
  };
  e.group.addChild(e.shade, e.smear, e.cord, e.snap);
  e.group.position.set(x, y);
  e.group.eventMode = "none";
  e.group.elevation = elevation;
  e.group.sortLayer = SORT_LAYER;
  canvas.primary.addChild(e.group);
  playing.add(e);
  update(e, e.startedAt);
  if (playing.size === 1) canvas.app.ticker.add(frame);
}

// A sheet of so many points along by so many across, its places to be filled
// in each frame.
function stripGeometry(along, across) {
  const count = along * across;
  const index = [];
  for (let j = 0; j + 1 < across; j++) {
    for (let i = 0; i + 1 < along; i++) {
      const a = j * along + i, b = a + along;
      index.push(a, a + 1, b, a + 1, b + 1, b);
    }
  }
  return new PIXI.Geometry()
    .addAttribute("aVertexPosition", new PIXI.Buffer(new Float32Array(count * 2), false), 2)
    .addAttribute("aCord", new PIXI.Buffer(new Float32Array(count * 3), false), 3)
    .addAttribute("aSide", new PIXI.Buffer(new Float32Array(count * 2), false), 2)
    .addIndex(index);
}

function mesh(geometry, fragment, uniforms, blendMode = PIXI.BLEND_MODES.NORMAL) {
  const m = new PIXI.Mesh(geometry, PIXI.Shader.from(VERTEX, fragment, { ...uniforms }));
  m.blendMode = blendMode;
  return m;
}

// Writes one vertex; the buffers are sent once all are written.
function put(geometry, i, x, y, cord, side) {
  geometry.getBuffer("aVertexPosition").data.set([x, y], i * 2);
  geometry.getBuffer("aCord").data.set(cord, i * 3);
  if (side) geometry.getBuffer("aSide").data.set(side, i * 2);
}

function send(geometry) {
  for (const name of ["aVertexPosition", "aCord", "aSide"]) geometry.getBuffer(name).update();
}

// Draws the cord as it is now. False once it is over.
function update(e, now) {
  const time = (now - e.startedAt) / 1000;
  const state = e.kind.motion(time, e.data);
  if (!state) return false;
  const { square } = e;
  const { strength, height, snap } = state;
  const points = state.points(POINTS);

  // Its length, for the plait to keep its size however the cord is drawn.
  const along = [0];
  for (let i = 1; i < POINTS; i++) {
    along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const reach = Math.max(along.at(-1), 0.001);
  const pixel = 1 / (square * Math.max(canvas.stage.scale.x, 0.01));

  const strip = e.cord.geometry;
  for (let i = 0; i < POINTS; i++) {
    const [x, y] = points[i];
    const a = points[Math.max(i - 1, 0)], b = points[Math.min(i + 1, POINTS - 1)];
    const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    const side = [-(b[1] - a[1]) / length, (b[0] - a[0]) / length];
    const half = Math.max(thicknessAt(e.kind, along[i], reach), pixel * 0.6);
    const out = 1 + pixel / half;
    for (const [row, way] of [[0, -out], [1, out]]) {
      put(strip, row * POINTS + i,
        (x + side[0] * half * way) * square, (y + side[1] * half * way) * square,
        [along[i], way, half], side);
    }
  }
  send(strip);
  Object.assign(e.cord.shader.uniforms, { strength, reach, pixel });
  e.shade.shader.uniforms.strength = strength * 0.5 / (1 + height);
  e.shade.position.set(SHADOW.x * height * square, SHADOW.y * height * square);

  smearBehind(e, time, points, strength);
  showSnap(e, snap);
  e.group.visible = canvas.tokens?.get(e.tokenId)?.visible ?? true;
  return true;
}

function thicknessAt({ handle, thickness: [grip, start, end] }, along, reach) {
  if (along < handle) return grip;
  const f = Math.min((along - handle) / Math.max(reach - handle, 0.001), 1);
  return start + (end - start) * f;
}

function smearBehind(e, time, points, strength) {
  const { geometry } = e.smear;
  for (let j = 0; j < SMEAR_STEPS; j++) {
    const then = Math.max(time - j * SMEAR_STEP_S, 0);
    const line = j === 0 ? points : e.kind.motion(then, e.data)?.points(POINTS) ?? points;
    for (let i = 0; i < POINTS; i++) {
      put(geometry, j * POINTS + i, line[i][0] * e.square, line[i][1] * e.square,
        [i / (POINTS - 1), j / (SMEAR_STEPS - 1), 0]);
    }
  }
  send(geometry);
  e.smear.shader.uniforms.strength = strength;
}

function showSnap(e, snap) {
  e.snap.visible = !!snap;
  if (!snap) return;
  const { geometry } = e.snap;
  [[-1, -1], [1, -1], [-1, 1], [1, 1]].forEach(([x, y], i) => {
    put(geometry, i, (snap.x + x * snap.size) * e.square, (snap.y + y * snap.size) * e.square, [x, y, snap.age]);
  });
  send(geometry);
}

function drop(e) {
  if (!playing.delete(e)) return;
  e.group.parent?.removeChild(e.group);
  const geometries = new Set(e.group.children.map((m) => m.geometry));
  e.group.destroy({ children: true });
  for (const g of geometries) g.destroy();
  if (!playing.size) canvas.app.ticker.remove(frame);
}

function frame() {
  const now = performance.now();
  for (const e of [...playing]) {
    let on = false;
    try {
      on = update(e, now);
    } catch (err) {
      console.error(`${MOD} | cord`, err);
    }
    if (!on) drop(e);
  }
}
