/**
 * The words of the replacement of a card draw (D-332, CR 614.11): "If you would draw a card, skip that draw instead", with the condition a
 * "while" names ("while your library has no cards in it"). Composed from the AST. A `while` the words do not cover gives `null`, and the
 * card's Oracle text stays the only description (AGENTS.md "Honesty"). Pure.
 */
import type { Condition, Replacement } from '@commander-arena/engine';

/** "your library has no cards in it", "your library has fewer than 3 cards in it": a condition on the library of the controller, as a "while" says it. */
function libraryWhile(condition: Condition): string | null {
  if (condition.kind !== 'cardsInLibrary') return null;
  const { cmp, value } = condition.compare;
  if (cmp === 'atMost') {
    return value === 0
      ? 'your library has no cards in it'
      : `your library has fewer than ${value + 1} cards in it`;
  }
  return cmp === 'atLeast'
    ? `your library has ${value} or more cards in it`
    : `your library has exactly ${value} cards in it`;
}

/** "If you would draw a card while your library has no cards in it, skip that draw instead"; null for a `while` the words do not cover. */
export function skipDrawWording(
  replacement: Extract<Replacement, { kind: 'skipDraw' }>,
): string | null {
  if (replacement.while === undefined) return 'If you would draw a card, skip that draw instead';
  const when = libraryWhile(replacement.while);
  return when === null ? null : `If you would draw a card while ${when}, skip that draw instead`;
}

const COUNT_WORDS: Readonly<Record<number, string>> = { 2: 'two', 3: 'three', 4: 'four' };

/** "If you would draw a card except the first one you draw in each of your draw steps, draw two cards instead" (D-379, CR 614.11, 504.1). */
export function drawInsteadWording(
  replacement: Extract<Replacement, { kind: 'drawInstead' }>,
): string {
  const count = COUNT_WORDS[replacement.count] ?? String(replacement.count);
  return `If you would draw a card except the first one you draw in each of your draw steps, draw ${count} cards instead`;
}

/** "If a player would draw a card, that player exiles the top card of one of their opponents' libraries face down instead" (Shared Fate, CR 614.1a, 406.3). */
export function drawExileWording(): string {
  return "If a player would draw a card, that player exiles the top card of one of their opponents' libraries face down instead";
}

/** "If an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card" (CR 614.11, 504.1). */
export function drawRedirectWording(): string {
  return 'If an opponent would draw a card except the first one they draw in each of their draw steps, instead that player skips that draw and you draw a card';
}

/** "If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. ..." (CR 614.1a, 616.1, 701.20, 401.4). */
export function drawRevealWording(random = false): string {
  return `If you would draw a card, you may instead choose land or nonland and reveal cards from the top of your library until you reveal a card of the chosen kind. Put that card into your hand and put all other cards revealed this way on the bottom of your library in ${random ? 'a random' : 'any'} order`;
}

/** "If an opponent would draw two or more cards, instead you and that player each draw a card" (CR 614.1a, 121.2). */
export function drawSplitWording(): string {
  return 'If an opponent would draw two or more cards, instead you and that player each draw a card';
}
