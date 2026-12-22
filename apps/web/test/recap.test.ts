/**
 * What the recap of an ended game counts (issue 1222): on scenarios, for who did what, and on whole games through the host, for what
 * undo, a resumed table, an eliminated player and a guest's page must not get wrong.
 */
import { RandomLegalAgent } from '@commander-arena/ai';
import {
  applyAction,
  type CardDefinition,
  type GameEvent,
  type GameState,
  type GameView,
  getView,
  type SeatId,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { NewGameOptions, SeatLink, Snapshot } from '../src/game/protocol';
import { startTally, type Tally, tallyStep } from '../src/game/recap';
import { recapFor } from '../src/game/recap-report';
import type { GameRecap } from '../src/game/recap-types';
import { createMemoryTableSave, type TableMeta } from '../src/game/table-save';
import { chooseAction } from './bot';

const clock = () => 0;
/** Game-playing tests: CI runs four to five times slower than a laptop. */
const GAME_TIMEOUT_MS = 120_000;

/** SYNTHETIC: a board wipe. */
const WIPE: CardDefinition = {
  oracleId: null,
  name: 'SYNTHETIC Clean Sweep',
  layout: 'normal',
  faces: [
    {
      name: 'SYNTHETIC Clean Sweep',
      manaCost: ['1'],
      supertypes: [],
      types: ['sorcery'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: 'Destroy all creatures.',
      abilities: [],
      spell: {
        targets: [],
        effect: { kind: 'destroy', objects: { kind: 'each', filter: { types: ['creature'] } } },
      },
    },
  ],
  colorIdentity: [],
  support: 'supported',
};

type Game = ReturnType<ReturnType<typeof scenario>['build']>;

/** The tally of what `play` does in a game built from a scenario. */
function tallyOf(g: Game, play: (g: Game) => void): Tally {
  let state: GameState = g.state;
  const from = g.log.length;
  let tally = startTally(state);
  play(g);
  g.log.slice(from).forEach(({ seat, action }, index) => {
    const applied = applyAction(state, seat, action);
    if (!applied.ok) throw new Error(applied.error);
    tally = tallyStep(tally, {
      before: state,
      after: applied.state,
      events: applied.events,
      action,
      index,
    });
    state = applied.state;
  });
  expect(tally.turns.at(-1)?.life).toEqual(g.state.seats.map((s) => s.life));
  return tally;
}

describe('the tally of an action', () => {
  test('damage counts for the player who controls its source, not for its owner', () => {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Snatch Creature')
      .battlefield('Mountain', 'Mountain')
      .library('Mountain', { count: 4 })
      .seat(1)
      .battlefield('Grizzly Bears')
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    const tally = tallyOf(g, () => {
      g.act(0)
        .cast('SYNTHETIC Snatch Creature', { targets: ['Grizzly Bears'] })
        .pay();
      g.passAll();
      g.playCombat({ attack: ['Grizzly Bears'] });
    });
    expect(tally.seats[0]).toMatchObject({
      combatDamage: 2,
      otherDamage: 0,
      spellsCast: 1,
      damageByCard: { 'Grizzly Bears': 2 },
    });
    expect(tally.seats[1]).toMatchObject({ combatDamage: 0, damageByCard: {} });
    expect(tally.hit).toMatchObject({ by: 0, seat: 1, source: 'Grizzly Bears', amount: 2 });
    expect(tally.turns.at(-1)?.changes).toEqual([{ seat: 1, amount: -2, source: 'Grizzly Bears' }]);
  });

  test('a board wipe is told with its spell, and the creatures count for who lost them', () => {
    const g = scenario()
      .define(WIPE)
      .seat(0)
      .hand(WIPE.name)
      .battlefield('Mountain', 'Grizzly Bears')
      .seat(1)
      .battlefield('Serra Angel', 'Giant Spider', 'Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
    const tally = tallyOf(g, () => {
      g.act(0).cast(WIPE.name).pay();
      g.passAll();
    });
    expect(tally.losses).toMatchObject([
      { seat: 0, source: WIPE.name, combat: false, permanents: 4 },
    ]);
    expect(tally.seats.map((s) => s.creaturesLost)).toEqual([1, 3]);
  });

  test('the damage that ends the game is its final blow', () => {
    const g = scenario()
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .seat(1)
      .life(3)
      .at('precombatMain', { active: 0 })
      .build();
    const tally = tallyOf(g, () => {
      g.act(0)
        .cast('Lightning Bolt', { targets: [{ player: 1 }] })
        .pay();
      g.passAll();
    });
    expect(tally.outs).toMatchObject([
      { seat: 1, reason: 'life', blow: { sources: ['Lightning Bolt'], amount: 3 } },
    ]);
    expect(tally.seats[0]).toMatchObject({ otherDamage: 3, combatDamage: 0 });
    const recap = recapFor(tally, g.state, 0);
    expect(recap?.deck.bestCard).toEqual({ name: 'Lightning Bolt', damage: 3 });
    // One hit was the whole swing: it is told once, and the end comes last.
    expect(recap?.moments.map((m) => m.kind)).toEqual(['hit', 'out']);
  });

  test('cancelling a cast takes back what was counted while it was paid for', () => {
    const g = scenario()
      .seat(0)
      .hand('SYNTHETIC Sacrifice Draw')
      .battlefield('SYNTHETIC Pain Land', 'Island', 'Grizzly Bears', 'Serra Angel')
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    const start = startTally(g.state);
    const cast = () => g.act(0).cast('SYNTHETIC Sacrifice Draw');
    // The mana is paid, and the land that made it dealt 1 damage; the creature to sacrifice is still asked for.
    const pay = () => cast().payManual([{ source: 'SYNTHETIC Pain Land', color: 'B', ability: 1 }]);
    const cancel = () => g.act(0).cancel();
    const tally = tallyOf(g, () => {
      pay();
      expect(g.state.seats[0]?.life).toBe(39);
      cancel();
    });
    expect(g.state.seats[0]?.life).toBe(40);
    expect(tally).toEqual(start);
  });
});

// ---- Whole games ----

const duel: NewGameOptions = { seed: 7, humanDeck: 'white-knights', aiDeck: 'swamp-forest' };
const tableOf = (seats: number): NewGameOptions => ({
  ...duel,
  opponents: Array.from({ length: seats - 1 }, () => ({ deck: 'swamp-forest' })),
});

function recapOf(snap: Snapshot): GameRecap {
  if (snap.recap === undefined) throw new Error('the game has no recap');
  return snap.recap;
}

/** Plays the host's seat at random to the end. `fickle`: takes back every move that can be taken back, then makes it again. */
async function playOut(options: NewGameOptions, fickle = false) {
  const host = new GameHost({ clock });
  let snap = (await host.newGame(options)).snapshot;
  const events: GameEvent[] = snap.steps.flatMap((s) => s.events);
  const human = new RandomLegalAgent({ seed: 99 });
  let undone = 0;
  while (snap.view.result === null) {
    expect(snap.recap).toBeUndefined();
    const decision = snap.view.pending;
    if (decision === null) throw new Error('nobody is asked');
    const action = await human.decide(snap.view, decision, { budgetMs: 1000, now: clock });
    const depth = snap.undoDepth;
    snap = await host.act(action);
    if (fickle && snap.undoDepth > depth) {
      expect((await host.undo()).error).toBeNull();
      undone += 1;
      snap = await host.act(action);
    }
    expect(snap.error).toBeNull();
    events.push(...snap.steps.flatMap((s) => s.events));
  }
  return { snap, events, undone };
}

/** Each line ends at the player's final life total, and a player who left has no points after it. */
function expectLinesToEnd(recap: GameRecap, view: GameView): void {
  for (const seat of view.seats) {
    const line = recap.turns.map((t) => t.life[seat.id] ?? null);
    const points = line.filter((life) => life !== null);
    expect(points.at(-1)).toBe(seat.life);
    expect(line.slice(0, points.length)).toEqual(points);
    if (!seat.hasLost) expect(points).toHaveLength(line.length);
  }
}

describe('the recap of a whole game', () => {
  test.each([2, 3, 4])(
    'with %i seats: the lines end at the final life totals and the numbers are those of the events',
    async (seats) => {
      const { snap, events } = await playOut(tableOf(seats));
      const recap = recapOf(snap);
      expect(recap.turns[0]?.life).toEqual(Array.from({ length: seats }, () => 40));
      expectLinesToEnd(recap, snap.view);
      expect(recap.stats).toHaveLength(seats);
      expect(recap.moments.length).toBeGreaterThanOrEqual(3);
      expect(recap.moments.length).toBeLessThanOrEqual(5);
      expect(recap.moments.at(-1)?.kind).toBe('out');

      const sum = (of: (s: GameRecap['stats'][number]) => number) =>
        recap.stats.reduce((total, s) => total + of(s), 0);
      const count = (kind: GameEvent['kind']) => events.filter((e) => e.kind === kind).length;
      expect(sum((s) => s.landsPlayed)).toBe(count('landPlayed'));
      expect(sum((s) => s.spellsCast)).toBe(count('spellCast'));
      expect(sum((s) => s.cardsDrawn)).toBe(count('cardDrawn'));
      const dealt = events.reduce(
        (total, e) =>
          e.kind === 'damageDealt' && e.to.kind === 'player' && e.combat ? total + e.amount : total,
        0,
      );
      expect(sum((s) => s.combatDamage)).toBe(dealt);
      // The hand at the end is the player's own.
      if (seats === 2) {
        const hand = (snap.view.seats[0]?.hand ?? []).map((c) => c.name).sort();
        expect(recap.deck.hand).toEqual(hand);
      }
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'undo leaves the numbers of a game in which the move was made once',
    async () => {
      const plain = await playOut(duel);
      const fickle = await playOut(duel, true);
      expect(fickle.undone).toBeGreaterThan(5);
      expect(recapOf(fickle.snap)).toEqual(recapOf(plain.snap));
    },
    GAME_TIMEOUT_MS,
  );

  test('a player who leaves a table of AIs keeps the hand they held, and no winner is told', async () => {
    const host = new GameHost({ clock });
    const { snapshot } = await host.newGame(tableOf(3));
    const hand = (snapshot.view.seats[0]?.hand ?? []).map((c) => c.name).sort();
    const over = await host.act({ kind: 'concede' });
    const recap = recapOf(over);
    expect(recap.deck.hand).toEqual(hand);
    expect(recap.moments).toMatchObject([{ kind: 'out', seat: 0, reason: 'concede' }]);
    expect(recap.turns).toHaveLength(1);
  });
});

// ---- A table with a guest ----

// SYNTHETIC: a made-up table id and peer id.
const TABLE: TableMeta = {
  tableId: 'TABLE0123456789a',
  hostName: 'Bea',
  versions: { build: 'test', engine: 1, parser: 1 },
  guests: [{ peer: 'PEER0123456789abcdef', key: 'g1', name: 'Ana', seat: 1 }],
  seats: [
    { name: 'Bea', deck: 'white-knights', human: true },
    { name: 'Ana', deck: 'swamp-forest', human: true },
    { name: 'AI', deck: 'swamp-forest', human: false },
  ],
  hostDeck: { id: 'white-knights', name: 'white-knights' },
  ais: [{ key: 'a1', id: 'swamp-forest', name: 'swamp-forest' }],
  order: ['g1', 'a1'],
};
const friends: NewGameOptions = {
  ...duel,
  hostName: 'Bea',
  opponents: [{ deck: 'swamp-forest', human: { name: 'Ana' } }, { deck: 'swamp-forest' }],
  table: TABLE,
};

/** The host's real game state: private to the host, read here only to know who is asked. */
function stateOf(host: GameHost): GameState {
  const state = (host as unknown as { state: GameState | null }).state;
  if (state === null) throw new Error('no game');
  return state;
}

/** Both humans answer what they are asked, `count` times. `from` is the guest's next request number. */
async function playTable(host: GameHost, guest: SeatLink, count: number, from: number) {
  let seq = from;
  for (let i = 0; i < count; i += 1) {
    const seat: SeatId | undefined = stateOf(host).pending?.seat;
    if (seat === undefined) break;
    const view = getView(stateOf(host), seat);
    if (view.pending === null) break;
    const action = chooseAction(view, view.pending);
    const snap = seat === 0 ? await host.act(action) : await guest.act({ seat, seq, action });
    if (seat !== 0) seq += 1;
    expect(snap.error).toBeNull();
  }
  return seq;
}

/** Plays on until it is `seat`'s turn to answer, and concedes for them. */
async function concede(host: GameHost, guest: SeatLink, seat: SeatId, from: number) {
  let seq = from;
  while (stateOf(host).pending?.seat !== seat) seq = await playTable(host, guest, 1, seq);
  const action = { kind: 'concede' } as const;
  return seat === 0 ? host.act(action) : guest.act({ seat, seq, action });
}

describe('at a table with a guest', () => {
  test(
    "the guest's recap holds no hidden card of another player, and stops where they left",
    async () => {
      const host = new GameHost({ clock });
      await host.newGame(friends);
      const guest = host.connect(1, () => undefined);
      const seq = await playTable(host, guest, 60, 1);
      const hands = (seat: SeatId) => {
        const state = stateOf(host);
        return (getView(state, seat).seats[seat]?.hand ?? []).map((c) => c.name);
      };
      while (stateOf(host).pending?.seat !== 1) await playTable(host, guest, 1, seq);
      const own = hands(1).sort();
      const view = getView(stateOf(host), 1);
      const seen = JSON.stringify([
        view.battlefield,
        view.seats.map((s) => s.graveyard),
        view.stack,
      ]);
      const hidden = hands(0).filter((name) => !seen.includes(name));
      expect(hidden.length).toBeGreaterThan(0);

      const left = await guest.act({ seat: 1, seq, action: { kind: 'concede' } });
      const recap = recapOf(left);
      expect(recap.deck.hand).toEqual(own);
      const told = JSON.stringify(recap);
      for (const name of hidden) expect(told).not.toContain(name);

      // The host plays on: no recap for them yet, and the guest's does not change once the game is over.
      expect((await host.act(chooseHost(host))).recap).toBeUndefined();
      await playTable(host, guest, 20, seq + 1);
      const over = await concede(host, guest, 0, seq + 1);
      expect(recapOf(over).turns.length).toBeGreaterThan(recap.turns.length);
      expect(recapOf(over).deck.hand).not.toEqual(own);
      expect(recapOf((await guest.start()).snapshot)).toEqual(recap);
    },
    GAME_TIMEOUT_MS,
  );

  test(
    'a game resumed after a reload has the statistics of its whole length',
    async () => {
      const save = createMemoryTableSave();
      const host = new GameHost({ clock, tableSave: save });
      await host.newGame(friends);
      const guest = host.connect(1, () => undefined);
      const seq = await playTable(host, guest, 60, 1);

      const resumed = new GameHost({ clock, tableSave: save });
      expect(await resumed.resumeGame()).not.toBeNull();
      const back = resumed.connect(1, () => undefined);
      await back.start();
      const after = recapOf(await concede(resumed, back, 0, seq));
      const before = recapOf(await concede(host, guest, 0, seq));
      expect(before.turns.length).toBeGreaterThan(4);
      expect(after).toEqual(before);
    },
    GAME_TIMEOUT_MS,
  );
});

function chooseHost(host: GameHost) {
  const view = getView(stateOf(host), 0);
  if (view.pending === null) throw new Error('the host is not asked');
  return chooseAction(view, view.pending);
}
