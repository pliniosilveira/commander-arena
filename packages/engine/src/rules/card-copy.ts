/**
 * "Copy it. You may cast the copy without paying its mana cost" (CR 707.12, 707.2, 704.5e, D-654): the copy of a card that an effect makes in exile so that its controller may cast it
 * while the effect resolves. It is an object with no card of its own (`card` null) whose characteristics are those of the card it copies (`copyOf`, as a copy of a spell has), marked
 * `cardCopy`. Casting it is the ordinary cast of CR 608.2g (`rules/cast-free.ts`): it moves to the stack as a copy of a spell (`rules/zones.ts`). One that is not cast ceases to exist at
 * the next state-based check (`rules/sba.ts`, CR 704.5e).
 */
import type { Cost } from '../ast/types';
import type { CardId, ObjectId, SeatId } from '../ids';
import { addToZone, allocateObjectId, allocateTimestamp, setObject } from '../state/ops';
import type { GameObject, GameState } from '../state/types';
import { done, type StepOutcome } from './step-outcome';

/** Makes the copy of `card` in exile for `controller`, who owns it. Returns the state and the copy. */
export function makeCardCopy(
  input: GameState,
  card: CardId,
  controller: SeatId,
): { readonly state: GameState; readonly copy: ObjectId } {
  const [id, s1] = allocateObjectId(input);
  const [timestamp, s2] = allocateTimestamp(s1);
  const copy: GameObject = {
    id,
    card: null,
    copyOf: card,
    cardCopy: true,
    zone: 'exile',
    zoneOwner: null,
    owner: controller,
    controller,
    face: 0,
    tapped: false,
    counters: {},
    damage: 0,
    damagedByDeathtouch: false,
    timestamp,
    token: null,
    attachedTo: null,
    protector: null,
    stack: null,
  };
  return { state: addToZone(setObject(s2, copy), 'exile', null, id), copy: id };
}

/**
 * "Copy it. You may cast the copy" for each card in `cards` (CR 707.12, 608.2g): `times` copies of each are made in exile for `controller`, and the instruction to cast them for free (or for
 * `cost`, CR 118.9) follows, asked once for one copy and as often as the controller wants for several. Nothing happens when `cards` is empty.
 */
export function copyCardsAndCast(
  state: GameState,
  cards: readonly CardId[],
  times: number,
  cost: readonly Cost[] | undefined,
  controller: SeatId,
  mandatory = false,
): StepOutcome {
  if (cards.length === 0) return done(state);
  let withCopies = state;
  const copies: ObjectId[] = [];
  for (const card of cards) {
    // CR 707.12: "Copy that card three times" makes each copy separately (`times`).
    for (let n = 0; n < times; n += 1) {
      const made = makeCardCopy(withCopies, card, controller);
      withCopies = made.state;
      copies.push(made.copy);
    }
  }
  return {
    ...done(
      withCopies,
      [],
      [
        {
          kind: 'castFree',
          objects: { kind: 'moved' },
          play: false,
          chosen: null,
          // Spelltwine (CR 608.2g, "cast the copies if able"): each copy must be cast, so the question comes once for each copy, and asks for a card while one can be cast.
          ...(mandatory
            ? { remaining: copies.length, mandatory: true as const }
            : copies.length > 1
              ? { remaining: 'any' as const }
              : {}),
          ...(cost === undefined ? {} : { payInstead: cost }),
        },
      ],
    ),
    lastMoved: copies,
  };
}
