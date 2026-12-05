// Waiting for a roll's dice to land, so that what follows from it plays as
// its message shows in the chat rather than as the button is pressed.
//
// Dice So Nice holds a roll's message back while its dice tumble on the
// screen. For each roll message it says on each client whether it will
// animate the dice there, and later that they have landed; it may say the
// first before or after this module hears of the message. Without Dice So
// Nice, or for a message with no dice, or dice it will not show, there is
// nothing to wait for. Should neither word ever come, what waits goes ahead
// after WAIT_MS anyway.
//
// Each client waits for its own dice; the client that rolled is where its
// message shows first.

import { MOD } from "../const.js";

const DSN = "dice-so-nice";
const WAIT_MS = 15000;

// Messages whose dice this client is waiting on, by id.
const waiting = new Map();

// What Dice So Nice decided about a message before anyone asked, by id;
// forgotten after WAIT_MS.
const decided = new Map();

// Infrastructure, hooked at init: Dice So Nice may decide about a message
// before the hooks that ask about it run.
export function registerDiceLanded() {
  Hooks.on("diceSoNiceMessageProcessed", onDiceProcessed);
  Hooks.on("diceSoNiceRollComplete", release);
}

// Runs then() once the message's dice have landed on this client.
export function whenDiceLanded(message, then) {
  const go = () => {
    try {
      then();
    } catch (err) {
      console.error(`${MOD} | dice landed`, err);
    }
  };
  const willShow = decided.get(message.id);
  decided.delete(message.id);
  if (!game.modules.get(DSN)?.active || !message.rolls?.length || willShow === false) {
    go();
    return;
  }
  waiting.set(message.id, { go, timer: setTimeout(() => release(message.id), WAIT_MS) });
}

function onDiceProcessed(messageId, interception) {
  if (waiting.has(messageId)) {
    if (!interception?.willTrigger3DRoll) release(messageId);
    return;
  }
  decided.set(messageId, !!interception?.willTrigger3DRoll);
  setTimeout(() => decided.delete(messageId), WAIT_MS);
}

// The dice have landed, or will not be shown, or were waited for long enough.
function release(messageId) {
  const entry = waiting.get(messageId);
  if (!entry) return;
  waiting.delete(messageId);
  clearTimeout(entry.timer);
  entry.go();
}
