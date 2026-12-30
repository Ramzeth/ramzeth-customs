# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added

- Detect Magic: casting the system's spell sends out a sonar pulse, seen and
  heard by the whole table. A ring of light leaves the caster with a ping,
  crosses the 30-foot emanation, bending the map as it passes, and lights up
  the emanation's edge; a fainter ring comes back with the echo. A faint
  glowing field with a bright edge then stays over the emanation, fading by
  itself 18 seconds after the cast, so that the GM can see what lies in it.
  All of it keeps the emanation's own shape, for a caster of any size, glows
  in the dark, stays under the fog, and looks the same whether there is magic
  about or not. A caster hidden from the players sends out none. Needs
  `ASSETS/Sounds/Oneshots/Magic/detect_magic_sonar.wav`.
- A shader played once over a token's emanation, for everyone
  (`scripts/lib/emanation-shader.js`).
- Corrosive Muck: the system's spell leaves its pools on the map for its
  minute. A click on "10-foot bursts" in the card places them one after
  another — two at rank 5, three at 7, four at 9 — and a click once they are
  all there moves them, the oldest first. Each lands with a splash and lies
  under the tokens as bubbling acid, no two alike, bubbling quietly for the
  whole table; pools that overlap run together into one. They are greater
  difficult terrain, which PF2e's ruler counts for whoever walks through. A
  creature that starts its turn in a pool, or enters one on its own turn, gets
  a card with the 8d6 acid damage, its basic Reflex save for PF2e Toolbelt and
  the 1d6 persistent damage of a critical failure, once a round however many
  of the pools it is in. One shoved in is burnt once its turn begins there;
  one in the air, by its token's elevation, is left alone. The spell ending
  removes the pools.
  Needs `ASSETS/Animations/Generic/Liquid/LiquidSplash01_Regular_Green_400x400.webm`,
  `ASSETS/Sounds/Oneshots/Magic/acid_splash.wav` and
  `ASSETS/Sounds/Ambient/acid_with_bubbles.wav`.
- Whip: every Strike with a whip cracks it for the whole table, as its attack
  roll shows in the chat — with Dice So Nice, once the die has landed — hit
  or miss. A whip with runes or a name of its own counts, and so does an
  NPC's; a reroll, a Trip or a Disarm does not. A critical hit, a reroll's
  too, strikes up a few seconds of an adventurer's march while the whip is
  swung round, to crack on its strongest beat; a fedora hovers over the
  attacker's token, drops onto it with the crack and sways to the music.
  The whip itself is seen as well: it comes round from behind the attacker and
  cracks on the target, beside it on a miss, or before the attacker with no
  target; on a critical hit it is first whirled overhead (`scripts/lib/cord.js`).
  Needs `ASSETS/Sounds/Oneshots/Weapons/whip.mp3`,
  `ASSETS/Sounds/Oneshots/Weapons/whip_crit.wav` and
  `ASSETS/Images/Effects/fedora.webp`.
- Temporal Distortion: the system's spell has its d4 on its card, for the
  caster and the GM, and on a 4 the choice of the condition; the d4 in its
  text does the same. Once it is rolled and the creature has saved, in
  whichever order, the whole table sees and hears it in one go: three waves
  leave the caster, bending the map like a lens and shifting its colours to
  violet and red, and come together on the creature, and as the last arrives
  the condition takes hold of it — clumsy tears it out of step with itself,
  enfeebled strips its strength from it, stupefied scatters it among its own
  likenesses — over a pulsing noise that swells with each wave. The condition
  is put on it at that moment by itself, with the value and the rounds of its
  save. On a critical success the waves slide off, with no need of the d4. A
  save rolled anew afterwards sets the condition right. Works with PF2e
  Toolbelt's saves for targeted creatures, and without it with the card's own
  Save button. A creature hidden from the players gets only the condition.
  Needs `ASSETS/Sounds/Oneshots/Magic/temporal_distortion.wav` and
  `ASSETS/Sounds/Oneshots/Magic/temporal_distortion_resisted.wav`.
- For spells to share: waves bending the map between two points
  (`scripts/lib/lens-waves.js`), a shader over the map or on a token for a part
  of a show (`scripts/lib/map-shader.js`, `scripts/lib/token-shader.js`), the
  saves against a cast spell (`scripts/lib/spell-saves.js`), a condition for so
  many rounds (`scripts/lib/condition-effect.js`, taken out of Stagnate Time),
  and a row of the spell's own on its card (`scripts/lib/cast-card.js`).

### Fixed

- Fireball and Telekinetic Projectile fell out of step with their sound when
  the GM's client, or the caster's, lagged: it alone counted the animations'
  delays, and the other screens showed each only when told. Every client now
  gets the whole show at once and plays it for itself by the server's clock
  (`scripts/lib/timeline.js`). A client that freezes joins in again where the
  sound is by then, and holds up no one else. It starts a quarter of a second
  later than before, for the message to arrive.
- Fireball: the bolt's own small blast went on under the explosion, for
  seconds when thrown at close range. The bolt now fades as it lands.
- Fireball: at ranks 3 to 5 the blast was cut short before its light went out.
- Fireball: users viewing another scene are no longer dazzled by it.

### Changed

- Acting on a spell's cast or attack now covers weapons' Strikes as well:
  `scripts/lib/spell-cast.js` is now `scripts/lib/item-use.js`.
- A spell's zone can be one of several of the same cast, strike once a round
  rather than once a turn, and heed only a creature's own moves
  (`scripts/lib/spell-zone.js`).
- A region's picture can be a shader as well as a video, painting overlapping
  regions as one: `scripts/lib/region-video.js` is now
  `scripts/lib/region-picture.js`.
- Several regions with the same looped sound play it once
  (`scripts/lib/region-sound.js`): two Rust Clouds on a scene are no louder
  than one.

## [1.8.0] - 2026-12-24

### Added

- Telekinetic Projectile: each attack roll of the system's spell fires it
  like a gauss rifle, for the whole table, as the roll shows in the chat —
  with Dice So Nice, once the die has landed. Blue energy gathers at the
  caster's token for a moment, then a shot cracks across to the target and
  flashes on it, timed to a sound of its own: the shot on the crack, the
  flash on the boom. A reroll of the same attack, the card itself and the
  damage roll do nothing. Needs
  `ASSETS/Sounds/Oneshots/Magic/Impact_Magic_Attack_telekinetik_bolt.mp3`,
  and from JB2A (Patreon), copied with its folders,
  `ASSETS/Animations/Generic/RangedSpell/Missile/001/Cast/RangedMissileCast001_01_Blue_600x600.webm`
  and the five `ASSETS/Animations/Generic/Weapon_Attacks/Ranged/Snipe_01_Regular_Blue_*.webm`.
- Acting each time a spell is cast, or its attack rolled
  (`scripts/lib/spell-cast.js`).
- JB2A's ranged files picked by distance and laid between two points
  (`scripts/lib/jb2a-ranged.js`), taken out of Fireball to be shared.
- Waiting for Dice So Nice's dice to land (`scripts/lib/dice-landed.js`),
  taken out of the bursts that go off on a damage roll to be shared.

### Fixed

- Wall of Stone and Sliding Blocks: the GM's buttons — **Build Walls**,
  **Demolish Walls**, **Remove Blocks** — were missing from the card when a
  player cast the spell. They were GM-only text in the spell's description,
  which PF2e takes out of the card on the caster's client as it is made. The
  module now draws them on the GM's screen (`scripts/lib/cast-card.js`), on
  cards already in the chat too, and the descriptions no longer hold them.
  Spells already on a character work as they are.
- Wall of Stone: with Wall Height, its walls are 20 feet high, as the spell
  says, and no longer reach without end up and down. Walls already standing
  keep the height they were built with. The height of every spell's walls is
  now given in one place (`scripts/lib/wall-height.js`).
- Prefabs: the fires of Lumber_bunkhouse, Lumberjack_warehouse and
  Stables_poor_1 are heard again. Their sounds were looked for in
  `ASSETS/Sounds/ambient`, and the folder is `Ambient`: the server tells the
  two apart.

## [1.7.0] - 2026-12-05

### Added

- Wall of Force: the spell, forked into Ramzeth Spells, gets a "Place Wall"
  link. The player clicks where the wall starts and draws it out to where it
  ends — a straight line of any length up to 50 feet, at any angle — and
  clicks again; the line becomes the wall. One Foundry wall along it stops
  movement and lets light, sight and sound through, 20 feet high with Wall
  Height. A single token lies along the whole wall, turned to it, clicked,
  hovered and bordered along the wall itself, and fixed in place, so the
  wall can be targeted anywhere along it; its picture is JB2A's wall of force
  seen from above, a thin glowing bar stretched along the line, which needs
  `ASSETS/Animations/5th_Level/Wall_Of_Force/WallOfForce_01_Blue_V_200x25.webm`
  copied from JB2A (Patreon). Its actor has the wall's one pool of Hit Points — 60, 20
  more for every two ranks above 6 — with AC 10, Hardness 30 and immunity to
  critical hits and precision. The caster gets the spell's effect for its
  minute; when it ends the wall goes, and when the wall is destroyed or its
  token deleted the effect ends.
- Rust Cloud: the spell, forked into Ramzeth Spells without its damage, so
  its card has only PF2e's button to place the 20-foot burst; the placed
  burst becomes a hidden cloud for the caster's minute. A rust fog is drawn
  over it above the tokens, half see-through, and a howling wind loops for
  everyone while it stands (needs
  `ASSETS/Animations/4th_Level/fog_cloud_rust.webm` and
  `ASSETS/Sounds/Ambient/tornado.mp3`). Each creature starting its turn in
  the cloud gets a card for the caster with PF2e's own damage button — 5d10
  slashing, 1d10 more every two ranks above 4 — and its basic Fortitude save
  for PF2e Toolbelt's target helper. A metal creature's card has a GM
  "Rusts" button: the cloud grows 5 feet, to a 40-foot burst at most, and the
  creature takes the spell's persistent slashing damage. With PF2e Visioner
  active the cloud carries Visioner's concealment, so creatures seen through
  its edge are concealed.
- A looped sound for as long as a region stands (`scripts/lib/region-sound.js`),
  played in the ambient channel for everyone alike.
- A region's video can be drawn above the tokens as well as below them
  (`scripts/lib/region-video.js`, `layer`).
- Line placement (`scripts/lib/region-placement.js`): a template drawn out
  between two clicked points, its length capped.
- Tokens of a shape of their own (`scripts/lib/token-shape.js`): a turned
  token clicked and bordered along its turned box, and tokens that cannot be
  dragged.

### Changed

- Every spell with a duration ties what it leaves on the map to the spell's
  effect on its caster the same way (`scripts/lib/spell-duration.js`): the
  zones, the Ember Hussar, the Wall of Force and the orbs of Light. The
  effect ending removes them, their going removes the effect, and any whose
  effect has gone missing is ended as a turn begins on its scene — now the
  Ember Hussar, the Wall of Force and the orbs too, not only the zones.
- Sliding Blocks now give the caster the spell's effect for its 10 minutes,
  tied to the blocks the same way: when it ends or lapses in PF2e Auto Action
  Tracker, the cast's blocks go silently, and when the last block is
  destroyed, the effect goes too. The GM's button on the card removes both.
  Blocks placed before the update are not tied to anything and still go only
  by that button.
- Stagnate Time, Awaken Entropy and Rust Cloud share one mechanism for their
  zones (`scripts/lib/spell-zone.js`): casting from the template, the tie to
  the caster's effect, and hearing creatures through Foundry's region events,
  once a turn at most. Stagnate Time now hears a creature beginning its turn
  in its field that way too, instead of measuring it itself; a field placed
  before the update asks no saves, and is cast again.
- Awaken Entropy and Rust Cloud in Ramzeth Spells have the system's save,
  damage and heightening again, as in PF2e 8.7.2, so their sheets and cards
  read "Defense basic Fortitude". Their cast cards still keep only the
  button placing the burst: the Save and Damage buttons, and PF2e Toolbelt's
  targets on the card, are hidden (`scripts/lib/cast-card.js`), since each
  creature's damage and save come through the module's cards. Awaken
  Entropy's text and source are brought up to the remastered Dark Archive.
- Stagnate Time's cast card keeps only the button placing the burst too: its
  Will save, and PF2e Toolbelt's targets on the card, are hidden, since no
  one saves as it is cast — only on beginning a turn in the field, through
  the module's card. The system's spell is used as it is; no fork.
- Awaken Entropy's damage card is now the module's shared one
  (`scripts/lib/damage-card.js`), used by Rust Cloud as well. Entropy cards
  posted before the update no longer roll.
- Every wall the module raises — Wall of Force, Wall of Stone's sections,
  Sliding Blocks — shows its Hit Points bar to anyone hovering it. Walls
  raised before keep the setting they were made with.

### Fixed

- A creature already standing in Rust Cloud or Awaken Entropy when it was
  cast was not heard beginning its turn there, and got no damage card, until
  it moved or the zone grew: Foundry could leave the new zone off the
  creature's list of regions while the template was swapped for it. Every
  token's list is now worked out afresh once the swap is done.
- In an encounter not tied to a scene, Awaken Entropy could grow on every
  Sustain, more than once a turn and on the turn it was cast.
- Sliding Blocks placed in quick succession could each make their own block
  actor, and could go past six: the GM now builds them one at a time.
- A spell attack against a wall the module raises, turned against a DC other
  than AC — against Reflex or Fortitude by a Shadow Signet — found no DC and
  hit nothing. Every such wall now has Fortitude, Reflex and Will at +0, each a
  DC of 10, as its AC. Walls raised before keep having none.

## [1.6.0] - 2026-12-02

Relaunch the world once after updating: the module now declares a region
behavior type in its manifest.

### Added

- Awaken Entropy: the spell, forked into Ramzeth Spells without its damage,
  save and two variants, has a card with nothing but its 10-foot burst.
  Placing the burst raises a hidden zone where the map decays: it blurs,
  drains to a dusky violet grey and darkens, in patches that creep slowly,
  within a faint violet rim. On the ground in it, under the tokens and
  leaving their borders, bars and names alone, lies JB2A's dark violet
  portal, half see-through, its ring at the zone's edge, fading in and out
  with the zone and growing with it; it needs
  `ASSETS/Animations/Generic/Portals/Portal_Dark_Purple_H_400x400.webm`
  copied from JB2A (Patreon). When a creature moves into it — passing through
  included — or begins its turn in it, the caster's owners and the GM get a
  card with a damage button: 8d6 void, a die more per rank above 6, force for
  creatures void does not harm. It rolls as any PF2e damage does, through
  PF2e's damage dialog with the caster's bonuses to spell damage; the damage
  message gets the creature as its target and the basic Fortitude save on it
  for PF2e Toolbelt's target helper, and the card's button is spent. A
  creature is hurt once a turn at most in an encounter. Sustaining the spell
  through PF2e Auto Action Tracker, from the turn after it was cast, grows
  the zone once a turn — 10 feet more of radius, to 40, and the damage die up
  a size, to d12 — and with each step the blur widens and the zone darkens
  further, easing to its new size. The caster gets the spell's effect for
  its minute; when it ends or lapses the zone goes, and removing the zone
  ends the effect.
- Region videos (`scripts/lib/region-video.js`): a looping video drawn on the
  ground of a circular region by each client, between tiles and tokens,
  following the region as it grows and fading in and out with it.
- Spell zones (`scripts/lib/region-events.js`): a region behavior type of the
  module's own, through which a spell's region hears Foundry's region events
  — a token moving in, a turn beginning in it — on the designated GM's
  client.
- Ember Doppelgänger: the spell, forked into Ramzeth Spells, gets a "Summon
  Ember Hussar" link that places one square. The square becomes the Hussar: a
  new actor with the duplicate's statistics — AC, Hit Points by rank,
  immunities, weaknesses, failing its own saves and skill checks, no
  flanking — and a token named only "Ember Hussar" wearing the caster's
  token picture, size and side, drawn as ash with glowing seams of embers, a
  smouldering outline and a thin haze of smoke with rising sparks, in a
  little flickering firelight. The caster gets the spell's effect for its
  minute; when it ends the Hussar goes, and when the Hussar is destroyed or
  removed the effect ends. When the spell's damage is rolled from its card,
  the Hussar hurls a fireball at the placed burst — Fireball's animation,
  sound, light, shake and dazzle, drawn to the 10-foot burst and looking like
  the fireball of the same damage. With PF2e Auto Action Tracker, choosing
  Sustain posts the spell's own card again — at the rank cast, as the user
  who cast it — for the next blast, with its burst, damage, targets and saves
  working as on any spell card; letting the spell lapse ends it and the
  Hussar goes.
- Support for sustaining spells through PF2e Auto Action Tracker
  (`scripts/lib/sustain.js`): a spell can be told when it is sustained, and
  post its own card again.
- Light: the cantrip, forked into Ramzeth Spells, gets a "Create Light" link.
  The player picks the light's colour — offered as the one they picked last
  — and places a half-square marker on the middle of a cell, which becomes
  the orb: a half-square token the caster's owners drag about, drawn as a
  small bright sphere in a soft glow and a slowly shimmering halo of that
  colour, shedding the spell's light in it, softly pulsing — 20 feet bright
  and 20 dim, 60 and 60 from rank 4. Each of
  a caster's orbs is numbered, "Light 1" to "Light 4", shown on hover, and the
  caster gets an effect for the day with the same number; deleting it
  dismisses that orb, and deleting the orb ends the effect. A fifth orb puts
  out the caster's oldest.
- Dice So Nice and PF2e Auto Action Tracker are listed as recommended
  modules.
- A reusable token shader (`scripts/lib/token-shader.js`): draws a spell's
  shader on the picture of any token it marks, beyond its edge too, on each
  client, with settings of each token's own where the spell gives them.

### Changed

- Actors made by spells — Wall of Stone's sections, Sliding Blocks, the Ember
  Hussar — are kept in a "Ramzeth Customs" folder in the Actors sidebar, and
  deleted as soon as their last token leaves the map. On loading, the GM's
  client also sweeps away any left without tokens.
- The lens field is now a plain region shader (`scripts/lib/region-shader.js`)
  that knows no spell: Stagnate Time's look lives in its own file. A region's
  shader can take settings of the region's own, and eases over to its new
  size and settings when the region changes.
- Setting off a burst when its damage is rolled from the card, after the
  dice land, is now its own piece (`scripts/lib/damage-burst.js`), shared by
  Fireball and Ember Doppelgänger; Fireball keeps its look.
- The one-square template — Sliding Blocks, the Ember Hussar, Light — is held
  by its centre while being placed, snapping to the centre of the cell under
  the cursor (freely with Shift), instead of by its corner. It no longer shows
  measurements: PF2e's own placement of measured templates replaced the
  centring.

### Fixed

- A placement link pressed with nothing left to place — "already on the map",
  every block of a cast placed — or a colour choice called off no longer
  switches the module's template shaping off until reload, after which no
  orb, block or Hussar could be placed at all.

## [1.5.0] - 2026-10-06

### Added

- Stagnate Time: placing the spell's template raises a field where time runs
  thick, hidden as a region but plain to see on the map, which bends inside
  it — the picture rocks in a slow swirl, faint rings creep outward, its
  colour drains to a cold grey, and the edge refracts like glass. The caster
  gets the spell's effect for its minute; when it ends the field goes, and
  removing the field ends the effect. In an encounter, a creature starting
  its turn in the field gets a message, for its owners and the GM, with a
  button that rolls its Will save against the caster's spell DC; a failure
  slows it 1 and a critical failure 2, until the end of that turn. Creatures
  already standing in the field when it appears are asked too, from the
  first turn of the encounter. The caster's effect and the slows run on PF2e
  timers and are removed by PF2e when they run out.
- A reusable lens field (`scripts/lib/lens.js`): a shader bending the map
  inside any region a spell marks, drawn on each client and fading in and
  out with its region.

## [1.4.1] - 2026-10-06

### Changed

- Fireball: how big the fireball looks follows the damage rolled rather than
  the rank cast. It looks like the rank whose average damage the roll is
  nearest — from 25 damage it looks like rank 4, then 32, 39, 46, 53, 60 and
  67 for ranks 5 to 10 — so a lucky roll looks bigger and a poor one smaller,
  about as often each way, and bonus damage beyond the rank shows too.
- Wall of Stone: each section is shut in a rectangle of terrain walls around
  the stone drawn on its tile, its axis on the grid edge, instead of a single
  wall on the edge. The inside of the stone is now in view from either side,
  so a section's token can be seen and targeted, while nothing beyond the
  wall can be seen through it and nothing passes. Sections built before keep
  their single wall until the wall is demolished and built again.

## [1.4.0] - 2026-10-05

### Added

- Fireball animation, played by the module rather than Automated Animations.
  A bead of fire grows silently at the caster's hand, flies to the centre of
  the burst as a bolt of fire for the whole of the whoosh — its light
  carried along with it — and blossoms into the explosion with the bang, the
  moment it lands. It goes off when the damage is rolled from the spell's chat
  card, once Dice So Nice's dice have landed, at the template placed from
  that same card; placing the template only marks where. Each card's fireball
  goes off once, so a reroll does not explode again. Every rank from 3 to 10
  is a step up: the fire goes from orange through amber, gold and white to
  blinding white edged in blue and then violet; it grows from short of the
  burst's edge to well past it; a short blast becomes a long one with a glow.
  At every rank a real light flares over the scene with the strike, reaching
  further with every rank, and dies down smoothly with the fire —
  ember-orange while the ground still smoulders. From rank 4 every screen at
  the table is dazzled for a moment, harder with every rank, until at rank 10
  the whole screen goes white; the fireball bursts out of the flash as it
  starts to clear. From rank 5 it leaves its mark, more of it with every
  rank: glowing cracks in the ground; a shockwave from rank 6; the fireball
  blazing on from rank 8, spreading wider and thinner as it burns out;
  red-hot ground from rank 9. The fire is drawn above the scene's lighting,
  so it shows on a dark map whether or not a light falls on it. Every client
  starts loading the animations as soon as the template is placed, so even
  the first fireball of a session plays in full. Uses free JB2A animations —
  Fireball, Fire Bolt and generic fire, ground and shockwave files — copied
  into `Data/ASSETS/Animations/` with JB2A's own folders.
- Screen shake with the fireball's blast: none at rank 3, harder and longer
  with every rank above. Users flagged `noShake` are left out — meant for a
  TV used as a play mat.
- Fireball sound, timed to what is on screen: the whoosh while the bolt
  flies, the bang the moment it lands, together with the flash, the blast and
  the shake. Quiet at rank 3 and louder with every rank; the lower
  ranks cut the bang's rumble short with a fade, since their blast is over
  sooner. Ranks 7 and 8 use a slower, deeper version of the sound with a
  longer tail, and ranks 9 and 10 a deeper and longer one still, both made
  from the same source and kept as `fireball_heavy.ogg` and
  `fireball_huge.ogg` beside it in `Data/ASSETS/Sounds/Oneshots/Fire/`.

### Changed

- Sounds are no longer placed on the map: everyone hears them at the same
  volume. A placed sound reached only users with a token selected near it, so
  it went silent while a template was being placed and never reached a
  display user with no tokens. Applies to Wall of Stone collapsing and a
  Sliding Block destroyed as well.
- Sounds are played by each client through Foundry's own audio, on the
  interface channel, instead of through Sequencer: Sequencer fades an
  unplaced sound out from full volume whatever volume it was playing at, so
  a quiet sound leapt to full just before it ended. They reach the other
  clients over the module's own socket, which needs the world to be
  relaunched once after updating.

## [1.3.1] - 2026-10-04

### Added

- Sliding Blocks: a destroyed block plays a sound where it stood. Removing the
  blocks when the spell ends stays silent.

### Changed

- Sequencer is now a required dependency. Sounds are always placed on the map
  where things happened; the flat, unplaced fallback is gone.

## [1.3.0] - 2026-10-03

### Added

- Sliding Blocks: a **Place Block** link in the spell's description places up
  to six one-square blocks, each becoming a block as soon as it is placed. A
  block is a token carrying the picture and an unlinked hazard with the
  block's AC, Hardness and Hit Points, owned by whoever owns the caster so the
  player can drag it. Eight one-way walls attached to it follow wherever it is
  dragged, keep anything from moving into it, and stop sight, light and sound
  passing through it.
- Sliding Blocks: a block at 0 Hit Points, or whose token is deleted, is
  removed together with its walls.
- Sliding Blocks: blocks levitate. Raising a block's token raises its walls
  with it, so creatures can pass beneath a lifted block and anything at its
  height is still stopped. Needs the Wall Height module, now listed as
  recommended; without it a block's walls stand at every elevation.
- Sliding Blocks: **Remove Blocks** button on the cast's chat card, for the
  GM, which clears every block of that casting.
- Sliding Blocks in the Ramzeth Spells compendium, with the placement link and
  the button in its description.

## [1.2.0] - 2026-10-03

### Added

- Wall of Stone: one click on the template link starts a placement run.
  Sections are placed one after another until right-click or Escape, up to the
  spell's 120 feet.
- Wall of Stone: **Build Walls** button on the cast's chat card, for the GM.
  Each placed section becomes a wall, a stone tile and an unlinked hazard token
  with the section's AC, Hardness, Hit Points and immunities, and no health bar
  shown. Pressing it again adds newly placed sections instead of rebuilding.
- Wall of Stone: **Demolish Walls** button that removes everything the cast
  created.
- Wall of Stone: a section reduced to 0 Hit Points, or whose token is deleted,
  collapses. Its wall and tile are removed, rubble and difficult terrain take
  their place, and a collapse sound plays where it stood.
- Wall of Stone in the Ramzeth Spells compendium, with the placement link and
  the buttons in its description.

### Changed

- All images and sounds are referenced from `Data/ASSETS/` instead of
  `fa-nexus-assets/`. The files must be present there on the server; the module
  does not ship them.

### Fixed

- "92 Skirmish" in the Combat playlist pointed at a lowercase `assets/` folder
  that does not exist on a case-sensitive server.

## [1.1.0] - 2026-09-21

### Added

- Ramzeth Prefabs and Ramzeth Sounds compendiums, built from YAML sources, and
  an empty Ramzeth Spells compendium.
- Wall of Stone templates are placed as a thin stone-coloured line instead of a
  square.

[unreleased]: https://github.com/Ramzeth/ramzeth-customs/compare/1.8.0...HEAD
[1.8.0]: https://github.com/Ramzeth/ramzeth-customs/compare/1.7.0...1.8.0
[1.7.0]: https://github.com/Ramzeth/ramzeth-customs/compare/1.6.0...1.7.0
[1.6.0]: https://github.com/Ramzeth/ramzeth-customs/compare/1.5.0...1.6.0
[1.5.0]: https://github.com/Ramzeth/ramzeth-customs/compare/1.4.1...1.5.0
[1.4.1]: https://github.com/Ramzeth/ramzeth-customs/compare/1.4.0...1.4.1
[1.4.0]: https://github.com/Ramzeth/ramzeth-customs/compare/1.3.1...1.4.0
[1.3.1]: https://github.com/Ramzeth/ramzeth-customs/compare/1.3.0...1.3.1
[1.3.0]: https://github.com/Ramzeth/ramzeth-customs/compare/1.2.0...1.3.0
[1.2.0]: https://github.com/Ramzeth/ramzeth-customs/compare/1.1.0...1.2.0
[1.1.0]: https://github.com/Ramzeth/ramzeth-customs/releases/tag/1.1.0
