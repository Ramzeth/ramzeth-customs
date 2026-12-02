// Tokens of a shape of their own: a spell's token that stands for something
// that is not a creature — a wall's whole length, say — clicked, hovered and
// bordered along that shape, and fixed where it stands.
//
// Foundry turns a token's picture with its rotation, but not the shape it is
// clicked and bordered by, which keeps to the token's unturned box. A long,
// thin token laid along a slanting wall would answer clicks over a wide box
// of the map round it, nowhere near the wall. Here a spell gives the shape —
// in the token's own coordinates, from its top-left corner — and it is used
// for both. A token so registered can also be fixed: it cannot be dragged,
// as what it stands for does not move.
//
// The shape is Foundry's own Token#getShape, which no public API covers:
// should a version of Foundry use it differently, the token is clicked by its
// box again, and nothing else is affected.

import { MOD } from "../const.js";

// Kinds of token with a shape of their own.
const kinds = [];

let wrapped = false;

// test(tokenDocument): whether a token is one. shape(token): its shape, as a
// PIXI shape in the token's own coordinates. fixed: whether it cannot be
// dragged.
export function registerTokenShape({ test, shape, fixed = false }) {
  kinds.push({ test, shape, fixed });
  if (wrapped) return;
  wrapped = true;
  // The token class is the system's, known once the system has set up.
  Hooks.once("setup", () => {
    libWrapper.register(MOD, "CONFIG.Token.objectClass.prototype.getShape", function (wrapped, ...args) {
      const kind = kinds.find((k) => k.test(this.document));
      return kind ? kind.shape(this) : wrapped(...args);
    }, "MIXED");
    libWrapper.register(MOD, "CONFIG.Token.objectClass.prototype._canDrag", function (wrapped, ...args) {
      if (kinds.some((k) => k.fixed && k.test(this.document))) return false;
      return wrapped(...args);
    }, "MIXED");
  });
}

// A rectangle the size of the token's box, turned with the token about its
// centre: the shape a turned token's picture covers.
export function turnedBox(token) {
  const { width, height } = token.document.getSize();
  const angle = Math.toRadians(token.document.rotation ?? 0);
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([sx, sy]) => {
    const x = (sx * width) / 2;
    const y = (sy * height) / 2;
    return [width / 2 + x * cos - y * sin, height / 2 + x * sin + y * cos];
  });
  return new PIXI.Polygon(corners);
}
