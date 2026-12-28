// Ranks 2,500 to 3,000, group 1: cost reductions. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { made, real, settle, table } from './convert-2500-g2-helpers';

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

describe("Chandra's Incinerator", () => {
  const INCINERATOR = real("Chandra's Incinerator");
  const ZAP = made({
    name: 'SYNTHETIC Zap',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'SYNTHETIC Zap deals 3 damage to target player or planeswalker.',
  });

  const board = () =>
    table([INCINERATOR, ZAP], (b) =>
      b
        .seat(0)
        .hand(INCINERATOR.name, ZAP.name, ZAP.name)
        .battlefield('Mountain', 'Mountain', 'Mountain'),
    );

  test('costs {X} less by the noncombat damage dealt to all opponents this turn', () => {
    const g = board();
    // {5}{R} with three Mountains: not castable before any damage.
    expect(g.act(0).try.cast(INCINERATOR.name).ok).toBe(false);
    g.act(0).cast({ name: ZAP.name, nth: 0 }, { targets: [{ player: 1 }], pay: true });
    settle(g);
    // {2}{R} after 3 damage, with two Mountains left: still one short.
    expect(g.act(0).try.cast(INCINERATOR.name).ok).toBe(false);
    g.act(0).cast(ZAP.name, { targets: [{ player: 2 }], pay: true });
    settle(g);
    // {R} after 6 damage over two opponents.
    g.act(0).cast(INCINERATOR.name, { pay: true });
    g.expect.zone(INCINERATOR.name, 'stack');
    g.expect.invariants();
  });

  test('damage to its controller does not count', () => {
    const g = board();
    g.act(0).cast({ name: ZAP.name, nth: 0 }, { targets: [{ player: 0 }], pay: true });
    settle(g);
    g.act(0).cast(ZAP.name, { targets: [{ player: 0 }], pay: true });
    settle(g);
    expect(g.act(0).try.cast(INCINERATOR.name).ok).toBe(false);
  });
});
