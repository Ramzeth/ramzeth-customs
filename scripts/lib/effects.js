// One-shot effects heard and seen by everyone at the table.
//
// The spells resolve their events — a section collapsing, a block being
// destroyed, a fireball landing — on one client, so an effect has to reach
// the others rather than play locally. A sound by itself goes over the
// module's own socket (playSound). Everything that has to keep time with
// something else — a sound with an animation, a flash with its bang — belongs
// on a timeline instead (lib/timeline.js), which every client keeps for
// itself; the dazzle, the shaking and the fading light below are things for a
// timeline to do, each on the client it runs on.
//
// Sounds are not placed on the map. Foundry plays a placed sound only for a
// user with a token of their own selected near it, so it went silent while a
// template was being placed — no token is selected then — and never reached
// a display user with no tokens at all. At a table with one set of speakers,
// placement added nothing to make up for that.
//
// A spell this module animates must have no Automated Animations autorec
// entry, or both play. Spells the module leaves alone can stay with AA.

import { MOD } from "../const.js";

const SOCKET = `module.${MOD}`;

export function registerEffects() {
  game.socket.on(SOCKET, (message) => {
    if (message?.action === "sound") soundHere(message).catch(report);
  });
}

// A sound for everyone, played by Foundry's own audio on the interface
// channel, so the interface volume applies to it as it does to the dice.
export function playSound(src, { volume = 0.8 } = {}) {
  if (!src) return;
  game.socket.emit(SOCKET, { action: "sound", src, volume });
  soundHere({ src, volume }).catch(report);
}

async function soundHere({ src, volume }) {
  const sound = game.audio.create({ src, context: game.audio.interface, singleton: false });
  await sound.load();
  await sound.play({ volume });
}

// Loads sounds on this client ahead of time, so the first play of each starts
// on cue rather than after its download.
export function preloadSounds(srcs) {
  for (const src of srcs) {
    foundry.audio.AudioHelper.preloadSound(src).catch(report);
  }
}

function report(err) {
  console.error(`${MOD} | effects`, err);
}

// This screen shaken, harder with strength and dying away over the second half
// of duration, in ms. lateMs: how long ago it should have begun.
//
// Some users' view is never shaken. Meant for a TV laid flat as a play mat:
// the map moving under physical miniatures leaves them off their squares, and
// Lock View fights every pan. Set once per world, on the user itself:
//
//   game.users.getName("TV").setFlag("ramzeth-customs", "noShake", true)
//
// A flag on the user rather than a name in the code, so it travels with the
// world and works whatever that user is called.
export function shake({ strength, duration }, lateMs = 0) {
  const left = duration - lateMs;
  if (left <= 0 || game.user.getFlag(MOD, "noShake")) return;
  new Sequence().canvasPan()
    .shake({ strength, duration: left, fadeOutDuration: duration / 2, rotation: false })
    .play({ local: true })
    .catch(report);
}

// This screen overexposed for a moment, as by a light too bright to look at:
// the whole canvas is pushed brightness times brighter, held for holdMs, and
// eased back over fadeMs. Brightness multiplies, so black stays black however
// far it goes; contrast below 1, applied first, pulls the darks up towards
// grey for brightness to carry, and at 0 the whole picture is one grey that
// brightness 2 or more turns plain white. saturate below 1 washes the colour
// out. Neither Foundry nor Sequencer has this, and a light in the scene can
// only light what it reaches, so it is done in the browser on the canvas
// element itself. Nothing is saved. lateMs: how long ago it should have begun;
// it goes on from there.
//
// A new flash takes over from one still fading.
let dazzleTimer = null;

export function dazzle({ brightness, contrast = 1, saturate = 1, holdMs, fadeMs }, lateMs = 0) {
  const board = document.getElementById("board");
  if (!board) return;
  clearTimeout(dazzleTimer);
  const fadesAt = performance.now() + holdMs - lateMs;
  board.style.transition = "none";
  board.style.filter = `contrast(${contrast}) brightness(${brightness}) saturate(${saturate})`;
  dazzleTimer = setTimeout(() => {
    // Read, so that the browser has taken the flash in before it is faded. A
    // delay below nothing starts the fade partway.
    void board.offsetWidth;
    const into = Math.max(performance.now() - fadesAt, 0);
    board.style.transition = `filter ${fadeMs}ms ease-out ${-into}ms`;
    board.style.filter = "";
    dazzleTimer = setTimeout(() => { board.style.transition = ""; }, Math.max(fadeMs - into, 0));
  }, Math.max(fadesAt - performance.now(), 0));
}

// A light in the scene changed smoothly over time, without a save to the
// server at each step. keyframes are moments, atMs each, with the light's
// position (x, y), bright and dim radius, colour (a number) and luminosity;
// between them every value moves in a straight line, so a light can be carried
// across the map as well as dimmed. The light as saved stays as it was: only
// this client's own copy changes, redrawn about fifteen times a second.
// Whoever made the light still owns its end and deletes it.
//
// find() gives the light, or nothing while it is not there yet. What comes
// back is to be called every frame with the time, by a timeline.
//
// This leans on Foundry's own way of redrawing a light from its data, which
// is not part of its public API. Should that ever be gone, the light simply
// stays as it was until it is deleted.
const LIGHT_FRAME_MS = 66;

export function fadingLight(find, keyframes) {
  let drawnAt = -Infinity;
  return (ms) => {
    if (ms - drawnAt < LIGHT_FRAME_MS) return;
    drawnAt = ms;
    const light = find();
    if (light?.object) redraw(light, lightAt(keyframes, ms));
  };
}

export function lightAt(keyframes, ms) {
  const next = keyframes.findIndex((k) => k.atMs >= ms);
  if (next === -1) return keyframes.at(-1);
  if (next === 0) return keyframes[0];
  const a = keyframes[next - 1], b = keyframes[next];
  const f = (ms - a.atMs) / Math.max(b.atMs - a.atMs, 1);
  const mix = (x, y) => x + (y - x) * f;
  const channel = (c, shift) => (c >> shift) & 255;
  const color = [16, 8, 0].reduce(
    (sum, shift) => sum + (Math.round(mix(channel(a.color, shift), channel(b.color, shift))) << shift), 0);
  return {
    x: mix(a.x, b.x),
    y: mix(a.y, b.y),
    bright: mix(a.bright, b.bright),
    dim: mix(a.dim, b.dim),
    luminosity: mix(a.luminosity, b.luminosity),
    color
  };
}

export function cssColour(colour) {
  return `#${colour.toString(16).padStart(6, "0")}`;
}

function redraw(light, { x, y, bright, dim, color, luminosity }) {
  if (typeof light.object.initializeLightSource !== "function") return;
  light.updateSource({ x, y, config: { bright, dim, luminosity, color: cssColour(color) } });
  light.object.initializeLightSource();
  canvas.perception.update({ refreshLighting: true, refreshVision: true });
}
