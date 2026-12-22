/** The recap on the page (issue 1222): the scale of the graph, the words, the log line of a moment, and what is drawn. */
import { RandomLegalAgent } from '@commander-arena/ai';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test } from 'vitest';
import { GameHost } from '../src/game/host';
import type { LogEntry, Snapshot } from '../src/game/protocol';
import type { RecapMoment, RecapTurn } from '../src/game/recap-types';
import { setDeckSeatNames } from '../src/game/seat-name';
import { Recap } from '../src/ui/screens/Recap';
import { lifeScale, logLineOf, momentText, readoutText } from '../src/ui/screens/recap-model';

afterEach(() => setDeckSeatNames([]));

const turnsOf = (...lives: (number | null)[][]): RecapTurn[] =>
  lives.map((life, i) => ({
    turn: i,
    activeSeat: 0,
    round: Math.ceil(i / 2),
    life,
    changes: [],
  }));

describe('the scale of the life graph', () => {
  test('is even when the totals are alike', () => {
    const scale = lifeScale(turnsOf([40, 40], [31, 62]));
    expect(scale.knee).toBeNull();
    expect(scale.at(0)).toBe(0);
    expect(scale.at(31)).toBeCloseTo(0.5);
    expect(scale.at(62)).toBe(1);
  });

  test('one player at 400 life does not flatten the others', () => {
    const scale = lifeScale(turnsOf([40, 40, 40], [400, 35, 12]));
    expect(scale.knee).toBe(50);
    // The others still have most of the height, and the big total is above them, on the graph.
    expect(scale.at(35) - scale.at(12)).toBeGreaterThan(0.3);
    expect(scale.at(400)).toBe(1);
    expect(scale.at(200)).toBeGreaterThan(scale.at(50));
    expect(scale.ticks.at(-1)).toBe(400);
  });

  test('in a duel too, and a total below 0 stays on the graph', () => {
    const scale = lifeScale(turnsOf([40, 40], [400, -200]));
    expect(scale.at(40)).toBeGreaterThan(0.5);
    expect(scale.at(-200)).toBe(0);
  });
});

const place = { turn: 3, action: 12 };
const duel = { viewer: 0, seatCount: 2 };
const table = { viewer: 0, seatCount: 4 };

describe('the words', () => {
  test('of the moments', () => {
    const say = (moment: RecapMoment, reader = table) => momentText(moment, reader);
    expect(say({ kind: 'hit', ...place, seat: 2, by: 0, source: 'Krenko', amount: 12 })).toBe(
      'The biggest hit: Krenko dealt 12 damage to Opponent 2.',
    );
    expect(say({ kind: 'swing', ...place, seat: 2, from: 31, to: 12 })).toBe(
      'The biggest swing in one turn: Opponent 2 went from 31 to 12 life.',
    );
    expect(
      say({ kind: 'losses', ...place, seat: 1, source: 'Sweep', combat: false, permanents: 9 }),
    ).toBe('9 permanents left the battlefield at once, because of Sweep.');
    const blow = { sources: ['Goblin', 'Goblin', 'Krenko'], amount: 9 };
    expect(say({ kind: 'out', ...place, seat: 1, reason: 'life', blow }, duel)).toBe(
      'The opponent was reduced to 0 life by 9 damage from Goblin and Krenko.',
    );
    expect(say({ kind: 'out', ...place, seat: 0, reason: 'concede' })).toBe('You conceded.');
  });

  test('of a turn: what each player had and what changed it', () => {
    const turns = [
      ...turnsOf([40, 31]),
      {
        turn: 1,
        activeSeat: 0,
        round: 1,
        life: [43, 19],
        changes: [
          { seat: 0, amount: 3, source: null },
          { seat: 1, amount: -12, source: 'Krenko' },
        ],
      },
    ];
    const deck = { bestCard: null, lands: [], commanders: [], hand: [] };
    const recap = { turns, markers: [], moments: [], stats: [], deck };
    expect(readoutText(recap, 1, duel)).toBe(
      'Your turn 1. You 43 life (from 40: gained 3), Opponent 19 life (from 31: 12 damage from Krenko)',
    );
  });
});

test('the log line of a moment is the one that names what happened', () => {
  const line = (id: number, index: number, text: string, seat: number | null = null) =>
    ({ id, turn: 3, seat, level: 'major', text, action: { index, seat: 0 } }) as LogEntry;
  const log = [
    line(1, 11, 'You cast Krenko.'),
    line(2, 12, 'Goblin deals 1 combat damage to Opponent 1.'),
    line(3, 12, 'Krenko deals 12 combat damage to Opponent 1.'),
    line(4, 12, 'Opponent 1 loses the game (life).', 1),
  ];
  const hit = { kind: 'hit', ...place, seat: 1, by: 0, source: 'Krenko', amount: 12 } as const;
  expect(logLineOf(log, hit)).toBe(3);
  expect(logLineOf(log, { kind: 'out', ...place, seat: 1, reason: 'life' })).toBe(4);
  expect(logLineOf(log, { ...hit, action: 99 })).toBeNull();
});

test('the recap of a real game draws a line for each player, and says the same in a table', async () => {
  const host = new GameHost({ clock: () => 0 });
  const options = { seed: 7, humanDeck: 'white-knights', aiDeck: 'swamp-forest' };
  let snap: Snapshot = (await host.newGame(options)).snapshot;
  const human = new RandomLegalAgent({ seed: 99 });
  const log: LogEntry[] = [...snap.log];
  while (snap.view.result === null && snap.view.pending !== null) {
    const context = { budgetMs: 1000, now: () => 0 };
    snap = await host.act(await human.decide(snap.view, snap.view.pending, context));
    log.push(...snap.log);
  }
  const { recap, view } = snap;
  if (recap === undefined) throw new Error('no recap');
  const out = renderToStaticMarkup(<Recap recap={recap} view={view} onOpenLog={() => undefined} />);
  expect(out.match(/<polyline/g)).toHaveLength(2);
  // One of the two lines is dashed: they differ by more than their colour.
  expect(out.match(/<polyline[^>]*stroke-dasharray/g)).toHaveLength(1);
  expect(out.match(/<tr>/g)?.length).toBeGreaterThan(recap.turns.length);
  for (const seat of view.seats) expect(out).toContain(`<td>${seat.life}</td>`);
  expect(out).toContain('type="range"');
  expect(out).not.toContain('NaN');
  // Every marker and moment finds its line of the log.
  for (const m of [...recap.markers, ...recap.moments]) expect(logLineOf(log, m)).not.toBeNull();
});
