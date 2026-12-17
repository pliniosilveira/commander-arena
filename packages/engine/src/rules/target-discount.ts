/**
 * Cost reductions that read what the spell targets (CR 601.2c, 601.2f, D-424): the spell's own ("This spell costs {2} less to cast if it targets a Dinosaur you control", Savage
 * Stomp) and a permanent's ("Spells you cast that target a creature cost {2} less to cast"). The targets are chosen before the total cost is determined, so "may this be cast at all?"
 * is asked before any is: the spell is castable on the reduction only while one of its legal targets gives it (`canPayRequest`), and the target question then offers only the
 * targets that leave a cost the player can pay (`rules/target-payable.ts`).
 */
import type { ObjectFilter } from '../ast/types';
import type { CardFace } from '../cards/definition';
import type { ObjectId, SeatId } from '../ids';
import type { ChosenTarget, GameObject, GameState } from '../state/types';
import { costReductionSources } from './derive-statics';
import { chosenModeSpecs, modalOfSpellText } from './modes';
import { legalTargets } from './select';
import { targetSpecsOf } from './target-specs';

/** Whether the filter of the spells a permanent makes cheaper says what they target. */
function filterReadsTargets(filter: ObjectFilter): boolean {
  return (
    filter.targetsObject !== undefined ||
    filter.targetsPlayer !== undefined ||
    filter.targetsOnly !== undefined ||
    filter.targetsOnlyPermanentOrPlayer !== undefined ||
    (filter.anyOf?.some(filterReadsTargets) ?? false)
  );
}

/** Whether `node` (a condition) holds a `spellTargets` condition, at any depth. */
function readsSpellTargets(node: unknown): boolean {
  if (typeof node !== 'object' || node === null) return false;
  if ('kind' in node && node.kind === 'spellTargets') return true;
  return Object.values(node).some(readsSpellTargets);
}

/** Whether the spell with this face may cost less for some targets than for others: by its own text, or by a permanent's. */
export function discountReadsTargets(state: GameState, face: CardFace | null): boolean {
  return (
    (face?.abilities ?? []).some(
      (a) =>
        a.kind === 'static' &&
        a.static.kind === 'costReduction' &&
        a.condition !== undefined &&
        readsSpellTargets(a.condition),
    ) || costReductionSources(state).some((source) => filterReadsTargets(source.spells))
  );
}

/**
 * Every object or player the spell could target as `seat` casts it, whichever slot it is for: what the question "may it be cast?" looks at before the targets are chosen. A modal spell
 * whose modes are not chosen yet is looked at with the slots of all of them, and Gift both ways. `excluded` is the card that has not left its zone yet.
 */
export function possibleTargets(
  state: GameState,
  seat: SeatId,
  spell: GameObject,
  face: CardFace | null,
  alternative: string | undefined,
  kicked: boolean,
  excluded: ObjectId | undefined,
): ChosenTarget[] {
  const specsWith = (gift: boolean) =>
    targetSpecsOf(
      state,
      spell,
      alternative === 'overload',
      kicked,
      gift,
      alternative === 'bestow',
      alternative === 'mutate',
      alternative === 'awaken',
    );
  const modal = modalOfSpellText(face?.spell);
  const unchosen = modal !== null && (spell.stack?.chosenModes.length ?? 0) === 0;
  const specs = new Set([
    ...specsWith(false),
    ...specsWith(true),
    ...(modal !== null && unchosen && alternative !== 'overload'
      ? chosenModeSpecs(
          modal,
          modal.modes.map((_, mode) => mode),
        ).map((e) => e.spec)
      : []),
  ]);
  const ctx = { controller: seat, source: excluded ?? spell.id };
  return [...specs].flatMap((spec) => legalTargets(state, spec, ctx));
}
