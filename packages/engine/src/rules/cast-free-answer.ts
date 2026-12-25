/**
 * The answer to the question of `castFree` (CR 608.2g, D-145: "You may cast a spell ... without paying its mana cost"), apart from
 * `rules/cast-free.ts` because it starts a cast (`rules/cast.ts`) and goes on with a resolution (`rules/stack.ts`), which the interpreter
 * that runs the instruction cannot import (as for Cascade, `rules/cascade-cast.ts`).
 *
 * Choosing a spell begins the cast as CR 608.2g says: the steps of CR 601.2a-i, no player receives priority, the spell becomes the topmost
 * object of the stack and the resolution goes on, which `applyAction` does once the cast is finished. The cast can be taken back with `cancel`
 * at any question (CR 733): that rewinds to the question, as it was asked. Choosing nothing ends the effect. Choosing a land is the
 * interpreter's: the land is played by the instruction (`rules/cast-free.ts`).
 */
import type { ObjectId } from '../ids';
import type { GameEvent } from '../state/events';
import type { GameState, Instruction } from '../state/types';
import { beginCast } from './cast';
import { type CastFreeInstruction, freeManaValue, payInsteadFor } from './cast-free';
import { fail, ok, type Result } from './result';
import { continueResolution, type ResolveOutcome } from './stack';

/** The instruction at the head of the queue when the pending question is the one `castFree` asked. */
function asking(
  state: GameState,
): { head: CastFreeInstruction; rest: readonly Instruction[] } | null {
  const res = state.resolution;
  const head = res?.queue[0];
  if (!res || head?.kind !== 'castFree' || head.chosen !== null) return null;
  if (state.pending?.kind !== 'chooseCards' || state.pending.purpose !== 'cast') return null;
  return { head, rest: res.queue.slice(1) };
}

/** Choosing no card: the effect is over and the resolution goes on. Null when the question is not the one pending. */
export function declineCastFree(state: GameState): ResolveOutcome | null {
  const a = asking(state);
  const res = state.resolution;
  if (a === null || res === null) return null;
  return continueResolution({ ...state, pending: null, resolution: { ...res, queue: a.rest } }, [
    {
      kind: 'optionalAnswered',
      seat: a.head.seat ?? res.controller,
      source: res.source,
      accepted: false,
    },
  ]);
}

/**
 * Choosing a spell starts its cast. `beginCast` is given the state as the question left it, so that `cancel` returns there; the resolution
 * it leaves behind has only the rest of the queue, for when the spell has been cast.
 */
export function acceptCastFree(state: GameState, card: ObjectId): Result {
  const a = asking(state);
  const res = state.resolution;
  if (a === null || res === null) return fail('Nothing is asking');
  // "... then they may cast that card": the player the effect names casts it (and controls the spell).
  const caster = a.head.seat ?? res.controller;
  // CR 118.9: what is paid rather than the mana cost (Amped Raptor: energy equal to the mana value of this card).
  const payInstead = payInsteadFor(state, a.head, card);
  const spentManaValue = freeManaValue(state, card);
  // Summon: Esper Valigarmanda (CR 608.2g, 609.4b): `paying` pays the mana cost of the card, `anyManaType` lets any mana pay it.
  const begun = beginCast(
    state,
    caster,
    card,
    a.head.paying === true ? undefined : 'free',
    0,
    true,
    false,
    {
      ...(a.head.exileInstead === true ? { exileInstead: true } : {}),
      ...(a.head.anyManaType === true ? { anyManaType: true } : {}),
      ...(payInstead === undefined ? {} : { payInstead }),
      ...(a.head.creatureGains === undefined ? {} : { creatureGains: a.head.creatureGains }),
      ...(a.head.fromHand === true ? { fromHand: true } : {}),
      ...(a.head.masked === true ? { faceDownAs: 'mask' as const } : {}),
    },
  );
  if (!begun.ok) return begun;
  const resolving = begun.state.resolution;
  if (resolving === null) return fail('The resolution is gone');
  const accepted: GameEvent = {
    kind: 'optionalAnswered',
    seat: caster,
    source: res.source,
    accepted: true,
  };
  // D-660 (CR 608.2g): "up to two spells", "any number of spells": once this spell is cast the question comes again, for what is left to cast.
  const left =
    a.head.remaining === undefined ? 0 : a.head.remaining === 'any' ? 'any' : a.head.remaining - 1;
  // Rod of Absorption (CR 608.2g, 202.3): the spell cast uses up its mana value (as the card was in exile) of the total left.
  const manaValueLeft =
    a.head.manaValueLeft === undefined
      ? {}
      : { manaValueLeft: a.head.manaValueLeft - spentManaValue };
  const again: readonly Instruction[] =
    left === 'any' || left > 0
      ? [{ ...a.head, remaining: left, ...manaValueLeft, chosen: null }]
      : [];
  // Cmdr. Troi (CR 608.2g, 707.10): "you copy that spell": the spell cast is what `moved` names, with those cast before it by the same effect.
  // A cast with nothing left to choose is already finished (the spell is the top of the stack, the last of the array); otherwise it is still the object being cast.
  const cast = begun.state.casting?.object ?? begun.state.stack[begun.state.stack.length - 1];
  const remembered =
    a.head.remember === true && cast !== undefined
      ? { lastMoved: [...(resolving.lastMoved ?? []), cast] }
      : {};
  // CR 608.2c (issue 100): a spell was cast, which "if you do" reads (`performed`).
  return ok(
    {
      ...begun.state,
      resolution: {
        ...resolving,
        ...remembered,
        queue: [...again, ...a.rest],
        performed: (resolving.performed ?? 0) + 1,
      },
    },
    [accepted, ...begun.events],
  );
}
