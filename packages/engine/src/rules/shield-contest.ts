/**
 * Which damage a shield prevents when two or more sources would deal damage to the shielded player or permanent at the same time (CR 615.7): the player, or the
 * controller of the permanent, chooses. A batch of damage dealt at the same time (one combat damage step, CR 510.2, or one instruction whose sources each deal
 * damage, CR 608.2) is dealt one event after another; the shields of `prevention.ts` are used by the events in that order. So the choice is made by ordering the
 * batch: for each recipient, the damage of the source chosen goes first, then the next one chosen, and the rest keep their places.
 *
 * The question is asked only when the choice can change something: two or more sources whose damage meets the recipient's numeric shields ("prevent the next N
 * damage"), and more of that damage than the shields have left. A source whose damage something prevents in full anyway (protection, a shield or a static ability
 * that prevents all damage, which the default order applies first, D-191) is left out, and with "damage can't be prevented" (CR 615.12) nothing is asked. It is a
 * reading of the amounts as they would be dealt, before increases: an effect that doubles the damage may make the shields fall short without a question, in the
 * default order (the batch's own order).
 *
 * The answers come from the same `OrderFlow` as the questions of `damage-order.ts`, and these questions come first, so a batch replayed with its answers asks the
 * same questions in the same order.
 */
import type { ObjectId, SeatId } from '../ids';
import type { DamageRecipient } from '../state/combat-types';
import type { ShieldSourceChoice, ShieldSourceTrait } from '../state/decisions';
import type { GameState } from '../state/types';
import { controllerOf } from './control';
import { type Asked, damageModifiers, type OrderFlow } from './damage-order';
import { nameOf } from './damage-order-text';
import { derive } from './derive';
import { damageCantBePrevented } from './global-statics';
import { abilitiesHaveKeyword } from './keywords';
import { commanderCardOf } from './melded';
import { playerHasProtectionFrom } from './player-protection';
import { hasProtectionFrom } from './protection';
import { sourceInfo } from './source-info';

/** One damage event of a batch dealt at the same time. */
export interface SimultaneousDamage {
  readonly source: ObjectId;
  readonly to: DamageRecipient;
  readonly amount: number;
}

/** The key of the option that puts the damage of `source` first. */
export const shieldSourceKey = (source: ObjectId): string => `shieldSource:${source}`;

const recipientKey = (to: DamageRecipient): string =>
  to.kind === 'player' ? `p${to.seat}` : `o${to.id}`;

/** The numeric shields that the damage of `source` to `to` would meet, by id with their size, or null when the damage is prevented in full anyway. */
function numericShields(
  state: GameState,
  source: ObjectId,
  to: DamageRecipient,
  amount: number,
  combat: boolean,
): Map<string, number> | null {
  // CR 702.16e: protection prevents all of it before any shield is used (`dealDamageAsking`).
  if (to.kind === 'player' ? playerHasProtectionFrom(state, to.seat, source) : false) return null;
  const recipient = to.kind === 'object' ? state.objects[to.id] : undefined;
  if (recipient !== undefined && hasProtectionFrom(state, recipient, source)) return null;
  const found = new Map<string, number>();
  for (const m of damageModifiers(state, { source, to, amount, combat })) {
    if (m.kind !== 'prevent') continue;
    if (m.origin.kind === 'static') {
      const p = m.origin.prevention;
      // A static ability that prevents all of it: applied first by default (D-191), the shields are not reached.
      if (p.keep === undefined && p.half !== true && p.prevent === undefined) return null;
      continue;
    }
    const change = m.origin.shield.change;
    if (change.amount === 'all') return null;
    // CR 615.8: "the next time a source would deal damage" counts events, not damage: not a shield of CR 615.7.
    if (change.once === true) continue;
    found.set(m.origin.shield.id, change.amount);
  }
  return found;
}

/** What else the damage of `source` does besides its amount (CR 702.15b, 702.2b, 702.90b, 702.80a, 702.164c, 903.10a). */
function traitsOf(state: GameState, source: ObjectId, combat: boolean): ShieldSourceTrait[] {
  const live = state.objects[source];
  const obj = live ?? state.lki[source]?.object;
  if (obj === undefined) return [];
  const abilities = live ? derive(state, live).abilities : (state.lki[source]?.abilities ?? []);
  const traits: ShieldSourceTrait[] = [];
  for (const k of ['lifelink', 'deathtouch', 'infect', 'wither'] as const) {
    if (abilitiesHaveKeyword(abilities, k)) traits.push(k);
  }
  if (combat && abilities.some((a) => a.kind === 'keyword' && a.keyword.kind === 'toxic')) {
    traits.push('toxic');
  }
  if (combat && commanderCardOf(state, obj) !== null) traits.push('commander');
  return traits;
}

/** The player who chooses for `to` (CR 615.7): the player, or the controller of the permanent. */
function chooserOf(state: GameState, to: DamageRecipient): SeatId {
  if (to.kind === 'player') return to.seat;
  const obj = state.objects[to.id];
  return obj === undefined ? 0 : controllerOf(state, obj);
}

/**
 * The batch in the order that makes each shield prevent the damage its player chose (the file comment), or the next question when an answer is missing. With a flow
 * that does not ask, the batch's own order is kept.
 */
export function orderForShields<T extends SimultaneousDamage>(
  state: GameState,
  batch: readonly T[],
  combat: boolean,
  flow: OrderFlow,
): { readonly kind: 'ordered'; readonly batch: readonly T[] } | Asked {
  if (
    damageCantBePrevented(state, combat) ||
    !state.continuousEffects.some((e) => e.change.kind === 'preventDamage')
  ) {
    return { kind: 'ordered', batch };
  }
  // The recipients in the order they first appear, each with the places of its events in the batch.
  const places = new Map<string, number[]>();
  batch.forEach((d, i) => {
    if (d.amount <= 0) return;
    const key = recipientKey(d.to);
    places.set(key, [...(places.get(key) ?? []), i]);
  });
  let ordered = [...batch];
  for (const slots of places.values()) {
    const first = batch[slots[0] as number] as T;
    const to = first.to;
    // The damage of each source to this recipient, in the order the sources first appear.
    const bySource = new Map<ObjectId, number>();
    for (const i of slots) {
      const d = batch[i] as T;
      bySource.set(d.source, (bySource.get(d.source) ?? 0) + d.amount);
    }
    if (bySource.size < 2) continue;
    const shields = new Map<string, number>();
    const pool: { readonly source: ObjectId; readonly amount: number }[] = [];
    for (const [source, amount] of bySource) {
      // CR 615.12: damage that can't be prevented takes nothing from a shield.
      if (damageCantBePrevented(state, combat, source)) continue;
      const met = numericShields(state, source, to, amount, combat);
      if (met === null || met.size === 0) continue;
      for (const [id, size] of met) shields.set(id, size);
      pool.push({ source, amount });
    }
    let left = [...shields.values()].reduce((n, size) => n + size, 0);
    const chosen: ObjectId[] = [];
    let rest = pool;
    while (
      rest.length >= 2 &&
      left > 0 &&
      rest.reduce((n, p) => n + p.amount, 0) > left &&
      flow.ask
    ) {
      const options = rest.map((p) => shieldSourceKey(p.source));
      const answer = flow.answers[flow.used];
      if (answer === undefined)
        return { kind: 'asked', decision: question(state, to, left, rest, combat) };
      flow.used += 1;
      // The answer was checked against the options when it was given; the state is the same now, so it is one of them.
      const pick = rest[Math.max(0, options.indexOf(answer))] as (typeof rest)[number];
      chosen.push(pick.source);
      left = Math.max(0, left - pick.amount);
      rest = rest.filter((p) => p.source !== pick.source);
    }
    if (chosen.length === 0) continue;
    // The events of this recipient go back into its places: the chosen sources first, in the order chosen; the others as they were.
    const rank = (d: T) => {
      const at = chosen.indexOf(d.source);
      return at < 0 ? chosen.length : at;
    };
    const events = slots.map((i) => batch[i] as T);
    const sorted = events
      .map((d, i) => ({ d, i }))
      .sort((a, b) => rank(a.d) - rank(b.d) || a.i - b.i)
      .map(({ d }) => d);
    const next = [...ordered];
    slots.forEach((slot, k) => {
      next[slot] = sorted[k] as T;
    });
    ordered = next;
  }
  return { kind: 'ordered', batch: ordered };
}

/** The question (CR 615.7): the sources still to order, each with what the shields prevent of its damage if it goes first. */
function question(
  state: GameState,
  to: DamageRecipient,
  left: number,
  rest: readonly { readonly source: ObjectId; readonly amount: number }[],
  combat: boolean,
): Asked['decision'] {
  const choices: ShieldSourceChoice[] = rest.map(({ source, amount }) => {
    const name = nameOf(state, source);
    return {
      kind: 'shieldSource',
      option: shieldSourceKey(source),
      text: `Prevent the damage from ${name}`,
      object: source,
      objectName: name,
      outcome: { amount, prevented: Math.min(amount, left) },
      traits: traitsOf(state, source, combat),
    };
  });
  const lead = rest[0]?.source as ObjectId;
  const info = sourceInfo(state, lead);
  return {
    kind: 'chooseOption',
    seat: chooserOf(state, to),
    purpose: 'replacement',
    options: choices.map((c) => c.option),
    source: lead,
    sourceName: info?.name ?? '',
    sourceOracleText: info?.oracleText ?? '',
    replacement: {
      shield: {
        to,
        ...(to.kind === 'object' ? { toName: nameOf(state, to.id) } : {}),
        amount: left,
        combat,
      },
      choices,
    },
  };
}
