/**
 * Cleave (CR 702.148a, 702.148b): "You may cast this spell by paying [cost] rather than paying its mana cost. If you do, change its text by removing all text found within square
 * brackets." A card with it has two spell texts: the printed one with the brackets gone and the one without the bracketed words. Both are read by the grammar as any text is; the card is
 * supported only when both read completely, otherwise it is read as printed and stays unsupported.
 */
import { convertManaCost } from '../mana-cost';
import type { FaceParse } from './parse-face';

const CLEAVE_LINE = /^Cleave ((?:\{[^{}]+\})+)(?: \([^()]*\))?(?:\n|$)/imu;

/** The two texts and the cleave cost, or null when `oracleText` is not a cleave spell that can be split. */
export function cleaveTexts(
  oracleText: string,
): { readonly cost: string[]; readonly full: string; readonly cleaved: string } | null {
  const line = CLEAVE_LINE.exec(oracleText);
  if (line === null) return null;
  const { symbols, problems } = convertManaCost(line[1] ?? '');
  const rest = oracleText.replace(CLEAVE_LINE, '').trim();
  if (symbols === null || problems.length > 0 || !/\[[^[\]]+\]/u.test(rest)) return null;
  return {
    cost: symbols,
    full: rest.replace(/[[\]]/gu, ''),
    cleaved: rest.replace(/ ?\[[^[\]]*\]/gu, '').replace(/^ /gmu, ''),
  };
}

/** The parse of a cleave spell from the parses of its two texts, or null when either did not read completely or they differ in more than the spell's text. */
export function joinCleave(
  cost: readonly string[],
  full: FaceParse,
  cleaved: FaceParse,
): FaceParse | null {
  const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);
  if (full.unparsed.length > 0 || cleaved.unparsed.length > 0) return null;
  if (full.spell === null || cleaved.spell === null) return null;
  if (full.alternativeCosts.length > 0 || cleaved.alternativeCosts.length > 0) return null;
  if (
    !same(full.abilities, cleaved.abilities) ||
    !same(full.additionalCosts, cleaved.additionalCosts) ||
    !same(full.additionalCostChoice, cleaved.additionalCostChoice) ||
    full.commanderTaxLife !== cleaved.commanderTaxLife
  ) {
    return null;
  }
  return {
    ...full,
    alternativeCosts: [
      { kind: 'cleave', cost: [{ kind: 'mana', symbols: [...cost] }], spell: cleaved.spell },
    ],
  };
}
