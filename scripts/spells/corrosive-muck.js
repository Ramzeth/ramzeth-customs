// Corrosive Muck (PF2e, rank 5, Player Core 2).
//
// Two pools of acidic slime, each a 10-foot burst, for a minute, and one more
// for every two ranks above 5. They are greater difficult terrain. Each round
// a creature starts its turn in a pool or enters one by a move action of its
// own, it takes 8d6 acid damage, a basic Reflex save against the caster's
// spell DC, and 1d6 persistent acid damage more on a critical failure — once
// a round, however many of the pools it is in. A move action is taken to be
// the creature's when it is its turn: one shoved in is burnt once its own
// turn begins there.
//
// The spell is the system's own; it needs no edit. The link in its
// description, "10-foot bursts", places all the pools, one after another. The
// card's own Save and Damage are hidden (lib/cast-card.js): no one is hurt as
// it is cast, and the module rolls both itself.
//
// The bursts become zones, as every such spell's do (lib/spell-zone.js):
// cast, tied together to the caster's effect for its minute, and hearing
// creatures enter them or begin their turn in them. Of its own:
//
// - Each pool lies on the ground under the tokens (MUCK_SHADER below, painted
//   by lib/region-picture.js): bubbling acid with a fizzing edge, no two
//   pools alike. Those that overlap run together into one, whichever cast
//   they are of; each cast's still burn by themselves. A pool splashes down
//   as it is placed, and bubbles quietly for everyone while it lasts
//   (lib/region-sound.js).
// - Being on the ground, it does not touch who is above it: a creature in the
//   air, by its token's elevation, is neither slowed nor burnt.
// - It carries PF2e's own difficult terrain, greater, by which the system's
//   ruler counts the way through it; no more where pools overlap.
// - Each creature it burns gets a card for the caster's owners and the GM,
//   with the damage as a button (lib/damage-card.js), and the persistent
//   damage of a critical failure as another.
//
// All of it runs on the active GM's client, but the placing of the pools and
// the damage, the caster's to do, and the saves, rolled from the messages by
// whoever owns each creature.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { areaOnlyCastCard } from "../lib/cast-card.js";
import { postDamageCard } from "../lib/damage-card.js";
import { playSound, preloadSounds } from "../lib/effects.js";
import { registerRegionPicture } from "../lib/region-picture.js";
import { registerRegionSound } from "../lib/region-sound.js";
import { registerSpellZone } from "../lib/spell-zone.js";

const SPELL_SLUG = "corrosive-muck";
const ICON = "icons/magic/acid/pouring-gas-smoke-liquid.webp";
const FIELD_NAME = "Corrosive Muck";
const FIELD_COLOR = "#7fc41c";

// Two pools at rank 5, and one more for every two ranks above.
const BASE_RANK = 5;
const BASE_POOLS = 2;

const DAMAGE = "8d6";
const PERSISTENT = "1d6";

// Greater difficult terrain takes two of PF2e's region behaviors, neither of
// which brings the other: "Environment Feature", by which a creature standing
// there is known to be in it, for its rules, and "Difficult Terrain", by which
// moving through it costs more on the ruler — on foot, climbing and crawling
// with it, or swimming, but not flying or burrowing. The second is Foundry's
// "Modify Movement Cost", which PF2e has renamed and set to 1, 2 or 3.
const TERRAIN = [
  { type: "environmentFeature", system: { terrain: { difficult: 2 } } },
  { type: "modifyMovementCost", system: { difficulties: { walk: 3, swim: 3 } } }
];

// The splash fills this share of its file's frame across at its widest, and
// is drawn to cover the pool, its emerald turned this many degrees of hue to
// the pool's own acid green. The pool spreads out under it.
const SPLASH_SHARE = 0.9;
const SPLASH_HUE = -35;
const SPLASH_VOLUME = 0.45;

// The recording is a quiet one: at this it is still a background.
const BUBBLING_VOLUME = 0.75;
const POOL_FADE_IN_MS = 250;

// The pool: a surface of slow swells and bubbles lit from the upper left,
// dark at the depths and bright where it runs thin, foam fizzing along its
// edge and the ground scorched just past it. The edge wanders in and out
// under the burst's own, never past it. Pools that overlap run together: one
// edge round them all, drawn in to a neck where they meet, and one surface
// under it. Lengths inside are grid squares.
const MUCK_SHADER = `
const float NECK = 0.7;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
vec2 hash2(vec2 p) { return vec2(hash(p), hash(p + 19.19)); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}

// How far a pool's liquid reaches that way, as a share of its burst's radius.
float edgeAt(vec2 dir, float seed) {
  float lobes = noise(dir * 1.6 + seed * 1.7) * 0.7 + noise(dir * 3.7 + seed * 2.9) * 0.3;
  float wobble = noise(dir * 5.0 + seed + vec2(time * 0.22, -time * 0.17));
  return 0.78 + 0.16 * lobes + 0.04 * wobble;
}

// Bubbles on a grid of cells: each swells, bursts and leaves a ring, then
// another comes up elsewhere in its cell. x: the height of the dome, y: the
// ring, zw: the slope of the dome.
vec4 bubbles(vec2 p, float cell, float rate) {
  vec2 id = floor(p / cell);
  vec4 all = vec4(0.0);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 c = id + vec2(float(i), float(j));
    float t = time * rate * (0.6 + 0.8 * hash(c + 1.7)) + hash(c + 3.3) * 10.0;
    float turn = floor(t), life = fract(t);
    if (hash(c + turn * 0.73) < 0.35) continue;
    vec2 at = (c + 0.5 + (hash2(c + turn) - 0.5) * 0.7) * cell;
    float size = cell * (0.14 + 0.24 * hash(c - turn * 0.31));
    float r = length(p - at);
    if (life < 0.8) {
      float R = max(size * sqrt(life / 0.8), 0.001);
      float q = r / R, dome = sqrt(max(1.0 - q * q, 0.0));
      if (dome * R / cell > all.x) {
        all.x = dome * R / cell;
        all.zw = -(p - at) / (R * cell * max(dome, 0.35));
      }
    } else {
      float burst = (life - 0.8) / 0.2;
      float ring = (r - size * (1.0 + 0.7 * burst)) / (0.09 * cell);
      all.y = max(all.y, exp(-ring * ring) * (1.0 - burst));
    }
  }
  return all;
}

// Foam: small round beads, so many to a square, each there for a moment in a
// place of its own.
float flecks(vec2 p, float many) {
  vec2 cell = floor(p * many), f = fract(p * many);
  float t = time * (1.5 + 2.5 * hash(cell + 5.1)) + hash(cell + 9.7) * 10.0;
  float turn = floor(t), life = fract(t);
  vec2 at = 0.5 + (hash2(cell + turn) - 0.5) * 0.4;
  float size = 0.15 + 0.15 * hash(cell + turn * 1.3);
  float there = step(0.35, hash(cell - turn * 0.57)) * (1.0 - abs(2.0 * life - 1.0));
  return (1.0 - smoothstep(size * 0.5, size, length(f - at))) * there;
}

// The swell, x, and its slope, yz: dragged about by a slow current, taken as
// the same for the points next to it that tell the slope.
vec3 swell(vec2 p) {
  vec2 current = vec2(fbm(p * 0.8 + vec2(time * 0.10, 31.7)), fbm(p * 0.8 + vec2(57.3, -time * 0.08)));
  vec2 at = p * 1.1 + current * 1.6 + vec2(-time * 0.05, time * 0.04);
  const float e = 0.022;
  float s = fbm(at);
  return vec3(s, (fbm(at + vec2(e * 1.1, 0.0)) - s) / e, (fbm(at + vec2(0.0, e * 1.1)) - s) / e);
}

void main() {
  vec2 p = vPlace;

  // the pools run together: how far inside their edge, which way is out, and
  // how far inside the bursts themselves. Each spreads from where it lands,
  // and shrinks away if it goes while others stay.
  float depth = -1000.0, within = -1000.0;
  vec2 dir = vec2(1.0, 0.0);
  for (int i = 0; i < CIRCLES; i++) {
    vec4 pool = circles[i];
    if (pool.z <= 0.0) break;
    vec2 from = p - pool.xy;
    float r = length(from);
    within = max(within, pool.z - r);
    if (r - pool.z > NECK) continue;
    vec2 away = r > 0.0 ? from / r : vec2(1.0, 0.0);
    float spread = (1.0 - pow(1.0 - clamp(lives[i].x / 0.8, 0.0, 1.0), 3.0)) * lives[i].y;
    float deep = edgeAt(away, pool.w) * pool.z * spread - r - NECK * (1.0 - spread);
    float apart = deep - depth, near = max(1.0 - abs(apart) / NECK, 0.0);
    dir = mix(dir, away, clamp(0.5 + 0.5 * apart / NECK, 0.0, 1.0));
    depth = max(depth, deep) + near * near * NECK * 0.25;
  }
  if (within <= 0.0) { gl_FragColor = vec4(0.0); return; }
  depth = min(depth, within);

  // the ground scorched round it, uneven, gone by the bursts' edge
  float scorch = exp(-max(-depth, 0.0) / 0.12) * (0.45 + 0.35 * noise(p * 6.0)) * smoothstep(0.0, 0.12, within);
  vec4 ground = vec4(vec3(0.05, 0.06, 0.01) * scorch, scorch);
  if (depth <= 0.0) { gl_FragColor = ground; return; }

  // the surface and its slope, falling away at the bank
  vec3 s = swell(p);
  vec4 big = bubbles(p, 0.62, 0.45), small = bubbles(p + 7.7, 0.27, 0.8);
  float dome = max(big.x * 2.0, small.x * 1.6), ring = max(big.y, small.y * 0.8);
  float bank = smoothstep(0.0, 0.16, depth);
  vec2 slope = (s.yz * 0.5 + big.zw * 0.55 + small.zw * 0.2) * 0.75 - dir * (1.0 - bank) * 1.3;
  vec3 n = normalize(vec3(-slope, 1.0));
  vec3 lamp = normalize(vec3(-0.5, -0.65, 0.75));
  float lit = clamp(dot(n, lamp), 0.0, 1.0);
  float shine = pow(clamp(dot(n, normalize(lamp + vec3(0.0, 0.0, 1.0))), 0.0, 1.0), 46.0);

  // its colour: dark in the depths, acid bright in the veins and the thin edge
  float vein = pow(1.0 - abs(2.0 * s.x - 1.0), 5.0);
  vec3 c = mix(vec3(0.07, 0.20, 0.02), vec3(0.30, 0.58, 0.04), smoothstep(0.25, 0.7, s.x));
  c = mix(c, vec3(0.66, 0.92, 0.13), vein * 0.45 + (1.0 - smoothstep(0.0, 0.35, depth)) * 0.4);
  c = mix(c, vec3(0.62, 0.88, 0.22), dome * 0.35);
  c *= 0.5 + 0.75 * lit;
  c += vec3(0.95, 1.0, 0.75) * shine * 0.7;
  c += vec3(0.80, 1.0, 0.45) * ring * 0.5;

  // foam fizzing along the edge, each fleck gone in a moment
  float foam = max(flecks(p, 11.0), flecks(p + 3.1, 17.0) * 0.8);
  float shore = 1.0 - smoothstep(0.02, 0.2 + 0.12 * noise(p * 3.0 + time * 0.4), depth);
  c = mix(c, vec3(0.88, 1.0, 0.62), shore * foam * 0.8);

  float alpha = smoothstep(0.0, 0.035, depth) * mix(0.8, 0.95, bank);
  gl_FragColor = vec4(c * alpha, alpha) + ground * (1.0 - alpha);
}`;

let pools = null;

export function registerCorrosiveMuck() {
  pools = registerSpellZone({
    slug: SPELL_SLUG,
    flag: "muck",
    castFlag: "muckCast",
    zone: "corrosiveMuck",
    name: FIELD_NAME,
    color: FIELD_COLOR,
    icon: ICON,
    effectSlug: "spell-effect-corrosive-muck",
    count: (rank) => BASE_POOLS + Math.floor(Math.max((rank ?? BASE_RANK) - BASE_RANK, 0) / 2),
    once: "round",
    ownMovesOnly: true,
    make: ({ scene, template }) => ({ elevation: onGround(scene, template), behaviors: terrain() }),
    on: {
      tokenMoveIn: ({ zone, token }) => burn(zone, token, "enters"),
      tokenTurnStart: ({ zone, token }) => burn(zone, token, "starts its turn in")
    }
  });
  registerRegionPicture({ test: isPool, fragment: MUCK_SHADER, fadeInMs: POOL_FADE_IN_MS });
  registerRegionSound({ test: isPool, src: ASSETS.corrosiveMuck.bubbling, volume: BUBBLING_VOLUME });
  areaOnlyCastCard(SPELL_SLUG);
  Hooks.on("createRegion", splash);
  Hooks.once("ready", preload);
  return { pools: pools.zones, endSpell: pools.endSpell };
}

function isPool(region) {
  return !!pools.zoneOf(region);
}

function report(err) {
  console.error(`${MOD} | corrosive muck`, err);
}

/* -------------------------------------------- */
/*  The pool                                    */
/* -------------------------------------------- */

// The heights a pool is met at: those standing on the ground, at the floor of
// the level it was placed on, or at 0.
function onGround(scene, template) {
  const levels = [...(template.levels ?? [])];
  const floor = levels.length === 1 ? scene.levels?.get(levels[0])?.elevation?.bottom : null;
  const bottom = Number.isFinite(floor) ? floor : 0;
  return { bottom, top: bottom + 1 };
}

function terrain() {
  return TERRAIN.map((behavior) => ({ ...behavior, name: `${FIELD_NAME}: greater difficult terrain` }));
}

function preload() {
  const { splash: src, splashSound, bubbling } = ASSETS.corrosiveMuck;
  preloadSounds([splashSound, bubbling]);
  Promise.resolve(Sequencer.Preloader.preload([src])).catch(report);
}

// A pool lands: seen and heard by everyone, from the active GM's client.
function splash(region) {
  if (game.user !== game.users.activeGM || !isPool(region)) return;
  playSound(ASSETS.corrosiveMuck.splashSound, { volume: SPLASH_VOLUME });
  if (region.parent !== canvas.scene) return;
  const { x, y, radius } = region.shapes[0];
  new Sequence().effect()
    .file(ASSETS.corrosiveMuck.splash)
    .atLocation({ x, y })
    .size((2 * radius) / region.parent.grid.size / SPLASH_SHARE, { gridUnits: true })
    .randomRotation()
    .filter("ColorMatrix", { hue: SPLASH_HUE })
    .play()
    .catch(report);
}

/* -------------------------------------------- */
/*  Its harm                                    */
/* -------------------------------------------- */

// A creature in a pool: the card asking the caster for its damage.
async function burn(zone, token, how) {
  await postDamageCard({
    caster: zone.caster ? fromUuidSync(zone.caster) : null,
    spell: zone.spell ? fromUuidSync(zone.spell) : null,
    token,
    title: FIELD_NAME,
    text: `<strong>${Handlebars.escapeExpression(token.name)}</strong> ${how} ${FIELD_NAME}.`,
    formula: DAMAGE,
    type: "acid",
    save: { statistic: "reflex", dc: zone.dc, basic: true },
    extra: `<p>Critical failure: @Damage[${PERSISTENT}[acid,persistent]] more.</p>`
  });
}
