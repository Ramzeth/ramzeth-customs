// Where the module's media live.
//
// None of these files ship with the module. They sit in the world's
// Data/ASSETS folder, which is backed up on its own; the module only knows
// their paths. Keeping every path in this one file means moving or renaming
// an asset is a single edit, and the code itself never spells out a location.
//
// Compendium content (prefabs, playlists) refers to ASSETS directly in its
// own data and is not covered here.

const STONE_COLLAPSE = "ASSETS/Sounds/Oneshots/Stone/Rock-Fall-Colosseum_Collapse.mp3";

// JB2A, free edition, copied out of the module's Library folder with its
// folders kept.
const FIREBALL = "ASSETS/Animations/3rd_Level/Fireball";
const FIRE_BOLT = "ASSETS/Animations/Cantrip/Fire_Bolt";
const GENERIC = "ASSETS/Animations/Generic";
const SNIPE = `${GENERIC}/Weapon_Attacks/Ranged/Snipe_01_Regular_Blue`;

export const ASSETS = {
  wallOfStone: {
    // One grid square of straight stone wall. The art runs along the image's
    // long axis.
    wallTile: "ASSETS/Images/!Core_Settlements/Structures/Building/Walls_and_Curbs/Wall_Stone_B/Wall_Stone_Earthy_B1_Straight_C_1x1.webp",

    // A pile two squares long and one deep.
    rubble: "ASSETS/Images/!Core_Settlements/Structures/Rubble/Rubble_Piles/Stone/Rubble_Pile_Stone_Earthy_A36_4x2.webp",

    collapse: STONE_COLLAPSE
  },

  slidingBlocks: {
    // A square stone plinth, standing in for the cube seen from above. Drawn
    // at two squares and scaled down onto a one-square token.
    cube: "ASSETS/Images/!Core_Settlements/Structures/Statues/Bases/Base_Stone_Sandstone_Square_B_2x2.webp",

    // TODO: placeholder. This is the Wall of Stone collapse, a whole wall
    // section coming down; a single 5-foot block crumbling wants a sound of
    // its own.
    destroy: STONE_COLLAPSE
  },

  wallOfForce: {
    // JB2A (Patreon), 5th_Level/Wall_Of_Force: a wall of force seen from
    // above — a glowing, shimmering bar with rounded ends, 25 file pixels
    // thick over a 200-pixel square — looped.
    wall: "ASSETS/Animations/5th_Level/Wall_Of_Force/WallOfForce_01_Blue_V_200x25.webm"
  },

  rustCloud: {
    // A cloud of rust, seen from above, looped.
    cloud: "ASSETS/Animations/4th_Level/fog_cloud_rust.webm",

    // A howling wind, looped for as long as the cloud lasts.
    sound: "ASSETS/Sounds/Ambient/tornado.mp3"
  },

  telekineticProjectile: {
    // A magic bolt: a charge building for about a second, the crack of the
    // shot, and a deep boom dying away over several seconds.
    sound: "ASSETS/Sounds/Oneshots/Magic/Impact_Magic_Attack_telekinetik_bolt.mp3",

    // JB2A (Patreon), Generic/RangedSpell/Missile/001/Cast: energy gathering
    // at a point and flaring, drawn 600 pixels — three squares — across.
    charge: `${GENERIC}/RangedSpell/Missile/001/Cast/RangedMissileCast001_01_Blue_600x600.webm`,

    // JB2A (Patreon), Generic/Weapon_Attacks/Ranged/Snipe: a shot crossing
    // the whole path at once and flashing where it lands, drawn at fixed
    // lengths.
    shots: [
      { feet: 5,  src: `${SNIPE}_05ft_600x400.webm` },
      { feet: 15, src: `${SNIPE}_15ft_1000x400.webm` },
      { feet: 30, src: `${SNIPE}_30ft_1600x400.webm` },
      { feet: 60, src: `${SNIPE}_60ft_2800x400.webm` },
      { feet: 90, src: `${SNIPE}_90ft_4000x400.webm` }
    ]
  },

  detectMagic: {
    // Made for the module: a sonar ping with a low thump under it, a glint
    // at 1.2 s and the ping's faint echo at 2.2 s, in a long reverb.
    sound: "ASSETS/Sounds/Oneshots/Magic/detect_magic_sonar.wav"
  },

  temporalDistortion: {
    // A pulsing noise, three seconds of it, cut from the first two of
    // Time_Exit_-fast_noise.mp3: louder as each of three waves leaves, 292 ms
    // apart, and as each arrives, 1022 ms later. From the third on, at 1606 ms,
    // the sample's own rustle, dying away as the sample does.
    sound: "ASSETS/Sounds/Oneshots/Magic/temporal_distortion.wav",

    // The same with no rustle, dying away as the third arrives.
    resisted: "ASSETS/Sounds/Oneshots/Magic/temporal_distortion_resisted.wav"
  },

  corrosiveMuck: {
    // JB2A (Patreon), Generic/Liquid: green liquid bursting outward from a
    // point, and the smoke of what it burnt.
    splash: `${GENERIC}/Liquid/LiquidSplash01_Regular_Green_400x400.webm`,

    // Made for the module: a wet splash turning to a fierce sizzle that dies
    // down.
    splashSound: "ASSETS/Sounds/Oneshots/Magic/acid_splash.wav",

    // Acid bubbling away, looped. Cut from acid_with_bubbles_ambient.mp3,
    // which fades out at its end: the end runs into the beginning instead.
    bubbling: "ASSETS/Sounds/Ambient/acid_with_bubbles.wav"
  },

  whip: {
    // A swish, and the crack a third of a second in.
    crack: "ASSETS/Sounds/Oneshots/Weapons/whip.mp3",

    // One phrase of an adventurer's march, just under eight seconds, fading
    // out on its last note, and over it the whip of the file above: swung
    // round faster and faster, and cracked on the march's strongest beat,
    // 2435 ms in. One file, so that the two are never apart.
    critical: "ASSETS/Sounds/Oneshots/Weapons/whip_crit.wav",

    // A brown fedora seen from the side, cut out, with a soft shadow of its
    // own, 555 by 415 pixels.
    hat: "ASSETS/Images/Effects/fedora.webp"
  },

  awakenEntropy: {
    // JB2A (Patreon), Generic/Portals: a portal seen from above — a dark
    // core in a glowing violet ring with flares round its edge — looped.
    portal: "ASSETS/Animations/Generic/Portals/Portal_Dark_Purple_H_400x400.webm"
  },

  // JB2A draws its art at 200 pixels per 5-foot square. That is the scale of
  // the files themselves and has nothing to do with the grid of any scene:
  // Sequencer maps each file onto whatever grid the scene uses.
  fireball: {
    // 800 file pixels square — a 20-foot blast at the file's own scale.
    explosion: `${FIREBALL}/FireballExplosion_01_Orange_800x800.webm`,

    // The fireball still blazing, as a looped ball without flying debris,
    // for the higher ranks.
    afterglow: `${FIREBALL}/FireballLoopNoDebris_01_Orange_800x800.webm`,

    // A ring of energy bursting outward from a bright point. Blue-white in
    // the file.
    shockwave: `${GENERIC}/Template/Circle/OutPulse/OutPulse_02_Regular_BlueWhite_Burst_600x600.webm`,

    // Glowing cracks in the ground, looped: a compact patch, a wide sparse
    // spread, and a dense one.
    cracksCompact: `${GENERIC}/Fire/GroundCrackLoop_03_Regular_Orange_600x600.webm`,
    cracksWide: `${GENERIC}/Fire/GroundCrackLoop_02_Regular_Orange_600x600.webm`,
    cracksDense: `${GENERIC}/Fire/GroundCrackLoop_01_Regular_Orange_600x600.webm`,

    // A disc of red-hot broken ground, looped.
    scorched: `${GENERIC}/Fire/ScorchedEarth_01_Black_800x800.webm`,

    // Eight seconds long. The heavy and huge versions are made from the same
    // source, slowed — which also lowers the pitch — and given a reverb tail,
    // for the higher ranks.
    sound: "ASSETS/Sounds/Oneshots/Fire/fireball.ogg",
    soundHeavy: "ASSETS/Sounds/Oneshots/Fire/fireball_heavy.ogg",
    soundHuge: "ASSETS/Sounds/Oneshots/Fire/fireball_huge.ogg",

    // The bead at the caster's hand and its streak, drawn at fixed lengths.
    // Each file is its length plus 200 file pixels of run-up at either end.
    // The one nearest the actual distance is stretched to fit it.
    beams: [
      { feet: 5,  src: `${FIREBALL}/FireballBeam_01_Orange_05ft_600x400.webm` },
      { feet: 15, src: `${FIREBALL}/FireballBeam_01_Orange_15ft_1000x400.webm` },
      { feet: 30, src: `${FIREBALL}/FireballBeam_01_Orange_30ft_1600x400.webm` },
      { feet: 60, src: `${FIREBALL}/FireballBeam_01_Orange_60ft_2800x400.webm` },
      { feet: 90, src: `${FIREBALL}/FireballBeam_01_Orange_90ft_4000x400.webm` }
    ],

    // A bolt of fire flying the path, laid out the same way.
    bolts: [
      { feet: 5,  src: `${FIRE_BOLT}/FireBolt_01_Regular_Orange_05ft_600x400.webm` },
      { feet: 15, src: `${FIRE_BOLT}/FireBolt_01_Regular_Orange_15ft_1000x400.webm` },
      { feet: 30, src: `${FIRE_BOLT}/FireBolt_01_Regular_Orange_30ft_1600x400.webm` },
      { feet: 60, src: `${FIRE_BOLT}/FireBolt_01_Regular_Orange_60ft_2800x400.webm` },
      { feet: 90, src: `${FIRE_BOLT}/FireBolt_01_Regular_Orange_90ft_4000x400.webm` }
    ]
  }
};
