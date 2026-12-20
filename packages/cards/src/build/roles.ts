/**
 * The jobs a card does in a Commander deck (issue 1174, the deck builder): mana from lands, ramp, card draw, removal, board
 * wipes, counterspells, tutors and protection. A deck needs enough of each, so the builder fills them first and the deck
 * report counts them.
 *
 * Read from the type line and the Oracle text with plain patterns, never from a card's name. It is a guide for building,
 * not a rules reading: a card the patterns miss only counts as "other", and the builder and Claude can still pick it.
 * Pure and synchronous.
 */
import type { StoredCard } from '../types';

export const DECK_ROLES = [
  'land',
  'ramp',
  'draw',
  'removal',
  'wipe',
  'counter',
  'tutor',
  'protection',
] as const;
export type DeckRole = (typeof DECK_ROLES)[number];

/** The front face's type line: a modal double-faced card counts as its front. */
function frontType(card: StoredCard): string {
  return card.faces[0]?.typeLine ?? '';
}

/** Every face's Oracle text in lower case, joined, with the card's own name replaced by `~` (as Scryfall's search does). */
function textOf(card: StoredCard): string {
  let text = card.faces
    .map((face) => face.oracleText)
    .join('\n')
    .toLowerCase();
  for (const name of new Set([card.name, ...card.faces.map((face) => face.name)])) {
    if (name.length > 0) text = text.split(name.toLowerCase()).join('~');
  }
  return text;
}

const PERMANENT = /\b(artifact|creature|enchantment|planeswalker|battle)\b/i;

const RAMP_PATTERNS: readonly RegExp[] = [
  // A mana ability on a permanent: "{T}: Add {G}.", "Add one mana of any color".
  /\badd (\{[wubrgcs0-9x]\}|one mana|two mana|three mana|x mana|an amount of|mana)/,
  // Land search onto the battlefield or into the hand: Cultivate, Rampant Growth.
  /search your library for (a|an|up to \w+|two|three|x) (basic |snow )?(land|forest|plains|island|swamp|mountain)/,
  /put (a|up to \w+) land cards? from your hand onto the battlefield/,
  /you may play (an|two) additional lands?/,
  /create (two|three|x|that many|a number of) treasure tokens/,
];

const DRAW_PATTERNS: readonly RegExp[] = [
  /\bdraws? (a|an|one|two|three|four|five|six|seven|x|that many|\w+ additional) cards?\b/,
  /\bdraws? cards equal to\b/,
  // Impulse draw: exile from the top of the library, then play it.
  /exile the top (card|\w+ cards) of your library\.[^.]*\byou may (play|cast)\b/,
];

const REMOVAL_PATTERNS: readonly RegExp[] = [
  /\bdestroy (up to (one|two|\w+) )?target\b/,
  /\bexile (up to (one|two|\w+) )?target (?!card\b|cards\b|player\b)/,
  /\bdeals? (\d+|x|that much) damage to (any target|target creature|target planeswalker|up to \w+ targets?)/,
  /\btarget (player|opponent) sacrifices\b/,
  /\breturn (up to (one|two|\w+) )?target (nonland permanent|creature|permanent)s?[^.]*? to (its|their) owners?'s? hands?/,
  /\bthe owner of target (permanent|nonland permanent|creature) shuffles it into\b/,
  /\btarget creature gets -\d+\/-\d+|\btarget creature gets -x\/-x/,
  /\bfights? (up to one )?target\b/,
];

const WIPE_PATTERNS: readonly RegExp[] = [
  /\b(destroy|exile) all (creatures|nonland permanents|permanents|artifacts|enchantments|other creatures|nontoken)/,
  /\b(all|each) (other )?creatures? gets? -(\d+|x)\/-(\d+|x)/,
  /\bdeals? (\d+|x) damage to each (creature|other creature)/,
  /\breturn all (creatures|nonland permanents|permanents) to their owners'? hands/,
  /\beach (player|opponent) sacrifices (all|a creature|two creatures)/,
];

const COUNTER = /\bcounter target\b/;

/** A non-land tutor: Demonic Tutor's "search your library for a card", or a creature, an instant... */
const TUTOR =
  /search your library for (a|an|up to \w+) (?!(basic |snow )?(land|forest|plains|island|swamp|mountain))[^.]*?\bcards?\b/;

const PROTECTION =
  /\b(creatures|permanents) you control (gain|have) (hexproof|indestructible|shroud|protection)|\bequipped creature has [^.]*?\b(hexproof|shroud|indestructible)|\byou gain protection from everything|\btarget (creature|permanent) you control gains (hexproof|indestructible|shroud|protection)/;

/** The roles of one card, in `DECK_ROLES` order. A land is only `land`: its mana does not count as ramp. */
export function cardRoles(card: StoredCard): DeckRole[] {
  const type = frontType(card);
  if (/\bland\b/i.test(type)) return ['land'];
  const text = textOf(card);
  const roles = new Set<DeckRole>();
  const permanent = PERMANENT.test(type);
  if (RAMP_PATTERNS.some((pattern, i) => (i === 0 ? permanent : true) && pattern.test(text))) {
    roles.add('ramp');
  }
  if (DRAW_PATTERNS.some((pattern) => pattern.test(text))) roles.add('draw');
  if (REMOVAL_PATTERNS.some((pattern) => pattern.test(text))) roles.add('removal');
  if (WIPE_PATTERNS.some((pattern) => pattern.test(text))) roles.add('wipe');
  if (COUNTER.test(text)) roles.add('counter');
  if (TUTOR.test(text)) roles.add('tutor');
  if (PROTECTION.test(text)) roles.add('protection');
  return DECK_ROLES.filter((role) => roles.has(role));
}
