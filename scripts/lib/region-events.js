// A spell's zone hearing what tokens do in it: a creature entering it, a
// creature beginning its turn in it.
//
// Foundry tells a region's behaviors of such things itself — the events of
// Region Behaviors — so nothing here follows tokens about or measures their
// paths. A token's movement is even split where it crosses into a region
// with a behavior listening for it, so a creature passing straight through
// is heard entering too. The module brings one behavior type of its own, a
// spell zone, declared in module.json; the spell's region carries one, which
// names the zone it belongs to and the events it listens for, and the spell
// registers what to do on each.
//
// Foundry handles a region's events on every client. A zone acts on the
// designated GM's alone, once: a player can move a token into it, but only a
// GM can do what follows.

import { MOD } from "../const.js";

const TYPE = `${MOD}.spellZone`;

// What each kind of zone does on each event, by the zone's name.
const zones = new Map();

// zone: the name a zone's behavior carries. handlers: event name — a value of
// CONST.REGION_EVENTS, tokenMoveIn say — to handler(event, region). The
// event carries the token in event.data.token.
export function registerZone(zone, handlers) {
  zones.set(zone, handlers);
}

// Has each token of a scene know again which regions it stands in, once a
// spell has swapped its template for its zone: the zone is created and the
// template deleted.
//
// A token keeps the list of regions it stands in on itself, and the region
// events of a creature's turn go only to the regions on that list. Foundry
// rewrites the whole list of each token a region covers when the region is
// created, and again when it is deleted, each time from the list as it then
// stands, without waiting for the other. The rewrite for the deleted template
// can land last, from a list that does not have the zone yet, and leave a
// creature standing in the zone without it on its list: its turn then begins
// unheard, until it moves or the zone changes shape. Asked once both are done,
// Foundry works every token's list out afresh, and that rewrite lands last.
export async function settleTokenRegions(scene) {
  await scene.updateTokenRegions();
}

// The behavior a spell's region is created with, to be heard as that zone.
export function zoneBehavior(zone) {
  return {
    type: TYPE,
    name: zone,
    system: { zone, events: Object.keys(zones.get(zone) ?? {}) }
  };
}

// The behavior type: which zone it is, the events it listens for, and the
// handing on of each to the zone's handler. Made at init, when Foundry's
// classes are there to extend.
function spellZoneBehavior() {
  return class SpellZoneBehavior extends foundry.data.regionBehaviors.RegionBehaviorType {
    static defineSchema() {
      const { SetField, StringField } = foundry.data.fields;
      return {
        zone: new StringField({ required: true, blank: false, initial: "spell" }),
        events: new SetField(new StringField())
      };
    }

    async _handleRegionEvent(event) {
      if (!game.user.isDesignated((u) => u.active && u.isGM)) return;
      const handler = zones.get(this.zone)?.[event.name];
      if (!handler) return;
      try {
        await handler(event, this.region);
      } catch (err) {
        console.error(`${MOD} | ${this.zone}`, err);
      }
    }
  };
}

// At init, before any region's behaviors are read.
export function registerRegionEvents() {
  CONFIG.RegionBehavior.dataModels[TYPE] = spellZoneBehavior();
  CONFIG.RegionBehavior.typeLabels[TYPE] = "Spell Zone";
  CONFIG.RegionBehavior.typeIcons[TYPE] = "fa-solid fa-hurricane";
}
