/**
 * Mana symbols drawn with the Mana icon font (`mana-font`, by Andrew Gioia): the font is SIL OFL 1.1
 * and its CSS MIT, and the symbol drawings are Wizards of the Coast's, shown as unofficial Fan
 * Content (README "Fan Content Policy"). A symbol the font has no glyph for (a number past 20,
 * say) keeps the original drawing: a circle with its text.
 */

/** Symbols the font draws, by the class suffix `ms-<suffix>`: colors, X, generic numbers, snow. */
const PLAIN = new Set(['w', 'u', 'b', 'r', 'g', 'c', 's', 'x', 'y', 'z']);
/** Hybrid and Phyrexian symbols as Scryfall writes them (`W/U`, `2/W`, `W/P`, `W/U/P`), no slashes. */
const COMPOUND = new Set(
  (
    'wu ub br bg rw rg gw gu wb ur 2w 2u 2b 2r 2g cw cu cb cr cg wp up bp rp gp ' +
    'wup ubp brp bgp rwp rgp gwp gup wbp urp'
  ).split(' '),
);

/** The font's class suffix for a symbol, or null when the font has no glyph for it. */
export function glyphOf(symbol: string): string | null {
  const key = symbol.replace(/\//g, '').toLowerCase();
  if (PLAIN.has(key) || COMPOUND.has(key)) return key;
  if (/^\d+$/.test(key) && Number(key) <= 20) return key;
  return null;
}

export function ManaSymbol({ symbol }: { symbol: string }) {
  const glyph = glyphOf(symbol);
  return glyph === null ? (
    <span className="mana mana-text" role="img" aria-label={`${symbol} mana`}>
      {symbol.replace('/', '')}
    </span>
  ) : (
    <i className={`mana ms ms-cost ms-${glyph}`} role="img" aria-label={`${symbol} mana`} />
  );
}

export function ManaCost({ cost }: { cost: readonly string[] | null }) {
  if (cost === null || cost.length === 0) return null;
  return (
    <span className="mana-cost">
      {cost.map((symbol, i) => (
        // Symbols can repeat ({R}{R}), so the position is the only stable key.
        // biome-ignore lint/suspicious/noArrayIndexKey: positional list of symbols
        <ManaSymbol key={i} symbol={symbol} />
      ))}
    </span>
  );
}

/**
 * A deck's colors (its commander's color identity) as mana symbols on a deck cell: the deck
 * dialog, My decks and the built-in precons. Colorless shows {C}; unknown colors show nothing.
 */
export function DeckColors({
  colors,
  className = 'scr-deck-colors scr-deck-colors-below',
}: {
  colors: readonly string[] | undefined;
  className?: string;
}) {
  if (colors === undefined) return null;
  return (
    <span className={className} data-testid="deck-colors">
      <ManaCost cost={colors.length === 0 ? ['C'] : colors} />
    </span>
  );
}
