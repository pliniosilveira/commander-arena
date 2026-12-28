/**
 * Paying a cost by tapping the mana sources the player names (CR 605.3b, 601.2g-h): each source's
 * mana ability is activated in order (a mana cost of one of them comes out of the pool), then the
 * cost is paid from the pool alone. Shared by casting a spell, activating an ability and paying
 * Ward (rules/pay-unless.ts).
 */

import type { ObjectId, SeatId } from '../ids';
import { parseManaCost, planPayment, type SpendTarget } from '../mana';
import type { ManaColor, ManaRider } from '../mana/types';
import type { GameEvent } from '../state/events';
import { getSeat } from '../state/ops';
import type { GameState } from '../state/types';
import { withAnyColorMana } from './ability-any-color';
import { withLifeForMana } from './life-for-mana';
import { onlyAsInstant } from './mana-abilities';
import { activateManaAbility, applyPaymentPlan } from './mana-engine';
import { lifeLossIsLocked } from './player-lock';

/** What a payment may spend: a spell's own restrictions apply, or an ability's (CR 106.6, 605.3a). */
export type PaymentUse = SpendTarget;

export interface ManualTap {
  /** The card a source's "Discard a card" cost discards (CR 601.2b, 701.9). */
  readonly discard?: ObjectId;
  readonly object: ObjectId;
  readonly abilityIndex: number;
  readonly color?: ManaColor | null;
  readonly combination?: readonly ManaColor[] | null;
  /** The colors of the additional mana of "adds an additional one mana of any color" (CR 605.1b, 106.1b): needed when the land has such an ability on it. */
  readonly extraColors?: readonly ManaColor[] | null;
  /** "Sacrifice a Spirit: Add {R}." (D-216): the permanent given up; the engine chooses when it is left out. */
  readonly sacrifice?: ObjectId;
  /** "{T}, Tap an untapped creature you control: Add ..." (D-625): the permanent tapped; the engine chooses when it is left out and there is one candidate. */
  readonly tapped?: ObjectId;
  /** "{T}, Pay 2 life, Tap X untapped tokens you control: Add X mana in any combination of colors.": the permanents tapped, as many as `combination` has colors. */
  readonly tappedMany?: readonly ObjectId[];
  /** "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}.": the cards exiled; the engine takes the oldest when it is left out. */
  readonly exiled?: readonly ObjectId[];
  /** "{T}, Remove any number of storage counters from this land: Add {C} for each storage counter removed this way.": how many counters; one when it is left out. */
  readonly removed?: number;
  /** "Sacrifice X Goats: Add X mana of any one color." (Springjack Pasture): the permanents sacrificed, none included. */
  readonly sacrificedMany?: readonly ObjectId[];
}

/** The state after the payment, or why the taps do not pay the cost (nothing changes then). */
export function payByTapping(
  state: GameState,
  seat: SeatId,
  symbols: readonly string[],
  use: PaymentUse,
  taps: readonly ManualTap[],
):
  | {
      state: GameState;
      events: GameEvent[];
      riders: ManaRider[];
      spent: readonly (readonly string[])[];
      spentSnow: number;
      spentColors: readonly ManaColor[];
      spentSnowUnits: readonly boolean[];
      spentSources: readonly ObjectId[];
      phyrexianLifePaid: number;
    }
  | { error: string } {
  let working = state;
  const events: GameEvent[] = [];
  for (const tap of taps) {
    // CR 605.3a: "Activate only as an instant" is a mana ability that cannot be activated while a cost is being paid.
    if (onlyAsInstant(working, tap.object, tap.abilityIndex)) {
      return { error: 'That mana ability can be activated only when you have priority' };
    }
    const r = activateManaAbility(
      working,
      seat,
      tap.object,
      tap.abilityIndex,
      tap.color ?? null,
      tap.combination ?? null,
      tap.sacrifice,
      tap.tapped,
      tap.extraColors ?? null,
      tap.tappedMany,
      tap.exiled,
      tap.removed,
      undefined,
      tap.sacrificedMany,
      tap.discard,
    );
    if ('error' in r) return { error: r.error };
    working = r.state;
    events.push(...r.events);
  }
  const plan = planPayment({
    cost: parseManaCost(symbols),
    x: 0,
    pool: getSeat(working, seat).manaPool,
    sources: [],
    lifeAvailable: lifeLossIsLocked(working, seat)
      ? 0
      : Math.max(0, getSeat(working, seat).life - 1),
    ...withLifeForMana(working, seat),
    ...withAnyColorMana(working, seat),
    spell: use,
  });
  if (plan === null) return { error: 'The mana you tapped does not pay that cost' };
  const applied = applyPaymentPlan(working, seat, plan, plan.lifePaid);
  return {
    state: applied.state,
    events: [...events, ...applied.events],
    riders: applied.riders,
    spent: applied.spent,
    spentSnow: applied.spentSnow,
    spentColors: applied.spentColors,
    spentSnowUnits: applied.spentSnowUnits,
    spentSources: applied.spentSources,
    phyrexianLifePaid: plan.lifePaid - (plan.permissionLifePaid ?? 0),
  };
}
