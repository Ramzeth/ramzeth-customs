# Ramzeth Customs

A Foundry VTT v14 module for PF2e, played at a physical TV table. Layout,
installing and releasing are in README.md.

## Reuse the library

Before writing a mechanic inside a spell, look in `scripts/lib/`: most of what
a spell does is already there.

| What the spell needs | Where it is |
|---|---|
| A zone left on the map, or several a cast, hearing creatures entering it or beginning their turn in it | `spell-zone.js`, `region-events.js` |
| What the spell leaves on the map lasting as long as the effect on its caster | `spell-duration.js` |
| Sustaining, as PF2e Auto Action Tracker reports it | `sustain.js` |
| A creature's damage card, with its save for PF2e Toolbelt | `damage-card.js` |
| A blast going off when the damage is rolled from the card | `damage-burst.js` |
| Placing templates: squares, lines, runs of them | `region-placement.js` |
| Walls and lights following a token | `attach.js` |
| Walls with a height (the Wall Height module) | `wall-height.js` |
| Actors the spell creates | `spell-actors.js` |
| A cast card keeping only the template's button; the GM's own buttons on a cast card, whoever cast it; a row of the spell's own on it | `cast-card.js` |
| How the saves against a cast spell came out, with PF2e Toolbelt or without | `spell-saves.js` |
| A condition with a value, for so many rounds | `condition-effect.js` |
| A video or a shader lying on a region, under or over the tokens | `region-picture.js` |
| Bending or tinting the map itself in a region, tokens and all | `region-shader.js` |
| A region's looped sound | `region-sound.js` |
| A pulse, or anything drawn once, over a token's emanation, for everyone | `emanation-shader.js` |
| Waves bending the map on their way from one point to another | `lens-waves.js` |
| Any other shader over the whole picture of the map, for a moment | `map-shader.js` |
| A token's look, for good or for a part of a show, and its shape | `token-shader.js`, `token-shape.js` |
| Sounds, animations, light and shaking that keep time with each other, whoever lags — never Sequencer's `delay()`, which only the playing client counts | `timeline.js` |
| A sound by itself; shaking, dazzle and fading lights for a timeline | `effects.js` |
| Acting each time a spell is cast, its attack rolled, or a weapon strikes | `item-use.js` |
| Waiting for a roll's dice to land (Dice So Nice) | `dice-landed.js` |
| JB2A's bolts and shots: the file for the distance, stretched between two points | `jb2a-ranged.js` |
| A whip, a rope or any cord moving over the tokens, for everyone | `cord.js` |

- When a second spell needs something one spell does by itself, move it into
  `scripts/lib/` and switch the first spell to it in the same change. No
  copies.
- A spell file holds only what is that spell's own.
- `scripts/lib/` knows no particular spell: no spell's slug, name or flag
  inside it.

## Damage buttons roll the ordinary PF2e way

Every damage button the module posts rolls through PF2e's own damage roll,
with its Damage Roll dialog (modifiers, extra dice, roll visibility, "Always
Show Dialog") and the caster's spell-damage bonuses, by whoever presses it.
Never roll the dice in module code (`new DamageRoll(...).evaluate()` +
`toMessage`).

A spell card's own `data-action="spell-damage"` button carries no formula —
PF2e rolls the message's spell — so it works only for the spell's own
formula. For a formula of the module's own, post PF2e's inline damage roll
(`@Damage[NdX[type]|domains:spell-damage|name:…]`, enriched with the caster
as roll data), styled as a button; PF2e's click handler runs it through the
same dialog. `scripts/lib/damage-card.js` does exactly that, and puts the
target and save for PF2e Toolbelt onto the rolled message in
`preCreateChatMessage` on the pressing client.

## Sounds are global

Sounds play for everyone alike, without a place on the map: no
`.atLocation()` or `.radius()`, nothing positional. The table is a TV with
one set of speakers, shown through a user with no tokens, and Foundry plays a
placed sound only for users with a selected token near it — a placed sound
goes silent there. One-off sounds go through `playSound` in
`scripts/lib/effects.js`, those timed to an animation through
`scripts/lib/timeline.js`, looped ones through `scripts/lib/region-sound.js`.
