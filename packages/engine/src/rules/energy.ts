/**
 * Energy counters a player gets and loses (CR 107.14, 122.1). Every change of a player's energy goes through here, so that
 * - a replacement effect of a permanent on the battlefield, "If you would get one or more {E}, you get twice that many {E} instead"
 *   (`energyGainDouble`) or "..., you get that many plus one {E} instead" (`energyGainBonus`), changes how many its controller gets:
 *   each applies once (CR 614.5), and when the order of a doubling and an addition changes the result the player who gets the
 *   energy chooses it (CR 616.1; the rulings of Aether Refinery: "you choose the order to apply those effects, no matter who controls
 *   the sources");
 * - the energy a player pays or loses is added to their tally of the turn (`TurnLog.energyPaidOrLost`), which "for each {E} you've
 *   paid or lost this turn" and "if you've paid or lost four or more {E} this turn" read (CR 107.14: to pay {E} is to remove an energy
 *   counter from oneself).
 */
import type { Replacement } from '../ast/types';
import type { ObjectId, SeatId } from '../ids';
import type { ChooseOptionDecision, ReplacementQuestion } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat, patchSeat } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { controllerOf } from './control';
import { playerDoublings, playerHalvings, selfBonuses } from './counter-bonus';
import type { OrderFlow } from './damage-order';
import { derive } from './derive';
import { sourceInfo } from './source-info';

// `playerCountersPlus` (Winding Constrictor, "you get that many plus one of each of those kinds of counters instead") adds to the energy a player gets as `energyGainBonus` does.
// A `countersDouble` with `players` (Innkeeper's Talent, "If you would put one or more counters on a permanent or player, put twice that many ...") doubles the energy its controller
// puts on a player as `energyGainDouble` does.
type EnergyReplacement = Extract<
  Replacement,
  {
    kind:
      | 'energyGainBonus'
      | 'energyGainDouble'
      | 'playerCountersPlus'
      | 'countersDouble'
      | 'countersPlus'
      | 'countersHalve';
  }
>;

interface Candidate {
  readonly key: string;
  readonly object: ObjectId;
  readonly effect: EnergyReplacement;
}

export type EnergyGainResult =
  | { readonly kind: 'gained'; readonly state: GameState; readonly events: GameEvent[] }
  | {
      readonly kind: 'asked';
      readonly decision: Omit<ChooseOptionDecision, 'id' | 'replacement'> & {
        readonly replacement: ReplacementQuestion;
      };
    };

/** The energy replacement effects of the permanents `seat` controls, oldest permanent first, then the doublings of the counters `by` puts (Innkeeper's Talent). */
function replacementsFor(state: GameState, seat: SeatId, by: SeatId): Candidate[] {
  const candidates: Candidate[] = [];
  for (const id of state.battlefield) {
    const obj = state.objects[id];
    if (obj === undefined || controllerOf(state, obj) !== seat) continue;
    derive(state, obj).abilities.forEach((ability, index) => {
      if (
        ability.kind === 'replacement' &&
        (ability.replacement.kind === 'energyGainBonus' ||
          ability.replacement.kind === 'energyGainDouble' ||
          ability.replacement.kind === 'playerCountersPlus')
      ) {
        candidates.push({ key: `energy:${id}:${index}`, object: id, effect: ability.replacement });
      }
    });
  }
  // Lae'zel ("... or on yourself, put that many plus one"): the additions the player who puts them makes to their own.
  for (const b of selfBonuses(state, seat, 'energy', by)) {
    candidates.push({
      key: `energy:${b.source}:self`,
      object: b.source,
      effect: selfPlus(b.extra),
    });
  }
  for (const id of playerDoublings(state, 'energy', by)) {
    derive(state, state.objects[id] as GameObject).abilities.forEach((ability, index) => {
      if (
        ability.kind === 'replacement' &&
        ability.replacement.kind === 'countersDouble' &&
        ability.replacement.players === true &&
        !candidates.some((c) => c.key === `energy:${id}:${index}`)
      ) {
        candidates.push({ key: `energy:${id}:${index}`, object: id, effect: ability.replacement });
      }
    });
  }
  // Vorinclex ("if an opponent would put ..., they put half that many"): an opponent's halving of the counters `by` puts.
  playerHalvings(state, by).forEach((id, n) => {
    candidates.push({
      key: `energy:${id}:halve${n}`,
      object: id,
      effect: { kind: 'countersHalve' },
    });
  });
  return candidates;
}

const selfPlus = (extra: number): EnergyReplacement => ({ kind: 'playerCountersPlus', extra });

function applyReplacement(amount: number, effect: EnergyReplacement): number {
  if (effect.kind === 'countersHalve') return Math.floor(amount / 2);
  if (effect.kind === 'playerCountersPlus' || effect.kind === 'countersPlus') {
    return amount + effect.extra;
  }
  return effect.kind === 'energyGainBonus' ? amount + effect.amount : amount * 2;
}

function effectText(effect: EnergyReplacement): string {
  if (effect.kind === 'countersHalve') return 'Put half that many counters, rounded down';
  if (effect.kind === 'playerCountersPlus' || effect.kind === 'countersPlus')
    return `Get ${effect.extra} more of each kind of counter`;
  if (effect.kind === 'countersDouble') return 'Put twice that many counters';
  return effect.kind === 'energyGainBonus'
    ? `Get ${effect.amount} more energy`
    : 'Get twice that much energy';
}

/**
 * `seat` gets `amount` energy counters put by `by` (CR 122.1), as the replacement effects of the battlefield change the number (CR 614.1a, 616.1). When the order matters and `flow`
 * asks, the question comes back with nothing changed and the caller runs again with the answer (`flow.answers`); a quiet flow takes the oldest permanent's effect first.
 */
export function gainEnergy(
  state: GameState,
  seat: SeatId,
  amount: number,
  flow: OrderFlow,
  source: ObjectId,
  by: SeatId,
): EnergyGainResult {
  if (amount <= 0) return { kind: 'gained', state, events: [] };
  let gained = amount;
  let remaining = replacementsFor(state, seat, by);
  while (remaining.length > 0) {
    // Only a doubling and an addition give different results in different orders (two kinds of addition do not).
    const orderMatters =
      new Set(
        remaining.map(({ effect }) =>
          effect.kind === 'energyGainDouble' || effect.kind === 'countersDouble'
            ? 'double'
            : effect.kind === 'countersHalve'
              ? 'halve'
              : 'add',
        ),
      ).size > 1;
    let selected = remaining[0] as Candidate;
    if (orderMatters && flow.ask) {
      const answer = flow.answers[flow.used];
      if (answer === undefined) {
        const choices = remaining.map((candidate) => {
          let outcome = applyReplacement(gained, candidate.effect);
          for (const next of remaining) {
            if (next.key !== candidate.key) outcome = applyReplacement(outcome, next.effect);
          }
          return {
            option: candidate.key,
            kind: 'energy' as const,
            text: effectText(candidate.effect),
            object: candidate.object,
            objectName: sourceInfo(state, candidate.object)?.name ?? '',
            outcome: { amount: outcome },
          };
        });
        const info = sourceInfo(state, source);
        return {
          kind: 'asked',
          decision: {
            kind: 'chooseOption',
            seat,
            purpose: 'replacement',
            options: remaining.map(({ key }) => key),
            source,
            sourceName: info?.name ?? '',
            sourceOracleText: info?.oracleText ?? '',
            replacement: { energy: { seat, amount: gained }, choices },
          },
        };
      }
      flow.used += 1;
      selected = remaining.find(({ key }) => key === answer) ?? selected;
    }
    gained = applyReplacement(gained, selected.effect);
    remaining = remaining.filter(({ key }) => key !== selected.key);
  }
  const had = getSeat(state, seat).energy ?? 0;
  return {
    kind: 'gained',
    state: patchSeat(state, seat, { energy: had + gained }),
    events: [{ kind: 'energyChanged', seat, from: had, to: had + gained, by }],
  };
}

/**
 * `seat` pays or loses `amount` energy counters (CR 107.14: paying {E} removes the counter), and the tally of the turn records it. The caller has checked that the
 * player has that many; nothing for an amount of 0 or less.
 */
export function loseEnergy(
  state: GameState,
  seat: SeatId,
  amount: number,
): { readonly state: GameState; readonly events: GameEvent[] } {
  if (amount <= 0) return { state, events: [] };
  const had = getSeat(state, seat).energy ?? 0;
  const lost = Math.min(had, amount);
  if (lost <= 0) return { state, events: [] };
  const next = patchSeat(state, seat, { energy: had - lost });
  const tally = [...(next.turnLog.energyPaidOrLost ?? [])];
  for (let i = tally.length; i < state.seats.length; i += 1) tally[i] = 0;
  tally[seat] = (tally[seat] ?? 0) + lost;
  return {
    state: { ...next, turnLog: { ...next.turnLog, energyPaidOrLost: tally } },
    events: [{ kind: 'energyChanged', seat, from: had, to: had - lost }],
  };
}

/** The energy `seat` paid or lost this turn (CR 107.14). */
export function energyPaidOrLostThisTurn(state: GameState, seat: SeatId): number {
  return state.turnLog.energyPaidOrLost?.[seat] ?? 0;
}
