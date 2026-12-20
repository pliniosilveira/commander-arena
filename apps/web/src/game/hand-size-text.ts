import type { NumberComparison } from '@commander-arena/engine';

/** "no cards in hand", "one or fewer cards in hand", "three or more cards in hand" (CR 402.1): the size of a hand against a number, in the card's words. */
export function handText(compare: NumberComparison): string {
  if (compare.cmp === 'atMost' && compare.value === 0) return 'no cards in hand';
  const noun = compare.value === 1 ? 'card' : 'cards';
  if (compare.cmp === 'equal') return `exactly ${compare.value} ${noun} in hand`;
  return `${compare.value} or ${compare.cmp === 'atLeast' ? 'more' : 'fewer'} cards in hand`;
}
