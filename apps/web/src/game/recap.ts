/**
 * Counts what the recap of a game shows (issue 1222), from the engine's events and the state before and after each action. Pure: a
 * tally is never changed, each action makes a new one, so an undo puts the tally of before the move back. `recap-report.ts` turns a
 * tally into what a page gets.
 */
import {
  type Action,
  faceDownLabel,
  type GameEvent,
  type GameState,
  getView,
  type ObjectId,
  type SeatId,
} from '@commander-arena/engine';
import { nameIn } from './describe';
import type {
  FinalBlow,
  LifeChange,
  RecapCommander,
  RecapHit,
  RecapLosses,
  RecapOut,
  RecapTurn,
} from './recap-types';
import { roundOf } from './turn-label';

export interface TallyTurn extends RecapTurn {
  /** The last action of the turn that changed each seat's life. */
  readonly lifeAction: Readonly<Record<SeatId, number>>;
}

export interface SeatTally {
  readonly combatDamage: number;
  readonly otherDamage: number;
  readonly lifeGained: number;
  readonly cardsDrawn: number;
  readonly spellsCast: number;
  readonly tokensCreated: number;
  readonly creaturesLost: number;
  /** Damage dealt to other players, by the name of the card. */
  readonly damageByCard: Readonly<Record<string, number>>;
  /** Lands played, by turn number. */
  readonly lands: Readonly<Record<number, number>>;
}

export interface Tally {
  readonly turns: readonly TallyTurn[];
  readonly seats: readonly SeatTally[];
  readonly outs: readonly RecapOut[];
  readonly casts: readonly RecapCommander[];
  readonly hit: RecapHit | null;
  /** The departures of `LOSSES_MIN` permanents or more at once. */
  readonly losses: readonly RecapLosses[];
  /** The engine's own count (CR 903.10a). */
  readonly commanderDamage: GameState['commanderDamage'];
  /** The hand of a player who left a game that went on, by card name: the engine takes the cards out of the game (CR 800.4a). */
  readonly hands: Readonly<Record<SeatId, readonly string[]>>;
  /** The tally as each player left a game that went on: their recap ends there. */
  readonly endings: Readonly<Record<SeatId, Tally>>;
  /** The tally before the cast going on, which cancelling it gives back. */
  readonly castStart: Tally | null;
}

/** Fewer permanents than this leaving together are not worth telling. */
const LOSSES_MIN = 3;

const NO_COUNTS: SeatTally = {
  combatDamage: 0,
  otherDamage: 0,
  lifeGained: 0,
  cardsDrawn: 0,
  spellsCast: 0,
  tokensCreated: 0,
  creaturesLost: 0,
  damageByCard: {},
  lands: {},
};

/** The tally of a game that was just created. */
export function startTally(state: GameState): Tally {
  return {
    turns: [
      {
        turn: 0,
        activeSeat: state.turn.activeSeat,
        round: 0,
        life: state.seats.map((s) => s.life),
        changes: [],
        lifeAction: {},
      },
    ],
    seats: state.seats.map(() => NO_COUNTS),
    outs: [],
    casts: [],
    hit: null,
    losses: [],
    commanderDamage: state.commanderDamage,
    hands: {},
    endings: {},
    castStart: null,
  };
}

/** One applied action, as the host has it. */
export interface TallyStep {
  readonly before: GameState;
  readonly after: GameState;
  readonly events: readonly GameEvent[];
  readonly action: Action;
  /** Its index in the game's action log. */
  readonly index: number;
}

export function tallyStep(tally: Tally, step: TallyStep): Tally {
  const wasCasting = step.before.casting !== null;
  const casting = step.after.casting !== null;
  // Cancelling a cast gives back the state from before it (the engine's `cancelCast`), so what was counted during it goes too.
  const cancelled = wasCasting && !casting && step.action.kind === 'cancel';
  const from = cancelled ? (tally.castStart ?? tally) : tally;
  const counted = new StepCounter(from, step).run();
  const castStart = !casting ? null : wasCasting ? tally.castStart : { ...tally, castStart: null };
  return counted.castStart === castStart ? counted : { ...counted, castStart };
}

type Losses = { readonly ids: Set<ObjectId>; source: ObjectId | null; combat: boolean };

/** Goes through the events of one action. Everything it changes is replaced, never edited, so the tally it began with stays as it was. */
class StepCounter {
  private turns: readonly TallyTurn[];
  private readonly seats: SeatTally[];
  private outs: readonly RecapOut[];
  private casts: readonly RecapCommander[];
  private hit: RecapHit | null;
  private losses: readonly RecapLosses[];
  private hands: Readonly<Record<SeatId, readonly string[]>>;
  private endings: Readonly<Record<SeatId, Tally>>;
  /** Players who left in this action and whose ending is not kept yet. */
  private leaving: SeatId[] = [];
  /** The damage dealt to each player in this action. */
  private readonly blows = new Map<SeatId, FinalBlow>();
  /** The last event was damage to this player by this card: the life change right after it is its result (CR 120.3a). */
  private cause: { readonly seat: SeatId; readonly source: string } | null = null;
  private together: Losses = { ids: new Set(), source: null, combat: false };
  private controllers: ReadonlyMap<ObjectId, SeatId> | null = null;

  constructor(
    private readonly start: Tally,
    private readonly step: TallyStep,
  ) {
    this.turns = start.turns;
    this.seats = [...start.seats];
    this.outs = start.outs;
    this.casts = start.casts;
    this.hit = start.hit;
    this.losses = start.losses;
    this.hands = start.hands;
    this.endings = start.endings;
  }

  run(): Tally {
    for (const event of this.step.events) this.count(event);
    this.closeLosses();
    this.settleLife();
    this.keepEndings();
    return this.tally();
  }

  private tally(): Tally {
    return {
      turns: this.turns,
      seats: [...this.seats],
      outs: this.outs,
      casts: this.casts,
      hit: this.hit,
      losses: this.losses,
      commanderDamage: this.step.after.commanderDamage,
      hands: this.hands,
      endings: this.endings,
      castStart: this.start.castStart,
    };
  }

  private count(event: GameEvent): void {
    const cause = this.cause;
    this.cause = null;
    switch (event.kind) {
      case 'turnBegan':
        this.closeLosses();
        this.keepEndings();
        this.beginTurn(event.turn, event.seat);
        return;
      case 'stepBegan':
        this.closeLosses();
        return;
      case 'damageDealt':
        if (event.combat) this.together.combat = true;
        if (event.to.kind === 'player') {
          this.damage(event.source, event.to.seat, event.amount, event.combat);
        }
        return;
      case 'lifeChanged':
        this.life(event.seat, event.to - event.from, event.to, cause);
        return;
      case 'lifeGained':
        this.add(event.seat, (s) => ({ lifeGained: s.lifeGained + event.amount }));
        return;
      case 'cardDrawn':
        // The cards of the opening hand and of the mulligans are not draws of the game.
        if (this.turn.turn === 0) return;
        this.add(event.seat, (s) => ({ cardsDrawn: s.cardsDrawn + 1 }));
        return;
      case 'landPlayed': {
        const turn = this.turn.turn;
        this.add(event.seat, (s) => ({ lands: { ...s.lands, [turn]: (s.lands[turn] ?? 0) + 1 } }));
        return;
      }
      case 'spellCast':
        this.add(event.seat, (s) => ({ spellsCast: s.spellsCast + 1 }));
        this.commanderCast(event.object, event.seat);
        return;
      case 'tokenCreated':
        this.add(event.seat, (s) => ({ tokensCreated: s.tokensCreated + 1 }));
        return;
      case 'died': {
        // CR 700.4: any permanent "dies"; only what was a creature as it left is counted.
        const last = this.step.after.lki[event.object];
        if (last?.characteristics.types.includes('creature') === true) {
          this.add(last.object.controller, (s) => ({ creaturesLost: s.creaturesLost + 1 }));
        }
        return;
      }
      case 'zoneChanged':
        if (event.component === true) return;
        if (event.fromZone === 'battlefield') this.together.ids.add(event.from);
        // A permanent that came straight back was not lost: its card is on the battlefield again.
        if (event.toZone === 'battlefield' && event.card !== null) this.cameBack(event.card);
        return;
      case 'resolved':
        this.together.source ??= event.object;
        return;
      case 'playerLost':
        this.closeLosses();
        this.out(event.seat, event.reason);
        return;
      default:
        return;
    }
  }

  private get turn(): TallyTurn {
    const last = this.turns[this.turns.length - 1];
    if (last === undefined) throw new Error('A tally has at least the setup');
    return last;
  }

  private setTurn(patch: Partial<TallyTurn>): void {
    this.turns = [...this.turns.slice(0, -1), { ...this.turn, ...patch }];
  }

  private beginTurn(turn: number, activeSeat: SeatId): void {
    const { after } = this.step;
    const gone = new Set(this.outs.map((o) => o.seat));
    this.turns = [
      ...this.turns,
      {
        turn,
        activeSeat,
        round: roundOf(turn, after.seats.length, after.extraTurnsTaken),
        life: this.turn.life.map((life, seat) => (gone.has(seat) ? null : life)),
        changes: [],
        lifeAction: {},
      },
    ];
  }

  private add(seat: SeatId, change: (s: SeatTally) => Partial<SeatTally>): void {
    const s = this.seats[seat];
    if (s !== undefined) this.seats[seat] = { ...s, ...change(s) };
  }

  private name(id: ObjectId): string | null {
    return nameIn(this.step.after, id) ?? nameIn(this.step.before, id);
  }

  private damage(source: ObjectId, to: SeatId, amount: number, combat: boolean): void {
    const name = this.name(source) ?? 'a card';
    this.cause = { seat: to, source: name };
    const blow = this.blows.get(to);
    this.blows.set(to, {
      sources: [...(blow?.sources ?? []), name],
      amount: (blow?.amount ?? 0) + amount,
    });
    const by = this.controllerOf(source);
    if (by === null || by === to) return;
    this.add(by, (s) => ({
      ...(combat
        ? { combatDamage: s.combatDamage + amount }
        : { otherDamage: s.otherDamage + amount }),
      damageByCard: { ...s.damageByCard, [name]: (s.damageByCard[name] ?? 0) + amount },
    }));
    if (amount > (this.hit?.amount ?? 0)) {
      this.hit = { kind: 'hit', ...this.place(), seat: to, by, source: name, amount };
    }
  }

  /**
   * Who controls the source of damage: as it last was when it has left (CR 113.7a). What controls a permanent is derived, and only the
   * view tells it, so the views of the action are built, once, when a permanent deals damage to a player.
   */
  private controllerOf(source: ObjectId): SeatId | null {
    const { before, after } = this.step;
    const obj = before.objects[source] ?? after.objects[source];
    if (obj === undefined) return after.lki[source]?.object.controller ?? null;
    if (obj.zone !== 'battlefield') return obj.controller;
    if (this.controllers === null) {
      // The view of before comes last, so it decides for a permanent that is in both.
      this.controllers = new Map(
        [after, before].flatMap((state) =>
          getView(state, 0).battlefield.map((o) => [o.id, o.controller] as const),
        ),
      );
    }
    return this.controllers.get(source) ?? obj.controller;
  }

  private life(
    seat: SeatId,
    amount: number,
    to: number,
    cause: { readonly seat: SeatId; readonly source: string } | null,
  ): void {
    if (amount === 0) return;
    const source = amount < 0 && cause?.seat === seat ? cause.source : null;
    // Life lost otherwise after the damage: the damage was not the end of them.
    if (amount < 0 && source === null) this.blows.delete(seat);
    this.setTurn({
      life: this.turn.life.map((life, s) => (s === seat ? to : life)),
      changes: withChange(this.turn.changes, { seat, amount, source }),
      lifeAction: { ...this.turn.lifeAction, [seat]: this.step.index },
    });
  }

  /** The last point of a line is the life total of the state, whatever the events said. */
  private settleLife(): void {
    const life = this.turn.life.map((shown, seat) =>
      shown === null ? null : (this.step.after.seats[seat]?.life ?? shown),
    );
    if (life.some((l, seat) => l !== this.turn.life[seat])) this.setTurn({ life });
  }

  private commanderCast(object: ObjectId, seat: SeatId): void {
    const { after } = this.step;
    const obj = after.objects[object];
    if (obj === undefined || obj.card === null || after.cards[obj.card]?.isCommander !== true)
      return;
    // CR 708.2: a spell cast face down does not say what it is.
    if (faceDownLabel(obj) !== null) return;
    const name = cardName(after, obj.card);
    if (name === null) return;
    this.casts = [...this.casts, { kind: 'commander', ...this.place(), seat, name }];
  }

  private cameBack(card: string): void {
    for (const id of this.together.ids) {
      if (this.step.after.lki[id]?.object.card === card) this.together.ids.delete(id);
    }
  }

  /** The permanents that left since the step began, if one resolution or combat took enough of them. */
  private closeLosses(): void {
    const { ids, source, combat } = this.together;
    this.together = { ids: new Set(), source: null, combat: false };
    if (ids.size < LOSSES_MIN) return;
    const { before, after } = this.step;
    // Permanents that left as a cost were given up, not lost.
    const resolving = source !== null || before.resolution !== null || after.resolution !== null;
    if (!resolving && !combat) return;
    const bySeat = this.seats.map(() => 0);
    for (const id of ids) {
      const seat = after.lki[id]?.object.controller;
      if (seat !== undefined) bySeat[seat] = (bySeat[seat] ?? 0) + 1;
    }
    const by = source === null ? undefined : before.objects[source]?.controller;
    this.losses = [
      ...this.losses,
      {
        kind: 'losses',
        ...this.place(),
        seat: by ?? bySeat.indexOf(Math.max(...bySeat)),
        source: source === null ? null : this.name(source),
        combat: !resolving,
        permanents: ids.size,
      },
    ];
  }

  private out(seat: SeatId, reason: RecapOut['reason']): void {
    const byDamage = reason === 'life' || reason === 'commanderDamage' || reason === 'poison';
    const blow = byDamage ? this.blows.get(seat) : undefined;
    this.outs = [
      ...this.outs,
      { kind: 'out', ...this.place(), seat, reason, ...(blow === undefined ? {} : { blow }) },
    ];
    this.leaving.push(seat);
  }

  /** Keeps the tally as it is now for the players who left, when the game goes on without them. */
  private keepEndings(): void {
    const leaving = this.leaving;
    this.leaving = [];
    if (leaving.length === 0 || this.step.after.result !== null) return;
    for (const seat of leaving) {
      this.hands = { ...this.hands, [seat]: handBeforeLeaving(this.step, seat) };
    }
    const ending: Tally = { ...this.tally(), endings: {}, castStart: null };
    for (const seat of leaving) this.endings = { ...this.endings, [seat]: ending };
  }

  private place(): { readonly turn: number; readonly action: number } {
    return { turn: this.turn.turn, action: this.step.index };
  }
}

/** `changes` with `change` added to what the same card did to the same player this turn. */
function withChange(changes: readonly LifeChange[], change: LifeChange): readonly LifeChange[] {
  const at = changes.findIndex(
    (c) =>
      c.seat === change.seat &&
      c.source === change.source &&
      Math.sign(c.amount) === Math.sign(change.amount),
  );
  if (at < 0) return [...changes, change];
  return changes.map((c, i) => (i === at ? { ...c, amount: c.amount + change.amount } : c));
}

/** The name on a card: its front face's. */
export function cardName(state: GameState, card: string): string | null {
  const instance = Object.hasOwn(state.cards, card)
    ? state.cards[card as keyof typeof state.cards]
    : undefined;
  const def = instance === undefined ? undefined : state.definitions[instance.definition];
  return def === undefined ? null : (def.faces[0]?.name ?? def.name);
}

/** The cards `seat` held as they left the game: the hand before the action, and what the action moved into and out of it. */
function handBeforeLeaving(step: TallyStep, seat: SeatId): readonly string[] {
  const { before, events } = step;
  const hand = new Map<ObjectId, string | null>();
  for (const id of before.seats[seat]?.hand ?? []) hand.set(id, before.objects[id]?.card ?? null);
  for (const event of events) {
    if (event.kind !== 'zoneChanged') continue;
    if (event.fromZone === 'hand') hand.delete(event.from);
    if (
      event.toZone === 'hand' &&
      event.card !== null &&
      before.cards[event.card]?.owner === seat
    ) {
      hand.set(event.to, event.card);
    }
  }
  return [...hand.values()].flatMap((card) => {
    const name = card === null ? null : cardName(before, card);
    return name === null ? [] : [name];
  });
}
