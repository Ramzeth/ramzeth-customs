// Awaken Entropy (PF2e, rank 6, Dark Archive).
//
// A 10-foot burst where time runs to its end for a minute, sustained. Any
// creature that enters it or begins its turn in it takes 8d6 void damage, a
// basic Fortitude save against the caster's spell DC — force instead, if it
// does not take void damage. Each turn after the first, sustaining it grows
// it: 10 feet more of radius, to 40, and a step up in damage die, to d12.
//
// The spell is the system's own; it needs no edit. Its chat card carries
// PF2e's template button, and placing the template sets everything up:
//
// - The template is swapped for a zone: a region of the same circle, hidden
//   from everyone, where the map is drawn into a slow vortex of decay
//   (ENTROPY_SHADER below, drawn by lib/region-shader.js) that darkens
//   towards the void as the spell grows. The template is not kept, because a
//   target helper set to remove templates after picking targets would take
//   the spell down with it.
// - The zone hears through Foundry's own region events (lib/region-events.js)
//   when a creature moves into it — passing through included — or begins its
//   turn in it; a creature is hurt by it once a turn at most, in an
//   encounter. Creatures standing in it when it appears, or that it grows
//   over, are first hurt when their turn begins.
// - Each time, the damage is rolled and posted as a PF2e damage message whose
//   target is that creature, carrying the save for PF2e Toolbelt's target
//   helper: the save is rolled from the message, and the damage applied from
//   it, by the same buttons as any spell's.
// - The caster gets the spell's effect for its minute. When the effect ends —
//   run out, removed by hand, or let lapse in PF2e Auto Action Tracker — the
//   zone goes; when the zone is removed by hand, the effect goes with it.
//   Sustaining it through the tracker grows it (lib/sustain.js).
//
// The caster's effect runs on a PF2e timer and is removed by PF2e when it runs
// out, never by the module: both would delete it at the turn change, and the
// second deletion fails.
//
// All of it runs on the active GM's client, but the saves, rolled from the
// messages by whoever owns each creature.

import { MOD } from "../const.js";
import { registerZone, zoneBehavior } from "../lib/region-events.js";
import { registerRegionShader } from "../lib/region-shader.js";
import { onSustain } from "../lib/sustain.js";

const SPELL_SLUG = "awaken-entropy";
const SLUG = `origin:item:slug:${SPELL_SLUG}`;
const ICON = "systems/pf2e/icons/spells/awaken-entropy.webp";
const FIELD_NAME = "Awaken Entropy";
const FIELD_COLOR = "#6b3fa0";
const ZONE = "awakenEntropy";

// Deleting a zone or the caster's effect because the other has gone; the
// hooks that tie the two together leave such deletions alone.
const ENDING = `${MOD}EntropyEnding`;

// 8d6 at rank 6 and a die more for each rank above. Each growth adds the
// starting radius again and steps the die up, three times at most.
const BASE_RANK = 6;
const BASE_DICE = 8;
const DICE = [6, 8, 10, 12];
const MAX_STAGE = DICE.length - 1;

// What the zone looks like. The map inside is wrung round and drawn in
// towards the centre, drained of colour and darkened; spiral arms of violet
// turn slowly inward, frayed, with motes of dust drawn along them; at the
// heart a hole of void opens, ringed in a violet glow, and the rim glows
// faintly where the zone meets the map. Each stage it grows, it darkens
// further towards the void — the drained ground blacker, the hole wider, the
// arms turning faster — until the last is a funnel almost black within its
// violet rim. The shader is given the stage, eased between steps, as it
// grows.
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
uniform float twist, pull, decay, darken;
uniform float armCount, armTight, armSpeed, armStrength, speedUp;
uniform float eyeSize, eyeGrowth;
uniform float rimWidth, rimGlow;
uniform float moteCount, moteSpeed, moteGlow;
uniform vec3 violet, deep, glow;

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
vec2 turn(vec2 p, float a) { float s = sin(a), c = cos(a); return vec2(c * p.x - s * p.y, s * p.x + c * p.y); }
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
  float k = 1.0 - q;
  float s = stage / 3.0;
  float speed = armSpeed * (1.0 + speedUp * stage);
  float ang = atan(d.y, d.x);

  // the map wrung round and drawn in towards the centre
  float tw = fade * twist * (1.0 + 0.6 * s) * k * k * (1.0 + 0.08 * sin(time * 0.6));
  vec2 p = turn(d, tw) * (1.0 + pull * fade * k * (0.6 + 0.4 * s));
  vec4 col = at(center + p);

  // drained and darkened towards the centre, more so each stage
  float grey = dot(col.rgb, vec3(0.299, 0.587, 0.114));
  float drain = fade * decay * smoothstep(1.0, 0.15, q);
  col.rgb = mix(col.rgb, grey * mix(violet, deep, s) * 1.6, drain);
  col.rgb *= 1.0 - fade * darken * (0.3 + 0.7 * s) * smoothstep(1.0, mix(0.0, 0.55, s), q);

  // spiral arms turning slowly inward, frayed
  float spiral = ang * armCount + log(max(q, 0.002)) * armTight - time * speed;
  float fray = fbm(turn(d / radius, time * speed * 0.15) * 3.0);
  float band = 0.5 + 0.5 * sin(spiral + 4.0 * fray);
  band = smoothstep(0.5, 1.0, band) * smoothstep(1.0, 0.7, q) * smoothstep(0.0, 0.3, q);
  col.rgb = mix(col.rgb, mix(violet, deep, s * 0.8), band * armStrength * fade);

  // motes of dust drawn in along the spiral
  vec2 m = vec2((ang / 6.2831853 + 0.5) * moteCount, log(max(q, 0.002)) * 4.0 + time * moteSpeed * (1.0 + 0.5 * s));
  m.x += m.y * 0.35;
  vec2 cell = floor(m);
  float h = hash(cell);
  vec2 spot = vec2(hash(cell + 3.1), hash(cell + 7.7)) * 0.6 + 0.2;
  float mote = step(0.75, h) * (1.0 - smoothstep(0.05, 0.16, length(fract(m) - spot)));
  col.rgb += glow * mote * moteGlow * smoothstep(1.0, 0.6, q) * smoothstep(0.0, 0.15, q) * fade;

  // the void at the heart, opening wider each stage, ringed in glow
  float eye = eyeSize * (1.0 + eyeGrowth * s);
  float hole = 1.0 - smoothstep(eye * 0.5, eye, q);
  float lip = smoothstep(eye * 1.6, eye, q) * (1.0 - hole);
  col.rgb = mix(col.rgb, deep * 0.12, hole * fade);
  col.rgb = mix(col.rgb, glow, lip * 0.55 * (1.0 - 0.45 * s) * fade);

  // the rim, glowing faintly and fading into the map outside
  float edge = smoothstep(1.0 - rimWidth, 1.0, q);
  col.rgb = mix(col.rgb, glow, edge * (1.0 - edge) * 4.0 * rimGlow * fade * (0.7 + 0.3 * sin(ang * 7.0 - time * speed * 3.0)));
  float blend = 1.0 - smoothstep(0.96, 1.0, q);
  gl_FragColor = mix(base, col, blend);
}`;

// Chosen from rendered previews of the four stages. Lengths are shares of the
// radius, so the look holds at any zoom and size. twist and pull: how far the
// map is wrung round and drawn in. decay and darken: how much colour drains,
// and how dark it goes. arm…: the spiral arms — how many, how tightly wound,
// how fast they turn, how strongly they show, how much faster each stage.
// eye…: the hole's size, and how much it widens by the last stage. rim…: the
// glowing rim's width and strength. mote…: the dust — how many lanes of it,
// how fast it is drawn in, how bright. violet, deep and glow: the colours of
// the arms, of the void, and of the light about it.
const ENTROPY_LOOK = {
  twist: 2.2, pull: 0.25, decay: 0.75, darken: 0.8,
  armCount: 3, armTight: 2.5, armSpeed: 0.35, armStrength: 0.45, speedUp: 0.35,
  eyeSize: 0.12, eyeGrowth: 1.0,
  rimWidth: 0.12, rimGlow: 0.45,
  moteCount: 24, moteSpeed: 0.6, moteGlow: 0.7,
  violet: [0.42, 0.2, 0.62], deep: [0.1, 0.02, 0.16], glow: [0.62, 0.38, 1.0]
};

export function registerAwakenEntropy() {
  registerRegionShader({
    test: isField,
    fragment: ENTROPY_SHADER,
    uniforms: { ...ENTROPY_LOOK, stage: 0 },
    uniformsFor: (region) => ({ stage: fieldOf(region)?.stage ?? 0 })
  });
  registerZone(ZONE, {
    tokenMoveIn: (event, region) => strike(region, event.data.token, "enters"),
    tokenTurnStart: (event, region) => strike(region, event.data.token, "begins its turn in", event.data.combat)
  });
  onSustain(SPELL_SLUG, sustained);
  Hooks.on("createRegion", onTemplatePlaced);
  Hooks.on("deleteRegion", onFieldDeleted);
  Hooks.on("deleteItem", onSpellEffectDeleted);
  Hooks.on("updateCombat", onCombatUpdated);
  return { fields, grow, endSpell };
}

function fieldOf(region) {
  return region.getFlag(MOD, "entropy") ?? null;
}

function isField(region) {
  return !!fieldOf(region);
}

function fields(scene = canvas.scene) {
  return scene?.regions.filter(isField) ?? [];
}

function spellEffect(actor, castId) {
  return actor?.items.find((i) => i.getFlag(MOD, "entropyCast") === castId) ?? null;
}

function report(err) {
  console.error(`${MOD} | awaken entropy`, err);
  ui.notifications.error(`${FIELD_NAME}: ${err.message}`);
}

// The encounter running on a scene, and where it stands: a turn's key, or
// null outside an encounter.
function turnKey(scene, combat = null) {
  combat ??= game.combats.find((c) => c.started && c.scene === scene) ?? null;
  return combat?.started ? `${combat.id}.${combat.round}.${combat.turn}` : null;
}

/* -------------------------------------------- */
/*  Casting: template to zone                   */
/* -------------------------------------------- */

// The caster's spell DC, from the spellcasting the spell was cast through;
// failing that, the actor's own spell DC.
function spellDC(spell, caster) {
  return spell?.spellcasting?.statistic?.dc?.value ?? caster?.system?.attributes?.spellDC?.value ?? null;
}

function onTemplatePlaced(region) {
  if (game.user !== game.users.activeGM) return;
  if (!(region.flags?.pf2e?.origin?.rollOptions ?? []).includes(SLUG)) return;
  if (!region.shapes?.[0]?.radius) return;
  castField(region).catch(report);
}

async function castField(template) {
  const scene = template.parent;
  const origin = template.flags.pf2e.origin;
  const castId = template.flags.pf2e.messageId ?? foundry.utils.randomID();
  const shape = template.shapes[0];

  const caster = origin.actor ? await fromUuid(origin.actor) : null;
  const spell = origin.uuid ? await fromUuid(origin.uuid) : null;
  const dc = spellDC(spell, caster);
  if (dc === null) ui.notifications.warn(`${FIELD_NAME}: could not find the caster's spell DC.`);

  // A template placed again from the same card moves the zone, as grown as
  // it was.
  const earlier = fields(scene).filter((f) => fieldOf(f).castId === castId);
  const stage = earlier.length ? fieldOf(earlier[0]).stage : 0;
  if (earlier.length) await scene.deleteEmbeddedDocuments("Region", earlier.map((f) => f.id), { [ENDING]: true });

  await scene.createEmbeddedDocuments("Region", [{
    name: FIELD_NAME,
    color: FIELD_COLOR,
    shapes: [{ type: "circle", x: shape.x, y: shape.y, radius: shape.radius * (stage + 1), hole: false }],
    visibility: CONST.REGION_VISIBILITY.LAYER,
    behaviors: [zoneBehavior(ZONE)],
    flags: {
      [MOD]: {
        entropy: {
          castId,
          caster: origin.actor ?? null,
          spell: origin.uuid ?? null,
          dc,
          rank: origin.castRank ?? BASE_RANK,
          stage,
          baseRadius: shape.radius,
          castTurn: turnKey(scene),
          grownTurn: null
        }
      }
    }
  }]);
  await template.delete();

  // The spell's origin on the effect is what PF2e Auto Action Tracker looks
  // for when the spell is let lapse: it deletes the effect, and the zone goes
  // with it.
  if (caster && !spellEffect(caster, castId)) {
    await caster.createEmbeddedDocuments("Item", [{
      type: "effect",
      name: `Spell Effect: ${FIELD_NAME}`,
      img: ICON,
      system: {
        slug: "spell-effect-awaken-entropy",
        level: { value: origin.castRank ?? BASE_RANK },
        duration: { value: 1, unit: "minutes", expiry: "turn-start", sustained: false },
        tokenIcon: { show: true }
      },
      flags: {
        [MOD]: { entropyCast: castId },
        ...(origin.uuid ? { pf2e: { origin: { uuid: origin.uuid } } } : {})
      }
    }]);
  }
}

/* -------------------------------------------- */
/*  The zone's harm                             */
/* -------------------------------------------- */

// Who has been hurt this turn: zone and token, to the turn's key.
const struck = new Map();

// A creature entering the zone, or beginning its turn in it. Once a turn at
// most, in an encounter; outside one, every time.
async function strike(region, token, how, combat = null) {
  const field = fieldOf(region);
  const actor = token?.actor;
  if (!field || !actor?.isOfType("creature") || actor.isDead) return;
  const turn = turnKey(region.parent, combat);
  const key = `${region.id}.${token.id}`;
  if (turn) {
    if (struck.get(key) === turn) return;
    struck.set(key, turn);
  }
  await postDamage(region, field, token, how).catch(report);
}

// Void harms what lives; a creature healed by it, as the undead are, or
// immune to it, as constructs are, takes force instead.
function takesVoid(actor) {
  if (actor.isAffectedBy && !actor.isAffectedBy("void")) return false;
  return !(actor.attributes?.immunities ?? []).some((i) => i.type === "void");
}

// The damage, rolled once for this creature and posted as the caster's spell
// damage, with the creature as its target and the basic Fortitude save it
// attempts, for PF2e Toolbelt's target helper to offer: the owner rolls the
// save from the message, and the damage is applied from it as halved,
// doubled or full. The save lies in the message's flags under the helper's
// own key, which is the helper's data, not a published interface: should it
// change, the message is still a plain PF2e damage roll, applied by hand.
async function postDamage(region, field, token, how) {
  const DamageRoll = CONFIG.Dice.rolls.find((R) => R.name === "DamageRoll");
  if (!DamageRoll) throw new Error("PF2e's damage roll is not available.");
  const caster = field.caster ? fromUuidSync(field.caster) : null;
  const spell = field.spell ? fromUuidSync(field.spell) : null;
  const dice = BASE_DICE + Math.max((field.rank ?? BASE_RANK) - BASE_RANK, 0);
  const die = DICE[Math.min(field.stage ?? 0, MAX_STAGE)];
  const type = takesVoid(token.actor) ? "void" : "force";
  const roll = await new DamageRoll(`${dice}d${die}[${type}]`).evaluate();
  const traits = spell?.system?.traits?.value ?? [];
  const name = Handlebars.escapeExpression(token.name);

  await roll.toMessage({
    speaker: ChatMessage.getSpeaker({ actor: caster ?? undefined }),
    flavor: `<h4 class="action"><strong>${FIELD_NAME}</strong></h4><p>${name} ${how} the entropic zone.</p>`,
    flags: {
      pf2e: {
        context: {
          type: "damage-roll",
          sourceType: "save",
          actor: caster?.id ?? null,
          domains: ["damage", "spell-damage"],
          options: spell?.getRollOptions?.("item") ?? [],
          traits: [...traits, type],
          notes: [],
          secret: false,
          rollMode: "publicroll"
        },
        ...(spell ? { origin: { ...spell.getOriginData(), castRank: field.rank } } : {})
      },
      "pf2e-toolbelt": {
        targetHelper: {
          targets: [token.uuid],
          saveVariants: { null: { dc: field.dc, basic: true, statistic: "fortitude" } },
          options: ["damaging-effect"],
          traits,
          author: caster?.uuid ?? null,
          item: spell?.uuid ?? null
        }
      },
      [MOD]: { entropyStrike: { region: region.uuid, token: token.uuid } }
    }
  }, { rollMode: "publicroll" });
}

/* -------------------------------------------- */
/*  Sustaining: the zone grows                  */
/* -------------------------------------------- */

// The caster sustains the spell, through PF2e Auto Action Tracker: their
// zones grow.
async function sustained({ actor }) {
  for (const scene of game.scenes) {
    for (const region of fields(scene)) {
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
/*  The spell's end                             */
/* -------------------------------------------- */

// The zone and the effect of one cast, whichever is left.
async function endSpell(castId, { scene = canvas.scene } = {}) {
  const gone = fields(scene).filter((f) => fieldOf(f).castId === castId);
  const casterUuid = gone[0] ? fieldOf(gone[0]).caster : null;
  if (gone.length) await scene.deleteEmbeddedDocuments("Region", gone.map((f) => f.id), { [ENDING]: true });
  const effect = spellEffect(casterUuid ? fromUuidSync(casterUuid) : null, castId);
  if (effect) await effect.delete({ [ENDING]: true });
}

// The caster's effect is gone — run out, deleted by hand, or let lapse.
function onSpellEffectDeleted(item, options) {
  if (options?.[ENDING] || game.user !== game.users.activeGM) return;
  const castId = item.getFlag(MOD, "entropyCast");
  if (!castId) return;
  for (const scene of game.scenes) {
    const gone = fields(scene).filter((f) => fieldOf(f).castId === castId);
    if (gone.length) scene.deleteEmbeddedDocuments("Region", gone.map((f) => f.id), { [ENDING]: true }).catch(report);
  }
}

// The zone is gone: whoever it hurt is forgotten, and when it was deleted by
// hand, the spell is over.
function onFieldDeleted(region, options) {
  const field = fieldOf(region);
  if (!field) return;
  for (const key of [...struck.keys()]) if (key.startsWith(`${region.id}.`)) struck.delete(key);
  if (options?.[ENDING] || game.user !== game.users.activeGM) return;
  const caster = field.caster ? fromUuidSync(field.caster) : null;
  spellEffect(caster, field.castId)?.delete({ [ENDING]: true }).catch(report);
}

// A zone whose caster's effect is missing is ended — the effect deleted
// while the GM was away, say. Checked as each turn begins.
function onCombatUpdated(combat, changed) {
  if (!("turn" in changed) && !("round" in changed)) return;
  if (game.user !== game.users.activeGM || !combat?.started) return;
  const scene = combat.scene ?? canvas.scene;
  for (const region of fields(scene)) {
    const { castId, caster } = fieldOf(region);
    if (caster && !spellEffect(fromUuidSync(caster), castId)) endSpell(castId, { scene }).catch(report);
  }
}
