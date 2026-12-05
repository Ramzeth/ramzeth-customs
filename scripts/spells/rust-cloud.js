// Rust Cloud (PF2e, rank 4, Rage of Elements).
//
// A 20-foot burst of agitated rust for a minute. Creatures in it are
// concealed, and creatures outside it concealed to those in it. Any creature
// that starts its turn in it takes 5d10 slashing damage, a basic Fortitude
// save against the caster's spell DC, a die more for every two ranks above 4.
// When a metal creature takes damage from it, the cloud grows by 5 feet, to a
// 40-foot burst at most, and the creature starts to rust: 1d4 persistent
// slashing damage, a die more for every two ranks above 4.
//
// The spell is forked into Ramzeth Spells without its damage and save, so
// that its chat card carries nothing but PF2e's button for the 20-foot
// burst: the module rolls the damage and the save itself. Placing the burst
// sets everything up:
//
// - The template is swapped for a zone: a region of the same circle, hidden
//   from everyone, where a cloud of rust hangs over the tokens, half
//   see-through (lib/region-video.js), and a wind howls for everyone as long
//   as it lasts (lib/region-sound.js). The template is not kept, because a
//   target helper set to remove templates after picking targets would take
//   the spell down with it.
// - With PF2e Visioner, the zone carries its concealment behavior, by which
//   whoever sees across the cloud's edge, into it or out of it, sees a
//   concealed creature.
// - The zone hears through Foundry's own region events (lib/region-events.js)
//   when a creature starts its turn in it, once a turn. The caster's owners
//   and the GM then get a card with the damage as a button
//   (lib/damage-card.js); for a metal creature it also has a button, for the
//   GM, that rusts it once it has taken the damage: the cloud grows and the
//   creature takes the persistent damage.
// - The caster gets the spell's effect for its minute. When the effect ends —
//   run out, or removed by hand to Dismiss the cloud — the zone goes; when
//   the zone is removed by hand, the effect goes with it.
//
// The caster's effect runs on a PF2e timer and is removed by PF2e when it
// runs out, never by the module: both would delete it at the turn change,
// and the second deletion fails.
//
// All of it runs on the active GM's client, but the damage, rolled by whoever
// owns the caster, and the saves, rolled from the messages by whoever owns
// each creature.

import { ASSETS } from "../assets.js";
import { MOD } from "../const.js";
import { postDamageCard } from "../lib/damage-card.js";
import { registerZone, zoneBehavior } from "../lib/region-events.js";
import { registerRegionSound } from "../lib/region-sound.js";
import { registerRegionVideo } from "../lib/region-video.js";

const SPELL_SLUG = "rust-cloud";
const SLUG = `origin:item:slug:${SPELL_SLUG}`;
const ICON = "icons/magic/air/fog-gas-smoke-orange.webp";
const FIELD_NAME = "Rust Cloud";
const FIELD_COLOR = "#b5532a";
const ZONE = "rustCloud";

// Deleting a cloud or the caster's effect because the other has gone; the
// hooks that tie the two together leave such deletions alone.
const ENDING = `${MOD}RustEnding`;

// 5d10 at rank 4 and a die more for every two ranks above. The rust's
// persistent damage is (rank / 2 − 1)d4. The cloud grows 5 feet at a time, to
// 40 feet.
const BASE_RANK = 4;
const BASE_DICE = 5;
const GROW_FEET = 5;
const MAX_FEET = 40;

// The cloud fills this share of its file's frame across, and is drawn half
// see-through over the tokens; its wind plays at this volume.
const CLOUD_SHARE = 0.85;
const CLOUD_OPACITY = 0.75;
const SOUND_VOLUME = 0.5;

// PF2e Visioner's region behavior for concealment: across its region's edge,
// creatures are concealed.
const VISIONER = "pf2e-visioner";
const CONCEALMENT = `${VISIONER}.Pf2eVisionerConcealment`;

export function registerRustCloud() {
  registerRegionVideo({ test: isCloud, src: ASSETS.rustCloud.cloud, share: CLOUD_SHARE, opacity: CLOUD_OPACITY, layer: "above" });
  registerRegionSound({ test: isCloud, src: ASSETS.rustCloud.sound, volume: SOUND_VOLUME });
  registerZone(ZONE, {
    tokenTurnStart: (event, region) => strike(region, event.data.token, event.data.combat)
  });
  Hooks.on("createRegion", onTemplatePlaced);
  Hooks.on("deleteRegion", onCloudDeleted);
  Hooks.on("deleteItem", onSpellEffectDeleted);
  Hooks.on("updateCombat", onCombatUpdated);
  Hooks.on("renderChatMessageHTML", markRusted);
  document.addEventListener("click", onRustButton);
  return { clouds, rust, endSpell };
}

function cloudOf(region) {
  return region.getFlag(MOD, "rustCloud") ?? null;
}

function isCloud(region) {
  return !!cloudOf(region);
}

function clouds(scene = canvas.scene) {
  return scene?.regions.filter(isCloud) ?? [];
}

function spellEffect(actor, castId) {
  return actor?.items.find((i) => i.getFlag(MOD, "rustCast") === castId) ?? null;
}

function report(err) {
  console.error(`${MOD} | rust cloud`, err);
  ui.notifications.error(`${FIELD_NAME}: ${err.message}`);
}

// The encounter running on a scene, and where it stands: a turn's key, or
// null outside an encounter.
function turnKey(scene, combat = null) {
  combat ??= game.combats.find((c) => c.started && c.scene === scene) ?? null;
  return combat?.started ? `${combat.id}.${combat.round}.${combat.turn}` : null;
}

function feetToPixels(scene, feet) {
  return (feet / scene.grid.distance) * scene.grid.size;
}

/* -------------------------------------------- */
/*  Casting: template to cloud                  */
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
  castCloud(region).catch(report);
}

async function castCloud(template) {
  const scene = template.parent;
  const origin = template.flags.pf2e.origin;
  const castId = template.flags.pf2e.messageId ?? foundry.utils.randomID();
  const shape = template.shapes[0];

  const caster = origin.actor ? await fromUuid(origin.actor) : null;
  const spell = origin.uuid ? await fromUuid(origin.uuid) : null;
  const dc = spellDC(spell, caster);
  if (dc === null) ui.notifications.warn(`${FIELD_NAME}: could not find the caster's spell DC.`);

  // A template placed again from the same card moves the cloud, as grown as
  // it was.
  const earlier = clouds(scene).filter((c) => cloudOf(c).castId === castId);
  const radius = earlier.length ? earlier[0].shapes[0].radius : shape.radius;
  if (earlier.length) await scene.deleteEmbeddedDocuments("Region", earlier.map((c) => c.id), { [ENDING]: true });

  const concealment = game.modules.get(VISIONER)?.active
    ? [{ type: CONCEALMENT, name: `${FIELD_NAME}: concealment`, system: { enabled: true, sourceTags: "rust" } }]
    : [];

  await scene.createEmbeddedDocuments("Region", [{
    name: FIELD_NAME,
    color: FIELD_COLOR,
    shapes: [{ type: "circle", x: shape.x, y: shape.y, radius, hole: false }],
    visibility: CONST.REGION_VISIBILITY.LAYER,
    behaviors: [zoneBehavior(ZONE), ...concealment],
    flags: {
      [MOD]: {
        rustCloud: {
          castId,
          caster: origin.actor ?? null,
          spell: origin.uuid ?? null,
          dc,
          rank: origin.castRank ?? BASE_RANK
        }
      }
    }
  }]);
  await template.delete();

  if (caster && !spellEffect(caster, castId)) {
    await caster.createEmbeddedDocuments("Item", [{
      type: "effect",
      name: `Spell Effect: ${FIELD_NAME}`,
      img: ICON,
      system: {
        slug: "spell-effect-rust-cloud",
        level: { value: origin.castRank ?? BASE_RANK },
        duration: { value: 1, unit: "minutes", expiry: "turn-start", sustained: false },
        tokenIcon: { show: true }
      },
      flags: { [MOD]: { rustCast: castId } }
    }]);
  }
}

/* -------------------------------------------- */
/*  The cloud's harm                            */
/* -------------------------------------------- */

// Who has been hurt this turn: cloud and token, to the turn's key.
const struck = new Map();

function isMetal(actor) {
  return (actor?.system?.traits?.value ?? []).includes("metal");
}

// A creature starting its turn in the cloud: once a turn, in an encounter.
async function strike(region, token, combat = null) {
  const cloud = cloudOf(region);
  const actor = token?.actor;
  if (!cloud || !actor?.isOfType("creature") || actor.isDead) return;
  const turn = turnKey(region.parent, combat);
  const key = `${region.id}.${token.id}`;
  if (turn) {
    if (struck.get(key) === turn) return;
    struck.set(key, turn);
  }

  const caster = cloud.caster ? fromUuidSync(cloud.caster) : null;
  const spell = cloud.spell ? fromUuidSync(cloud.spell) : null;
  const rank = cloud.rank ?? BASE_RANK;
  const dice = BASE_DICE + Math.floor(Math.max(rank - BASE_RANK, 0) / 2);
  const metal = isMetal(actor);
  const rustDice = Math.max(Math.floor(rank / 2) - 1, 1);
  const rustButton = metal
    ? `<p data-visibility="gm"><a class="rc-rust">Rusts: the cloud grows ${GROW_FEET} feet, ${rustDice}d4 persistent slashing</a></p>`
    : "";
  await postDamageCard({
    caster,
    spell,
    token,
    title: FIELD_NAME,
    text: `<strong>${Handlebars.escapeExpression(token.name)}</strong> starts its turn in ${FIELD_NAME}.`,
    formula: `${dice}d10`,
    type: "slashing",
    save: { statistic: "fortitude", dc: cloud.dc, basic: true },
    extra: rustButton,
    flags: { rustCloud: { region: region.uuid, token: token.uuid, rustDice, rusted: false } }
  }).catch(report);
}

/* -------------------------------------------- */
/*  Rust                                        */
/* -------------------------------------------- */

// The GM presses a card's rust button once the metal creature has taken the
// cloud's damage — not on a critically successful save, which takes none.
function onRustButton(event) {
  const button = event.target?.closest?.("a.rc-rust");
  if (!button) return;
  event.preventDefault();
  const card = game.messages.get(button.closest("[data-message-id]")?.dataset.messageId);
  const data = card?.getFlag(MOD, "rustCloud");
  if (!data) return;
  if (!game.user.isGM) {
    ui.notifications.warn(`${FIELD_NAME}: the GM rusts a creature.`);
    return;
  }
  if (data.rusted) {
    ui.notifications.warn(`${FIELD_NAME}: this creature has rusted already.`);
    return;
  }
  rust(card, data).catch(report);
}

// The cloud grows by 5 feet, to 40 at most, and the creature takes the
// persistent damage — PF2e's own condition — and the card's button is spent.
async function rust(card, data) {
  const region = fromUuidSync(data.region);
  if (region) {
    const scene = region.parent;
    const shape = region.shapes[0];
    const radius = Math.min(shape.radius + feetToPixels(scene, GROW_FEET), feetToPixels(scene, MAX_FEET));
    if (radius > shape.radius) {
      await region.update({ shapes: [{ type: "circle", x: shape.x, y: shape.y, radius, hole: false }] });
    }
  }
  const actor = fromUuidSync(data.token)?.actor;
  if (actor) {
    const condition = game.pf2e.ConditionManager.getCondition("persistent-damage").toObject();
    const persistent = foundry.utils.mergeObject(condition, {
      system: { persistent: { formula: `${data.rustDice}d4`, damageType: "slashing", dc: 15 } }
    });
    await actor.createEmbeddedDocuments("Item", [persistent]);
  }
  await card.update({ [`flags.${MOD}.rustCloud.rusted`]: true });
}

// A card whose creature has rusted shows its button spent.
function markRusted(message, html) {
  if (!message.getFlag(MOD, "rustCloud")?.rusted) return;
  const button = html.querySelector("a.rc-rust");
  if (!button) return;
  button.classList.add("disabled");
  button.textContent = "Rusted";
}

/* -------------------------------------------- */
/*  The spell's end                             */
/* -------------------------------------------- */

// The cloud and the effect of one cast, whichever is left.
async function endSpell(castId, { scene = canvas.scene } = {}) {
  const gone = clouds(scene).filter((c) => cloudOf(c).castId === castId);
  const casterUuid = gone[0] ? cloudOf(gone[0]).caster : null;
  if (gone.length) await scene.deleteEmbeddedDocuments("Region", gone.map((c) => c.id), { [ENDING]: true });
  const effect = spellEffect(casterUuid ? fromUuidSync(casterUuid) : null, castId);
  if (effect) await effect.delete({ [ENDING]: true });
}

// The caster's effect is gone — run out, or deleted to Dismiss the cloud.
function onSpellEffectDeleted(item, options) {
  if (options?.[ENDING] || game.user !== game.users.activeGM) return;
  const castId = item.getFlag(MOD, "rustCast");
  if (!castId) return;
  for (const scene of game.scenes) {
    const gone = clouds(scene).filter((c) => cloudOf(c).castId === castId);
    if (gone.length) scene.deleteEmbeddedDocuments("Region", gone.map((c) => c.id), { [ENDING]: true }).catch(report);
  }
}

// The cloud is gone: whoever it hurt is forgotten, and when it was deleted by
// hand, the spell is over.
function onCloudDeleted(region, options) {
  const cloud = cloudOf(region);
  if (!cloud) return;
  for (const key of [...struck.keys()]) if (key.startsWith(`${region.id}.`)) struck.delete(key);
  if (options?.[ENDING] || game.user !== game.users.activeGM) return;
  const caster = cloud.caster ? fromUuidSync(cloud.caster) : null;
  spellEffect(caster, cloud.castId)?.delete({ [ENDING]: true }).catch(report);
}

// A cloud whose caster's effect is missing is ended — the effect deleted
// while the GM was away, say. Checked as each turn begins.
function onCombatUpdated(combat, changed) {
  if (!("turn" in changed) && !("round" in changed)) return;
  if (game.user !== game.users.activeGM || !combat?.started) return;
  const scene = combat.scene ?? canvas.scene;
  for (const region of clouds(scene)) {
    const { castId, caster } = cloudOf(region);
    if (caster && !spellEffect(fromUuidSync(caster), castId)) endSpell(castId, { scene }).catch(report);
  }
}
