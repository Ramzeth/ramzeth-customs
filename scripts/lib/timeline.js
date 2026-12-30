// A spell's whole show — sounds, animations, light, shaking — kept together
// on every client, however much any of them lags.
//
// The show is laid out by a function registered on every client under an id.
// Playing it sends one message: the id, the function's own data and the
// moment it starts, on the clock Foundry keeps in step with the server on
// every client, a little ahead, so that the message is there in time. From
// then on each client goes by its own copy, and one that freezes, the GM's
// included, holds up no one else.
//
// Nothing in it is a chain of waits. Every frame each part is put where it
// should be by the clock: a client that froze as a part was to begin joins it
// partway, or passes it over once it is past. The sounds are handed to the
// browser's audio at once with the times they are to play at, and keep to them
// though the page itself is frozen; the picture catches up with them.
//
// (Not Sequencer's own delay(): Sequencer counts it on the client that plays
// the sequence, and tells the others of each effect only as its time comes —
// seen on 4.3.1. A GM's lag held up the pictures on every screen, and the
// sound, counted on each, ran ahead of them.)
//
// The animations are still Sequencer's effects, each client's own: made
// ready out of sight a moment ahead, held at their first frame, and let go on
// time.

import { MOD } from "../const.js";

const SOCKET = `module.${MOD}`;

// How far ahead a show is set to start.
const LEAD_MS = 250;

// An animation is made ready this long before it is due, and is left to
// Sequencer to clear away this long after it is over and out of sight.
const PREPARE_MS = 600;
const CLEAR_AFTER_MS = 300;

// A video this far off its place is moved to it. Moving takes a slow client a
// moment, so it is looked at every CHECK_MS, and after a move left alone for
// SETTLE_MS.
const SLIP_MS = 100;
const CHECK_MS = 150;
const SETTLE_MS = 500;

// Shows by id; those running on the scene being viewed; and the animations
// asked of Sequencer, by the origin they carry, until it makes them.
const kinds = new Map();
const running = new Set();
const awaited = new Map();

// Whether the next frame is already asked for.
let framed = false;

// layOut(data) gives the parts of the show, each client working them out for
// itself; so nothing in it may be random. data is what the show was played
// with, and in it also scene, the scene it is on, and run, an id of this
// playing. Every part has atMs, when it begins, in ms from the start:
//
//   sound      a file, heard by everyone, whatever scene they view. volume;
//              fromMs, where in the file to begin; lengthMs, how much of it to
//              play, if not all; fadeOutMs, how much of that fades at the end
//   video      a file, shown until endMs or its own end, through Sequencer.
//              draw(effect) puts the Sequencer effect in its place — nothing
//              of its time.
//              rate, how fast it plays; fromMs, where in the file to begin;
//              loop, for a file that goes round; opacity, fadeInMs, fadeOutMs;
//              scale(ms), its size against its own so many ms after it began
//   run(late)  something done once, told how many ms late it is. Past endMs it
//              is not done at all
//   each(ms)   something done every frame until endMs, told the show's time.
//              done(), once it is over, or the scene is left partway: to clear
//              away what each() drew
export function registerTimeline(id, layOut) {
  kinds.set(id, layOut);
  if (kinds.size > 1) return;
  Hooks.on("createSequencerEffect", onEffect);
  Hooks.on("canvasTearDown", () => {
    for (const show of running) for (const part of show.left) leave(show, part);
    running.clear();
    awaited.clear();
  });
  Hooks.once("ready", () => {
    game.socket.on(SOCKET, (message) => { if (message?.action === "timeline") playHere(message); });
  });
}

// Plays a show for everyone. data: plain values only. With no scene there is
// only its sound. What it gives back is for the client that plays it, to do
// its own part in time:
//
//   run       the id of this playing
//   now()     the show's time, in ms
//   at(ms)    a promise of that moment
export function playTimeline(id, scene, data = {}) {
  const show = {
    id, data,
    sceneId: scene?.id ?? null,
    run: foundry.utils.randomID(),
    startsAt: game.time.serverTime + LEAD_MS
  };
  game.socket.emit(SOCKET, { action: "timeline", ...show });
  const startedAt = playHere(show);
  const now = () => performance.now() - startedAt;
  return {
    run: show.run,
    now,
    at: (ms) => new Promise((resolve) => setTimeout(resolve, Math.max(ms - now(), 0)))
  };
}

// The server's clock is read once: Foundry sets it right now and then, and a
// show must not jump with it.
function playHere({ id, data, sceneId, run, startsAt }) {
  const startedAt = performance.now() + Math.min(startsAt - game.time.serverTime, LEAD_MS);
  const scene = game.scenes.get(sceneId) ?? null;
  const layOut = kinds.get(id);
  if (!layOut) return startedAt;

  const parts = layOut({ ...data, scene, run });
  for (const part of parts) if (part.sound) schedule(part, startedAt).catch(report);
  if (!scene || !canvas.ready || canvas.scene !== scene) return startedAt;

  const show = {
    startedAt,
    left: new Set(parts.filter((p) => !p.sound).map((part, i) => ({ ...part, origin: `${MOD}.${run}.${i}` })))
  };
  running.add(show);
  nextFrame();
  return startedAt;
}

function nextFrame() {
  if (framed) return;
  framed = true;
  requestAnimationFrame(frame);
}

function report(err) {
  console.error(`${MOD} | timeline`, err);
}

/* -------------------------------------------- */
/*  Sounds                                      */
/* -------------------------------------------- */

// Through the audio context itself rather than Foundry's Sound, which begins
// and fades a sound when the page gets round to it. It goes out by the same
// interface channel, so the interface volume applies. Where the browser does
// not let the page sound yet, it would play whenever it did: it is left out.
async function schedule({ sound: src, volume, atMs, fromMs = 0, lengthMs = Infinity, fadeOutMs = 0 }, startedAt) {
  const context = game.audio.interface;
  if (context?.state !== "running") return;
  const loaded = game.audio.create({ src, context, singleton: false });
  await loaded.load();
  const { buffer } = loaded;
  if (!buffer) throw new Error(`${src} did not load`);

  const inMs = startedAt + atMs - performance.now();
  const late = Math.max(-inMs, 0);
  const length = Math.min(lengthMs, buffer.duration * 1000 - fromMs) - late;
  if (length <= 0) return;

  const starts = context.currentTime + Math.max(inMs, 0) / 1000;
  const ends = starts + length / 1000;
  const gain = new GainNode(context, { gain: volume });
  const source = new AudioBufferSourceNode(context, { buffer });
  source.connect(gain).connect(context.gainNode);
  if (fadeOutMs) {
    gain.gain.setValueAtTime(volume, Math.max(ends - fadeOutMs / 1000, starts));
    gain.gain.linearRampToValueAtTime(0, ends);
  }
  source.onended = () => gain.disconnect();
  source.start(starts, (fromMs + late) / 1000, length / 1000);
}

/* -------------------------------------------- */
/*  What is seen and done                       */
/* -------------------------------------------- */

function frame() {
  framed = false;
  const now = performance.now();
  for (const show of running) {
    const ms = now - show.startedAt;
    for (const part of show.left) {
      let more = false;
      try {
        more = part.video ? showVideo(part, ms) : act(part, ms);
      } catch (err) {
        report(err);
      }
      if (!more) leave(show, part);
    }
    if (!show.left.size) running.delete(show);
  }
  if (running.size) nextFrame();
}

// A part that is over, or cut short. Only what has begun has anything to clear
// away.
function leave(show, part) {
  show.left.delete(part);
  awaited.delete(part.origin);
  if (!part.begun) return;
  try {
    part.done?.();
  } catch (err) {
    report(err);
  }
}

// These say whether there is more of the part to come.
function act(part, ms) {
  const { atMs, endMs = Infinity, run, each } = part;
  if (ms < atMs) return true;
  if (ms >= endMs) return false;
  part.begun = true;
  if (run) run(ms - atMs);
  else each(ms);
  return !run;
}

function showVideo(part, ms) {
  const { atMs, endMs, effect } = part;
  if (ms >= endMs) {
    if (effect && !effect.destroyed) effect.visible = false;
    return false;
  }
  if (!part.asked) {
    if (ms >= atMs - PREPARE_MS) ask(part, ms);
    return true;
  }
  if (effect?.destroyed) return false;
  if (!effect?.ready) return true;
  if (!part.loop && placeOf(part, ms) >= effect.mediaDuration * 1000) {
    effect.visible = false;
    return false;
  }

  if (ms < atMs) {
    if (!part.held) effect.pauseMedia();
    part.held = true;
    return true;
  }
  if (!part.shown) {
    part.shown = true;
    part.lookAt = ms;
    effect.mediaLooping = !!part.loop;
    effect.visible = true;
  }
  keepUp(part, ms);
  if (part.held) effect.playMedia();
  part.held = false;

  const { opacity = 1, fadeInMs = 0, fadeOutMs = 0, scale } = part;
  effect.effectAlpha = opacity
    * Math.min(fadeInMs ? (ms - atMs) / fadeInMs : 1, fadeOutMs ? (endMs - ms) / fadeOutMs : 1, 1);
  if (scale) effect.spriteContainer.scale.set(scale(ms - atMs));
  return true;
}

// Has Sequencer make the effect, on this client alone. For an effect with a
// start, Sequencer's duration is where in the file it ends.
function ask(part, ms) {
  part.asked = true;
  awaited.set(part.origin, part);
  const { video, endMs, rate = 1, loop, draw } = part;
  const from = loop ? 0 : placeOf(part, ms);
  const effect = new Sequence().effect()
    .file(video)
    .origin(part.origin)
    .playbackRate(rate)
    .duration(from + (endMs - ms + CLEAR_AFTER_MS) * rate);
  if (from) effect.startTime(from);
  draw(effect);
  effect.play({ local: true }).catch(report);
}

// Sequencer has made an effect, and is about to load its file: one of ours
// stays out of sight until its time.
function onEffect(effect) {
  const part = awaited.get(effect.data?.origin);
  if (!part) return;
  awaited.delete(part.origin);
  part.effect = effect;
  effect.visible = false;
}

// Where in its file a video should be, in ms: held at its beginning until due.
function placeOf({ atMs, rate = 1, fromMs = 0 }, ms) {
  return fromMs + Math.max(ms - atMs, 0) * rate;
}

// Puts a video that has fallen behind, or run ahead, where it should be. Each
// move doubles how far off it may be before the next, so that a client too
// slow to show it at all is not kept busy moving it.
function keepUp(part, ms) {
  const { effect, rate = 1, loop } = part;
  if (loop || ms < part.lookAt) return;
  const place = placeOf(part, ms);
  part.lookAt = ms + CHECK_MS;
  part.slip ??= SLIP_MS;
  if (Math.abs(place - effect.mediaCurrentTime * 1000) <= part.slip * rate) return;
  effect.mediaCurrentTime = place / 1000;
  part.slip *= 2;
  part.lookAt = ms + SETTLE_MS;
}
