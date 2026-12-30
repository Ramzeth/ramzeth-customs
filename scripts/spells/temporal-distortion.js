// Temporal Distortion (PF2e, focus spell of the oracle, rank 1).
//
// The caster's own trouble with time passed on to a creature: a d4 says which
// of three conditions it falls into, and its Will save for how long.
//
// The spell is the system's own; it needs no edit. Its card gets a row of its
// own (lib/cast-card.js): the d4, and on a 4 the choice. The d4 is an ordinary
// roll, so Dice So Nice and Physical Play Dice have it as any other, and the
// one in the spell's text does the same. The creature saves from the card as it
// always did (lib/spell-saves.js).
//
// Once both are known, in whichever order, the whole of it plays for the table
// in one go (lib/timeline.js): three waves bend the map on their way from the
// caster to the creature (lib/lens-waves.js), and as the last strikes, the
// condition takes hold of it, each in a way of its own (CONDITIONS below, drawn
// by lib/token-shader.js) — and is put on it at that very moment, with its
// value, for as long as the spell says. On a critical success the waves slide
// off, whatever the d4 is.
//
// A save rolled anew after that — a hero point, say — only sets the condition
// right.
//
// The pictures are drawn, never kept: nothing is left on the creature but the
// condition. A creature hidden from the players gets that alone, and for a
// hidden caster the waves come from the creature itself, so that neither is
// given away.
//
// It is all played and put on by the active GM's client; the d4 is rolled by
// whoever presses it, the caster's player or the GM.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { castCardRow } from "../lib/cast-card.js";
import { giveCondition } from "../lib/condition-effect.js";
import { whenDiceLanded } from "../lib/dice-landed.js";
import { preloadSounds } from "../lib/effects.js";
import { casterOf, isCastOf } from "../lib/item-use.js";
import { lensWavesArrive, lensWavesPart } from "../lib/lens-waves.js";
import { keepSpellSaves, savesAgainst } from "../lib/spell-saves.js";
import { playTimeline, registerTimeline } from "../lib/timeline.js";
import { tokenShaderPart } from "../lib/token-shader.js";

const SLUG = "temporal-distortion";
const NAME = "Temporal Distortion";
const ICON = "systems/pf2e/icons/spells/temporal-distortion.webp";

// On the card's message: { die, condition, done }, the d4, the condition it or
// the caster picked, and how the save came out of each creature already dealt
// with, by its token's id. On the effect given: the id of that message.
const FLAG = "temporalDistortion";

// By the d4.
const CONDITIONS = ["clumsy", "enfeebled", "stupefied"];

// What the save comes to: the condition's value, for how many rounds, and how
// strongly it is seen to take hold.
const OUTCOMES = {
  success: { value: 1, rounds: 1, power: 0.6 },
  failure: { value: 1, rounds: 4, power: 1 },
  criticalFailure: { value: 3, rounds: 2, power: 1.5 }
};

// The sound is a noise pulsing every BEAT_MS, made to these moments: swelling
// as each wave leaves the caster, and again as it arrives, and rustling from
// the last of them on. The waves are a whole number of pulses apart.
const VOLUME = 0.5;
const BEAT_MS = 36.5;
const WAVES = { waveMs: 28 * BEAT_MS, gapMs: 8 * BEAT_MS };
const TAKEN_MS = lensWavesArrive(WAVES);
const TAKES_MS = 1250;
const HUE = 0.52;

// The wave going back out, when the creature is overcome, or it all slides off.
const BURSTS = {
  criticalFailure: { power: 1.25, speed: 5.0, fadeMs: 260, lastsMs: 900 },
  criticalSuccess: { power: 0.65, speed: 5.2, fadeMs: 210, lastsMs: 700 }
};

export function registerTemporalDistortion() {
  registerTimeline(SLUG, layOut);
  keepSpellSaves(SLUG);
  castCardRow(SLUG, drawRow);
  // Capturing, so that the d4 in the spell's text is seen before Foundry rolls
  // it.
  document.addEventListener("click", onClick, true);
  Hooks.on("updateChatMessage", settle);
  Hooks.once("ready", () => preloadSounds(Object.values(ASSETS.temporalDistortion)));
}

function report(err) {
  console.error(`${MOD} | ${SLUG}`, err);
  ui.notifications.error(`${NAME}: ${err.message}`);
}

/* -------------------------------------------- */
/*  The card: the d4 and the choice             */
/* -------------------------------------------- */

function drawRow(message) {
  const { die, condition } = message.getFlag(MOD, FLAG) ?? {};
  const mine = message.canUserModify(game.user, "update");
  const row = document.createElement("p");
  row.className = "rc-distortion-row";
  const button = (label, picks) => {
    const link = document.createElement("a");
    link.className = "rc-distortion";
    if (picks) link.dataset.condition = picks;
    link.textContent = label;
    row.append(link, " ");
  };

  if (condition) row.textContent = `1d4: ${die} — ${condition.capitalize()}`;
  else if (!mine) return null;
  else if (!die) button("Roll 1d4");
  else {
    row.append(`1d4: ${die} — `);
    for (const c of CONDITIONS) button(c.capitalize(), c);
  }
  return row;
}

function onClick(event) {
  const link = event.target?.closest?.("a.rc-distortion, a.inline-roll[data-formula='1d4']");
  const message = link && game.messages.get(link.closest("[data-message-id]")?.dataset.messageId);
  if (!message || !isCastOf(message, SLUG)) return;
  event.preventDefault();
  event.stopPropagation();
  const { die, condition } = message.getFlag(MOD, FLAG) ?? {};
  if (!message.canUserModify(game.user, "update")) {
    ui.notifications.warn(`${NAME}: only the caster or the GM can roll this.`);
  } else if (link.dataset.condition) {
    if (!condition) message.setFlag(MOD, FLAG, { condition: link.dataset.condition }).catch(report);
  } else if (die) {
    ui.notifications.warn(`${NAME}: the d4 has been rolled.`);
  } else {
    rollDie(message).catch(report);
  }
}

// Cards whose d4 this client is rolling.
const rolling = new Set();

async function rollDie(card) {
  if (rolling.has(card.id)) return;
  rolling.add(card.id);
  try {
    const message = await Roll.create("1d4").toMessage({ speaker: { ...card.speaker }, flavor: NAME });
    const die = message?.rolls[0]?.total;
    if (!die) return;
    await new Promise((landed) => whenDiceLanded(message, landed));
    await card.setFlag(MOD, FLAG, { die, condition: CONDITIONS[die - 1] ?? null });
  } finally {
    rolling.delete(card.id);
  }
}

/* -------------------------------------------- */
/*  What comes of it                            */
/* -------------------------------------------- */

// How each save was last dealt with here, by card and token: the message's own
// flag says the same, but only once it has gone round by the server.
const settled = new Map();

function settle(message) {
  if (game.user !== game.users.activeGM || !isCastOf(message, SLUG)) return;
  const { condition, done = {} } = message.getFlag(MOD, FLAG) ?? {};
  for (const { token, outcome } of savesAgainst(message)) {
    const key = `${message.id}.${token.id}`;
    const before = settled.get(key) ?? done[token.id];
    if (before === outcome || (!condition && outcome !== "criticalSuccess")) continue;
    settled.set(key, outcome);
    affect({ message, token, condition, outcome, again: !!before }).catch(report);
  }
}

async function affect({ message, token, condition, outcome, again }) {
  const show = again || token.hidden ? null : play(message, token, condition, outcome);
  await message.setFlag(MOD, FLAG, { done: { [token.id]: outcome } });
  await show?.at(TAKEN_MS);

  const actor = token.actor;
  if (!actor) return;
  const old = actor.itemTypes.effect.filter((e) => e.getFlag(MOD, FLAG) === message.id).map((e) => e.id);
  if (old.length) await actor.deleteEmbeddedDocuments("Item", old);
  const { value, rounds } = OUTCOMES[outcome] ?? {};
  if (!value) return;
  await giveCondition(actor, {
    condition, value, rounds,
    source: NAME,
    img: ICON,
    expiry: "turn-start",
    caster: casterOf(message),
    flags: { [MOD]: { [FLAG]: message.id } }
  });
}

function play(message, token, condition, outcome) {
  const caster = casterOf(message);
  const seen = caster && caster.parent === token.parent && !caster.hidden;
  const center = (t) => {
    const { x, y } = t.getCenterPoint();
    return { x, y };
  };
  return playTimeline(SLUG, token.parent, {
    from: center(seen ? caster : token),
    to: center(token),
    tokenId: token.id,
    condition, outcome
  });
}

/* -------------------------------------------- */
/*  What is seen and heard                      */
/* -------------------------------------------- */

// The parts of it, for lib/timeline.js.
function layOut({ scene, from, to, tokenId, condition, outcome }) {
  const { sound, resisted } = ASSETS.temporalDistortion;
  const power = OUTCOMES[outcome]?.power;
  const parts = [{ sound: power ? sound : resisted, volume: VOLUME, atMs: 0 }];
  if (!scene) return parts;
  parts.push(lensWavesPart({
    ...WAVES, from, to,
    square: scene.grid.size,
    hue: HUE,
    burst: BURSTS[outcome] ?? null
  }));
  if (power) {
    parts.push(tokenShaderPart({
      tokenId,
      atMs: TAKEN_MS,
      endMs: TAKEN_MS + TAKES_MS,
      fragment: TAKEN_SHADER,
      uniforms: CALM,
      padding: 0.6,
      at: (ms) => taken(condition, ms, power)
    }));
  }
  return parts;
}

// A creature a condition takes hold of. Nothing swings or bounces: it jerks
// from one state to another in step with the noise. Lengths are in token
// widths, from the token's centre.
//
// Clumsy: its parts no longer move at the same time, and it is torn into bands
// that are each somewhere else. Enfeebled: its strength comes away from it —
// itself as it was, at its full size, dissolving — and what is left is pale,
// wasted and trembling. Stupefied: its face runs, and others of it flicker
// about it, from a little earlier and a little later.
const TAKEN_SHADER = `
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize, outputFrame, inputClamp;
uniform vec2 center, tokenSize;
uniform float beat;               // which pulse of the noise it is
uniform float tear, wane, phase;  // clumsy, enfeebled, stupefied
uniform vec3 gone;                // how far each part of its strength has gone, 0 to 1
uniform float split;              // its colours coming apart
uniform float dark;               // the light going out of it

float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
vec4 at(vec2 p) {
  vec2 px = p * tokenSize.x + center;
  return texture2D(uSampler, clamp((px - outputFrame.xy) * inputSize.zw, inputClamp.xy, inputClamp.zw));
}
float grey(vec4 c) { return dot(c.rgb, vec3(0.30, 0.59, 0.11)); }
vec2 toss(float n, float seed) { return vec2(hash(vec2(n, seed)), hash(vec2(n, seed + 9.0))) - 0.5; }

vec2 pose(vec2 p) {
  if (wane > 0.0) {
    // thinner than it is shorter, its outline eaten in, and trembling
    float turn = atan(p.y, p.x);
    float eaten = 0.30 * noise(vec2(turn * 2.2 + 9.0, 3.0)) + 0.14 * noise(vec2(turn * 7.0, 8.0));
    p += toss(beat, 12.0) * 0.045 * wane;
    p /= vec2(1.0 - 0.36 * wane, 1.0 - 0.22 * wane);
    p *= 1.0 + wane * eaten * smoothstep(0.05, 0.45, length(p));
  }
  if (tear > 0.0) {
    // bands, thick and thin, each left where it was a moment ago
    float n = floor(beat / 2.0);
    float y = p.y * 7.0 + 3.0 * hash(vec2(n, 2.0));
    float row = floor(y) + step(0.35 + 0.4 * hash(vec2(floor(y), n)), fract(y)) * 0.5;
    float off = hash(vec2(row, n + 5.0)) - 0.5;
    p.x -= tear * off * step(0.42, hash(vec2(row, n + 1.0))) * 0.95;
    p -= tear * 0.16 * toss(n, 3.0);
  }
  if (phase > 0.0) {
    // the face runs, a little differently each time it is looked at
    float n = floor(beat / 3.0);
    vec2 w = vec2(noise(p * 5.0 + n * 3.7), noise(p * 5.0 + 40.0 + n * 2.9)) - 0.5;
    p += w * 0.34 * phase * exp(-dot(p, p) * 5.0);
  }
  return p;
}

// Seen with its reds and its blues a little apart.
vec4 seen(vec2 p) {
  vec4 c = at(p);
  if (split <= 0.0) return c;
  vec4 r = at(p - vec2(split, 0.0)), b = at(p + vec2(split, 0.0));
  return vec4(r.r, c.g, b.b, max(c.a, max(r.a, b.a) * 0.75));
}

void main() {
  vec2 p = (vTextureCoord * inputSize.xy + outputFrame.xy - center) / tokenSize.x;
  vec4 c = seen(pose(p));

  // what is left of it, pale
  if (wane > 0.0) c.rgb = mix(c.rgb, vec3(0.86, 0.93, 0.90) * (0.92 * grey(c) + 0.10 * c.a), min(0.88 * wane, 1.0));

  // its strength, coming away in patches, the last of it as wisps
  float body = c.a;
  for (int i = 0; i < 3; i++) {
    float t = i == 0 ? gone.x : i == 1 ? gone.y : gone.z;
    if (t <= 0.0 || t >= 1.0) continue;
    float n = float(i) * 5.0;
    vec2 drift = vec2(noise(p * 4.0 + n), noise(p * 4.0 + 30.0 + n)) - 0.5;
    vec2 q = p / (1.0 + 0.42 * (1.0 - (1.0 - t) * (1.0 - t))) + drift * 0.30 * t;
    vec4 o = at(q);
    float left = smoothstep(t * 1.15 - 0.20, t * 1.15 + 0.10, noise(q * 7.0 + n) * 0.65 + noise(q * 17.0 + n) * 0.35)
      * smoothstep(0.0, 0.08, t);
    vec3 was = mix(o.rgb, vec3(1.0, 0.45, 0.38) * (1.2 * grey(o) + 0.07 * o.a), 0.35 + 0.55 * t);
    float k = left * (0.85 - 0.45 * t) * (1.0 - 0.80 * body);
    c.rgb += was * k * (1.0 - 0.5 * c.a);
    c.a = max(c.a, o.a * k);
  }

  // others of it, there for an instant and gone
  if (phase > 0.0) {
    c *= 1.0 - 0.35 * phase * step(0.5, hash(vec2(beat, 21.0)));
    for (int i = 0; i < 3; i++) {
      float n = float(i), k = floor((beat + n) / 3.0);
      vec2 d = toss(k + n * 31.0, 4.0) * vec2(0.95, 0.55) * phase;
      vec4 o = at(pose(p - d));
      vec3 hue = i == 0 ? vec3(1.00, 0.34, 0.28) : i == 1 ? vec3(0.60, 0.42, 1.00) : vec3(0.72, 0.78, 0.86);
      float there = phase * step(0.38, hash(vec2(beat, 30.0 + n))) * 0.55;
      c += vec4(mix(o.rgb, hue * (grey(o) * 1.25 + 0.05 * o.a), 0.8), o.a) * min(there, 0.7) * (1.0 - c.a * 0.55);
    }
  }

  c.rgb *= 1.0 - dark;
  gl_FragColor = c;
}`;

const CALM = { beat: 0, tear: 0, wane: 0, phase: 0, gone: [0, 0, 0], split: 0, dark: 0 };

const clamp = (x) => Math.min(Math.max(x, 0), 1);
const ramp = (x, a, b) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

// By chance, but the same on every client.
const chance = (n) => {
  const x = Math.sin(n * 127.1 + 3.7) * 43758.5453;
  return x - Math.floor(x);
};

// The shader's settings, so many ms after the last wave struck.
function taken(condition, ms, power) {
  const beat = Math.floor(ms / BEAT_MS);
  const u = beat * BEAT_MS / TAKES_MS;
  // It comes at once, and lets go in fits: now gone, now back, ever weaker.
  const ease = 1 - ramp(u, 0.42, 1);
  const back = u < 0.36 || chance(beat >> 1) < 0.30 + 0.75 * ease;
  const hold = ease * (back ? 1 : 0.12);
  const struck = Math.exp(-ms / 60);
  const look = {
    ...CALM, beat,
    split: (0.030 * hold + 0.05 * struck) * power,
    dark: 0.55 * struck
  };
  if (condition === "clumsy") look.tear = 0.46 * power * hold;
  else if (condition === "stupefied") look.phase = Math.min(0.62 + 0.36 * power, 1.15) * hold;
  else {
    // Three times a part of its strength is torn from it, and it is less each
    // time; then it slowly gathers itself.
    const since = [0, 6, 12].map((beats) => ms - beats * BEAT_MS);
    look.gone = since.map((s) => clamp(s / 640));
    const lost = 0.45 * ramp(since[0], 0, 70) + 0.32 * ramp(since[1], 0, 70) + 0.23 * ramp(since[2], 0, 70);
    look.wane = lost * Math.min(0.62 + 0.38 * power, 1.15) * (1 - ramp(ms / TAKES_MS, 0.70, 1));
    look.split *= 0.4;
  }
  return look;
}
