// Awaken Entropy (PF2e, rank 6, Dark Archive).
//
// A 10-foot burst where time runs to its end for a minute, sustained. Any
// creature that enters it or begins its turn in it takes 8d6 void damage, a
// basic Fortitude save against the caster's spell DC — force instead, if it
// does not take void damage. Each turn after the first, sustaining it grows
// it: 10 feet more of radius, to 40, and a step up in damage die, to d12.
//
// The spell is forked into Ramzeth Spells without its damage, its save and
// its two variants — void, and force for the immune — so that its chat card
// carries nothing but PF2e's button for the 10-foot burst: the module picks
// the damage type for each creature, and rolls the damage and the save
// itself. Placing the burst sets everything up:
//
// - The template is swapped for a zone: a region of the same circle, hidden
//   from everyone, where the map blurs, fades and darkens as if decaying
//   (ENTROPY_SHADER below, drawn by lib/region-shader.js), more with each
//   step the spell grows. On the ground in it lies a portal of violet energy
//   round a dark core, the spell's own picture — JB2A's, played and kept by
//   Sequencer under the tokens — its ring at the zone's edge, growing with
//   it. The template is not kept, because a target helper set to remove
//   templates after picking targets would take the spell down with it.
// - The zone hears through Foundry's own region events (lib/region-events.js)
//   when a creature moves into it — passing through included — or begins its
//   turn in it; a creature is hurt by it once a turn at most, in an
//   encounter. Creatures standing in it when it appears, or that it grows
//   over, are first hurt when their turn begins.
// - Each time, the caster's owners and the GM get a card naming the creature,
//   with a button that rolls the damage — the caster's to roll, as for any of
//   their spells. The roll is posted as a PF2e damage message whose target is
//   that creature, carrying the save for PF2e Toolbelt's target helper: the
//   save is rolled from the message, and the damage applied from it, by the
//   same buttons as any spell's.
// - The caster gets the spell's effect for its minute. When the effect ends —
//   run out, removed by hand, or let lapse in PF2e Auto Action Tracker — the
//   zone goes; when the zone is removed by hand, the effect goes with it.
//   Sustaining it through the tracker grows it (lib/sustain.js).
//
// The caster's effect runs on a PF2e timer and is removed by PF2e when it runs
// out, never by the module: both would delete it at the turn change, and the
// second deletion fails.
//
// All of it runs on the active GM's client, but the damage, rolled by whoever
// owns the caster, and the saves, rolled from the messages by whoever owns
// each creature.

import { ASSETS } from "../assets.js";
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

// The portal's ring reaches this share of its file's frame across, measured
// on the file; the flares round it reach past. The file is drawn so that the
// ring meets the zone's edge. It fades in and out over PORTAL_FADE_MS, and
// grows with the zone over PORTAL_GROW_MS, the time the shader eases over.
const PORTAL_RING = 0.8;
const PORTAL_FADE_MS = 1500;
const PORTAL_GROW_MS = 1500;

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
  Hooks.on("canvasReady", sweepPortals);
  Hooks.on("renderChatMessageHTML", markRolledCard);
  Hooks.on("preCreateChatMessage", onDamageCreating);
  Hooks.on("createChatMessage", onDamagePosted);
  // Capturing, so the press is seen before PF2e acts on it.
  document.addEventListener("click", onDamagePressed, true);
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

  const [zone] = await scene.createEmbeddedDocuments("Region", [{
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
  if (zone) showPortal(zone).catch(report);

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
  await askDamage(region, field, token, how).catch(report);
}

// Void harms what lives; a creature healed by it, as the undead are, or
// immune to it, as constructs are, takes force instead.
function takesVoid(actor) {
  if (actor.isAffectedBy && !actor.isAffectedBy("void")) return false;
  return !(actor.attributes?.immunities ?? []).some((i) => i.type === "void");
}

// The card asking the caster for the damage: to their owners and the GM, with
// the damage as it stands now — the dice of the zone's present stage, the
// type for this creature. The damage is PF2e's own inline damage roll, shown
// as a button, so pressing it rolls as any of the caster's spell damage does:
// through PF2e's damage dialog when the player keeps it on, with the caster's
// bonuses to spell damage, and the dice rolled by whoever presses it.
async function askDamage(region, field, token, how) {
  const caster = field.caster ? fromUuidSync(field.caster) : null;
  const spell = field.spell ? fromUuidSync(field.spell) : null;
  const dice = BASE_DICE + Math.max((field.rank ?? BASE_RANK) - BASE_RANK, 0);
  const die = DICE[Math.min(field.stage ?? 0, MAX_STAGE)];
  const type = takesVoid(token.actor) ? "void" : "force";
  const formula = `${dice}d${die}`;
  const whisper = game.users
    .filter((u) => u.isGM || (caster && caster.testUserPermission(u, "OWNER")))
    .map((u) => u.id);
  const traits = (spell?.system?.traits?.value ?? []).join(",");
  const params = [`${formula}[${type}]`, "domains:spell-damage", `name:${FIELD_NAME}`, traits && `traits:${traits}`];
  const damage = await foundry.applications.ux.TextEditor.implementation.enrichHTML(
    `@Damage[${params.filter(Boolean).join("|")}]`,
    { rollData: { actor: caster ?? undefined } }
  );
  const name = Handlebars.escapeExpression(token.name);
  const against = field.dc ? `<p class="rc-entropy-save">Basic Fortitude DC ${field.dc}</p>` : "";
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: caster ?? undefined }),
    whisper,
    content:
      `<p><strong>${name}</strong> ${how} ${FIELD_NAME}.</p>` +
      `<div class="rc-entropy-damage">${damage}</div>${against}`,
    flags: {
      [MOD]: {
        entropyStrike: {
          region: region.uuid, token: token.uuid, name: token.name, how,
          caster: field.caster, spell: field.spell, rank: field.rank, dc: field.dc,
          formula, type
        }
      }
    }
  });
}

// Damage messages already rolled from a card, by the card's id.
function rolledFor(cardId) {
  return game.messages.find((m) => m.getFlag(MOD, "entropyDamage")?.card === cardId) ?? null;
}

// The card whose damage button this client pressed last, and when. PF2e
// rolls the damage, through its dialog, and posts it; the press is held for
// the message it leads to for this long, which leaves time for the dialog.
let pressed = null;
const PRESS_HELD_MS = 120000;

// On the client of whoever presses a card's damage button, before PF2e acts
// on it. A card already rolled is not rolled again.
function onDamagePressed(event) {
  const link = event.target?.closest?.(".rc-entropy-damage a.inline-roll");
  if (!link) return;
  const card = game.messages.get(link.closest("[data-message-id]")?.dataset.messageId);
  if (!card?.getFlag(MOD, "entropyStrike")) return;
  if (rolledFor(card.id)) {
    event.preventDefault();
    event.stopPropagation();
    ui.notifications.warn(`${FIELD_NAME}: this damage has been rolled.`);
    return;
  }
  pressed = { card: card.id, at: Date.now() };
}

// Still on that client, as PF2e's damage message is about to be made: it is
// given the creature as its target and the basic Fortitude save it attempts,
// for PF2e Toolbelt's target helper to offer — the owner rolls the save from
// the message, and the damage is applied from it as halved, doubled or full —
// and tied to its card. The save lies under the helper's own key, which is
// the helper's data, not a published interface: should it change, the
// message is still a plain PF2e damage roll, applied by hand.
function onDamageCreating(message) {
  if (!pressed || message.flags?.pf2e?.context?.type !== "damage-roll") return;
  if (!(message.flavor ?? "").includes(FIELD_NAME)) return;
  const { card: cardId, at } = pressed;
  pressed = null;
  if (Date.now() - at > PRESS_HELD_MS) return;
  const strike = game.messages.get(cardId)?.getFlag(MOD, "entropyStrike");
  if (!strike) return;
  const caster = strike.caster ? fromUuidSync(strike.caster) : null;
  const spell = strike.spell ? fromUuidSync(strike.spell) : null;
  message.updateSource({
    flags: {
      "pf2e-toolbelt": {
        targetHelper: {
          targets: [strike.token],
          saveVariants: { null: { dc: strike.dc, basic: true, statistic: "fortitude" } },
          options: ["damaging-effect"],
          traits: spell?.system?.traits?.value ?? [],
          author: caster?.uuid ?? null,
          item: spell?.uuid ?? null
        }
      },
      [MOD]: { entropyDamage: { card: cardId, token: strike.token } }
    }
  });
}

// A card whose damage is rolled shows its button spent.
function markRolledCard(message, html) {
  if (!message.getFlag(MOD, "entropyStrike") || !rolledFor(message.id)) return;
  const button = html.querySelector(".rc-entropy-damage a.inline-roll");
  if (!button) return;
  button.classList.add("disabled");
  button.textContent = "Damage rolled";
}

// A damage message has been posted from a card: the card is drawn again, its
// button spent.
function onDamagePosted(message) {
  const cardId = message.getFlag(MOD, "entropyDamage")?.card;
  const card = cardId && game.messages.get(cardId);
  if (card) ui.chat?.updateMessage?.(card);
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
  const from = shape.radius;
  await region.update({
    shapes: [{ type: "circle", x: shape.x, y: shape.y, radius: field.baseRadius * (stage + 1), hole: false }],
    [`flags.${MOD}.entropy.stage`]: stage,
    [`flags.${MOD}.entropy.grownTurn`]: turn
  });
  showPortal(region, { from }).catch(report);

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

// The zone is gone: whoever it hurt is forgotten, its portal fades, and when
// it was deleted by hand, the spell is over.
function onFieldDeleted(region, options) {
  const field = fieldOf(region);
  if (!field) return;
  for (const key of [...struck.keys()]) if (key.startsWith(`${region.id}.`)) struck.delete(key);
  if (game.user !== game.users.activeGM) return;
  endPortal(region.id).catch(report);
  if (options?.[ENDING]) return;
  const caster = field.caster ? fromUuidSync(field.caster) : null;
  spellEffect(caster, field.castId)?.delete({ [ENDING]: true }).catch(report);
}

/* -------------------------------------------- */
/*  The portal                                  */
/* -------------------------------------------- */

// The portal is a persistent Sequencer effect, played by the active GM for
// everyone and kept by Sequencer in the scene, named after its zone. Below
// the tokens, it lies in the same canvas group the zone's shader is drawn
// over, and decays with the map.
function portalName(regionId) {
  return `${MOD}-entropy-${regionId}`;
}

// Shows the portal of a zone at the zone's size — fading in when the zone is
// new; when it has grown from a radius, in place of the one before, growing
// out of that size.
async function showPortal(region, { from = null } = {}) {
  const shape = region.shapes[0];
  if (!shape?.radius) return;
  const name = portalName(region.id);
  if (from) await Sequencer.EffectManager.endEffects({ name, sceneId: region.parent.id });
  const effect = new Sequence()
    .effect()
    .file(ASSETS.awakenEntropy.portal)
    .name(name)
    .atLocation({ x: shape.x, y: shape.y })
    .size((2 * shape.radius) / PORTAL_RING)
    .belowTokens()
    .persist()
    .fadeIn(from ? PORTAL_GROW_MS / 2 : PORTAL_FADE_MS)
    .fadeOut(PORTAL_FADE_MS);
  if (from) effect.scaleIn(from / shape.radius, PORTAL_GROW_MS, { ease: "easeInOutCubic" });
  await effect.play();
}

async function endPortal(regionId) {
  await Sequencer.EffectManager.endEffects({ name: portalName(regionId) });
}

// Portals left on the scene the active GM has just loaded whose zone is gone
// — deleted while the module was off, say.
function sweepPortals() {
  if (game.user !== game.users.activeGM || !canvas.scene) return;
  const prefix = `${MOD}-entropy-`;
  for (const effect of Sequencer.EffectManager.getEffects({ sceneId: canvas.scene.id })) {
    const name = effect.data?.name ?? "";
    if (name.startsWith(prefix) && !canvas.scene.regions.has(name.slice(prefix.length))) {
      Sequencer.EffectManager.endEffects({ name }).catch(report);
    }
  }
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
