/**
 * The number in the corner of a battlefield tile (`cornerStat`): power and toughness, loyalty, defense, or the printed numbers of a
 * Vehicle that is not a creature. A power or toughness that is not the one the card prints is marked `up` or `down`, and the tooltip
 * says the printed values (`printed-pt.ts`); the tile's label says them too, so the colour is not the only sign.
 */
import type { ObjectView } from '@commander-arena/engine';
import { type PtAgainstPrinted, type PtChange, printedWords } from './printed-pt';
import { type CornerStat, PRINTED_TITLE } from './resolve';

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
      <span className={`board-stat board-stat-${stat.kind}`} title={title}>
        {stat.text}
      </span>
    );
  }
  const words = printedWords(against.printed);
  const printed = `${words.charAt(0).toUpperCase()}${words.slice(1)}`;
  return (
    <span
      className="board-stat board-stat-pt"
      title={title === undefined ? printed : `${title}. ${printed}`}
    >
      <StatNumber value={o.power} change={against.power} />/
      <StatNumber value={o.toughness} change={against.toughness} />
    </span>
  );
}
