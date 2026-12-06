/**
 * The number of a battlefield tile (`cornerStat`): power and toughness, loyalty, defense, or the printed numbers of a Vehicle that is
 * not a creature. On a tile drawn as the whole printed card, power and toughness and loyalty sit on the boxes the card prints
 * (`board.css`); otherwise the number is in the corner. A power or toughness that is not the one the card prints is marked `up` or `down`, and the tooltip
 * says the printed values (`printed-pt.ts`); the tile's label says them too, so the colour is not the only sign.
 */
import type { ObjectView } from '@commander-arena/engine';
// The free font (Spectral, SIL Open Font License) of the numbers drawn over the printed boxes (`board.css`), shipped with the app.
import '@fontsource/spectral/latin-600.css';
import { type PtAgainstPrinted, type PtChange, printedPtOf, printedWords } from './printed-pt';
import { type CornerStat, PRINTED_TITLE } from './resolve';

/**
 * The numbers are the very ones printed on the card, with no damage marked, so a tile drawn as the whole
 * card leaves its printed box as it is (`board.css`). An uncrewed Vehicle's printed numbers are printed too. A printed `*` is never
 * the same as a number.
 */
function asPrinted(o: ObjectView, stat: CornerStat): boolean {
  if (o.damage > 0) return false;
  if (stat.kind === 'printed') return true;
  if (stat.kind !== 'pt' || o.power === null || o.toughness === null) return false;
  const printed = printedPtOf(o);
  return (
    printed !== null &&
    printed.power === String(o.power) &&
    printed.toughness === String(o.toughness)
  );
}

function StatNumber({ value, change }: { value: number; change: PtChange }) {
  return change === 'same' ? value : <span data-pt={change}>{value}</span>;
}

export function StatBadge({
  object: o,
  stat,
  against,
}: {
  readonly object: ObjectView;
  readonly stat: CornerStat;
  /** `ptAgainstPrinted` of the object: null when its numbers are the printed ones or the printed ones are unknown. */
  readonly against: PtAgainstPrinted | null;
}) {
  const title = stat.title ?? (stat.kind === 'printed' ? PRINTED_TITLE : undefined);
  if (against === null || stat.kind !== 'pt' || o.power === null || o.toughness === null) {
    return (
      <span
        className={`board-stat board-stat-${stat.kind}`}
        title={title}
        data-as-printed={asPrinted(o, stat) ? '' : undefined}
        data-chars={stat.text.length}
      >
        {stat.text}
      </span>
    );
  }
  const words = printedWords(against.printed);
  const printed = `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
  return (
    <span
      className="board-stat board-stat-pt"
      data-chars={`${o.power}/${o.toughness}`.length}
      title={title === undefined ? printed : `${title}. ${printed}`}
    >
      <StatNumber value={o.power} change={against.power} />/
      <StatNumber value={o.toughness} change={against.toughness} />
    </span>
  );
}
