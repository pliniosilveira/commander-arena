/**
 * An Aura put onto the battlefield other than by resolving as an Aura spell (CR 303.4f, 303.4g, D-149): "Return target permanent card from
 * your graveyard to the battlefield" and the return of a card exiled "until this leaves the battlefield" name no object for the Aura to
 * enchant, so the player it enters under chooses one as it enters, among the permanents its enchant ability allows (CR 702.5a). With no legal
 * object it stays where it is (CR 303.4g); with one the engine chooses (and says so); otherwise a `choosePermanent` decision of purpose
 * `auraHost` asks. The Aura then enters attached to it (`MoveRequest` through the `move` instruction's `attachTo`). The enchant ability
 * is read from the card (`auraTargetSpec`): an Aura enchants permanents, and hexproof or shroud do not matter, since nothing targets (CR 303.4c).
 */
import type { CardType } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import type { GameEvent } from '../state/events';
import { definitionOf, printedCard } from '../state/ops';
import type { AsAura, GameObject, GameState, Instruction, ResolutionContext } from '../state/types';
import { auraTargetSpec, canEnterAttached, entersAsAura } from './attach';
import { derive } from './derive';
import { hasProtectionFrom } from './protection';
import { matchesFilter } from './select';
import { done, type StepOutcome } from './step-outcome';

type AuraEntryInstruction = Extract<Instruction, { kind: 'auraEntry' }>;

/** The enchant filter of the Aura card `obj` (in any zone but the battlefield), or null when it is not an Aura. */
function enchantFilterOfCard(
  state: GameState,
  obj: GameObject,
): { readonly filter: NonNullable<ReturnType<typeof auraTargetSpec>>['what'] } | null {
  const card = printedCard(obj);
  if (card === null || obj.token !== null) return null;
  const spec = auraTargetSpec(definitionOf(state, card).faces[0] ?? null);
  return spec === null ? null : { filter: spec.what };
}

/** Whether the card is an Aura that would have to choose what it enchants as it enters the battlefield (CR 303.4f). */
export function isAuraEntering(state: GameState, id: ObjectId): boolean {
  const obj = state.objects[id];
  return (
    obj !== undefined &&
    obj.zone !== 'battlefield' &&
    obj.zone !== 'stack' &&
    enchantFilterOfCard(state, obj) !== null
  );
}

/** The instructions `moves` (to the battlefield), with the move of each Aura card replaced by an `auraEntry` that chooses what it enchants (CR 303.4f). */
export function withAuraEntries(
  state: GameState,
  moves: readonly Instruction[],
  hostTypes?: readonly CardType[],
  hostsAmong?: readonly ObjectId[],
): Instruction[] {
  return moves.map((m) =>
    // CR 712.14a: a card that enters transformed enters as its back face, which is no Aura: it chooses nothing.
    // Only a move onto the battlefield enters as an Aura: a search that puts the card into the hand or graveyard passes its moves through here too.
    m.kind === 'move' &&
    m.to === 'battlefield' &&
    (m.face === undefined || m.face === 0) &&
    isAuraEntering(state, m.object)
      ? {
          kind: 'auraEntry' as const,
          object: m.object,
          tapped: m.tapped,
          ...(m.controller === undefined ? {} : { controller: m.controller }),
          ...(m.withCounters === undefined ? {} : { withCounters: m.withCounters }),
          ...(m.asCreature === undefined ? {} : { asCreature: m.asCreature }),
          ...(hostTypes === undefined ? {} : { hostTypes }),
          ...(hostsAmong === undefined ? {} : { hostsAmong }),
          chosen: null,
        }
      : m,
  );
}

/**
 * The instructions `moves` (to the battlefield) for cards that enter as an Aura the effect makes them (`moveToZone.asAura`, Harold and Bob; CR 303.4f): each is an `auraEntry` that reads what it
 * may enchant from the enchant ability `asAura` gives, which the card itself does not have, and carries `asAura` to the move that follows. A card that enters transformed or face down has no such
 * entry (`validateCard` refuses the combination).
 */
export function withAsAuraEntries(moves: readonly Instruction[], asAura: AsAura): Instruction[] {
  return moves.map((m) =>
    m.kind === 'move'
      ? {
          kind: 'auraEntry' as const,
          object: m.object,
          tapped: m.tapped,
          ...(m.controller === undefined ? {} : { controller: m.controller }),
          ...(m.withCounters === undefined ? {} : { withCounters: m.withCounters }),
          asAura,
          chosen: null,
        }
      : m,
  );
}

/** The permanents the Aura card could be attached to as it enters under `seat`'s control, oldest first. */
function hostsFor(
  state: GameState,
  obj: GameObject,
  seat: SeatId,
  hostTypes?: readonly CardType[],
  hostsAmong?: readonly ObjectId[],
  asAura?: AsAura,
): ObjectId[] {
  // Harold and Bob (CR 303.4f): the enchant ability the effect gives the card as it enters, not one printed on it.
  const found =
    asAura === undefined
      ? enchantFilterOfCard(state, obj)
      : { filter: { kind: 'object' as const, filter: asAura.enchant.filter } };
  if (found === null || found.filter.kind !== 'object') return [];
  const filter = { ...found.filter.filter, zone: 'battlefield' as const };
  return state.battlefield.filter((id) => {
    const host = state.objects[id];
    return (
      host !== undefined &&
      (hostsAmong === undefined || hostsAmong.includes(id)) &&
      matchesFilter(state, host, filter, { controller: seat, source: obj.id }) &&
      // CR 303.4f, 702.16: a legal object by the enchant ability and the other effects that apply, so not one with protection from the Aura.
      !hasProtectionFrom(state, host, obj.id) &&
      // Retether (CR 303.4f): "Only creatures can be enchanted this way."
      (hostTypes === undefined || derive(state, host).types.some((t) => hostTypes.includes(t)))
    );
  });
}

/**
 * Whether the Aura card `id` could be put onto the battlefield under `seat`'s control, that is whether some permanent is one its enchant ability allows (CR 303.4f, 303.4g; Knickknack
 * Ouphe: "If the Aura can't legally be attached to anything, you can't choose to put it onto the battlefield at all"). A card that is no Aura has no such limit.
 */
export function auraCanEnter(state: GameState, id: ObjectId, seat: SeatId): boolean {
  const obj = state.objects[id];
  if (obj === undefined || !isAuraEntering(state, id)) return true;
  return hostsFor(state, obj, seat).length > 0;
}

export function runAuraEntry(
  state: GameState,
  res: ResolutionContext,
  instruction: AuraEntryInstruction,
): StepOutcome {
  const obj = state.objects[instruction.object];
  // An object that already left (an earlier instruction moved it) is skipped (CR 608.2c).
  if (obj === undefined) return done(state);
  const seat = instruction.controller === 'owner' ? obj.owner : res.controller;
  const hosts = hostsFor(
    state,
    obj,
    seat,
    instruction.hostTypes,
    instruction.hostsAmong,
    instruction.asAura,
  );
  // CR 303.4g: no legal object to enchant: the Aura remains in its current zone.
  if (hosts.length === 0) return done(state);
  const chosen = instruction.chosen?.[0] ?? (hosts.length === 1 ? hosts[0] : undefined);
  if (chosen === undefined) {
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'choosePermanent',
        seat,
        source: res.object,
        purpose: 'auraHost',
        subject: obj.id,
        min: 1,
        max: 1,
        legal: hosts,
      },
    };
  }
  const events: GameEvent[] =
    instruction.chosen === null
      ? [
          {
            kind: 'permanentsChosen',
            seat,
            source: res.object,
            objects: [chosen],
            purpose: 'effect',
            automatic: true,
            subject: obj.id,
          },
        ]
      : [];
  return done(state, events, [
    {
      kind: 'move',
      object: obj.id,
      to: 'battlefield',
      position: 'top',
      tapped: instruction.tapped,
      commanderChoice: null,
      attachTo: chosen,
      ...(instruction.controller === undefined ? {} : { controller: instruction.controller }),
      ...(instruction.withCounters === undefined ? {} : { withCounters: instruction.withCounters }),
      ...(instruction.asAura === undefined ? {} : { asAura: instruction.asAura }),
      ...(instruction.asCreature === undefined ? {} : { asCreature: instruction.asCreature }),
    },
  ]);
}

/**
 * The instructions `moves` (to the battlefield) for cards that enter attached to the permanent `host` under `seat`'s control, by `entryAttachment`: a card that can be attached enters
 * attached to it, one that stays where it is is left out, any other enters as it would anyway (CR 303.4f, 303.4g). A `host` that is gone (undefined, or no longer on the
 * battlefield) leaves every Aura where it is and lets any other card enter unattached (CR 301.5e, 303.4i).
 */
export function withNamedHost(
  state: GameState,
  moves: readonly Instruction[],
  host: GameObject | undefined,
  seat: SeatId,
): Instruction[] {
  return moves.flatMap((m): Instruction[] => {
    if (m.kind !== 'move') return [m];
    const card = state.objects[m.object];
    if (card === undefined) return [m];
    const how = entryAttachment(state, card, host, m.controller === 'owner' ? card.owner : seat);
    if (how === 'stay') return [];
    return how === 'attach' && host !== undefined ? [{ ...m, attachTo: host.id }] : [m];
  });
}

/**
 * CR 303.4f, 303.4g, 303.4h, 303.4i, 301.5e (issue 89): what happens to the card `obj` that an effect puts onto the battlefield "attached to" the permanent `host` under `seat`'s
 * control: it enters attached when it could legally be attached to `host` (`canEnterAttached`: the legality of the state-based actions, so protection counts and hexproof and
 * shroud do not); otherwise an Aura stays where it is and anything else (an Equipment, or a card that cannot be attached at all) enters unattached. A `host` that is gone
 * (undefined, or no longer on the battlefield) is one nothing can be attached to.
 */
export function entryAttachment(
  state: GameState,
  obj: GameObject,
  host: GameObject | undefined,
  seat: SeatId,
): 'attach' | 'unattached' | 'stay' {
  if (
    host !== undefined &&
    host.zone === 'battlefield' &&
    canEnterAttached(state, obj, host, seat)
  ) {
    return 'attach';
  }
  return entersAsAura(state, obj, seat) ? 'stay' : 'unattached';
}
