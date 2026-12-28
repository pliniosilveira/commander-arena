/**
 * "Look at the top six cards of your library. You may reveal an artifact card from among them and put it into your hand. Put the rest on
 * the bottom of your library in a random order." (D-139): the `lookAtTop` effect, run as one instruction in two stages.
 *
 * `take`: the player looks at the top `count` cards (fewer when the library holds fewer) and chooses, among those the filter matches, none
 * up to `max` of them to reveal (CR 701.20) and put into their hand (a `chooseCards` decision of purpose `lookTake`, asked only when some
 * card matches); the chosen cards go to the hand. `rest`: what is left of the cards looked at goes where the effect says: on the bottom of the
 * library in a random order from the game's seeded generator (CR 401.4, 701.24: only the number is told, which card went where is hidden)
 * or into the graveyard. A commander among the cards that go to the library or the hand asks its owner (CR 903.9b) like any card.
 *
 * `revealAll` (D-396, D-398, "Reveal the top five cards of your library. You may put a creature or enchantment card from among them into your hand. Put the rest into your
 * graveyard."): the cards are revealed, not looked at (CR 701.20a: shown to all players; 701.20e: looking shows them to one player only). One `cardsRevealed` event for all
 * of the cards, public, comes out as the effect starts (before the question, or alone when nothing can be taken: the instruction runs twice, the first time with `revealed`
 * unset); the cards taken are not shown again and `topCardsLooked` is not emitted. The cards stay in the library while they are revealed (CR 701.20b).
 */
import type { ObjectId } from '../ids';
import { shuffle } from '../rng';
import type { ChooseCardsDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat, loseLifeBy } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { auraCanEnter, withAuraEntries } from './aura-entry';
import { derive } from './derive';
import { moveInstructions } from './effect-support';
import { kindPrompt, runSplit } from './look-take-split';
import { manaValueOfCost } from './mana-value';
import { matchesFilter, subjectSubtypesOf } from './select';
import { done, type StepOutcome } from './step-outcome';
import { isCommanderCard, moveObject } from './zones';

type LookTake = Extract<Instruction, { kind: 'lookTake' }>;

/** The cards looked at: the top `count` of the library of `seat` (all of it when it is shorter). */
function topCards(state: GameState, seat: LookTake['seat'], count: number): readonly ObjectId[] {
  return getSeat(state, seat).library.slice(0, Math.max(count, 0));
}

/** The `cardsRevealed` event of the cards shown to everyone (CR 701.20a), top first: a card with no definition (never one of a library) is left out. */
function revealedEvent(
  state: GameState,
  seat: LookTake['seat'],
  ids: readonly ObjectId[],
): GameEvent {
  const cards = ids.flatMap((id) => {
    const obj = state.objects[id];
    return obj?.card == null ? [] : [{ card: obj.card, name: derive(state, obj).name }];
  });
  return {
    kind: 'cardsRevealed',
    seat,
    cards: cards.map((c) => c.card),
    names: cards.map((c) => c.name),
    from: 'library',
  };
}

/** "You may reveal a card that matches and put it into your hand", or, when the cards are revealed already (D-396), "You may put a card that matches into your hand". */
function mayTakeWords(
  ins: LookTake,
  to: 'hand' | 'battlefield' | 'exileFaceDown' | 'exile' | 'top' | 'manifest' | 'reveal',
): string {
  const cards = ins.max === 1 ? 'a card that matches' : `up to ${ins.max} cards that match`;
  // Fisher's Talent (CR 701.20a): "You may reveal it if it's a land card": the card is only shown; it stays where it is.
  if (to === 'reveal') return `You may reveal ${cards}`;
  // `min`: a card that must be taken (Cavalier of Thorns: "Put a land card from among them onto the battlefield"), not a "you may".
  const must = (ins.min ?? 0) > 0;
  const them = ins.max === 1 ? 'it' : 'them';
  // Durnan (CR 701.13): "You may exile a creature card from among them".
  if (to === 'exile')
    return must ? `Exile ${cards} from among them` : `You may exile ${cards} from among them`;
  const where =
    to === 'hand'
      ? 'into your hand'
      : ins.tapped === true
        ? 'onto the battlefield tapped'
        : 'onto the battlefield';
  if (must) return `Put ${cards} from among them ${where}`;
  return ins.revealAll === true || ins.hidden === true
    ? `You may put ${cards} from among them ${where}`
    : `You may reveal ${cards} and put ${them} ${where}`;
}

export function runLookTake(state: GameState, res: ResolutionContext, ins: LookTake): StepOutcome {
  if (ins.stage === 'rest') return putRest(state, ins);
  if (ins.stage === 'mayGraveyard') return offerGraveyard(state, res, ins);
  const { seat } = ins;
  // Gonti: the library looked at may be another player's; `seat` is the one who looks and chooses.
  // Bounty of Skemfar: the second take (`alsoHand`) looks at the same cards again, those the first take left in the library (it moved its own out already).
  const looked =
    ins.lookedIds === undefined
      ? topCards(state, ins.libraryOf ?? seat, ins.count)
      : ins.lookedIds.filter((id) => state.objects[id]?.zone === 'library');
  if (looked.length === 0) return done(state);
  // CR 701.20a (D-396): the cards are shown when the effect starts, before anyone chooses. The event comes out as an instruction of its own, because a
  // question (`needs`) carries no events; the same instruction then runs again, marked `revealed`, and asks.
  if (ins.revealAll === true && ins.revealed !== true) {
    return done(state, [revealedEvent(state, seat, looked)], [{ ...ins, revealed: true }]);
  }
  // Selective Adaptation (CR 608.2d): every kind has its card; one of them enters the battlefield, the others go into the hand (rules/look-take-split.ts).
  if (ins.splitFrom !== undefined) return runSplit(state, res, ins, looked);
  // Harper Recruiter (CR 608.2d): one card for each kind, asked in turn; the cards chosen so far are not offered again. An answer moves on to the next kind.
  const kindFilter = ins.kinds === undefined ? undefined : ins.kinds[ins.kindAt ?? 0];
  const picked = ins.picked ?? [];
  if (ins.kinds !== undefined && ins.chosen !== null) {
    const all = [...picked, ...ins.chosen];
    const at = (ins.kindAt ?? 0) + 1;
    if (at < ins.kinds.length) {
      return done(state, [], [{ ...ins, kindAt: at, picked: all, chosen: null }]);
    }
    const { kinds: _kinds, kindAt: _at, picked: _picked, ...plain } = ins;
    void _kinds;
    void _at;
    void _picked;
    // Selective Adaptation: with more than one card chosen, the controller picks the one that enters the battlefield.
    if (ins.otherChosenToHand === true && all.length > 1) {
      return done(state, [], [{ ...plain, splitFrom: all, chosen: null }]);
    }
    return runLookTake(state, res, { ...plain, chosen: all });
  }
  // CR 702.60a, 201.2 (Ripple): the name of the spell the trigger is about, as it is or as it last was; with none, no card matches.
  const sameName = ins.sameNameAsSubject === true ? subjectName(state, res.triggerSubject) : null;
  const legal = looked.filter((id) => {
    const card = state.objects[id];
    return (
      card !== undefined &&
      (ins.sameNameAsSubject !== true ||
        (sameName !== null && derive(state, card).name === sameName)) &&
      !picked.includes(id) &&
      matchesFilter(
        state,
        card,
        { ...(kindFilter ?? ins.filter), zone: 'library' },
        // CR 608.2d, 205.3m (D-566): "Choose a creature type. ... cards of the chosen type": the type chosen as this effect resolves.
        {
          controller: seat,
          source: res.source,
          // Conjurer's Mantle (CR 205.3m, 113.7a, 608.2h): "a card that shares a creature type with that creature": the creature the trigger is about, as it is or as it last was.
          ...(ins.filter.sharesCreatureTypeWith === 'triggerSubject'
            ? subjectSubtypesOf(state, res.triggerSubject)
            : {}),
          ...(res.chosenCreatureType === undefined
            ? {}
            : { sourceChosen: { creatureType: res.chosenCreatureType } }),
        },
      ) &&
      // D-145: "with mana value less than or equal to the number of lands you control".
      (ins.manaValueAtMost === undefined ||
        manaValueOfCost(derive(state, card).manaCost, card) <= ins.manaValueAtMost) &&
      // CR 303.4f, 303.4g: an Aura that could not be attached to anything cannot be chosen to be put onto the battlefield (not when only one of the cards chosen enters, Selective Adaptation).
      (ins.to !== 'battlefield' || ins.otherChosenToHand === true || auraCanEnter(state, id, seat))
    );
  });
  const to = ins.to ?? 'hand';
  // CR 119.4 (Moonlight Bargain): a card kept costs life, and a player may pay only as many times as their life total allows.
  const affordable =
    ins.payLife === undefined
      ? undefined
      : Math.floor(Math.max(0, getSeat(state, seat).life) / ins.payLife);
  // CR 608.2g, 118.9 (Velomachus Lorehold shape): "You may cast an instant or sorcery spell ... from among them without paying its mana cost": the cards that match
  // are offered, those that could be cast now, by a `castFree` of their own (the cast starts there and the resolution goes on), and the rest goes where `rest` says.
  if (to === 'castFree') {
    return done(
      state,
      // CR 701.20a: with `revealAll` (Sunbird's Invocation) the cards were shown to everyone, so nothing is said of a look.
      ins.revealAll === true ? [] : [{ kind: 'topCardsLooked', seat, count: looked.length }],
      [
        ...(legal.length === 0
          ? []
          : [
              {
                kind: 'castFree' as const,
                objects: { kind: 'choose' as const, filter: ins.filter },
                play: false,
                cards: legal,
                ...(ins.castAny === true ? { remaining: 'any' as const } : {}),
                chosen: null,
              },
            ]),
        { ...ins, stage: 'rest' as const, chosen: [], left: looked },
      ],
    );
  }
  // D-324: "Put two of them into your hand" with only two cards that can be taken: the whole answer is forced, so nobody is asked.
  // Gonti (CR 406.3, 608.2d): "look at the top card of that player's library, then exile it face down": the one card is the whole answer, so nobody is asked; the permission to play it
  // lets the controller look at it (`mayPlay.lookAt`).
  // Kayla's Music Box (CR 406.3, 607.2a): "look at the top card of your library, then exile it face down": one card that must be exiled is the whole answer too.
  const forced =
    (ins.hidden === true || ins.unlinked === true || to === 'exileFaceDown') &&
    (ins.min ?? 0) >= legal.length &&
    legal.length > 0;
  // `take.all`: "put all land cards from among them": every card that matches goes, with no question.
  // With no life to pay for any card nothing can be kept, so nobody is asked (the cards looked at go where `rest` says).
  const nothingAffordable = affordable === 0 && legal.length > 0;
  const chosenNow =
    ins.all === true
      ? legal
      : (ins.chosen ?? (forced ? legal : nothingAffordable ? ([] as ObjectId[]) : null));
  // A kind with no card to take asks nothing: the next kind is asked, or the cards chosen are taken.
  if (ins.kinds !== undefined && legal.length === 0) {
    return runLookTake(state, res, { ...ins, chosen: [] });
  }
  // CR 608.2d (Selective Adaptation): a card that must be chosen for a kind, with only one that can be: the whole answer is forced, so nobody is asked.
  if (ins.kinds !== undefined && (ins.min ?? 0) >= 1 && legal.length === 1) {
    return runLookTake(state, res, { ...ins, chosen: legal });
  }
  if (chosenNow === null && legal.length > 0) {
    const decision: Omit<ChooseCardsDecision, 'id'> = {
      kind: 'chooseCards',
      seat,
      source: res.object,
      purpose: 'lookTake',
      zone: 'library',
      legal,
      looked,
      // CR 702.75a (D-145): Hideaway exiles one of the cards looked at; every other take is a "you may".
      min: Math.min(ins.min ?? 0, legal.length),
      max: Math.min(
        ins.kinds === undefined ? ins.max : 1,
        legal.length,
        affordable ?? Number.POSITIVE_INFINITY,
      ),
      ...(ins.payLife === undefined ? {} : { lifePerCard: ins.payLife }),
      // CR 202.3 (D-230): "with total mana value 4 or less": the answer is checked against the mana value of each card.
      ...(ins.totalManaValue === undefined
        ? {}
        : {
            totalManaValue: {
              limit: ins.totalManaValue,
              values: Object.fromEntries(
                legal.map((id) => {
                  const card = state.objects[id];
                  return [
                    id,
                    card === undefined ? 0 : manaValueOfCost(derive(state, card).manaCost, card),
                  ];
                }),
              ),
            },
          }),
      reveal: to !== 'exileFaceDown' && ins.hidden !== true,
      prompt:
        ins.kinds !== undefined && (ins.otherChosenToHand === true || to === 'battlefield')
          ? kindPrompt(ins, looked.length)
          : `${ins.revealAll === true ? 'Reveal' : 'Look at'} the top ${looked.length} card${looked.length === 1 ? '' : 's'} of ${ins.libraryOf === undefined ? 'your' : 'that player’s'} library. ${
              ins.max === 0
                ? 'Nothing may be taken; the cards stay on top'
                : to === 'exileFaceDown'
                  ? ins.max === 1
                    ? 'Exile one of them face down'
                    : `Exile ${ins.max} of them face down`
                  : to === 'manifest'
                    ? 'Manifest one of them'
                    : ins.totalManaValue !== undefined
                      ? `Put any number of cards that match with total mana value ${ins.totalManaValue} or less onto the battlefield`
                      : ins.hidden === true && to === 'top'
                        ? ins.min === undefined
                          ? 'Put up to one of them on top of your library'
                          : 'Put one of them on top of your library'
                        : ins.payLife !== undefined && to === 'hand'
                          ? // CR 119.4 (Moonlight Bargain): the cards kept are paid for, the others go where `rest` says.
                            `Choose the cards to put into your hand, paying ${ins.payLife} life for each`
                          : ins.hidden === true && to === 'hand'
                            ? `Put ${ins.max === 1 ? 'one of them' : `${ins.max} of them`} into your hand`
                            : mayTakeWords(ins, to)
            }; the rest ${
              ins.rest === 'graveyard'
                ? 'go into your graveyard'
                : ins.rest === 'hand'
                  ? 'go into your hand'
                  : ins.rest === 'top'
                    ? 'stay on top of your library'
                    : ins.rest === 'bottomChosen'
                      ? 'go on the bottom of your library in an order you choose'
                      : ins.rest === 'topChosen'
                        ? 'go on top of your library in an order you choose'
                        : 'go on the bottom of your library in a random order'
            }`,
    };
    return { state, events: [], front: [], needs: decision };
  }
  const chosen = chosenNow ?? [];
  // CR 119.4, 119.3 (Moonlight Bargain): each card kept is paid for with life, one loss of life for each card, in the order the cards were chosen.
  let paid = state;
  const payments: GameEvent[] = [];
  if (ins.payLife !== undefined) {
    for (let i = 0; i < chosen.length; i += 1) {
      const before = getSeat(paid, seat).life;
      paid = loseLifeBy(paid, seat, ins.payLife);
      payments.push({ kind: 'lifeChanged', seat, from: before, to: before - ins.payLife });
    }
  }
  // CR 608.2c: "If you don't, put a card from among them into your hand": nothing was taken (declined, or no card matched), so the same cards are looked at again for one
  // card of any kind that goes to the hand unrevealed. The instruction is rewritten as that take, and nothing is announced twice.
  if (ins.elseAnyToHand === true && chosen.length === 0) {
    const { elseAnyToHand: _else, tapped: _tapped, manaValueAtMost: _limit, ...rest } = ins;
    void _else;
    void _tapped;
    void _limit;
    return done(state, [], [{ ...rest, filter: {}, to: 'hand', min: 1, max: 1, chosen: null }]);
  }
  // CR 701.20a (D-396): with `revealAll` the whole top was shown already and nothing is said of the cards looked at.
  const events: GameEvent[] = [
    ...(ins.revealAll === true
      ? []
      : [{ kind: 'topCardsLooked' as const, seat, count: looked.length }]),
    ...payments,
  ];
  // CR 701.20: a card put into the hand or onto the battlefield is revealed; one exiled face down by Hideaway is not (CR 702.75a), and nor
  // is one put into the hand by an effect that does not say reveal (D-324).
  if (
    chosen.length > 0 &&
    to !== 'exileFaceDown' &&
    ins.hidden !== true &&
    ins.revealAll !== true
  ) {
    events.push(revealedEvent(state, seat, chosen));
  }
  const left = looked.filter((id) => !chosen.includes(id));
  // Fisher's Talent (CR 701.20a, 701.20b, 608.2c): a card that is only revealed stays where it is (the `cardsRevealed` event above shows it); revealing it is what "if you revealed it
  // this way" reads (`performed`), as a card taken into the hand is.
  if (to === 'reveal') {
    return {
      ...done(state, events, [{ ...ins, stage: 'rest', chosen, left }]),
      performed: chosen.length,
    };
  }
  const taken =
    to === 'top'
      ? // CR 401.2: the card stays where it is, in the library; the rest leaves the top, so it is the top card (stage `rest`).
        []
      : to === 'hand'
        ? moveInstructions(chosen, 'hand')
        : to === 'battlefield'
          ? // CR 303.4f (D-230): an Aura among the cards chooses what it enchants as it enters (`rules/aura-entry.ts`).
            withAuraEntries(
              state,
              limitCounters(
                state,
                ins.countersIfManaValueAtMost,
                moveInstructions(
                  chosen,
                  'battlefield',
                  'top',
                  ins.tapped === true,
                  'you',
                  ins.withCounters,
                ),
              ),
            )
          : to === 'manifest'
            ? // CR 701.62a, 701.40a: the card is put onto the battlefield face down as a manifested 2/2 creature under the control of the player who manifests dread.
              moveInstructions(chosen, 'battlefield', 'top', false, 'you').map((i) =>
                i.kind === 'move' ? { ...i, entersFaceDown: 'manifest' as const } : i,
              )
            : to === 'exile'
              ? // CR 406.3 (Durnan): exiled face up; no permanent remembers it, `moved` names it afterwards.
                moveInstructions(chosen, 'exile')
              : // CR 702.75a: exiled face down, remembered by the permanent whose ability it is and visible to its controller.
                moveInstructions(chosen, 'exile').map((i) =>
                  i.kind === 'move'
                    ? ins.unlinked === true
                      ? { ...i, faceDown: true as const }
                      : { ...i, linkTo: res.source, faceDown: true as const, lookedBy: ins.seat }
                    : i,
                );
  // Dihada (CR 608.2c): "for each card put into your graveyard this way" counts only the rest, so the cards taken are not what `moved` names.
  return done(paid, events, [
    ...(ins.movedIsRest === true
      ? taken.map((i) => (i.kind === 'move' ? { ...i, notMoved: true as const } : i))
      : taken),
    ins.alsoHand === undefined
      ? { ...ins, stage: 'rest', chosen, left }
      : // CR 608.2d (Bounty of Skemfar): "... and up to one Elf card from among them into your hand": the cards just taken have moved, then the same cards are looked at for one more
        // card of the other kind, which goes into the hand; what is left of them after both goes where `rest` says.
        secondTake(ins, looked),
  ]);
}

/**
 * "If that card has mana value 3 or less, it enters with ... counters" (CR 202.3, 614.1c): the counters are dropped from the move of a card with a greater mana value, read as it is in the
 * library (where an {X} counts as 0, CR 202.3e).
 */
function limitCounters(
  state: GameState,
  atMost: number | undefined,
  moves: readonly Instruction[],
): Instruction[] {
  return moves.map((i) => {
    if (atMost === undefined || i.kind !== 'move') return i;
    const card = state.objects[i.object];
    if (card !== undefined && manaValueOfCost(derive(state, card).manaCost, card) <= atMost)
      return i;
    const { withCounters: _counters, ...plain } = i;
    void _counters;
    return plain;
  });
}

/** The second take of `alsoHand`: one more card, the filter of `alsoHand`, into the hand, out of the cards left in the library. */
function secondTake(ins: LookTake, looked: readonly ObjectId[]): LookTake {
  const {
    alsoHand,
    tapped: _tapped,
    withCounters: _counters,
    countersIfManaValueAtMost: _countersIf,
    ...second
  } = ins;
  void _countersIf;
  void _tapped;
  void _counters;
  return {
    ...second,
    to: 'hand',
    ...(alsoHand === undefined ? {} : { filter: alsoHand }),
    lookedIds: looked,
    chosen: null,
  };
}

/** The cards looked at and not taken go to the bottom of the library in a random order, or to the graveyard. */
function putRest(state: GameState, ins: LookTake): StepOutcome {
  const left = (ins.left ?? []).filter((id) => state.objects[id]?.zone === 'library');
  if (left.length === 0) return done(state);
  // CR 608.2d (Gathering Stone): the card not taken may go to the graveyard; the question is asked of the player who looked.
  if (ins.rest === 'mayGraveyard') {
    return done(state, [], [{ ...ins, stage: 'mayGraveyard', chosen: null, left }]);
  }
  // D-151: "look at the top card": what was not taken stays where it is.
  if (ins.rest === 'top') return done(state);
  if (ins.rest === 'graveyard') {
    // CR 701.62a: manifest dread puts the cards not manifested into the graveyard; "that creature" after it is the manifested one, so these are not what `moved` names.
    return done(
      state,
      [],
      moveInstructions(left, 'graveyard').map((i) =>
        ins.to === 'manifest' && i.kind === 'move' ? { ...i, notMoved: true as const } : i,
      ),
    );
  }
  // Genesis Ultimatum (CR 401.2, 701.20): "and the rest into your hand": the cards looked at and not taken go into the hand of the player who looked, unrevealed.
  if (ins.rest === 'hand') return done(state, [], moveInstructions(left, 'hand'));
  // CR 401.4: cards put on top at the same time are arranged by their owner.
  if (ins.rest === 'topChosen') {
    return done(
      state,
      [],
      [
        {
          kind: 'arrange',
          purpose: 'reorder',
          seat: ins.seat,
          count: left.length,
          arranged: null,
        },
      ],
    );
  }
  // CR 401.4 (D-324): the owner of the cards chooses the order they go on the bottom in (rules/arrange.ts).
  if (ins.rest === 'bottomChosen') {
    return done(
      state,
      [],
      [
        {
          kind: 'arrange',
          purpose: 'bottom',
          seat: ins.seat,
          count: left.length,
          cards: left,
          arranged: null,
        },
      ],
    );
  }
  return bottomInRandomOrder(state, ins.libraryOf ?? ins.seat, left);
}

/** "If you don't put the card into your hand, you may put it into your graveyard" (CR 608.2d): none or the one card, into the graveyard or left on top. */
function offerGraveyard(state: GameState, res: ResolutionContext, ins: LookTake): StepOutcome {
  const left = (ins.left ?? []).filter((id) => state.objects[id]?.zone === 'library');
  if (left.length === 0) return done(state);
  if (ins.chosen !== null) return done(state, [], moveInstructions(ins.chosen, 'graveyard'));
  const decision: Omit<ChooseCardsDecision, 'id'> = {
    kind: 'chooseCards',
    seat: ins.seat,
    source: res.object,
    purpose: 'lookTake',
    zone: 'library',
    legal: left,
    looked: left,
    min: 0,
    max: left.length,
    reveal: false,
    toGraveyard: true,
    prompt: 'You may put the card into your graveyard; otherwise it stays on top of your library',
  };
  return { state, events: [], front: [], needs: decision };
}

/**
 * Puts the cards on the bottom of their owner's library in a random order from the game's seeded generator (CR 401.4, 701.24 style:
 * nobody chooses, nobody sees; a `cardsBottomed` event tells how many). A commander card is the exception (CR 903.9b: its owner may put
 * it into the command zone instead of the library), so it moves as an ordinary move after the others.
 */
export function bottomInRandomOrder(
  state: GameState,
  seat: LookTake['seat'],
  left: readonly ObjectId[],
): StepOutcome {
  const commanders = left.filter((id) => {
    const card = state.objects[id];
    return card !== undefined && isCommanderCard(state, card);
  });
  const plain = left.filter((id) => !commanders.includes(id));
  const [shuffled, rng] = shuffle(plain, state.rng);
  let next: GameState = { ...state, rng };
  for (const id of shuffled) {
    const moved = moveObject(next, { object: id, to: 'library', position: 'bottom' });
    // Moving to a library asks nothing of a card that is not a commander.
    if (moved.kind === 'done') next = moved.state;
  }
  const events: GameEvent[] =
    shuffled.length > 0 ? [{ kind: 'cardsBottomed', seat, count: shuffled.length }] : [];
  return done(next, events, moveInstructions(commanders, 'library', 'bottom'));
}

/** The name of the spell `id` (the triggering spell), as it is or as it last was (CR 113.7a); null when there is none. */
function subjectName(state: GameState, id: ObjectId | null | undefined): string | null {
  if (id === undefined || id === null) return null;
  const live = state.objects[id];
  const name = live !== undefined ? derive(state, live).name : state.lki[id]?.characteristics.name;
  return name === undefined || name === '' ? null : name;
}
