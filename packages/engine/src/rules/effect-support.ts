/**
 * Helpers of the effect interpreter (`effects.ts`): amounts, drawing, life changes, the move
 * instructions a moving effect queues, and the token definition of a `createToken` effect.
 */
import type { Effect, EntryCounter, ObjectFilter, PtAmount, TokenDefinition } from '../ast/types';
import { TOKEN_PRESETS } from '../cards/tokens';
import type { ObjectId, SeatId } from '../ids';
import { shuffle } from '../rng';
import type { NewDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { definitionOf, getSeat, loseLifeBy, patchSeat, zoneList } from '../state/ops';
import type { ChosenTarget, GameState, Instruction } from '../state/types';
import { amountOf } from './amounts';
import { valuesToCopy } from './copiable';
import { withCopyExceptions } from './copy-exceptions';
import type { OrderFlow } from './damage-order';
import { derive } from './derive';
import { replacementSources } from './die-replacement';
import { isFirstDrawOfDrawStep } from './draw-replace';
import { drawSkippedBy, drawWinBy, emptyLibraryReturnBy } from './draw-skip';
import { layoutParts } from './layouts';
import { gainLife, type LifeGainResult } from './life-gain';
import { lifeTotalIsLocked } from './player-lock';
import { drawLimitReached } from './player-protection';
import { prepareCardOf } from './prepare';
import { resolveObjects, type SelectContext } from './select';
import { done, type StepOutcome } from './step-outcome';
import { winTheGame } from './win-game';
import { moveObject } from './zones';

export { amountOf };

export const PLAYER_ONLY_KINDS: readonly string[] = [
  'you',
  'eachPlayer',
  'eachOpponent',
  'eachOtherOpponent',
  'eachPlayerExcept',
  'eachPlayerControlling',
  'eachPlayerControllingMore',
  'eachPlayerWithFewerThanMost',
  'eachPlayerWithMost',
  'all',
  'controllerOf',
  'eachControllerOf',
  'ownerOf',
  'defendingPlayer',
  'playerToYourRight',
  'chosenPlayer',
  'enteredChosenPlayer',
  'otherEnteredChosenPlayer',
  'enchantedPlayer',
  'triggerPlayer',
  // CR 608.2d (Star Athlete): "deals 5 damage to that player" of the player who declined an offer.
  'declinedPlayer',
  'triggerDamagedPlayers',
  'triggerAttackedPlayers',
  'triggerSourceControllers',
  'discardedThisWay',
  'damagedThisWay',
  'couldntSacrificeThisWay',
  'couldntDiscardThisWay',
  'sacrificedThisWay',
  'actedThisWay',
  'putCountersThisWay',
  'giftRecipient',
  'attackedPlayers',
  'combatDamagedByNamed',
  'lostLifeThisTurn',
  'playersWithTurnCount',
  'playersWithPoison',
  'playersWithCardsInHand',
  'lifeBelowHalfStarting',
  'combatDamagedThisTurn',
  // CR 101.4, 608.2d (Prisoner's Dilemma): "deals 12 damage to each opponent who chose silence".
  'eachPlayerWhoChose',
];

/**
 * The number an amount of power or toughness stands for (D-115): an `Amount` as `amountOf` reads it, or a
 * multiple of one ("-X/-X" is -1 times X). Read as the effect resolves and kept (CR 611.2c, 608.2h).
 */
export function ptAmountOf(
  state: GameState,
  amount: PtAmount,
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
  /** The power and toughness the affected object has now, for `affected` ("double its power", D-145, CR 701.10b). */
  own?: {
    readonly power: number | null;
    readonly toughness: number | null;
    /** The poison counters of the controller of the affected object, for `affectedControllerPoison` (CR 122.1). */
    readonly controllerPoison?: number;
  },
): number {
  if (typeof amount !== 'number' && amount.kind === 'affectedControllerPoison') {
    return (own?.controllerPoison ?? 0) * (amount.factor ?? 1);
  }
  if (typeof amount !== 'number' && amount.kind === 'affected') {
    return (amount.stat === 'power' ? own?.power : own?.toughness) ?? 0;
  }
  if (typeof amount !== 'number' && amount.kind === 'times') {
    return amount.factor * amountOf(state, amount.of, ctx, targets);
  }
  return amountOf(state, amount, ctx, targets);
}

/**
 * CR 701.24 (Shuffle): `seat`'s library is put in a random order from the game's seeded generator. The cards of `keep` are not part of
 * the shuffle (CR 701.24b, D-405): they stay on top, in the order given, and every other card is shuffled below them.
 */
export function shuffleLibrary(
  state: GameState,
  seat: SeatId,
  keep: readonly ObjectId[] = [],
): { state: GameState; events: GameEvent[] } {
  const library = zoneList(state, 'library', seat);
  const kept = keep.filter((id) => library.includes(id));
  const [shuffled, rng] = shuffle(
    library.filter((id) => !kept.includes(id)),
    state.rng,
  );
  return {
    state: patchSeat({ ...state, rng }, seat, { library: [...kept, ...shuffled] }),
    events: [{ kind: 'libraryShuffled', seat }],
  };
}

export type DrawResult =
  | { readonly kind: 'done'; readonly state: GameState; readonly events: GameEvent[] }
  | { readonly kind: 'needsDecision'; readonly decision: NewDecision }
  /** CR 614.1a (Out of the Tombs): the draw is replaced by a card of the graveyard of the player chosen among `legal`; the caller asks and draws again with the answer (`returned`). */
  | {
      readonly kind: 'needsReturn';
      readonly source: ObjectId;
      readonly filter: ObjectFilter;
      readonly legal: readonly ObjectId[];
    };

/**
 * One card draw (CR 121.1, 121.2: draws are one at a time): the top card of `seat`'s library is put
 * into their hand. Drawing from an empty library is noted for the next state-based action check
 * (CR 121.4, 704.5b).
 *
 * A commander on top of the library would be put into its owner's hand, so its owner may put it into
 * the command zone instead (CR 903.9b). The answer comes from the caller: with `commanderChoice`
 * null the result is `needsDecision` (the `commanderZone` question, `from: 'library'`); the caller
 * asks and draws again with the answer. A draw that was replaced put no card into the hand, so it
 * is not a card drawn (CR 121.1) and no `cardDrawn` event follows (a `skipDraw` replacement, D-332, is one: `drawSkipped`); the caller's remaining draws go
 * on (CR 121.6b). D-097.
 */
export function drawCard(
  state: GameState,
  seat: SeatId,
  commanderChoice: boolean | null = null,
  /** The card of the graveyard the player chose to return in place of a draw from an empty library (`emptyLibraryDrawReturn`), when there are two or more to choose from. */
  returned?: ObjectId,
): DrawResult {
  // CR 614.11, 121.6a (D-332): a replacement of the draw ("skip that draw") applies first, even when the library has no cards in it.
  const skippedBy = drawSkippedBy(state, seat);
  if (skippedBy !== null) {
    return { kind: 'done', state, events: [{ kind: 'drawSkipped', seat, source: skippedBy }] };
  }
  // CR 614.1a, 614.11, 121.6a (Out of the Tombs): with no cards in the library the draw is replaced by returning a creature card from the graveyard, or by losing the game.
  const tomb = emptyLibraryReturnBy(state, seat);
  // With no creature card there ("If you can't, you lose the game"), the draw is not replaced here: it is made from the empty library and the state-based action of CR 704.5b
  // makes the player lose, which is the same result and keeps this module free of the loss rules.
  if (tomb !== null && tomb.candidates.length > 0) {
    const skipped: GameEvent = { kind: 'drawSkipped', seat, source: tomb.source };
    const [only] = tomb.candidates;
    const card =
      returned !== undefined && tomb.candidates.includes(returned)
        ? returned
        : tomb.candidates.length === 1
          ? only
          : undefined;
    if (card === undefined) {
      return {
        kind: 'needsReturn',
        source: tomb.source,
        filter: tomb.filter,
        legal: tomb.candidates,
      };
    }
    const moved = moveObject(state, { object: card, to: 'battlefield' });
    if (moved.kind === 'needsDecision') return { kind: 'needsDecision', decision: moved.decision };
    return { kind: 'done', state: moved.state, events: [skipped, ...moved.events] };
  }
  // CR 614.1a, 614.11, 104.2b (Laboratory Maniac): the draw is replaced by the controller winning the game (nothing is drawn, so no loss for an empty library, CR 121.4).
  const winner = drawWinBy(state, seat);
  if (winner !== null) {
    const won = winTheGame(state, seat);
    return {
      kind: 'done',
      state: won.state,
      events: [{ kind: 'drawSkipped', seat, source: winner }, ...won.events],
    };
  }
  // CR 121.2b (Narset, Parter of Veils): a draw past "can't draw more than one card each turn" does not happen: nothing moves and nothing is drawn.
  if (drawLimitReached(state, seat)) return { kind: 'done', state, events: [] };
  // CR 504.1 (D-379): a draw of the active player in their own draw step; "the first one you draw in each of your draw steps" reads that it was made.
  const firstInDrawStep = isFirstDrawOfDrawStep(state, seat);
  if (state.turn.step === 'draw' && state.turn.activeSeat === seat) {
    state = { ...state, turn: { ...state.turn, drewInDrawStep: true } };
  }
  const library = getSeat(state, seat).library;
  const top = library[0];
  if (top === undefined) {
    return {
      kind: 'done',
      state: patchSeat(state, seat, { drewFromEmptyLibrary: true }),
      events: [{ kind: 'drewFromEmptyLibrary', seat }],
    };
  }
  const moved = moveObject(state, { object: top, to: 'hand', commanderChoice });
  if (moved.kind === 'needsDecision') return { kind: 'needsDecision', decision: moved.decision };
  const events: GameEvent[] = [...moved.events];
  // CR 903.9b: a commander that went to the command zone instead was not drawn.
  if (moved.newObject !== null && moved.state.objects[moved.newObject]?.zone === 'hand') {
    // D-111: the nth card this turn, for "whenever you draw your second card each turn".
    const nth = getSeat(moved.state, seat).cardsDrawnThisTurn + 1;
    events.push({
      kind: 'cardDrawn',
      seat,
      object: moved.newObject,
      nth,
      ...(firstInDrawStep ? { firstInDrawStep: true as const } : {}),
    });
    // CR 121.1, 400.7: the card drawn, by the id it has in the hand, for "cards in your hand drawn this turn" (Sylvan Library).
    const counted = patchSeat(moved.state, seat, { cardsDrawnThisTurn: nth });
    return {
      kind: 'done',
      state: {
        ...counted,
        turnLog: {
          ...counted.turnLog,
          drawn: [...(counted.turnLog.drawn ?? []), { seat, object: moved.newObject }],
        },
      },
      events,
    };
  }
  return { kind: 'done', state: moved.state, events };
}

export function loseLifeOf(state: GameState, seat: SeatId, amount: number): StepOutcomeLike {
  const s = getSeat(state, seat);
  if (amount <= 0 || lifeTotalIsLocked(state, seat)) return { state, events: [] };
  return {
    state: loseLifeBy(state, seat, amount),
    events: [{ kind: 'lifeChanged', seat, from: s.life, to: s.life - amount }],
  };
}

export function gainLifeOf(
  state: GameState,
  seat: SeatId,
  amount: number,
  flow: OrderFlow,
  source: ObjectId,
): LifeGainResult {
  // D-149: replaced and counted by `rules/life-gain.ts`.
  return gainLife(state, seat, amount, flow, source);
}

export interface StepOutcomeLike {
  state: GameState;
  events: GameEvent[];
}

export function moveInstructions(
  ids: readonly ObjectId[],
  to: 'hand' | 'graveyard' | 'library' | 'battlefield' | 'exile' | 'command',
  position: 'top' | 'bottom' | number = 'top',
  tapped = false,
  controller?: 'owner' | 'you',
  withCounters?: EntryCounter | readonly EntryCounter[],
): Instruction[] {
  return ids.map((object) => ({
    kind: 'move' as const,
    object,
    to,
    position,
    tapped,
    commanderChoice: null,
    ...(controller === undefined ? {} : { controller }),
    ...(withCounters === undefined ? {} : { withCounters }),
    ...(to === 'battlefield' && ids.length > 1 ? { together: true as const } : {}),
  }));
}

/** Whether the card behind `id` has a back face to enter with (CR 712.14a, "transformed"); a card that cannot transform (a modal double-faced card, a card of one face) or a token has none. */
export function hasBackFace(state: GameState, id: ObjectId): boolean {
  const obj = state.objects[id];
  if (obj === undefined || obj.token !== null || obj.card === null) return false;
  const def = definitionOf(state, obj.card);
  return def.layout === 'transform' && def.faces.length === 2;
}

/**
 * Moves that put creatures into graveyards together (a "destroy" effect): each remembers the permanents that replace a death as
 * the event began, so creatures that die with them are still replaced (D-133, CR 614.12). Nothing is added when no permanent
 * has such a replacement.
 */
export function withReplacers(
  instructions: readonly Instruction[],
  state: GameState,
): Instruction[] {
  const replacers = replacementSources(state);
  if (replacers.length === 0) return [...instructions];
  return instructions.map((i) => (i.kind === 'move' ? { ...i, replacers } : i));
}

/**
 * An effect that moves objects: the move instructions run next, and `lastMoved` starts empty so
 * that the `moved` reference of a later instruction means what this effect produced (CR 400.7j).
 */
export function moving(state: GameState, instructions: readonly Instruction[]): StepOutcome {
  return { ...done(state, [], instructions), lastMoved: [] };
}

/**
 * The characteristics and abilities of the token an effect creates (CR 111.3): a predefined one, one
 * the effect defines, or a copy (CR 707.2, 111.4: "a token that's a copy of target creature" has
 * that creature's copiable values, so its name, and legendary status, are the original's). A copy
 * of a permanent that already left the battlefield is made from its last-known information
 * (CR 608.2h); null when there is nothing to copy.
 */
export function tokenDefinitionOf(
  state: GameState,
  token: Extract<Effect, { kind: 'createToken' }>['token'],
  ctx: SelectContext,
  targets: readonly ChosenTarget[],
): TokenDefinition | null {
  if (token.kind === 'preset') return TOKEN_PRESETS[token.preset];
  if (token.kind === 'custom') return token.definition;
  const id = resolveObjects(state, token.object, ctx, targets)[0];
  const original = id === undefined ? undefined : (state.objects[id] ?? state.lki[id]?.object);
  if (original === undefined) return null;
  // CR 707.9b, 107.1a, 608.2h (Saw in Half): "except their power is half that creature's power and their toughness is half that creature's toughness. Round up each time": the numbers
  // the original had as it last was, with every effect and counter, halved and rounded up; they are part of the copiable values like any other exception.
  const known = state.objects[id as ObjectId] === undefined ? state.lki[id as ObjectId] : undefined;
  const halved =
    token.halfPt === true
      ? (() => {
          const live = state.objects[id as ObjectId];
          const power = live === undefined ? (known?.power ?? 0) : (derive(state, live).power ?? 0);
          const toughness =
            live === undefined ? (known?.toughness ?? 0) : (derive(state, live).toughness ?? 0);
          return { setPt: { power: Math.ceil(power / 2), toughness: Math.ceil(toughness / 2) } };
        })()
      : {};
  // CR 707.9b, 608.2h (Benthic Anomaly): "except its power is equal to the total power of those creatures, its toughness is equal to ...": the amounts, read now, are the copy's numbers.
  const counted =
    token.ptAmounts === undefined
      ? {}
      : {
          setPt: {
            power: amountOf(state, token.ptAmounts.power, ctx, targets),
            toughness: amountOf(state, token.ptAmounts.toughness, ctx, targets),
          },
        };
  // CR 707.9b, 707.9d (D-230, D-382): the exceptions ("a Spirit in addition to its other types", "a 4/4 black Zombie with no mana cost", "it has ...") are part of the copiable values.
  const values = withCopyExceptions(valuesToCopy(state, original), {
    ...token,
    ...halved,
    ...counted,
  });
  // CR 722.2b (D-225): the prepare spell of a preparation card is part of its copiable values.
  const prepareOf = prepareCardOf(state, original);
  return {
    ...values.characteristics,
    abilities: [...values.abilities],
    ...(prepareOf === null ? {} : { prepareOf }),
    copy: true as const,
    // CR 614.1c, 122.6 (Littjara Mirrorlake): "enters with an additional +1/+1 counter on it": an entry replacement, not a copiable value.
    ...(token.entersWithCounters === undefined
      ? {}
      : { entryCounters: { [token.entersWithCounters.counter]: token.entersWithCounters.count } }),
    // CR 709.5b: the halves of a copied Room are part of the copiable values.
    ...layoutParts(values),
  };
}
