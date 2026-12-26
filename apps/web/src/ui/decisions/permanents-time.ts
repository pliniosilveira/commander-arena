/**
 * The questions of time travel (CR 701.56a) and of removing time counters from a suspended card (CR 702.62b), asked as a `choosePermanent`. The legal objects are permanents on
 * the board and suspended cards in exile, so every one is a chip of the panel saying where it is and how many time counters it has. Pure.
 */
import type { ChoosePermanentDecision, ObjectId } from '@commander-arena/engine';
import { type Index, nameOf, stackName } from './lookup';

export function isTimeChoice(decision: Pick<ChoosePermanentDecision, 'purpose'>): boolean {
  return (
    decision.purpose === 'timeTravelRemove' ||
    decision.purpose === 'timeTravelAdd' ||
    decision.purpose === 'suspendedRemove'
  );
}

export function timeTitle(decision: Pick<ChoosePermanentDecision, 'purpose'>): string {
  if (decision.purpose === 'timeTravelRemove') return 'Time travel: remove time counters';
  if (decision.purpose === 'timeTravelAdd') return 'Time travel: add time counters';
  return 'Choose a suspended card';
}

export function timePrompt(
  decision: Pick<ChoosePermanentDecision, 'purpose' | 'source'>,
  index: Index,
): string {
  const source = stackName(index, decision.source);
  if (decision.purpose === 'timeTravelRemove') {
    return `Time travel: choose what loses a time counter (${source}).`;
  }
  if (decision.purpose === 'timeTravelAdd') {
    return `Time travel: choose what gets another time counter (${source}).`;
  }
  return `Choose a suspended card to remove time counters from (${source}).`;
}

export function timeDetail(
  chosen: readonly ObjectId[],
  decision: Pick<ChoosePermanentDecision, 'purpose'>,
): string {
  if (decision.purpose === 'suspendedRemove') return 'Pick one card from the list.';
  return chosen.length === 0
    ? 'Pick from the list or the board, or Confirm to choose none.'
    : `${chosen.length} chosen. Pick one again to take it back.`;
}

/** "Name (in exile, 3 time)" for each legal object. */
export function timeLabels(
  legal: readonly ObjectId[],
  index: Index,
): ReadonlyMap<ObjectId, string> {
  return new Map(
    legal.map((id) => {
      const object = index.get(id);
      const count = object?.counters?.time ?? 0;
      const where = object?.zone === 'exile' ? 'in exile, ' : '';
      return [id, `${nameOf(index, id)} (${where}${count} time)`];
    }),
  );
}
