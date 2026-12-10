/**
 * Escape that an effect gives to the cards of a graveyard until the end of the turn (CR 702.138a, 611.2a, 611.2c): "Until end of turn, each creature card in your graveyard gains
 * 'Escape, {3}{B}, exile four other cards from your graveyard'" (the effect `gainEscape`, which leaves a continuous effect that names the cards). A card cast for it is cast as one
 * with a printed escape cost is (`CastAlternative` `escape`): from its owner's graveyard, paying the granted cost and exiling the granted number of other cards.
 */
import type { AlternativeCost, Cost, Effect } from '../ast/types';
import type { CardFace } from '../cards/definition';
import { allocateTimestamp, definitionOf, getSeat } from '../state/ops';
import type {
  ChosenTarget,
  ContinuousEffect,
  GameObject,
  GameState,
  ResolutionContext,
} from '../state/types';
import { alternativeOf } from './alt-costs';
import { staticEscapeOf } from './mana-cost-keyword-grant';
import { matchesFilter, resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';

type Escape = Extract<AlternativeCost, { kind: 'escape' }>;

/**
 * "Until end of turn, each creature card in your graveyard gains escape" (CR 702.138a, 611.2a, 611.2c): one continuous effect that names the cards of the controller's graveyard the
 * filter describes as the effect resolves, until the end of the turn. It does nothing when there are none.
 */
export function runGainEscape(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'gainEscape' }>,
): StepOutcome {
  const cards = getSeat(state, res.controller).graveyard.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      card.card !== null &&
      matchesFilter(
        state,
        card,
        { ...effect.what, zone: 'graveyard' },
        { controller: res.controller, source: res.source },
      )
    );
  });
  if (cards.length === 0) return done(state);
  const [timestamp, stamped] = allocateTimestamp(state);
  const created: ContinuousEffect = {
    id: `ce${timestamp}`,
    timestamp,
    objects: cards,
    until: 'endOfTurn',
    change: { kind: 'escapeGrant', cost: effect.cost, exile: effect.exile },
  };
  return done({ ...stamped, continuousEffects: [...stamped.continuousEffects, created] });
}

/**
 * "Target creature card in your graveyard gains escape until end of turn. The escape cost is equal to its mana cost plus exile two other cards from your graveyard." (CR 702.138a, 611.2a,
 * 611.2c): one continuous effect on each card the selector names that is in the controller's graveyard as the effect resolves, with that card's mana cost as the cost. A card that left the
 * graveyard is a new object and gets nothing (CR 400.7, 608.2b); a card with no mana cost has a cost that cannot be paid (CR 118.6), so it gets nothing.
 */
export function runGainEscapeFromManaCost(
  state: GameState,
  res: ResolutionContext,
  effect: Extract<Effect, { kind: 'gainEscapeFromManaCost' }>,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): StepOutcome {
  let next = state;
  const created: ContinuousEffect[] = [];
  for (const id of resolveObjects(state, effect.objects, ctx, targets)) {
    const card = state.objects[id];
    if (card?.zone !== 'graveyard' || card.owner !== res.controller || card.card === null) continue;
    const symbols = definitionOf(state, card.card).faces[0]?.manaCost;
    if (symbols === undefined || symbols === null || symbols.length === 0) continue;
    const [timestamp, stamped] = allocateTimestamp(next);
    next = stamped;
    created.push({
      id: `ce${timestamp}`,
      timestamp,
      objects: [id],
      until: 'endOfTurn',
      change: { kind: 'escapeGrant', cost: [{ kind: 'mana', symbols }], exile: effect.exile },
    });
  }
  if (created.length === 0) return done(state);
  return done({ ...next, continuousEffects: [...next.continuousEffects, ...created] });
}

/**
 * The escape cost an effect gave `obj`, a card in a graveyard or the same card as the spell it would be (`castAs` keeps its id; the effect names the objects of the graveyard, and a card
 * that left it is a new object, CR 400.7) (the latest of them decides, CR 613.7), else the one a permanent of its owner gives it while it is in the graveyard (`grantKeywordFromManaCost`,
 * `rules/mana-cost-keyword-grant.ts`: the mana cost of the face cast), or null.
 */
export function grantedEscapeOf(state: GameState, obj: GameObject): Escape | null {
  let found: { readonly timestamp: number; readonly escape: Escape } | null = null;
  for (const e of state.continuousEffects) {
    if (e.change.kind !== 'escapeGrant' || !e.objects.includes(obj.id)) continue;
    if (found === null || e.timestamp > found.timestamp) {
      found = {
        timestamp: e.timestamp,
        escape: { kind: 'escape', cost: e.change.cost, exile: e.change.exile },
      };
    }
  }
  return found?.escape ?? staticEscapeOf(state, obj);
}

/**
 * The escape cost `spell` is cast for (CR 702.138a): the face's own, else the one an effect gave the card in the graveyard (`spell` is the card before it is cast), else the one the spell
 * on the stack was cast with (`StackData.escapeGrant`). Null for a card with none.
 */
export function escapeOf(
  state: GameState,
  spell: GameObject,
  face: CardFace | null,
): Escape | null {
  const printed = alternativeOf(face, 'escape');
  if (printed !== null) return printed;
  const onStack = spell.stack?.escapeGrant;
  if (onStack !== undefined) return { kind: 'escape', cost: onStack.cost, exile: onStack.exile };
  return grantedEscapeOf(state, spell);
}

/** The `StackData.escapeGrant` of a card cast for an escape cost an effect gave it: nothing for a card with a printed escape cost or none at all. */
export function escapeGrantData(
  state: GameState,
  obj: GameObject,
  /** The face the card is cast as. */
  face = 0,
):
  | { readonly escapeGrant: { readonly cost: readonly Cost[]; readonly exile: number } }
  | Record<never, never> {
  if (obj.card === null) return {};
  if (alternativeOf(definitionOf(state, obj.card).faces[face] ?? null, 'escape') !== null)
    return {};
  // The card as the face it is cast as: a cost made from the mana cost is that face's (CR 709.3).
  const granted = grantedEscapeOf(
    state,
    face === 0 || obj.zone === 'stack' ? obj : { ...obj, zone: 'stack', face },
  );
  return granted === null ? {} : { escapeGrant: { cost: granted.cost, exile: granted.exile } };
}
