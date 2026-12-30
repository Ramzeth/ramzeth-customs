// A condition put on a creature for a while: an effect that grants it, with its
// value, and runs out by itself. A condition the creature already has from
// elsewhere is left alone — PF2e counts the higher of the two — and is still
// there when this one goes.
//
// The effect is removed by PF2e as it expires, and never by the module: both
// would delete it at the turn change, and the second deletion fails with an
// error.

// PF2e's own conditions, by their slugs.
const CONDITIONS = {
  clumsy: "Compendium.pf2e.conditionitems.Item.i3OJZU2nk64Df3xm",
  enfeebled: "Compendium.pf2e.conditionitems.Item.MIRkyAjyBeXivMa7",
  slowed: "Compendium.pf2e.conditionitems.Item.xYTAsEpcJE1Ccni3",
  stupefied: "Compendium.pf2e.conditionitems.Item.e1XGnhKNSQIm5IXg"
};

// condition: one of the above. value: its value. source: what it is from, the
// spell's name, and img its icon. rounds and expiry: how long, as PF2e counts
// it — { rounds: 1, expiry: "turn-start" } lasts until the start of the turn it
// was given in comes round again. caster: the token whose turns those are, if
// not the creature's own. flags: the module's flags for the effect.
export async function giveCondition(actor, { condition, value, source, img, rounds, expiry, caster = null, flags = {} }) {
  const context = caster?.actor ? {
    origin: { actor: caster.actor.uuid, token: caster.uuid, item: null, spellcasting: null, rollOptions: [] },
    target: null,
    roll: null
  } : null;
  await actor.createEmbeddedDocuments("Item", [{
    type: "effect",
    name: `${source}: ${condition.capitalize()} ${value}`,
    img,
    system: {
      duration: { value: rounds, unit: "rounds", expiry, sustained: false },
      rules: [{
        key: "GrantItem",
        uuid: CONDITIONS[condition],
        inMemoryOnly: true,
        alterations: [{ mode: "override", property: "badge-value", value }]
      }],
      tokenIcon: { show: false },
      ...(context ? { context } : {})
    },
    flags
  }]);
}
