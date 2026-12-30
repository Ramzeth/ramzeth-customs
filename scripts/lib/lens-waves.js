// Waves bending the map on their way from one point to another, as a mass
// bends light: three of them leave the first in circles, are thrown back from
// all round, and come together on the second. A part of a show, for
// lib/timeline.js.
//
// They bounce off an unseen ellipse with the two points in its foci, and so
// all of it arrives at once: every way from one focus to the other by the wall
// is equally long. The wall itself is never worked out. A point is inside it
// while its distances to the two add up to less than that length, and a wave
// gone s squares is a circle of s about the first point, and one of the length
// less s about the second. With both points in one place the waves go out from
// it and come back.
//
// The map is seen through a wave as through a thick lens, each colour bent by
// its own amount. Ahead of a crest, where time is pressed together, it turns
// violet, and behind, where it is drawn out, red — as a passing siren's note
// goes up and down.

import { bendMap } from "./map-shader.js";

export const WAVES = 3;

// How much longer than straight the way by the wall is, in squares, and the
// least it may be.
const DETOUR = 2.6;
const SHORTEST = 5;

// The far point is drawn in before each wave strikes it, for this long, and
// has settled this long after the last.
const DRAWN_IN_MS = 200;
const SETTLES_MS = 350;

// Lengths are in grid squares, from the point the waves come together on.
const FRAGMENT = `
precision highp float;
varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize, outputFrame, inputClamp;
uniform mat3 toPlace, toScreen;
uniform vec2 from;
uniform float way;        // from one point to the other by the wall
uniform float gone;       // how far the first wave has come
uniform float gap;        // between one wave and the next
uniform float power;
uniform float hue;        // how far the colours shift
uniform float grip;       // the far point drawn in (above 0) or let out (below)
uniform float ring, ringPower;  // a wave going out from the far point

const float WIDTH = 0.34;

vec4 at(vec2 p) {
  vec2 px = (toScreen * vec3(p, 1.0)).xy;
  return texture2D(uSampler, clamp((px - outputFrame.xy) * inputSize.zw, inputClamp.xy, inputClamp.zw));
}

// How a wave bends the map: towards its crest from both sides. x: how far
// ahead of the crest. crest: gathers its light. early: above 0 ahead of a
// wave, and below 0 behind one.
float bend(float x, float strength, inout float crest, inout float early) {
  float e = exp(-x * x / (WIDTH * WIDTH));
  crest += strength * (e * e - 0.35 * exp(-x * x / (WIDTH * WIDTH * 4.0)));
  early += strength * 2.33 * x / WIDTH * e;
  return strength * e * x / WIDTH;
}

void main() {
  vec2 b = (toPlace * vec3(vTextureCoord * inputSize.xy + outputFrame.xy, 1.0)).xy;
  vec2 a = b - from;
  float la = max(length(a), 0.001), lb = max(length(b), 0.001);
  vec2 shift = vec2(0.0);
  float crest = 0.0, early = 0.0;

  float inside = smoothstep(-0.02, 0.45, way - la - lb);
  if (power > 0.0 && inside > 0.0) {
    // Weaker as they spread, stronger as they close in.
    float leaving = inside * power * clamp(0.95 / sqrt(la + 0.3), 0.30, 1.1) * mix(0.55, 1.0, smoothstep(0.3, 1.6, lb));
    float coming = inside * power * clamp(1.10 / sqrt(lb + 0.35), 0.45, 1.25) * smoothstep(0.0, 0.55, lb);
    for (int i = 0; i < ${WAVES}; i++) {
      float n = float(i), head = gone - gap * n, w = 1.0 - 0.08 * n;
      float here = step(0.0, head) * step(head, way);
      shift += a / la * bend(la - head, leaving * w * here * smoothstep(0.0, 0.5, head), crest, early);
      shift -= b / lb * bend(way - lb - head, coming * w * here * smoothstep(0.0, 1.0, head), crest, early);
    }
  }
  if (ringPower > 0.0) shift += b / lb * bend(lb - ring, ringPower, crest, early);
  shift *= 0.34;
  shift += b * grip * exp(-lb * lb / 0.55);

  if (dot(shift, shift) < 1e-7) { gl_FragColor = texture2D(uSampler, vTextureCoord); return; }

  vec3 sum = vec3(0.0), weight = vec3(0.0);
  float alpha = 0.0;
  for (int i = 0; i < 9; i++) {
    float t = float(i) / 4.0 - 1.0;
    vec3 w = max(1.0 - abs(vec3(t + 0.72, t, t - 0.72)) * 1.55, 0.0);
    vec4 c = at(b + shift * (1.0 - 0.80 * t));
    sum += c.rgb * w; weight += w; alpha += c.a / 9.0;
  }
  vec3 c = sum / weight;
  // Light gathers along the crest, and is missing beside it.
  c *= 1.0 + 0.55 * clamp(crest, -0.6, 1.2);
  c += 0.05 * max(crest, 0.0) * vec3(0.80, 0.90, 1.0);
  float violet = clamp(early, 0.0, 1.0) * hue, red = clamp(-early, 0.0, 1.0) * hue;
  float g = dot(c, vec3(0.30, 0.59, 0.11));
  c = mix(c, vec3(0.62, 0.40, 1.0) * (0.55 * c.gbb + 0.85 * g + 0.04), violet);
  c = mix(c, vec3(1.0, 0.36, 0.27) * (0.55 * c.rrg + 0.85 * g + 0.04), red);
  gl_FragColor = vec4(c, alpha);
}`;

const ramp = (x, a, b) => {
  const t = Math.min(Math.max((x - a) / (b - a), 0), 1);
  return t * t * (3 - 2 * t);
};

// When the last wave has arrived, from the start of the first.
export function lensWavesArrive({ waveMs, gapMs }) {
  return waveMs + (WAVES - 1) * gapMs;
}

// from, to: the two points, in the scene's pixels; square: the size of its grid
// square. atMs: when the first wave leaves. waveMs: how long each is on its
// way, whatever the distance; gapMs: between one and the next. hue: how far
// they shift the colours, 0 to 1. burst: a last wave, going out from the far
// point once they are all there, or null — { power, speed, fadeMs, lastsMs },
// speed in squares a second.
export function lensWavesPart({ from, to, square, atMs = 0, waveMs, gapMs, hue, burst = null }) {
  const apart = [(from.x - to.x) / square, (from.y - to.y) / square];
  const way = Math.max(Math.hypot(...apart) + DETOUR, SHORTEST);
  const speed = way / waveMs;
  const thereMs = lensWavesArrive({ waveMs, gapMs });
  let map = null;

  const look = (ms) => {
    const l = { gone: ms * speed, power: 0, grip: 0, ring: 0, ringPower: 0 };
    if (ms < thereMs) l.power = ramp(ms, 0, 40);
    for (let n = 0; n < WAVES; n++) {
      const x = ms - n * gapMs - waveMs;
      if (x < -DRAWN_IN_MS) continue;
      l.grip += 0.22 * (x < 0 ? ramp(x, -DRAWN_IN_MS, 0) : Math.exp(-x / 60) * Math.cos(x / 30));
    }
    const since = ms - thereMs;
    if (burst && since >= 0 && since < burst.lastsMs) {
      l.ring = 0.3 + since / 1000 * burst.speed;
      l.ringPower = burst.power * Math.exp(-since / burst.fadeMs);
    }
    return l;
  };

  return {
    atMs,
    endMs: atMs + thereMs + Math.max(burst?.lastsMs ?? 0, SETTLES_MS),
    each(ms) {
      const l = look(ms - atMs);
      map ??= bendMap({
        x: to.x, y: to.y, square,
        fragment: FRAGMENT,
        uniforms: { ...l, from: apart, way, gap: gapMs * speed, hue }
      });
      Object.assign(map.uniforms, l);
      map.place();
    },
    done: () => map?.remove()
  };
}
