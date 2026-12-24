// A spell's zone: the burst a spell leaves on the map for its duration, doing
// something to each creature in it — Stagnate Time, Awaken Entropy, Rust
// Cloud. What it does is the spell's own; everything else is common, and done
// here, the same way for each:
//
// - Casting. The spell's card carries PF2e's button for its burst, and placing
//   the template swaps it for the zone: a region of the same circle, hidden
//   from everyone, holding the cast — caster, spell, spell DC, rank. The
//   template is not kept, because a target helper set to remove templates
//   after picking targets would take the spell down with it. A template
//   placed again from the same card moves the zone. A spell may leave several
//   zones a cast — two pools, say: one click on the button then places them
//   one after another, and a template placed once they are all there moves
//   the oldest. Once the swap is done, every token's list of regions is worked
//   out afresh (lib/region-events.js), so that a creature already standing
//   there is known to be in the zone.
// - Duration. The zone lasts as long as the spell's effect on the caster, as
//   everything a spell leaves does (lib/spell-duration.js).
// - Creatures in it. Foundry's own region events (lib/region-events.js) tell
//   the zone when a creature enters it — passing through included — or begins
//   its turn in it. A creature is in a zone when the centre of any square it
//   takes up is, the way a burst is measured. The zone hands the creature to
//   the spell once a turn at most, in an encounter, or once a round, as the
//   spell has it, whichever of the cast's zones it is in; outside one, every
//   time.
//
// All of it runs on the active GM's client, but the placing of templates.

import { MOD } from "../const.js";
import { registerZone, settleTokenRegions, zoneBehavior } from "./region-events.js";
import { handlePlacement } from "./region-placement.js";
import { registerSpellDuration, SPELL_ENDING } from "./spell-duration.js";

// Kinds of zone, by the key of their data among a region's flags.
const kinds = new Map();

let hooked = false;

// One kind of zone, for one spell:
//   slug        the spell's slug, as PF2e has it
//   flag        the key of a zone's data among the region's flags of the
//               module
//   castFlag    the key of the cast among the flags of the caster's effect
//   zone        the zone's name for its region events; the flag by default
//   name, color, icon    the spell's: the zone's name and colour on the
//               regions layer, the effect's name and picture
//   effectSlug  the caster's effect's slug
//   minutes     how long the spell lasts
//   tracked     whether the caster's effect carries the spell as its origin,
//               which PF2e Auto Action Tracker looks for when a sustained
//               spell is let lapse
//   count(rank)  how many zones a cast of that rank leaves — null if the
//               rank is not known; one, when left out
//   once        "turn" or "round": how often at most a cast strikes the same
//               creature in an encounter; a turn by default
//   ownMovesOnly  whether, in an encounter, a creature enters it only by
//               moving on its own turn: one shoved in is not struck, nor
//               counted as struck, until its turn begins there
//   make({ scene, shape, template, earlier })   the zone's own part, where it
//               differs: { radius, elevation, data, behaviors } — its radius,
//               the template's by default, or the earlier zone's when the
//               template is placed again; the heights it reaches between,
//               { bottom, top }, every height by default; more data of its
//               own; more region behaviors. shape is the template's circle,
//               template its region; earlier the data of the zone of the same
//               cast the template replaces, if any.
//   on          what the zone does to a creature, by region event:
//               tokenMoveIn, tokenTurnStart. handler({ region, zone, token,
//               event }), zone being the zone's data.
// Returns the zones of the kind, read: zoneOf(region), zones(scene), and
// endSpell(castId).
export function registerSpellZone(spec) {
  const kind = {
    zone: spec.flag,
    minutes: 1,
    tracked: false,
    count: null,
    once: "turn",
    ownMovesOnly: false,
    make: () => ({}),
    on: {},
    ...spec,
    rollOption: `origin:item:slug:${spec.slug}`,
    struck: new Map(),
    casting: Promise.resolve()
  };
  kind.duration = registerSpellDuration({
    name: kind.name,
    castFlag: kind.castFlag,
    documentName: "Region",
    castOf: (region) => zoneOf(kind, region)
  });
  kinds.set(kind.flag, kind);
  registerZone(kind.zone, Object.fromEntries(Object.entries(kind.on).map(
    ([name, handler]) => [name, (event, region) => hear(kind, region, event, handler)]
  )));
  if (kind.count) placeSeveral(kind);
  if (!hooked) {
    hooked = true;
    Hooks.on("createRegion", onTemplatePlaced);
    Hooks.on("deleteRegion", onZoneDeleted);
  }
  return {
    zoneOf: (region) => zoneOf(kind, region),
    zones: (scene) => zonesOf(kind, scene),
    endSpell: (castId) => kind.duration.endSpell(castId)
  };
}

// The encounter running on a scene, and where it stands: a turn's key, or
// null outside an encounter.
export function turnKey(scene, combat = null) {
  combat ??= encounterOn(scene);
  return combat?.started ? `${combat.id}.${combat.round}.${combat.turn}` : null;
}

function encounterOn(scene) {
  return game.combats.find((c) => c.started && (c.scene ?? canvas.scene) === scene) ?? null;
}

// Whether a creature moves on another's turn: in the encounter running there,
// and not its turn.
function onAnothersTurn(token) {
  const combat = encounterOn(token.parent);
  if (!combat?.combatants.some((c) => c.tokenId === token.id)) return false;
  return combat.combatant?.tokenId !== token.id;
}

function zoneOf(kind, region) {
  return region.getFlag(MOD, kind.flag) ?? null;
}

function zonesOf(kind, scene = canvas.scene) {
  return scene?.regions.filter((r) => !!zoneOf(kind, r)) ?? [];
}

// The zones of one cast, oldest first.
function castZones(kind, scene, castId) {
  return zonesOf(kind, scene)
    .filter((r) => zoneOf(kind, r).castId === castId)
    .sort((a, b) => (a._stats?.createdTime ?? 0) - (b._stats?.createdTime ?? 0));
}

function report(kind, err) {
  console.error(`${MOD} | ${kind.name}`, err);
  ui.notifications.error(`${kind.name}: ${err.message}`);
}

/* -------------------------------------------- */
/*  Casting: template to zone                   */
/* -------------------------------------------- */

// The caster's spell DC, from the spellcasting the spell was cast through;
// failing that, the actor's own spell DC.
function spellDC(spell, caster) {
  return spell?.spellcasting?.statistic?.dc?.value ?? caster?.system?.attributes?.spellDC?.value ?? null;
}

// On the client of whoever places the templates of a spell with several
// zones: a click places those the cast has still to place, or, once they are
// all there, places them all anew. Placed from the spell's sheet, with no card
// to tell the cast by, the templates of one click are one cast.
function placeSeveral(kind) {
  let missing = 0;
  handlePlacement(kind.rollOption, {
    shape: (data) => foundry.utils.deepClone(data),
    limit: (data) => {
      const { messageId, origin } = data.flags.pf2e;
      const all = kind.count(origin.castRank ?? null);
      const there = messageId ? castZones(kind, canvas.scene, messageId).length : 0;
      missing = Math.max(all - there, 0);
      return missing || all;
    },
    prepare: async (data) => {
      data.flags.pf2e.messageId ??= foundry.utils.randomID();
      return data;
    },
    done: (placed) => {
      if (placed && placed < missing) {
        ui.notifications.info(`${kind.name}: ${missing - placed} more to place. Click its area again.`);
      }
    }
  });
}

// Templates of a kind are taken one at a time, in the order they were placed:
// each counts the zones of its cast already there.
function onTemplatePlaced(region) {
  if (game.user !== game.users.activeGM) return;
  const options = region.flags?.pf2e?.origin?.rollOptions ?? [];
  const kind = [...kinds.values()].find((k) => options.includes(k.rollOption));
  if (!kind || !region.shapes?.[0]?.radius) return;
  kind.casting = kind.casting.then(() => cast(kind, region)).catch((err) => report(kind, err));
}

async function cast(kind, template) {
  const scene = template.parent;
  const origin = template.flags.pf2e.origin;
  const castId = template.flags.pf2e.messageId ?? foundry.utils.randomID();
  const shape = template.shapes[0];

  const caster = origin.actor ? await fromUuid(origin.actor) : null;
  const spell = origin.uuid ? await fromUuid(origin.uuid) : null;
  const dc = spellDC(spell, caster);
  if (dc === null) ui.notifications.warn(`${kind.name}: could not find the caster's spell DC.`);
  const rank = origin.castRank ?? spell?.rank ?? null;

  // The zones this one takes the place of: those over the cast's number.
  const standing = castZones(kind, scene, castId);
  const earlier = standing.slice(0, Math.max(standing.length + 1 - (kind.count?.(rank) ?? 1), 0));
  const made = kind.make({ scene, shape, template, earlier: earlier[0] ? zoneOf(kind, earlier[0]) : null }) ?? {};
  const radius = made.radius ?? earlier[0]?.shapes[0]?.radius ?? shape.radius;
  if (earlier.length) await scene.deleteEmbeddedDocuments("Region", earlier.map((r) => r.id), { [SPELL_ENDING]: true });

  await scene.createEmbeddedDocuments("Region", [{
    name: kind.name,
    color: kind.color,
    shapes: [{ type: "circle", x: shape.x, y: shape.y, radius, hole: false }],
    ...(made.elevation ? { elevation: made.elevation } : {}),
    visibility: CONST.REGION_VISIBILITY.LAYER,
    behaviors: [zoneBehavior(kind.zone), ...(made.behaviors ?? [])],
    flags: {
      [MOD]: {
        [kind.flag]: { castId, caster: origin.actor ?? null, spell: origin.uuid ?? null, dc, rank, ...made.data }
      }
    }
  }]);
  await template.delete();
  await settleTokenRegions(scene);

  await kind.duration.startEffect(caster, castId, {
    name: `Spell Effect: ${kind.name}`,
    img: kind.icon,
    slug: kind.effectSlug,
    rank,
    duration: { value: kind.minutes, unit: "minutes" },
    origin: kind.tracked ? origin.uuid : null
  });
}

/* -------------------------------------------- */
/*  Creatures in it                             */
/* -------------------------------------------- */

// A creature entering the zone or beginning its turn in it, handed to the
// spell: a living creature, once a turn or a round at most in an encounter.
async function hear(kind, region, event, handler) {
  const zone = zoneOf(kind, region);
  const token = event.data.token;
  const actor = token?.actor;
  if (!zone || !actor?.isOfType("creature") || actor.isDead) return;
  if (kind.ownMovesOnly && event.name === "tokenMoveIn" && onAnothersTurn(token)) return;
  const turn = turnKey(region.parent, event.data.combat);
  const key = `${zone.castId}.${token.id}`;
  if (turn) {
    const now = kind.once === "round" ? turn.slice(0, turn.lastIndexOf(".")) : turn;
    if (kind.struck.get(key) === now) return;
    kind.struck.set(key, now);
  }
  try {
    await handler({ region, zone, token, event });
  } catch (err) {
    report(kind, err);
  }
}

// The last zone of a cast is gone: whoever it touched is forgotten.
function onZoneDeleted(region) {
  for (const kind of kinds.values()) {
    const castId = zoneOf(kind, region)?.castId;
    if (!castId || castZones(kind, region.parent, castId).length) continue;
    for (const key of [...kind.struck.keys()]) if (key.startsWith(`${castId}.`)) kind.struck.delete(key);
  }
}
