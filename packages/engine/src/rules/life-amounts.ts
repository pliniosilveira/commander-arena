/**
 * Amounts of life that depend on the player they are for (D-364, D-365; the Hashaton deck):
 * - "each opponent loses life equal to the life that player lost this turn" (`lifeLostThisTurn`, CR 119.3): the number of the player the effect applies
 *   to, read as the effect applies to them (`SeatState.lifeLostThisTurn`, kept by `loseLifeBy`);
 * - "each player loses a third of their life, rounded up" (`half` of `lifeTotalOf` of the player the effect names, CR 119.3, 107.1a): the life total of the player the
 *   effect applies to, read as it applies to them;
 * - "you may pay that much life" (`mayPay` with a `payLife` of an amount, CR 119.4, 608.2c): the life paid is worked out once, as the instruction
 *   resolves, into a plain number the question and the payment (`rules/pay-unless.ts`) read.
 */
import type { Amount, Cost, PlayerSelector } from '../ast/types';
import type { SeatId } from '../ids';
import { getSeat } from '../state/ops';
import type { ChosenTarget, GameState, ThisWayCounts } from '../state/types';
import { amountOf } from './amounts';
import type { SelectContext } from './select';

/**
 * "Draws that many cards minus one" after "each player discards all the cards in their hand" (Dark Deal; CR 608.2c, 107.1b): the number of cards each player draws, the cards that
 * player discarded this resolution (or put from their hand into their library) less what the text takes off (never below 0); null for any other count.
 */
export function ownCountDraws(
  count: Amount,
  ctx: SelectContext,
): ((seat: SeatId) => number) | null {
  if (typeof count !== 'object') return null;
  const less = count.kind === 'minus' ? count.by : 0;
  const base = count.kind === 'minus' ? count.of : count;
  if (typeof base !== 'object' || base.kind !== 'thisWay') return null;
  if (base.what !== 'discardedByAffected' && base.what !== 'handPutByAffected') return null;
  // CR 608.2c: the cards each player discarded, or those of their hand that reached their library (Winds of Change).
  const by =
    base.what === 'handPutByAffected' ? ctx.thisWay?.handPutBy : ctx.thisWay?.discardedCountBy;
  return (seat) => Math.max(0, (by?.[seat] ?? 0) - less);
}

/** The amount an effect on life applies to `seat`: their own life lost this turn for `lifeLostThisTurn`, else the one amount for everybody. */
export function lifeAmountFor(
  state: GameState,
  amount: Amount,
  seat: SeatId,
  read: () => number,
  thisWay?: ThisWayCounts,
  /** The players the effect names: "their life" in the amount is the life of the one the effect is applying to. */
  players?: PlayerSelector,
): number {
  // CR 119.3, 107.1a (Dire Fleet Ravager): "a third of their life, rounded up" is each affected player's own life total, divided as the amount says.
  if (players !== undefined) {
    const own = ownLifeAmount(state, amount, seat, players);
    if (own !== null) return own;
  }
  // CR 608.2c (Deadly Tempest): "the number of creatures they controlled that were destroyed this way" is each player's own number.
  if (typeof amount === 'object' && amount.kind === 'thisWay') {
    if (amount.what === 'destroyedCreaturesOfAffected') {
      return thisWay?.destroyedCreaturesBy?.[seat] ?? 0;
    }
  }
  if (typeof amount === 'object' && amount.kind === 'lifeLostThisTurn') {
    return getSeat(state, seat).lifeLostThisTurn;
  }
  // CR 508.1b, 506.3 (issue 101): the creatures attacking that player, not a planeswalker or a battle they control.
  if (typeof amount === 'object' && amount.kind === 'attackersOfAffected') {
    const attackers = state.combat?.attackers ?? [];
    return attackers.filter((a) => a.target.kind === 'player' && a.target.seat === seat).length;
  }
  return read();
}

/** The amount of `half` of the life total of the players the effect names, for `seat` (the life total as it is, divided and rounded as the amount says); null for any other amount. */
function ownLifeAmount(
  state: GameState,
  amount: Amount,
  seat: SeatId,
  players: PlayerSelector,
): number | null {
  if (typeof amount !== 'object') return null;
  if (amount.kind === 'lifeTotalOf') {
    return JSON.stringify(amount.player) === JSON.stringify(players)
      ? Math.max(0, getSeat(state, seat).life) // CR 107.1b: a negative life total counts as 0 in a calculation
      : null;
  }
  if (amount.kind !== 'half') return null;
  const of = ownLifeAmount(state, amount.of, seat, players);
  if (of === null) return null;
  const divisor = amount.divisor ?? 2;
  return amount.round === 'down' ? Math.floor(of / divisor) : Math.ceil(of / divisor);
}

/**
 * The cost of an `unlessPays` whose {X} is a number of cards (`xIsHandSize`, CR 107.3): each {X} symbol of the mana is `n` generic mana. Null when that leaves nothing to pay (n is 0).
 */
export function costWithHandSizeX(cost: readonly Cost[], n: number): readonly Cost[] | null {
  if (n <= 0) return null;
  return cost.map((c) =>
    c.kind === 'mana' ? { ...c, symbols: c.symbols.map((s) => (s === 'X' ? String(n) : s)) } : c,
  );
}

/**
 * The cost of an `unlessPays` with its amounts worked out: Satya, Aetherflux Genius ("unless you pay an amount of {E} equal to its mana value", CR 107.14, 608.2c): each
 * `energyAmount` is a plain `energy` cost of that many counters as the instruction resolves, 0 for an amount of 0 or less (CR 118.5: a cost of nothing is still paid by the player
 * acknowledging it, so the question is asked). Archfiend of Spite ("unless they sacrifice that many permanents", CR 701.21a, 608.2c): a sacrifice with a `countAmount` is a plain
 * sacrifice of that many permanents (at least one: damage that was dealt is more than 0, CR 120.3). The cost itself when it has neither.
 */
export function costWithAmounts(
  state: GameState,
  cost: readonly Cost[],
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): readonly Cost[] {
  if (
    !cost.some(
      (c) => c.kind === 'energyAmount' || (c.kind === 'sacrifice' && c.countAmount !== undefined),
    )
  ) {
    return cost;
  }
  return cost.map((c) => {
    if (c.kind === 'energyAmount') {
      return { kind: 'energy', count: Math.max(0, amountOf(state, c.amount, ctx, targets)) };
    }
    if (c.kind === 'sacrifice' && c.countAmount !== undefined) {
      const { countAmount, ...plain } = c;
      return { ...plain, count: Math.max(1, amountOf(state, countAmount, ctx, targets)) };
    }
    return c;
  });
}

/**
 * The cost of a `mayPay` with its life amounts worked out (CR 608.2c): `triggerDamage` is the life that was gained, a count is what it is now. Null when
 * a payment of life comes to 0 or less (nothing to pay, nothing bought, CR 119.4: a gain of 0 life was no event). An amount of energy of 0 or less is a cost of no energy (CR 118.5).
 */
export function resolveMayPayCost(
  state: GameState,
  cost: readonly Cost[],
  ctx: SelectContext,
  /** The targets the spell or ability chose, which an amount may read ("equal to that permanent's mana value", issue 105). */
  targets: readonly ChosenTarget[] = [],
): readonly Cost[] | null {
  const resolved: Cost[] = [];
  for (const c of cost) {
    // Issue 105 (Confiscation Coup, CR 107.14, 608.2c): "an amount of {E} equal to ...", worked out once into a plain energy cost. Issue 114 (Jolted Awake, CR 118.5): an amount of 0
    // or less is a cost of no energy, which the player still pays by acknowledging it, so the offer is made and buys the effect (a card with mana value 0).
    if (c.kind === 'energyAmount') {
      resolved.push({
        kind: 'energy',
        count: Math.max(0, amountOf(state, c.amount, ctx, targets)),
      });
      continue;
    }
    if (c.kind !== 'payLife' || typeof c.amount === 'number') {
      resolved.push(c);
      continue;
    }
    const life = amountOf(state, c.amount, ctx, []);
    if (life <= 0) return null;
    resolved.push({ kind: 'payLife', amount: life });
  }
  return resolved;
}

/**
 * The amount a `mill` makes `seat` mill (Singularity Rupture: "each mill half their library, rounded down", CR 701.17a, 107.1a, 401.1): the library of the player the effect is
 * applying to, divided and rounded as the amount says, when the amount is `cardsInLibraryOf` of the players the effect names (or a `half` of it); else the one amount for everybody.
 */
export function millAmountFor(
  state: GameState,
  amount: Amount,
  seat: SeatId,
  everyone: number,
  players: PlayerSelector,
): number {
  const own = ownLibraryAmount(state, amount, seat, players);
  return own ?? everyone;
}

function ownLibraryAmount(
  state: GameState,
  amount: Amount,
  seat: SeatId,
  players: PlayerSelector,
): number | null {
  if (typeof amount !== 'object') return null;
  // Folio of Fancies (CR 402.1): each milling player's own hand, read before anyone mills.
  if (amount.kind === 'cardsInHandOfAffected') return getSeat(state, seat).hand.length;
  if (amount.kind === 'cardsInLibraryOf') {
    return JSON.stringify(amount.player) === JSON.stringify(players)
      ? getSeat(state, seat).library.length
      : null;
  }
  if (amount.kind !== 'half') return null;
  const of = ownLibraryAmount(state, amount.of, seat, players);
  if (of === null) return null;
  const divisor = amount.divisor ?? 2;
  return amount.round === 'down' ? Math.floor(of / divisor) : Math.ceil(of / divisor);
}
