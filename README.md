# Ramzeth Customs

Personal Foundry VTT library: prefabs, sounds and custom PF2e content.

Requires Foundry v14, [lib-wrapper](https://foundryvtt.com/packages/lib-wrapper)
and [Sequencer](https://foundryvtt.com/packages/sequencer), which plays the
spells' animations for everyone. Sounds, the screen dazzle and fading lights
go over the module's own socket, so after installing or updating to a version
that first uses it, relaunch the world once.
[Wall Height](https://foundryvtt.com/packages/wall-height) is recommended:
walls have no height in core v14, and without it a levitated Sliding Block
still stops everything beneath it, and the 20-foot Wall of Stone and Wall of
Force stop what flies over them. With
[Dice So Nice](https://foundryvtt.com/packages/dice-so-nice), a fireball waits
for its damage dice to land before it goes off. With
[PF2e Auto Action Tracker](https://foundryvtt.com/packages/pf2e-auto-action-tracker),
sustaining Ember Doppelgänger brings its card back for the next blast.

**Media are not included.** Every image and sound the module uses is expected
under `Data/ASSETS/` on the server, which is backed up separately. The module
holds only their paths: code paths are collected in `scripts/assets.js`,
compendium content refers to `ASSETS/` in its own data. A world without that
folder gets the code and the compendiums, with missing pictures and silence.

## Install

Paste the manifest URL into Foundry's *Install Module* dialog:

```
https://github.com/Ramzeth/ramzeth-customs/releases/latest/download/module.json
```

For a test instance, install from the dev channel instead. It is rebuilt on
every push to `main`, and *Update Module* will keep pulling from it:

```
https://github.com/Ramzeth/ramzeth-customs/releases/download/dev/module.json
```

Dev builds are versioned `<VERSION>.<build>` — `1.1.0.47` is build 47 of the
upcoming 1.1.0. The numbering is deliberately all digits: Foundry compares
versions segment by segment as numbers, and a commit hash would not order.

A world installed from the dev channel stays on it, because `1.1.0.47` reads
as newer than the eventual `1.1.0`. To move it back to stable, uninstall and
reinstall from the `latest` manifest.

## Contents

| Compendium | Type | What's in it |
|---|---|---|
| Ramzeth Prefabs | JournalEntry | Mass Edit presets |
| Ramzeth Sounds | Playlist | Ambience and music |
| Ramzeth Spells | Item (pf2e) | Forked system spells with added automation |

## Code layout

```
scripts/main.js                 wiring only
scripts/const.js                the module id
scripts/lib/                    reusable helpers, spell-agnostic
scripts/spells/<slug>.js        one file per automated spell
scripts/weapons/<base>.js       one file per weapon with something of its own
```

`scripts/spells/wall-of-stone.js` narrows the placed template to a thin stone
line, and adds GM buttons to the cast's chat card that turn the placed
sections into real walls — or tear them down again.

`scripts/spells/sliding-blocks.js` turns each placed square into a block with
one-way walls that follow it when it is dragged or levitated.

`scripts/spells/fireball.js` animates the spell when its damage is rolled from
the chat card, at the template placed from that card, growing with every rank
from 3 to 10.

Stagnate Time, Awaken Entropy, Rust Cloud and Corrosive Muck leave zones on
the map, all alike (`scripts/lib/spell-zone.js`): the placed burst is swapped
for a hidden region tied to the caster's effect, which hears creatures
entering it or beginning their turn in it through Foundry's region events and
the module's own region behavior (`scripts/lib/region-events.js`), once a turn
or a round at most.
Each spell says only what its zone looks like and does:

`scripts/spells/stagnate-time.js`: the map visibly bends inside the field
(drawn by `scripts/lib/region-shader.js`), and each creature starting its turn
in it is asked for a Will save.

`scripts/spells/ember-doppelganger.js` turns the placed square into the Ember
Hussar — a token in the caster's likeness drawn as ash and embers in a haze of
smoke (by `scripts/lib/token-shader.js`) — ties it to the caster's effect, and
has it hurl a fireball, sized to the 10-foot burst, when the damage is
rolled. Both spells' blasts are set off by `scripts/lib/damage-burst.js`.

`scripts/spells/awaken-entropy.js`: the map in the zone blurs, fades and
darkens, the damage of each creature entering it or beginning its turn in it
is posted with its save for PF2e Toolbelt's target helper
(`scripts/lib/damage-card.js`), and the zone grows when sustained.

`scripts/spells/rust-cloud.js`: a cloud is drawn over the tokens, with its own
looped sound (`scripts/lib/region-sound.js`) and PF2e Visioner's concealment,
the damage of each creature starting its turn in it is posted the same way,
and the GM can rust a metal creature, growing the cloud.

`scripts/spells/corrosive-muck.js`: two pools or more, by the spell's rank,
placed one after another by one click. Each lies under the tokens as bubbling
acid painted by a shader, those that overlap running together
(`scripts/lib/region-picture.js`, which also draws the cloud's and the
entropy's videos), is greater difficult terrain, and its damage is posted the
same way, once a round for all the pools of a cast.

The cast cards of the four zone spells keep only the burst's button
(`scripts/lib/cast-card.js`): no one saves as they are cast. The same file
draws the GM's buttons on the cards of Wall of Stone and Sliding Blocks.

`scripts/spells/wall-of-force.js` turns a line drawn out between two points
into one wall that stops movement and a single token along its whole length,
turned to it and clickable along it (`scripts/lib/token-shape.js`), carrying
the wall's Hit Points.

`scripts/spells/light.js` turns the placed square into an orb of light in the
chosen colour — a token drawn by its own shader, shedding the spell's light —
tied to the caster's effect, four at most.

What a spell with a duration leaves on the map — a zone, the Ember Hussar, the
Wall of Force, an orb of light, Sliding Blocks — lasts exactly as long as the spell's effect
on its caster, alike for all of them (`scripts/lib/spell-duration.js`): the
effect ending removes it, and its going removes the effect.

`scripts/spells/telekinetic-projectile.js` fires the spell like a gauss rifle
each time its attack roll shows in the chat (`scripts/lib/item-use.js`,
which can also act as a spell is cast or a weapon strikes, and waits for Dice
So Nice's dice through `scripts/lib/dice-landed.js`): energy gathers at the caster, a shot cracks across
to the target (`scripts/lib/jb2a-ranged.js`, shared with the fireball's
bolt), timed to the spell's own sound.

Its sound and animations, and the fireball's, are kept together by
`scripts/lib/timeline.js`: every client gets the whole show in one message and
plays it for itself by the server's clock, so a client that lags, the GM's
included, holds up no other, and catches up with the sound by itself.

`scripts/spells/detect-magic.js` sends out a sonar pulse as the spell is cast:
a ring of light crosses the 30-foot emanation, bending the map, and a fainter
one comes back with the echo (`scripts/lib/emanation-shader.js`, which draws a
shader once over a token's emanation, for everyone). A faint field stays over
the emanation for a while, for the GM to see what lies in it. It shows the
same whether there is magic about or not.

`scripts/spells/temporal-distortion.js` puts the spell's d4 on its card, and
once it is rolled and the creature has saved, plays the whole of it: three
waves bend the map on their way from the caster to the creature
(`scripts/lib/lens-waves.js`), the condition takes hold of the creature in a
way of its own (`scripts/lib/token-shader.js`), and is put on it for as long as
the spell says (`scripts/lib/condition-effect.js`, shared with Stagnate Time).
The save is read from the card, with PF2e Toolbelt or without it
(`scripts/lib/spell-saves.js`).

`scripts/weapons/whip.js` cracks a whip on every Strike made with one, by the
same `scripts/lib/item-use.js`, and on a critical hit plays a march with a hat
over the attacker's token, the whip cracking on its strongest beat. The whip
itself is drawn as it swings by `scripts/lib/cord.js`, which draws any cord
moving over the tokens, given the line it lies along at each moment.

Actors that spells create live in the "Ramzeth Customs" folder and are
deleted with their last token (`scripts/lib/spell-actors.js`).

## Working on it

Compendiums are stored as YAML under `src/packs/` and compiled into LevelDB
when a release is built. The `packs/` directory is generated and not committed.

After editing compendium content inside Foundry, shut Foundry down (LevelDB
holds a lock) and extract the changes back into the repository:

```sh
npm install -g @foundryvtt/foundryvtt-cli@3.0.4

for pack in ramzeth-prefabs ramzeth-sounds ramzeth-spells; do
  fvtt package unpack -n "$pack" --in packs --out "src/packs/$pack" --yaml --omitVolatile
done
```

`--omitVolatile` leaves a file alone when only timestamps and version stamps
changed, which keeps diffs readable.

Note the CLI's path asymmetry: the LevelDB side is addressed as a parent
directory with the compendium name appended, the YAML side as an exact path.
`pack` swaps them — `--in src/packs/<name> --out packs`.

## Releasing

Bump `VERSION`, commit, push to `main`. The workflow builds the packs, fills
the manifest placeholders and publishes the release. A push that leaves
`VERSION` alone does nothing.
