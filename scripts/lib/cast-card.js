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

const slugs = new Set();

let hooked = false;

// slug: the spell's, as PF2e has it.
export function areaOnlyCastCard(slug) {
  slugs.add(slug);
  if (hooked) return;
  hooked = true;
  Hooks.on("renderChatMessageHTML", markCastCard);
}

// Only the spell's own card: the damage messages rolled from the module's
// cards carry the same spell, and keep their targets and saves.
function markCastCard(message, html) {
  if (!html.querySelector(".chat-card.item-card")) return;
  const slug = message.item?.slug;
  if (slug && slugs.has(slug)) html.classList.add("rc-area-only");
}
