// Awaken Entropy (PF2e, rank 6, Dark Archive).
//
// A 10-foot burst where time runs to its end for a minute, sustained. Any
// creature that enters it or begins its turn in it takes 8d6 void damage, a
// basic Fortitude save against the caster's spell DC — force instead, if it
// does not take void damage. Each turn after the first, sustaining it grows
// it: 10 feet more of radius, to 40, and a step up in damage die, to d12.
//
// The spell is forked into Ramzeth Spells without its two variants — void,
// and force for the immune — since the module picks the damage type for each
// creature. Its save and damage stay as the system has them, but its chat
// card keeps only PF2e's button for the 10-foot burst (lib/cast-card.js): the
// module rolls the damage and the save itself.
//
// The burst becomes a zone, as every such spell's does (lib/spell-zone.js):
// cast, tied to the caster's effect for its minute — let lapse in PF2e Auto
// Action Tracker, it ends the zone — and hearing creatures enter it, passing
// through included, or begin their turn in it, once a turn at most. Creatures
// standing in it when it appears, or that it grows over, are first hurt when
// their turn begins. Of its own:
//
// - The map in it blurs, fades and darkens as if decaying (ENTROPY_SHADER
//   below, drawn by lib/region-shader.js), more with each step the spell
//   grows. On the ground in it lies a portal of violet energy round a dark
//   core, the spell's own picture — JB2A's, drawn under the tokens by
//   lib/region-picture.js — its ring at the zone's edge, growing with it.
// - Each creature it touches gets a card for the caster's owners and the GM,
//   with a button that rolls the damage — the caster's to roll, as for any of
//   their spells. The roll is posted as a PF2e damage message whose target is
//   that creature, carrying the save for PF2e Toolbelt's target helper: the
//   save is rolled from the message, and the damage applied from it, by the
//   same buttons as any spell's (lib/damage-card.js).
// - Sustaining it through the tracker grows it (lib/sustain.js).
//
// All of it runs on the active GM's client, but the damage, rolled by whoever
// owns the caster, and the saves, rolled from the messages by whoever owns
// each creature.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { areaOnlyCastCard } from "../lib/cast-card.js";
import { postDamageCard } from "../lib/damage-card.js";
import { registerRegionPicture } from "../lib/region-picture.js";
import { registerRegionShader } from "../lib/region-shader.js";
import { registerSpellZone, turnKey } from "../lib/spell-zone.js";
import { onSustain } from "../lib/sustain.js";

const SPELL_SLUG = "awaken-entropy";
const ICON = "systems/pf2e/icons/spells/awaken-entropy.webp";
const FIELD_NAME = "Awaken Entropy";
const FIELD_COLOR = "#6b3fa0";

// 8d6 at rank 6 and a die more for each rank above. Each growth adds the
// starting radius again and steps the die up, three times at most.
const BASE_RANK = 6;
const BASE_DICE = 8;
const DICE = [6, 8, 10, 12];
const MAX_STAGE = DICE.length - 1;

// The portal's ring reaches this share of its file's frame across, measured
// on the file; the flares round it reach past. The file is drawn so that the
// ring meets the zone's edge, and half see-through, so the map shows through
// its dark core.
const PORTAL_RING = 0.8;
const PORTAL_OPACITY = 0.6;

// What the zone looks like: the map decaying. It blurs, its colour drains
// towards a dusky violet grey, and it darkens — not evenly, but in patches
// that creep slowly across it — easing in from the edge, where a faint violet
// rim marks the zone on the map. Each stage it grows, the blur widens and the
// zone darkens and greys further, the map still plain to read through it at
// the last. Nothing in it turns: Stagnate Time's field already swirls.
// The shader is given the stage, eased between steps, as it grows.
const ENTROPY_SHADER = `
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;
uniform vec4 inputClamp;
uniform vec2 center;
uniform float radius;
uniform float time;
uniform float fade;
uniform float stage;
uniform float blur, blurGrowth;
uniform float drain, darken, darkGrowth;
uniform float patchScale, patchSpeed, patchStrength;
uniform float rimWidth, rimGlow;
uniform vec3 tint, deep, glow;

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
             mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x), u.y);
}
float fbm(vec2 p) {
  float v = 0.0, a = 0.5;
  for (int i = 0; i < 4; i++) { v += a * noise(p); p = p * 2.03 + 17.0; a *= 0.5; }
  return v;
}
vec4 at(vec2 px) {
  vec2 uv = (px - outputFrame.xy) * inputSize.zw;
  return texture2D(uSampler, clamp(uv, inputClamp.xy, inputClamp.zw));
}

void main() {
  vec4 base = texture2D(uSampler, vTextureCoord);
  vec2 px = vTextureCoord * inputSize.xy + outputFrame.xy;
  vec2 d = px - center;
  float r = length(d);
  if (r >= radius || fade <= 0.0) { gl_FragColor = base; return; }
  float q = r / radius;
  float s = stage / 3.0;
  float start = radius / (stage + 1.0);

  // decay setting in from the rim, in patches that creep slowly
  float inner = smoothstep(1.0, 0.7, q);
  float patch = fbm(d / start * patchScale + vec2(time * patchSpeed, -time * patchSpeed * 0.7));
  float amount = clamp(fade * inner * (1.0 + patchStrength * (patch - 0.5) * 2.0), 0.0, 1.0);

  // blurred over a disc that widens each stage, sampled in a golden-angle
  // spiral turned at random for each pixel, so the samples blur into grain
  // rather than rings
  float reach = blur * start * (1.0 + blurGrowth * s) * amount;
  float spin = hash(floor(px)) * 6.2831853;
  vec4 col = vec4(0.0);
  for (int i = 0; i < 20; i++) {
    float fi = float(i) + 0.5;
    float a = fi * 2.39996323 + spin;
    col += at(px + vec2(cos(a), sin(a)) * sqrt(fi / 20.0) * reach);
  }
  col /= 20.0;

  // drained of colour, towards the void's
  float grey = dot(col.rgb, vec3(0.299, 0.587, 0.114));
  col.rgb = mix(col.rgb, grey * mix(tint, deep, s), clamp(drain * (0.6 + 0.4 * s) * amount, 0.0, 1.0));

  // darkened, more each stage
  col.rgb *= 1.0 - clamp(darken * (0.3 + darkGrowth * s) * amount, 0.0, 0.92);

  // a faint rim where the zone meets the map
  float edge = smoothstep(1.0 - rimWidth, 1.0, q);
  col.rgb = mix(col.rgb, glow, edge * (1.0 - edge) * 4.0 * rimGlow * fade);
  float blend = 1.0 - smoothstep(0.96, 1.0, q);
  gl_FragColor = mix(base, col, blend);
}`;

// Chosen from rendered previews of the four stages. blur: how wide the blur
// is, as a share of the starting radius, and blurGrowth how much wider by
// the last stage. drain, darken, darkGrowth: how much colour drains, how dark
// it goes, and how much darker by the last stage. patch…: the patches of
// decay — how many across the starting radius, how fast they creep, how
// uneven they make it. rim…: the rim's width and strength. tint, deep and
// glow: the colour the map drains to at first and at the last, and the rim's.
const ENTROPY_LOOK = {
  blur: 0.03, blurGrowth: 1.0,
  drain: 0.45, darken: 0.35, darkGrowth: 0.35,
  patchScale: 1.5, patchSpeed: 0.04, patchStrength: 0.35,
  rimWidth: 0.1, rimGlow: 0.3,
  tint: [0.8, 0.74, 0.88], deep: [0.62, 0.52, 0.72], glow: [0.55, 0.38, 0.85]
};

let zones = null;

export function registerAwakenEntropy() {
  zones = registerSpellZone({
    slug: SPELL_SLUG,
    flag: "entropy",
    castFlag: "entropyCast",
    zone: "awakenEntropy",
    name: FIELD_NAME,
    color: FIELD_COLOR,
    icon: ICON,
    effectSlug: "spell-effect-awaken-entropy",
    tracked: true,
    make: makeZone,
    on: {
      tokenMoveIn: ({ zone, token }) => askDamage(zone, token, "enters"),
      tokenTurnStart: ({ zone, token }) => askDamage(zone, token, "begins its turn in")
    }
  });
  registerRegionShader({
    test: isField,
    fragment: ENTROPY_SHADER,
    uniforms: { ...ENTROPY_LOOK, stage: 0 },
    uniformsFor: (region) => ({ stage: fieldOf(region)?.stage ?? 0 })
  });
  registerRegionPicture({ test: isField, src: ASSETS.awakenEntropy.portal, share: PORTAL_RING, opacity: PORTAL_OPACITY });
  onSustain(SPELL_SLUG, sustained);
  areaOnlyCastCard(SPELL_SLUG);
  Hooks.on("canvasReady", sweepOldPortals);
  return { fields: zones.zones, grow, endSpell: zones.endSpell };
}

function fieldOf(region) {
  return zones.zoneOf(region);
}

function isField(region) {
  return !!fieldOf(region);
}

function report(err) {
  console.error(`${MOD} | awaken entropy`, err);
  ui.notifications.error(`${FIELD_NAME}: ${err.message}`);
}

// The zone's own part: its growth. A template placed again from the same card
// moves the zone as grown as it was.
function makeZone({ scene, shape, earlier }) {
  const stage = earlier?.stage ?? 0;
  return {
    radius: shape.radius * (stage + 1),
    data: { stage, baseRadius: shape.radius, castTurn: turnKey(scene), grownTurn: null }
  };
}

/* -------------------------------------------- */
/*  The zone's harm                             */
/* -------------------------------------------- */

// Void harms what lives; a creature healed by it, as the undead are, or
// immune to it, as constructs are, takes force instead.
function takesVoid(actor) {
  if (actor.isAffectedBy && !actor.isAffectedBy("void")) return false;
  return !(actor.attributes?.immunities ?? []).some((i) => i.type === "void");
}

// The card asking the caster for the damage (lib/damage-card.js), with the
// damage as it stands now: the dice of the zone's present stage, the type for
// this creature.
async function askDamage(field, token, how) {
  const caster = field.caster ? fromUuidSync(field.caster) : null;
  const spell = field.spell ? fromUuidSync(field.spell) : null;
  const dice = BASE_DICE + Math.max((field.rank ?? BASE_RANK) - BASE_RANK, 0);
  const die = DICE[Math.min(field.stage ?? 0, MAX_STAGE)];
  await postDamageCard({
    caster,
    spell,
    token,
    title: FIELD_NAME,
    text: `<strong>${Handlebars.escapeExpression(token.name)}</strong> ${how} ${FIELD_NAME}.`,
    formula: `${dice}d${die}`,
    type: takesVoid(token.actor) ? "void" : "force",
    save: { statistic: "fortitude", dc: field.dc, basic: true }
  });
}

/* -------------------------------------------- */
/*  Sustaining: the zone grows                  */
/* -------------------------------------------- */

// The caster sustains the spell, through PF2e Auto Action Tracker: their
// zones grow.
async function sustained({ actor }) {
  for (const scene of game.scenes) {
    for (const region of zones.zones(scene)) {
      if (fieldOf(region).caster === actor.uuid) await grow(region).catch(report);
    }
  }
}

// The first time the spell is sustained each turn after the one it was cast
// in, the zone grows a step, up to the last: its radius by the starting one
// again, its damage die by a size. Returns whether it grew.
async function grow(region) {
  const field = fieldOf(region);
  if (!field) return false;
  const turn = turnKey(region.parent);
  if (turn && (turn === field.castTurn || turn === field.grownTurn)) return false;
  if (field.stage >= MAX_STAGE) return false;

  const stage = field.stage + 1;
  const shape = region.shapes[0];
  await region.update({
    shapes: [{ type: "circle", x: shape.x, y: shape.y, radius: field.baseRadius * (stage + 1), hole: false }],
    [`flags.${MOD}.entropy.stage`]: stage,
    [`flags.${MOD}.entropy.grownTurn`]: turn
  });

  const caster = field.caster ? fromUuidSync(field.caster) : null;
  const feet = Math.round(field.baseRadius * (stage + 1) / region.parent.grid.size * region.parent.grid.distance);
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: caster ?? undefined }),
    content: `<p><strong>${FIELD_NAME}</strong> grows: a ${feet}-foot burst, d${DICE[stage]} damage dice.</p>`
  });
  return true;
}

/* -------------------------------------------- */
/*  Portals of earlier versions                 */
/* -------------------------------------------- */

// Portals an earlier version of the module played as persistent Sequencer
// effects, named after their zones, are ended on the scene the active GM
// loads: Sequencer's effects below the tokens erase the tokens' borders, bars
// and names over them, and the portal is now drawn by lib/region-picture.js.
function sweepOldPortals() {
  if (game.user !== game.users.activeGM || !canvas.scene || !globalThis.Sequencer) return;
  for (const effect of Sequencer.EffectManager.getEffects({ sceneId: canvas.scene.id })) {
    const name = effect.data?.name ?? "";
    if (name.startsWith(`${MOD}-entropy-`)) Sequencer.EffectManager.endEffects({ name }).catch(report);
  }
}
