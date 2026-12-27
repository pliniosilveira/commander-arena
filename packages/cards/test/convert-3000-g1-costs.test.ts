// Ranks 2,500 to 3,000, group 1: cost reductions. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { made, real, table } from './convert-2500-g2-helpers';

const EYE = real('Eye of Ugin');
const GLIMMER = real('Inquisitive Glimmer');
const ROOM = 'SYNTHETIC Watch Room // Vault Room'; // Vault is {2}{B}
const eldrazi = (name: string, manaCost: string) =>
  made({
    name: `SYNTHETIC ${name}`,
    manaCost,
    typeLine: 'Creature — Eldrazi',
    oracleText: '',
    power: '2',
    toughness: '2',
  });
const COLORLESS = eldrazi('Drone', '{3}');
const GREEN = eldrazi('Green Drone', '{2}{G}');
const CHANGELING = made({
  name: 'SYNTHETIC Shifter',
  manaCost: '{3}',
  typeLine: 'Creature — Shapeshifter',
  oracleText: 'Changeling',
  power: '2',
  toughness: '2',
});

describe('Eye of Ugin', () => {
  const board = () =>
    table([EYE, COLORLESS, GREEN, CHANGELING], (s) =>
      s.seat(0).hand(COLORLESS.name, GREEN.name, CHANGELING.name).battlefield(EYE.name, 'Forest'),
    );

  test('colorless Eldrazi spells cost {2} less, a changeling among them; others do not', () => {
    const g = board();
    expect(g.act(0).try.cast(GREEN.name).ok).toBe(false);
    g.act(0).cast(COLORLESS.name, { pay: true });
    expect(g.object(EYE.name).tapped).toBe(false);
    const h = board();
    h.act(0).cast(CHANGELING.name, { pay: true });
    h.expect.zone(CHANGELING.name, 'stack');
    h.expect.invariants();
  });
});

describe('Inquisitive Glimmer', () => {
  const board = (seat: number) =>
    table([GLIMMER], (b) =>
      b
        .seat(0)
        .battlefield('Swamp', 'Swamp')
        .battlefield(ROOM, { unlocked: [0] })
        .seat(seat)
        .battlefield(GLIMMER.name),
    );

  test('its controller pays {1} less to unlock a door: {2}{B} is paid with two Swamps', () => {
    const g = board(0);
    g.act(0).unlock(ROOM, 1, { pay: true });
    expect(g.object(ROOM).unlockedDoors).toEqual([0, 1]);
    g.expect.invariants();
  });

  test("another player's Glimmer reduces nothing", () => {
    expect(board(1).act(0).try.unlock(ROOM, 1).ok).toBe(false);
  });
});
