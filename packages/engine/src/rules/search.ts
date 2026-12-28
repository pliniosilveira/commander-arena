/**
 * Library search (CR 701.23) and discard (CR 701.9) as instructions of a resolving effect.
 *
 * - CR 701.23a, 701.23b: the searcher looks at every card in their library and may find fewer
 *   cards than the maximum when the description has a stated quality, so the choice has `min` 0.
 *   `legal` lists the matching cards sorted by name (then by id): the order of the library is
 *   something nobody may know (CR 401.2), and the list must not give it away.
 * - CR 701.23e: the found cards are revealed only if the effect says so.
 * - CR 701.24b: the found cards are put into their destinations first, so the shuffle that follows
 *   does not include them.
 * - CR 701.9a, 701.9b: a discard moves cards from the hand to the graveyard; by default the
 *   discarding player chooses which.
 */
import type { ObjectFilter } from '../ast/types';
import type { Color } from '../characteristics';
import { LAND_TYPES } from '../characteristics';
import type { ObjectId, SeatId } from '../ids';
import { shuffle } from '../rng';
import type { ChooseCardsDecision } from '../state/decisions';
import type { GameEvent } from '../state/events';
import { getSeat, patchObject } from '../state/ops';
import type { GameState, Instruction, ResolutionContext } from '../state/types';
import { withAuraEntries } from './aura-entry';
import { evaluateCondition } from './conditions';
import { controllerOf } from './control';
import { counterCountOn } from './counter-bonus';
import { counterBlocked } from './counter-prevention';
import { derive } from './derive';
import { discardPrompt } from './discard-cost';
import {
  commanderToAsk,
  discardGatedByIfDone,
  discardToTopDecision,
  mayDiscardToTop,
} from './discard-redirect';
import { searchTopLimit } from './global-statics';
import { landCardsToGraveyard } from './graveyard-lands';
import { discardOne } from './madness';
import { manaValueOfCost } from './mana-value';
import { asControlled, librarySearchRules } from './player-control';
import { cantSearchLibraries } from './search-lock';
import { describeSearch } from './search-prompt';
import { manaValueLimitOf, matchesFilter } from './select';
import { sourceInfo } from './source-info';
import { done, type StepOutcome } from './step-outcome';

type SearchInstruction = Extract<Instruction, { kind: 'search' }>;
type DiscardInstruction = Extract<Instruction, { kind: 'discard' }>;
type SearchZone = 'graveyard' | 'hand' | 'library';

/**
 * Whether the search went through the library (`librarySearched`, `thisWay` `searched`). A search of the library alone always does; one of several zones ("your graveyard,
 * hand, and/or library", CR 701.23a) does unless the cards found came from the graveyard or the hand: "and/or" lets the player search only those zones. A search that finds nothing
 * searched all of them.
 */
function searchedLibrary(
  state: GameState,
  search: SearchInstruction['search'],
  found: readonly ObjectId[],
): boolean {
  const zones = search.zones;
  if (zones === undefined) return true;
  if (!zones.includes('library')) return false;
  if (found.length === 0) return true;
  return found.some((id) => state.objects[id]?.zone === 'library');
}

/** The numeric part of an object id ("o12" is 12), so the order is the order of creation. */
function idNumber(id: ObjectId): number {
  return Number(id.slice(1));
}

/**
 * The cards in `seat`'s library that match `filter`, in a fixed order that does not reveal the
 * library's order: by name, then by id.
 */
export function searchCandidates(
  state: GameState,
  seat: SeatId,
  source: ObjectId | null,
  filter: ObjectFilter,
  zones: readonly SearchZone[] = ['library'],
  /** The spell or ability on the stack that is searching: it holds the X of an ability, which the permanent that has the ability does not (CR 602.2b, 107.3f). */
  stackObject?: ObjectId,
): ObjectId[] {
  const found: { id: ObjectId; name: string }[] = [];
  const limit =
    filter.manaValueAtMost === undefined
      ? undefined
      : manaValueLimitOf(state, filter.manaValueAtMost, {
          controller: seat,
          source,
          ...(stackObject === undefined ? {} : { stackObject }),
        });
  // CR 701.23, 614.1a (Aven Mindcensor): an opponent of the controller of such a permanent searches only the top cards of the library.
  const topOnly = searchTopLimit(state, seat);
  // CR 701.23a: the cards of every zone searched ("your graveyard, hand, and/or library") that match, in one list.
  for (const zone of zones) {
    const scoped: ObjectFilter = { ...filter, zone };
    const cards = getSeat(state, seat)[zone];
    for (const id of zone === 'library' && topOnly !== null ? cards.slice(0, topOnly) : cards) {
      const obj = state.objects[id];
      if (
        obj !== undefined &&
        matchesFilter(state, obj, scoped, {
          controller: seat,
          source,
          ...(stackObject === undefined ? {} : { stackObject }),
          // CR 202.3, 702.53a (Transmute): "with the same mana value as this card" is worked out as the search begins.
          ...(limit === undefined ? {} : { manaValueLimit: limit }),
        })
      ) {
        found.push({ id, name: derive(state, obj).name });
      }
    }
  }
  found.sort((a, b) =>
    a.name === b.name ? idNumber(a.id) - idNumber(b.id) : a.name < b.name ? -1 : 1,
  );
  return found.map((f) => f.id);
}

/** The land types (CR 205.3i) a card in a library has. */
function landTypesOf(state: GameState, id: ObjectId): string[] {
  const obj = state.objects[id];
  return obj === undefined ? [] : derive(state, obj).subtypes.filter((s) => LAND_TYPES.includes(s));
}

function moveInstruction(
  object: ObjectId,
  to: 'battlefield' | 'hand' | 'graveyard' | 'library' | 'exile',
  tapped: boolean,
  position: number | 'top' = 'top',
  linkTo: ObjectId | null = null,
  /** Exiled face down, for this player alone to look at (CR 406.3). */
  faceDownFor?: SeatId,
): Instruction {
  return {
    kind: 'move',
    object,
    to,
    position,
    tapped,
    commanderChoice: null,
    ...(linkTo === null ? {} : { linkTo }),
    ...(faceDownFor === undefined ? {} : { faceDown: true as const, lookBy: faceDownFor }),
  };
}

/**
 * The cards found, assigned to the destinations in the order the player chose them (the first
 * `count` to the first destination, and so on; `'rest'` takes what is left). The cards for the top
 * of the library (D-405) are separate: they stay in the library, out of the shuffle, and are put
 * on top once it is done (CR 701.24b), the first one found ending on top.
 */
function placeFound(
  search: SearchInstruction['search'],
  found: readonly ObjectId[],
  controlSeat?: SeatId,
  /** The permanent whose ability searches, which remembers a card exiled to a `linked` destination (CR 607.2a). */
  source: ObjectId | null = null,
  /** Who searched, the one who may look at a card exiled face down (CR 406.3). */
  searcher?: SeatId,
): {
  now: Instruction[];
  onTop: ObjectId[];
  positions: Map<ObjectId, number>;
  cast: ObjectId[];
} {
  const now: Instruction[] = [];
  const onTop: ObjectId[] = [];
  const cast: ObjectId[] = [];
  const positions = new Map<ObjectId, number>();
  let next = 0;
  for (const d of search.destinations) {
    const n = d.count === 'rest' ? found.length - next : d.count;
    for (const id of found.slice(next, next + n)) {
      // CR 608.2g, 118.9 (Sunforger): the card found stays in the library until it is cast, after the rest of the search has been done (`castFound`).
      if (d.zone === 'cast') cast.push(id);
      else if (d.zone === 'library') {
        onTop.push(id);
        if (d.position !== undefined) positions.set(id, d.position);
      } else {
        const linked = d.linked === true ? source : null;
        const move = moveInstruction(
          id,
          d.zone,
          d.tapped === true,
          'top',
          linked,
          d.unrevealed === true ? searcher : undefined,
        );
        // CR 110.2a (`search.controlledBy`): a card put onto the battlefield enters under the control of the player the effect names.
        const placed =
          controlSeat !== undefined && move.kind === 'move' && d.zone === 'battlefield'
            ? { ...move, controller: 'you' as const, controlSeat }
            : move;
        // CR 122.6, 614.1c (Neoform): the card enters with the counters the destination names.
        now.push(
          d.withCounters !== undefined && placed.kind === 'move'
            ? { ...placed, withCounters: d.withCounters }
            : placed,
        );
      }
    }
    next += n;
  }
  return { now, onTop, positions, cast };
}

/**
 * "... and cast that card without paying its mana cost" (CR 608.2g, 118.9, 701.23; Sunforger): the cards found are cast as the search resolves, by a `castFree` over them that must
 * cast one when it can (min 1: the card is not kept). The steps of CR 601.2a-i are the ordinary ones, with no alternative cost, the mandatory additional costs paid and X 0
 * (`rules/cast-free.ts`, `rules/cast-free-answer.ts`); a card that cannot be cast is not offered and stays in the library, which the shuffle after it then includes.
 */
function castFound(cards: readonly ObjectId[]): Instruction[] {
  if (cards.length === 0) return [];
  return [
    {
      kind: 'castFree',
      objects: { kind: 'choose', filter: {} },
      play: false,
      cards,
      mandatory: true,
      chosen: null,
    },
  ];
}

/** The moves that put the cards an earlier effect of this resolution exiled onto the battlefield, under the controller of the effect (those still in exile, CR 400.7; a token is gone). */
function broughtMoves(state: GameState, res: ResolutionContext): Instruction[] {
  return (res.lastMoved ?? [])
    .filter((id) => {
      const obj = state.objects[id];
      return obj?.zone === 'exile' && obj.token === null;
    })
    .map((id) => ({
      kind: 'move' as const,
      object: id,
      to: 'battlefield' as const,
      position: 'top' as const,
      tapped: false,
      commanderChoice: null,
      controller: 'you' as const,
      controlSeat: res.controller,
    }));
}

/** CR 603.6a (D-272): moves to the battlefield of more than one card are one event; an Aura chooses what it enchants (CR 303.4f). */
function entering(state: GameState, moves: readonly Instruction[]): Instruction[] {
  const together =
    moves.length > 1
      ? moves.map((m) =>
          m.kind === 'move' && m.to === 'battlefield' ? { ...m, together: true as const } : m,
        )
      : [...moves];
  return withAuraEntries(state, together);
}

/**
 * CR 701.23: ask for the cards found, or (with the answer) reveal, move and shuffle. The searching
 * player is `instruction.seat`, who is not always the controller of the spell or ability (CR
 * 701.23a: "Its controller may search their library"): every question goes to them. A "may" search
 * first asks whether to search at all (CR 608.2d); the answer is recorded in `accepted`.
 */
export function runSearch(
  state: GameState,
  res: ResolutionContext,
  instruction: SearchInstruction,
): StepOutcome {
  const { search } = instruction;
  // The library is `instruction.seat`'s; with `byController` the controller of the effect makes every choice (CR 701.23a, Jace, Architect of Thought).
  const libraryOf = instruction.seat;
  // CR 608.2c (Scholarship Sponsor): the most this player may find, when each player has a number of their own.
  const maxFound = instruction.maxBySeat?.[libraryOf] ?? search.max;
  const seat = search.byController === true ? res.controller : instruction.seat;
  // CR 603.6a, 110.2a (`withMoved`): the cards the effect before this one exiled enter together with the card found, also when nothing is found.
  const brought: Instruction[] = search.withMoved === true ? broughtMoves(state, res) : [];
  const shuffle: Instruction[] = search.shuffle ? [{ kind: 'shuffle', seat: libraryOf }] : [];
  // CR 701.23, 101.2 (`cantSearchLibraries`, Leonin Arbiter): a player who can't search looks in the other zones of the search, if any; with none, finds nothing.
  const zones = search.zones ?? ['library'];
  const cause = { controller: res.controller, libraryOf };
  const locked = zones.includes('library') && cantSearchLibraries(state, seat, cause);
  if (locked && zones.length > 1) {
    const open = zones.filter((z) => z !== 'library');
    return runSearch(state, res, { ...instruction, search: { ...search, zones: open } });
  }
  // CR 701.23i, 101.4 (`together`): what this player decided is held until the last player has; then the cards of every player who searched move and their libraries are shuffled, in
  // the order the players decided.
  const group = instruction.together;
  const hold = (accepted: boolean, cards: readonly ObjectId[], unsearched = false): StepOutcome => {
    if (group === undefined) throw new Error('A search with no group cannot be held');
    const held = [
      ...group.held,
      {
        seat: libraryOf,
        accepted,
        chosen: cards,
        ...(unsearched ? { unsearched: true as const } : {}),
      },
    ];
    const next = group.later[0];
    if (next !== undefined) {
      return done(
        state,
        [],
        [
          {
            ...instruction,
            seat: next,
            accepted: search.optional === true ? null : true,
            chosen: null,
            together: { later: group.later.slice(1), held },
          },
        ],
      );
    }
    const { together: _held, ...single } = instruction;
    return done(
      state,
      [],
      held
        .filter((h) => h.accepted)
        .map((h) => ({
          ...single,
          seat: h.seat,
          accepted: true,
          chosen: h.chosen,
          ...(h.unsearched === true ? { unsearched: true as const } : {}),
        })),
    );
  };
  // A "may" search this player declined (only a player of a group stays at the head with `accepted` false).
  if (group !== undefined && instruction.accepted === false) return hold(false, []);
  // A player who can't search can't choose to ("may search ... then shuffle": nothing happens); one who must still shuffles.
  if (locked && instruction.chosen === null) {
    const optional = instruction.accepted === null;
    if (group !== undefined) return hold(!optional, [], true);
    return {
      ...done(state, [], optional ? [] : [...entering(state, brought), ...shuffle]),
      thisWay: {},
    };
  }
  if (instruction.accepted === null) {
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'confirmOptional',
        seat,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'search',
      },
    };
  }
  // Gifts Ungiven (CR 608.2d): the opponent picks among the cards found and revealed.
  if (instruction.pickFrom !== undefined && instruction.chosen === null) {
    const info = instruction.pickSeat;
    const count = search.destinations[0]?.count;
    if (info === undefined || typeof count !== 'number') throw new Error('Nobody to pick');
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'chooseCards',
        seat: info,
        source: res.object,
        purpose: 'search',
        zone: 'library',
        legal: instruction.pickFrom,
        min: count,
        max: count,
        reveal: true,
        // Intuition: the card picked goes to the searcher's hand; Gifts Ungiven: to their graveyard.
        prompt: `Choose ${count} of the revealed cards to put into their owner's ${search.destinations[0]?.zone === 'hand' ? 'hand' : 'graveyard'}`,
        searchPick: true,
        ...(search.destinations[0]?.zone === 'hand' ? { searchPickToHand: true as const } : {}),
      },
    };
  }
  if (instruction.chosen === null) {
    const legal = searchCandidates(
      state,
      libraryOf,
      res.source,
      search.filter,
      search.zones,
      res.object,
    );
    // CR 701.23c: with nothing to find the player still searched (and shuffles if told to).
    if (legal.length === 0 || maxFound <= 0) {
      // CR 701.23c: in a group the player who searched and found nothing is held as one who found no card, and shuffles with the others.
      if (group !== undefined) return hold(true, []);
      // Lorehold group 1: the player searched, which "if you search your library this way" reads.
      const library = search.zones === undefined || search.zones.includes('library');
      return {
        ...done(
          state,
          library
            ? [
                {
                  kind: 'librarySearched',
                  seat,
                  found: 0,
                  ...(seat === libraryOf ? {} : { of: libraryOf }),
                },
              ]
            : [],
          [...entering(state, brought), ...shuffle],
        ),
        // Tempt with Discovery: "each player who searched a library this way" names the player who searched (CR 701.23c: finding nothing is still a search).
        thisWay: library ? { searched: 1, searchedBy: [seat] } : {},
      };
    }
    const total = search.totalManaValue;
    // CR 723.2, 723.5, 701.23, 609.4b (Opposition Agent): who makes the choice for this search, and whether the cards found are exiled.
    const { by, exilers } = librarySearchRules(state, seat, libraryOf, search.zones);
    const exiled = exilers.length > 0;
    const decision: Omit<ChooseCardsDecision, 'id'> = {
      kind: 'chooseCards',
      seat,
      source: res.object,
      purpose: 'search',
      zone: 'library',
      legal,
      // CR 701.23b: with a stated quality the player may find fewer, so `min` is 0. CR 701.23d: a
      // search "simply for a quantity of cards" ("a card", "three cards") must find that many, or
      // as many as the library holds.
      min:
        hasStatedQuality(search.filter) ||
        search.differentNames === true ||
        total !== undefined ||
        search.anyNumber === true
          ? 0
          : Math.min(maxFound, legal.length),
      // CR 202.3: "any number of ... with total mana value N or less": as many as the library holds; the answer is checked against the total.
      // CR 701.23: "any number of creature cards": as many as the library holds, none included.
      max:
        total === undefined && search.anyNumber !== true
          ? Math.min(maxFound, legal.length)
          : legal.length,
      reveal: search.reveal,
      prompt: describeSearch(search, exiled),
      // CR 202.3e: a card in a library has no X announced, so an {X} in its cost counts as 0 (`manaValueOfCost`).
      ...(total === undefined
        ? {}
        : {
            totalManaValue: {
              limit: total,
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
      // CR 608.2g (Sunforger): the card found is cast, so the question says so (an agent chooses the card worth casting).
      ...(!exiled && search.destinations.some((d) => d.zone === 'cast')
        ? { castFound: true as const }
        : {}),
      ...(exiled ? { foundExiled: exilers } : {}),
      // CR 201.2b (Gifts Ungiven): no two of the cards found share a name.
      ...(search.differentNames === true
        ? {
            distinctNames: Object.fromEntries(
              legal.map((id) => {
                const card = state.objects[id];
                return [id, card === undefined ? id : derive(state, card).name];
              }),
            ),
          }
        : {}),
      // D-262: the answer is checked against the land types of the cards offered (`validCardsChoice`).
      ...(search.sharedLandType === true
        ? { shareLandType: Object.fromEntries(legal.map((id) => [id, landTypesOf(state, id)])) }
        : {}),
    };
    return {
      state,
      events: [],
      front: [],
      needs: by === null ? decision : asControlled(decision, by),
    };
  }
  if (group !== undefined) return hold(true, instruction.chosen);
  // After the pick, the cards picked come first, so the first destination takes them.
  const picked = instruction.chosen;
  const found =
    instruction.pickFrom === undefined
      ? picked
      : [...picked, ...instruction.pickFrom.filter((id) => !picked.includes(id))];
  // CR 701.23a: "found" counts the cards of the library alone for the event of a library search.
  const searched = instruction.unsearched !== true && searchedLibrary(state, search, found);
  // `put` is set once the search and the reveal have been done and the question of `mayPut` came after them: nothing is announced twice.
  const announced = instruction.put !== undefined || instruction.pickFrom !== undefined;
  const events: GameEvent[] =
    searched && !announced
      ? [
          {
            kind: 'librarySearched',
            seat,
            ...(seat === libraryOf ? {} : { of: libraryOf }),
            found:
              search.zones === undefined
                ? found.length
                : found.filter((id) => state.objects[id]?.zone === 'library').length,
          },
        ]
      : [];
  // CR 701.23, 609.4b (Opposition Agent): "they exile each card they find": every card found goes to exile, whatever the search says, and is no card "that moved" (CR 400.7, 608.2c: the
  // effect finds nothing to put onto the battlefield or reveal). The library is shuffled after, as the search says; no card is left out of it (a card for the top stays found, exiled).
  const { exilers } = librarySearchRules(state, seat, libraryOf, search.zones);
  if (exilers.length > 0 && found.length > 0) {
    const exile: Instruction[] = found.map((id) => ({
      kind: 'move',
      object: id,
      to: 'exile',
      position: 'top',
      tapped: false,
      commanderChoice: null,
      notMoved: true,
      grantPlay: { seats: exilers },
    }));
    return {
      ...done(state, events, [...exile, ...entering(state, brought), ...shuffle]),
      thisWay: searched ? { searched: 1, searchedBy: [seat] } : {},
    };
  }
  if (search.reveal && found.length > 0 && !announced) {
    const cards = found.flatMap((id) => {
      const obj = state.objects[id];
      return obj?.card == null ? [] : [{ card: obj.card, name: derive(state, obj).name }];
    });
    events.push({
      kind: 'cardsRevealed',
      seat,
      cards: cards.map((c) => c.card),
      names: cards.map((c) => c.name),
      // CR 701.23a, 701.20a: the zone the cards were found in (a search of several zones may find one in the graveyard or the hand).
      from: found.every((id) => state.objects[id]?.zone === 'graveyard')
        ? 'graveyard'
        : found.every((id) => state.objects[id]?.zone === 'hand')
          ? 'hand'
          : 'library',
    });
  }
  // CR 608.2d (Gifts Ungiven): with more cards found than the first destination takes, the opponent picks which.
  const first = search.destinations[0]?.count;
  if (
    instruction.pickSeat !== undefined &&
    instruction.pickFrom === undefined &&
    typeof first === 'number' &&
    found.length > first
  ) {
    return done(state, events, [{ ...instruction, chosen: null, pickFrom: found }]);
  }
  // CR 608.2c, 608.2d (`mayPut`): "If an opponent controls more lands than you, you may put that card onto the battlefield tapped. If you don't, put it into your hand." The condition is
  // read after the search and the reveal, which are done first; when it holds the searching player is asked, and a "no" leaves the card to the hand of `destinations`.
  const mayPut = search.mayPut;
  // CR 608.2d, 701.23 (`handOrGraveyard`): "put it into your hand or graveyard": the player is always asked, and accepting is the graveyard.
  const handOrGraveyard = search.handOrGraveyard === true;
  if (mayPut !== undefined && found.length > 0 && instruction.put === undefined) {
    const ctx = { controller: res.controller, source: res.source };
    // CR 608.2c (Archdruid's Charm): "if it's a land card": a quality of the card found, as it is revealed.
    const first = found[0];
    const card = first === undefined ? undefined : state.objects[first];
    const asks =
      (mayPut.condition === undefined || evaluateCondition(state, mayPut.condition, ctx)) &&
      (mayPut.foundIs === undefined ||
        (card !== undefined &&
          matchesFilter(state, card, { ...mayPut.foundIs, zone: card.zone }, ctx)));
    // CR 608.2c: a mandatory put ("put it onto the battlefield tapped. Otherwise, put it into your hand") asks nobody: the card goes where the condition says.
    if (asks)
      return done(state, events, [
        { ...instruction, put: mayPut.mandatory === true ? true : null },
      ]);
  }
  if (handOrGraveyard && found.length > 0 && instruction.put === undefined) {
    return done(state, events, [{ ...instruction, put: null }]);
  }
  if ((mayPut !== undefined || handOrGraveyard) && found.length > 0 && instruction.put === null) {
    const info = sourceInfo(state, res.source);
    return {
      state,
      events: [],
      front: [],
      needs: {
        kind: 'confirmOptional',
        seat,
        source: res.object,
        sourceName: info?.name ?? '',
        sourceOracleText: info?.oracleText ?? '',
        purpose: 'searchPut',
        ...(handOrGraveyard ? { putZone: 'graveyard' as const } : {}),
        ...(found[0] === undefined ? {} : { subject: found[0] }),
      },
    };
  }
  // CR 701.24b (D-405): "then shuffle and put that card on top": the shuffle leaves the found cards out, then they go on top (the last one first,
  // so the first found ends on top).
  const placed = placeFound(
    instruction.put === true && mayPut !== undefined
      ? {
          ...search,
          destinations: [
            { zone: 'battlefield', ...(mayPut.tapped === true ? { tapped: true } : {}), count: 1 },
          ],
        }
      : instruction.put === true && handOrGraveyard
        ? { ...search, destinations: [{ zone: 'graveyard', count: 1 }] }
        : search,
    found,
    // CR 110.2a (Inevitable Betrayal, `byController`): a card the controller of the effect found in another player's library enters under that controller's control.
    instruction.controlSeat ?? (search.byController === true ? res.controller : undefined),
    res.source,
    seat,
  );
  const shuffled: Instruction[] = search.shuffle
    ? [
        {
          kind: 'shuffle',
          seat: libraryOf,
          ...(placed.onTop.length > 0 ? { keep: placed.onTop } : {}),
        },
      ]
    : [];
  const top = [...placed.onTop]
    .reverse()
    .map((id) => moveInstruction(id, 'library', false, placed.positions.get(id) ?? 'top'));
  return {
    // CR 303.4f: an Aura found for the battlefield chooses what it enchants as it enters.
    ...done(state, events, [
      ...entering(state, [...brought, ...placed.now]),
      ...castFound(placed.cast),
      ...shuffled,
      ...top,
    ]),
    thisWay: searched ? { searched: 1, searchedBy: [seat] } : {},
  };
}

/** CR 701.9: the player chooses (unless the whole hand goes), then the cards go to the graveyard. */
export function runDiscard(
  state: GameState,
  res: ResolutionContext,
  instruction: DiscardInstruction,
): StepOutcome {
  const { seat } = instruction;
  const hand = getSeat(state, seat).hand;
  // D-151: "Discard any number of cards": as many as the hand holds may be chosen, none included.
  // CR 701.9a: "discards their hand": the whole hand as it is when this player's instruction comes up, so nothing is chosen.
  // Nantuko Cultivator: "discard any number of land cards": only the cards of the hand the filter matches may be chosen.
  const offered =
    instruction.cards === undefined
      ? hand
      : hand.filter((id) => {
          const card = state.objects[id];
          return (
            card !== undefined &&
            matchesFilter(
              state,
              card,
              { ...instruction.cards, zone: 'hand' },
              {
                controller: seat,
                source: res.source,
                // CR 608.2d (Crosis): "of that color", the color "choose a color" chose as this resolves.
                ...(res.chosenColor === undefined
                  ? {}
                  : { sourceChosen: { color: res.chosenColor as Color } }),
              },
            )
          );
        });
  const count =
    instruction.anyNumber === true || instruction.hand === true
      ? offered.length
      : instruction.leave !== undefined
        ? // CR 701.9 (Magus of the Balance): all but the cards the player keeps.
          Math.max(0, hand.length - instruction.leave)
        : instruction.count;
  // D-139: "discard N cards unless you discard an artifact card": the cards of the hand the filter matches may be discarded alone.
  const alone =
    instruction.unless === undefined
      ? []
      : hand.filter((id) => {
          const card = state.objects[id];
          return (
            card !== undefined &&
            matchesFilter(
              state,
              card,
              { ...instruction.unless, zone: 'hand' },
              { controller: seat, source: res.source },
            )
          );
        });
  // Fewer cards than asked: the whole hand is discarded and there is nothing to choose, unless one card alone would do (and
  // another could then be kept).
  const choice = alone.length > 0 && hand.length > 1;
  const anyNumber = instruction.anyNumber === true;
  // CR 701.9, 107.1c: "discard up to N cards": none to N of the hand, the player's choice.
  const upTo = instruction.upTo === true;
  // CR 701.9b (D-209): "discard a card at random": the generator picks them, nobody chooses.
  let random: { readonly cards: readonly ObjectId[]; readonly rng: GameState['rng'] } | null = null;
  if (instruction.random === true && instruction.chosen === null) {
    const [shuffled, rng] = shuffle(hand, state.rng);
    random = { cards: shuffled.slice(0, count), rng };
  }
  // An empty hand has nothing to choose among; otherwise the player chooses how many (CR 701.9).
  const chosen =
    instruction.chosen ??
    random?.cards ??
    (anyNumber || upTo
      ? offered.length === 0
        ? []
        : null
      : instruction.leave !== undefined && count === 0
        ? []
        : instruction.cards !== undefined
          ? // Dokuchi Silencer (CR 701.9): "discard a creature card": only cards of the kind; with no more of them than asked, those go and nothing is chosen.
            offered.length <= count
            ? offered
            : null
          : hand.length <= count && !choice
            ? hand
            : null);
  if (chosen === null) {
    const max = Math.min(count, instruction.cards === undefined ? hand.length : offered.length);
    const decision: Omit<ChooseCardsDecision, 'id'> = {
      kind: 'chooseCards',
      seat,
      source: res.object,
      purpose: 'discard',
      zone: 'hand',
      legal: offered,
      min: anyNumber || upTo ? 0 : choice ? 1 : count,
      max: anyNumber ? offered.length : upTo ? max : choice ? max : count,
      reveal: true,
      prompt: anyNumber
        ? 'Discard any number of cards'
        : upTo
          ? `Discard up to ${max === 1 ? 'a card' : `${max} cards`}`
          : choice
            ? `${discardPrompt(max)}, or discard one card that matches instead`
            : discardPrompt(count),
      ...(choice ? { orSingle: alone } : {}),
    };
    return { state, events: [], front: [], needs: decision };
  }
  // CR 101.4, 701.9 (`discard.together`): the choice of one of several players is held until the last has chosen; then every chosen card is discarded at once, each as an
  // instruction of its player that has its `chosen` set.
  const group = instruction.together;
  if (group !== undefined) {
    const held = [...group.held, { seat, cards: chosen }];
    const nextSeat = group.later[0];
    // CR 701.9b: a card at random is drawn now, so the generator moves on for the next player; the discards themselves wait for the last.
    const drawn = random === null ? state : { ...state, rng: random.rng };
    if (nextSeat !== undefined) {
      return done(
        drawn,
        [],
        [
          {
            ...instruction,
            seat: nextSeat,
            chosen: null,
            together: { later: group.later.slice(1), held },
          },
        ],
      );
    }
    const { together: _held, ...single } = instruction;
    return done(
      drawn,
      [],
      held.map((h) => ({ ...single, seat: h.seat, chosen: h.cards })),
    );
  }
  // Library of Leng (CR 614.1a, 616.1, 701.9): an effect's discard may go on top of the library instead; a cost (CR 118.12) may not.
  const asCost =
    instruction.asCost === true ||
    discardGatedByIfDone(res.queue) ||
    // CR 118.12a (D-139): "discard two cards unless you discard an artifact card": the one card discarded instead is a cost.
    (choice && count > 1 && chosen.length === 1 && alone.includes(chosen[0] as ObjectId));
  const offersTop = !asCost && chosen.length > 0 && mayDiscardToTop(state, seat);
  let toTop: readonly ObjectId[] = [];
  if (offersTop) {
    // The cards the generator or the hand itself chose are kept before anything is asked.
    if (instruction.chosen === null) {
      const drawn = random === null ? state : { ...state, rng: random.rng };
      return done(drawn, [], [{ ...instruction, chosen }]);
    }
    if (instruction.toTop === undefined) {
      return {
        state,
        events: [],
        front: [],
        needs: discardToTopDecision(res.object, seat, chosen),
      };
    }
    toTop = instruction.toTop.filter((id) => chosen.includes(id));
    const commander = commanderToAsk(state, toTop, instruction.commanderChoices);
    if (commander !== null) return { state, events: [], front: [], needs: commander };
  }
  let next = random === null ? state : { ...state, rng: random.rng };
  const events: GameEvent[] = [];
  // CR 701.20a (Crosis): "reveals their hand", shown before any card leaves it.
  if (instruction.revealsHand === true) {
    const shown = hand.flatMap((id) => {
      const card = state.objects[id];
      return card?.card == null ? [] : [{ card: card.card, name: derive(state, card).name }];
    });
    if (shown.length > 0) {
      events.push({
        kind: 'cardsRevealed',
        seat,
        cards: shown.map((c) => c.card),
        names: shown.map((c) => c.name),
        from: 'hand',
      });
    }
  }
  // CR 701.9c: what goes to a library unshown has no characteristics for "discarded this way".
  const shown = instruction.shown === true || instruction.revealsHand === true;
  const known = shown
    ? chosen
    : chosen.filter((id) => !toTop.includes(id) || instruction.commanderChoices?.[id] === true);
  let discardedCards = 0;
  let discardedCreatures = 0;
  let discardedSpells = 0;
  const wasCreature = new Set(
    known.filter((id) => {
      const card = state.objects[id];
      return card?.zone === 'hand' && derive(state, card).types.includes('creature');
    }),
  );
  // D-358: "If you discarded an instant or sorcery card this way", read before the card leaves the hand.
  const wasSpell = new Set(
    known.filter((id) => {
      const card = state.objects[id];
      if (card?.zone !== 'hand') return false;
      const types = derive(state, card).types;
      return types.includes('instant') || types.includes('sorcery');
    }),
  );
  // CR 202.3 (Summon: Kujata): "that card's mana value", read before the card leaves the hand; the total of the cards discarded, as an {X} in the cost of a card in the hand counts 0.
  const discardedValue = known.reduce((total, id) => {
    const card = state.objects[id];
    return card?.zone === 'hand'
      ? total + manaValueOfCost(derive(state, card).manaCost, card)
      : total;
  }, 0);
  // CR 202.3 (Scythe Specter): the greatest mana value among the cards discarded, each read in the hand.
  const discardedGreatest = known.reduce((most, id) => {
    const card = state.objects[id];
    return card?.zone === 'hand'
      ? Math.max(most, manaValueOfCost(derive(state, card).manaCost, card))
      : most;
  }, 0);
  // Occult Epiphany (CR 205.2a): the card types of the cards discarded, read before they leave the hand; a card with two types counts for both.
  const discardedTypes = [
    ...new Set(
      known.flatMap((id) => {
        const card = state.objects[id];
        return card?.zone === 'hand' ? derive(state, card).types : [];
      }),
    ),
  ];
  // Federation Fleet group D (CR 603.12): the cards that are not lands, read before they leave the hand ("When you discard a nonland card this way").
  const wasNonland = new Set(
    known.filter((id) => {
      const card = state.objects[id];
      return card?.zone === 'hand' && !derive(state, card).types.includes('land');
    }),
  );
  let discardedNonlands = 0;
  // CR 608.2c, 701.9 (Lord Windgrace): "if a land card is discarded this way", read before the card leaves the hand, so a replacement effect that exiles it does not change the count.
  const wasLand = new Set(
    known.filter((id) => {
      const card = state.objects[id];
      return card?.zone === 'hand' && derive(state, card).types.includes('land');
    }),
  );
  let discardedLands = 0;
  // CR 608.2c, 701.9 (Discard): "if an artifact card was discarded this way", read in the hand as above.
  const wasArtifact = new Set(
    known.filter((id) => {
      const card = state.objects[id];
      return card?.zone === 'hand' && derive(state, card).types.includes('artifact');
    }),
  );
  let discardedArtifacts = 0;
  // CR 701.50a (D-209): "if a nonland card is discarded this way", read before the card leaves the hand.
  const nonland = known.some((id) => {
    const card = state.objects[id];
    return card?.zone === 'hand' && !derive(state, card).types.includes('land');
  });
  // CR 401.4: the first chosen for the library ends on top, so it is put there last.
  const inOrder = [...chosen.filter((id) => !toTop.includes(id)), ...[...toTop].reverse()];
  for (const id of inOrder) {
    if (next.objects[id]?.zone !== 'hand') continue;
    // CR 702.35a: a card with madness is exiled instead of going to the graveyard (`discardOne`).
    const discarded = discardOne(
      next,
      seat,
      id,
      false,
      toTop.includes(id)
        ? {
            commanderChoice: instruction.commanderChoices?.[id] ?? null,
            shown: instruction.shown === true || instruction.revealsHand === true,
          }
        : undefined,
    );
    // Only a move into the hand or library asks about a commander (CR 903.9b), never a discard.
    if (discarded === null) throw new Error('A discard asked for a decision');
    next = discarded.state;
    events.push(...discarded.events);
    discardedCards += 1;
    if (wasCreature.has(id)) discardedCreatures += 1;
    if (wasNonland.has(id)) discardedNonlands += 1;
    if (wasLand.has(id)) discardedLands += 1;
    if (wasArtifact.has(id)) discardedArtifacts += 1;
    if (wasSpell.has(id)) discardedSpells += 1;
  }
  // CR 701.50a (D-209): the creature that connives gets a +1/+1 counter for a nonland card discarded, if it is still there.
  // CR 701.50d: connive N puts one counter for each nonland card discarded this way (the plain connive discards one card).
  if (instruction.conniver !== undefined && nonland && discardedCards > 0) {
    const conniver = next.objects[instruction.conniver];
    // D-380 (CR 122.6, 101.2): a creature that can't have +1/+1 counters gets none.
    if (conniver?.zone === 'battlefield' && !counterBlocked(next, conniver, '+1/+1')) {
      const put = counterCountOn(
        next,
        conniver,
        '+1/+1',
        discardedNonlands,
        controllerOf(next, conniver),
      );
      if (put > 0) {
        next = patchObject(next, conniver.id, {
          counters: { ...conniver.counters, '+1/+1': (conniver.counters['+1/+1'] ?? 0) + put },
        });
        events.push({
          kind: 'counterAdded',
          object: conniver.id,
          counter: '+1/+1',
          count: put,
          by: instruction.seat,
        });
      }
    }
  }
  // CR 701.50f (Connive): the permanent connives once the draw, the discard and the counter are done, even if some or all of them were impossible; its trigger comes after them.
  if (instruction.conniver !== undefined) {
    events.push({ kind: 'connived', seat, object: instruction.conniver });
  }
  // CR 701.9, 608.2c (Eumidian Wastewaker): "for each land card put into a graveyard this way", read in the graveyard.
  const landsToGraveyard = landCardsToGraveyard(next, events);
  // D-135: "if you do" counts the cards actually discarded (an empty hand discards nothing).
  return {
    ...done(next, events),
    // Malcolm (CR 608.2c, 701.9a): the cards this discard put into a public zone are "the discarded card".
    ...(instruction.remember === true
      ? {
          lastMoved: events.flatMap((e) =>
            e.kind === 'zoneChanged' && (e.toZone === 'graveyard' || e.toZone === 'exile')
              ? [e.to]
              : [],
          ),
        }
      : {}),
    performed: discardedCards,
    thisWay: {
      discarded: discardedCards,
      // D-210: "if a creature card was discarded this way", "each player who discarded a card this way".
      discardedCreature: discardedCreatures,
      discardedNoncreature: discardedCards - discardedCreatures,
      ...(discardedNonlands > 0 ? { discardedNonland: discardedNonlands } : {}),
      ...(discardedLands > 0 ? { discardedLand: discardedLands } : {}),
      ...(discardedArtifacts > 0 ? { discardedArtifact: discardedArtifacts } : {}),
      ...(landsToGraveyard > 0 ? { landCardsToGraveyard: landsToGraveyard } : {}),
      discardedInstantOrSorcery: discardedSpells,
      ...(discardedCards > 0 ? { discardedValue } : {}),
      ...(discardedCards > 0
        ? { discardedGreatest, discardedGreatestBy: { [seat]: discardedGreatest } }
        : {}),
      ...(discardedCards > 0
        ? {
            discardedTypes,
            discardedTypeCount: discardedTypes.length,
            // Creeping Dread (CR 205.2a): this player's own card types, compared with those of the controller's discard.
            discardedTypesBy: { [seat]: discardedTypes },
          }
        : {}),
      // CR 609.3 (Entropic Battlecruiser): asked for a card and discarded none (an empty hand, or no card of the kind), so this player "can't"; one who discarded fewer than asked
      // did as much as possible. A discard of "any number", "up to" or the whole hand asks for no number.
      ...(discardedCards === 0 &&
      count > 0 &&
      instruction.anyNumber !== true &&
      instruction.upTo !== true &&
      instruction.hand !== true &&
      instruction.leave === undefined
        ? { couldntDiscard: [seat] }
        : {}),
      // Issue 279: this player's own number; the resolution keeps the greatest of them (`stack.ts`).
      discardedMost: discardedCards,
      ...(discardedCards > 0 ? { discardedCountBy: { [seat]: discardedCards } } : {}),
      ...(discardedCards > 0 ? { discardedBy: [seat] } : {}),
      // "Discarded their hand" is not a discard of only some cards of it (`cards`).
      ...(instruction.hand === true && instruction.cards === undefined
        ? { discardedHandBy: [seat] }
        : {}),
    },
  };
}

/** A filter with any restriction is a "stated quality" (CR 701.23b); `{}` is "a card" (701.23d). */
function hasStatedQuality(filter: ObjectFilter): boolean {
  return Object.keys(filter).length > 0;
}
