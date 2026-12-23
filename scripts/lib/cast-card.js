// What the module changes on a spell's cast card, as each client draws it.

const gmButtons = new Map();
const slugs = new Set();

let hooked = false;

function hook() {
  if (hooked) return;
  hooked = true;
  Hooks.on("renderChatMessageHTML", (message, html) => {
    if (!html.querySelector(".chat-card.item-card")) return;
    addGMButtons(message, html);
    markCastCard(message, html);
  });
}

/* -------------------------------------------- */
/*  Buttons for the GM                          */
/* -------------------------------------------- */

// Buttons only the GM has, on every card of the spell, whoever cast it.
//
// They cannot be written into the spell's description as GM-only text: PF2e
// takes such text out as the card is made, on the client of whoever casts, so
// a card a player cast would never have them. They are drawn on the GM's own
// screen instead, and are no part of the message.
//
// slug:      the spell's, as PF2e has it.
// className: the links' class, by which the spell hears them clicked.
// buttons:   { action: label } — the action goes into data-action.
export function gmCastButtons(slug, { className, buttons }) {
  gmButtons.set(`origin:item:slug:${slug}`, { className, buttons });
  hook();
}

// A spell copied to its caster while the buttons were still in its
// description brings them along when the GM casts it: they are not doubled.
function addGMButtons(message, html) {
  if (!game.user.isGM) return;
  for (const option of message.flags?.pf2e?.origin?.rollOptions ?? []) {
    const kind = gmButtons.get(option);
    if (!kind || html.querySelector(`a.${kind.className}`)) continue;
    const row = document.createElement("p");
    for (const [action, label] of Object.entries(kind.buttons)) {
      const button = document.createElement("a");
      button.className = kind.className;
      button.dataset.action = action;
      button.textContent = label;
      row.append(button, " ");
    }
    const card = html.querySelector(".chat-card.item-card");
    (card.querySelector(".card-buttons") ?? card).append(row);
  }
}

/* -------------------------------------------- */
/*  Only the area's button                      */
/* -------------------------------------------- */

// The cast card of a spell whose harm the module deals out itself, a creature
// at a time: only PF2e's button placing its area is left on it.
//
// Such a spell keeps its data as the system has it, its save and damage
// included, so that its sheet and its card read as the book's — "Defense
// basic Fortitude" — and its heightening is the system's. But the card's Save
// and Damage buttons, and the targets PF2e Toolbelt sets on it with their
// saves, would roll for the cast itself, when the spell harms no one as it is
// cast: the harm comes later, through the module's own cards — a damage card
// (lib/damage-card.js), or a spell's own save — each with its save. The card
// is marked, and the stylesheet hides them.
//
// slug: the spell's, as PF2e has it.
export function areaOnlyCastCard(slug) {
  slugs.add(slug);
  hook();
}

// Only the spell's own card: the damage messages rolled from the module's
// cards carry the same spell, and keep their targets and saves.
function markCastCard(message, html) {
  const slug = message.item?.slug;
  if (slug && slugs.has(slug)) html.classList.add("rc-area-only");
}
