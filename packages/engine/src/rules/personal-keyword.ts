/**
 * A protection that depends on a choice or a player of the permanent that has it ("protection from the chosen color", "from each color not in your commander's color identity", CR 702.16,
 * 607.2d, 903.4): given to another permanent, or read off a card in another zone, it would mean something else, so the effects that copy a keyword from one object to another
 * (`shareKeywords`, `grantKeywordsOfCards`) leave it out.
 */
import type { Keyword } from '../ast/types';

export function isPersonalKeyword(keyword: Keyword): boolean {
  if (keyword.kind !== 'protection') return false;
  return (
    keyword.from === 'chosenColor' ||
    keyword.from === 'chosenCardType' ||
    keyword.from === 'chosenCreatureType' ||
    keyword.from === 'chosenPlayer' ||
    keyword.from === 'colorsNotInCommanderIdentity'
  );
}
