/**
 * Starting the game (CR 103, 903.6, 903.7): decks, commanders, the starting player, life totals and
 * the opening hands; the London mulligan and the opening-hand actions are in `rules/mulligan.ts`.
 */
import type { Ability } from '../ast/types';
import type { CardDefinition } from '../cards/definition';
import type { CardId, ObjectId, SeatId } from '../ids';
import { cardId, objectId } from '../ids';
import { createRng, nextInt, shuffle } from '../rng';
import type { GameEvent } from '../state/events';
import { patchSeat, zoneList } from '../state/ops';
import {
  type CardInstance,
  DEFAULT_SETTINGS,
  EMPTY_TURN_LOG,
  type GameObject,
  type GameSettings,
  type GameState,
  type SeatState,
} from '../state/types';
import { ENGINE_VERSION } from '../version';
import { askCommanderColor } from './commander-color-choice';
import { createEmblem } from './emblem';
import type { Outcome } from './priority';

export interface DeckConfig {
  /** All 100 cards, including the commander(s). */
  readonly cards: readonly CardDefinition[];
  /** Indices into `cards` of the commander(s) (CR 903.3, 702.124 for two). */
  readonly commanders: readonly number[];
  /**
   * The companion the player reveals from outside the game (CR 103.2b, 702.139). It is not one of `cards`: it counts neither in the 100 cards
   * (CR 903.5a) nor in the library, and stays outside the game until the player brings it (`rules/companion.ts`). The engine does not check the
   * companion's deck condition (the cards layer does).
   */
  readonly companion?: CardDefinition;
}

export interface GameConfig {
  readonly seed: number;
  readonly decks: readonly DeckConfig[];
  readonly settings?: Partial<GameSettings>;
  /**
   * Emblems a seat owns from the start of the game, before the opening hands (a house rule of the app's challenges: an emblem normally comes from a
   * card, CR 114.1). Each is an ordinary emblem of the command zone (CR 114.3, 114.4); `text` is what it shows.
   */
  readonly startingEmblems?: readonly StartingEmblem[];
}

export interface StartingEmblem {
  readonly seat: SeatId;
  readonly abilities: readonly Ability[];
  readonly text: string;
}

function emptySeat(id: SeatId): SeatState {
  return {
    id,
    life: 0,
    poison: 0,
    library: [],
    hand: [],
    graveyard: [],
    command: [],
    manaPool: [],
    landsPlayedThisTurn: 0,
    cardsDrawnThisTurn: 0,
    spellsCastThisTurn: 0,
    lifeLostThisTurn: 0,
    turnsTaken: 0,
    drewFromEmptyLibrary: false,
    mulligans: 0,
    turnStartTimestamp: 0,
    previousTurnStartTimestamp: 0,
    hasLost: false,
    commanders: [],
    handSizeMax: null,
  };
}

/** Creates a game and stops at the first mulligan decision (CR 103.5), or before it at the color of a commander that has one chosen (CR 903.4b). */
export function createGame(config: GameConfig): Outcome {
  // Two to six seats (SPEC section 2: free-for-all Commander with 2 to 6 seats; nothing may assume exactly two
  // players). Leaving the game (CR 800.4a) and the multiplayer rules are in `leaveGame` and the rules.
  if (config.decks.length < 2 || config.decks.length > 6) {
    throw new Error('The engine supports two to six seats');
  }
  const settings: GameSettings = { ...DEFAULT_SETTINGS, ...config.settings };
  const definitions: CardDefinition[] = [];
  const defIndex = new Map<CardDefinition, number>();
  const cards: Record<CardId, CardInstance> = {};
  const objects: Record<ObjectId, GameObject> = {};
  let seats: SeatState[] = config.decks.map((_, i) => emptySeat(i));
  let cardNo = 0;
  let objectNo = 0;
  let stamp = 1;

  config.decks.forEach((deck, seat) => {
    const commanderCards: CardId[] = [];
    deck.cards.forEach((def, i) => {
      let di = defIndex.get(def);
      if (di === undefined) {
        di = definitions.length;
        definitions.push(def);
        defIndex.set(def, di);
      }
      const cid = cardId(cardNo++);
      const isCommander = deck.commanders.includes(i);
      cards[cid] = { id: cid, owner: seat, definition: di, isCommander };
      const oid = objectId(objectNo++);
      const zone = isCommander ? 'command' : 'library';
      objects[oid] = {
        id: oid,
        card: cid,
        zone,
        zoneOwner: seat,
        owner: seat,
        controller: seat,
        face: 0,
        tapped: false,
        counters: {},
        damage: 0,
        damagedByDeathtouch: false,
        timestamp: stamp++,
        token: null,
        attachedTo: null,
        protector: null,
        stack: null,
      };
      seats = seats.map((s) => (s.id === seat ? { ...s, [zone]: [...s[zone], oid] } : s));
      if (isCommander) commanderCards.push(cid);
    });
    seats = seats.map((s) => (s.id === seat ? { ...s, commanders: commanderCards } : s));
  });

  // CR 103.2b: a revealed companion stays outside the game, so only its card data is kept (after every deck card: a game without one is unchanged).
  config.decks.forEach((deck, seat) => {
    const companion = deck.companion;
    if (companion === undefined) return;
    let di = defIndex.get(companion);
    if (di === undefined) {
      di = definitions.length;
      definitions.push(companion);
      defIndex.set(companion, di);
    }
    const definition = di;
    seats = seats.map((s) =>
      s.id === seat ? { ...s, companion: { definition, brought: false } } : s,
    );
  });

  let state: GameState = {
    engineVersion: ENGINE_VERSION,
    settings,
    seed: config.seed,
    rng: createRng(config.seed),
    nextObjectNumber: objectNo,
    nextDecisionNumber: 0,
    nextTimestamp: stamp,
    definitions,
    cards,
    objects,
    seats,
    battlefield: [],
    exile: [],
    stack: [],
    turn: {
      number: 0,
      activeSeat: 0,
      phase: 'beginning',
      step: 'untap',
      prioritySeat: null,
      passedInSuccession: [],
      extraLandDrops: 0,
    },
    commanderCasts: {},
    commanderDamage: {},
    lki: {},
    commanderWatch: [],
    monarch: null,
    turnLog: EMPTY_TURN_LOG,
    pendingTriggers: [],
    delayedTriggers: [],
    exileReturns: [],
    continuousEffects: [],
    casting: null,
    triggering: null,
    combat: null,
    resolution: null,
    actionCount: 0,
    pending: null,
    result: null,
  };

  // CR 103.3: each player shuffles their deck.
  for (const s of state.seats) {
    const [shuffled, rng] = shuffle(zoneList(state, 'library', s.id), state.rng);
    state = patchSeat({ ...state, rng }, s.id, { library: shuffled });
  }
  // CR 103.1: the starting player is chosen at random (seeded).
  const [starter, rng] = nextInt(state.rng, state.seats.length);
  state = { ...state, rng, turn: { ...state.turn, activeSeat: starter } };
  // CR 103.4c, 903.7: starting life 40 once the starting player is determined.
  for (const s of state.seats) state = patchSeat(state, s.id, { life: settings.startingLife });

  const events: GameEvent[] = [{ kind: 'gameStarted', startingSeat: starter, seed: config.seed }];
  for (const emblem of config.startingEmblems ?? []) {
    if (state.seats[emblem.seat] === undefined) throw new Error(`No seat ${emblem.seat}`);
    const made = createEmblem(state, emblem.seat, emblem.abilities, emblem.text);
    state = made.state;
    events.push(...made.events);
  }
  // CR 103.2c, 903.4b: a commander whose color is chosen before the game begins; then CR 103.5, the opening hands.
  return { state: askCommanderColor(state), events };
}
