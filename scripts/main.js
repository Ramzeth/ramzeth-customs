// Entry point. Wiring only — every piece of behaviour lives in its own file.

import { MOD } from "./const.js";
import { registerAttach } from "./lib/attach.js";
import { registerDamageCards } from "./lib/damage-card.js";
import { registerDiceLanded } from "./lib/dice-landed.js";
import { registerEffects } from "./lib/effects.js";
import { registerRegionEvents } from "./lib/region-events.js";
import { registerRegionPlacement } from "./lib/region-placement.js";
import { registerSpellActors } from "./lib/spell-actors.js";
import { registerAwakenEntropy } from "./spells/awaken-entropy.js";
import { registerCorrosiveMuck } from "./spells/corrosive-muck.js";
import { registerDetectMagic } from "./spells/detect-magic.js";
import { registerEmberDoppelganger } from "./spells/ember-doppelganger.js";
import { registerFireball } from "./spells/fireball.js";
import { registerLight } from "./spells/light.js";
import { registerRustCloud } from "./spells/rust-cloud.js";
import { registerSlidingBlocks } from "./spells/sliding-blocks.js";
import { registerStagnateTime } from "./spells/stagnate-time.js";
import { registerTelekineticProjectile } from "./spells/telekinetic-projectile.js";
import { registerTemporalDistortion } from "./spells/temporal-distortion.js";
import { registerWallOfForce } from "./spells/wall-of-force.js";
import { registerWallOfStone } from "./spells/wall-of-stone.js";
import { registerWhip } from "./weapons/whip.js";

Hooks.once("init", () => {
  // Infrastructure knows nothing about any game system, so it is always on.
  registerEffects();
  registerDiceLanded();
  registerSpellActors();
  registerRegionEvents();
  const api = {
    attach: registerAttach()
  };

  // Spells and weapons are PF2e-specific. The compendiums are not, so the
  // system is checked here instead of being declared in module.json, which
  // would tie the whole module — prefabs and sounds included — to one system.
  if (game.system.id === "pf2e") {
    registerRegionPlacement();
    registerDamageCards();
    api.wallOfStone = registerWallOfStone();
    api.slidingBlocks = registerSlidingBlocks();
    api.fireball = registerFireball();
    api.stagnateTime = registerStagnateTime();
    api.emberDoppelganger = registerEmberDoppelganger();
    api.light = registerLight();
    api.awakenEntropy = registerAwakenEntropy();
    api.wallOfForce = registerWallOfForce();
    api.rustCloud = registerRustCloud();
    api.corrosiveMuck = registerCorrosiveMuck();
    registerTelekineticProjectile();
    registerDetectMagic();
    registerTemporalDistortion();
    registerWhip();
  }

  Hooks.once("ready", () => {
    game.modules.get(MOD).api = api;
  });
});
