// Volatile Stormdrake: its REAL Oracle text through the grammar with no override, played through applyAction. Hexproof from activated and triggered abilities; on entering it swaps with a
// creature of an opponent, gives four energy, and that creature is sacrificed unless energy of its mana value is paid.
import { getView } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table, zoneNames } from './convert-2500-g2-helpers';

const DRAKE = real('Volatile Stormdrake');
const BIG = creature('Ogre', '', 4, 4, '{5}');
const SMALL = creature('Imp', '', 1, 1, '{1}');
const ZAP = spell('Zap', 'Destroy target creature.');
const PINGER = made({
  name: 'SYNTHETIC Pinger',
  manaCost: '{0}',
  typeLine: 'Artifact',
  oracleText: '{T}: This artifact deals 1 damage to any target.',
});
const CARDS = [DRAKE, BIG, SMALL, ZAP, PINGER];

type Game = ReturnType<typeof table>;
const controller = (g: Game, name: string) =>
  getView(g.state, 0).battlefield.find((o) => o.name === name)?.controller;

const start = (theirs: string) =>
  table(CARDS, (b) =>
    b
      .seat(0)
      .hand(DRAKE.name)
      .battlefield(...Array<string>(2).fill('Island'))
      .seat(2)
      .battlefield(theirs),
  );

function enter(g: Game, pay: boolean) {
  g.act(0).cast(DRAKE.name, { pay: true });
  for (let i = 0; i < 20; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'priority' && g.state.stack.length > 0) g.act(d.seat).pass();
    else if (d?.kind === 'targets') {
      g.act(d.seat).targets([controller(g, BIG.name) === undefined ? SMALL.name : BIG.name]);
    }
    else if (d?.kind === 'confirmOptional') {
      if (pay) g.act(d.seat).accept();
      else g.act(d.seat).decline();
    } else break;
  }
  settle(g);
}

describe('Volatile Stormdrake', () => {
  test('a cheap creature is kept by paying its mana value', () => {
    const g = start(SMALL.name);
    enter(g, true);
    expect(controller(g, SMALL.name)).toBe(0);
    expect(controller(g, DRAKE.name)).toBe(2);
    expect(g.state.seats[0]?.energy).toBe(3);
  });

  test('an expensive creature is sacrificed, and the energy stays', () => {
    const g = start(BIG.name);
    enter(g, true);
    expect(controller(g, DRAKE.name)).toBe(2);
    expect(zoneNames(g, g.state.seats[2]?.graveyard ?? [])).toContain(BIG.name);
    expect(g.state.seats[0]?.energy).toBe(4);
  });

  test('abilities of opponents cannot target it, spells can', () => {
    const g = table(CARDS, (b) =>
      b.seat(0).battlefield(PINGER.name).hand(ZAP.name).seat(2).battlefield(DRAKE.name),
    );
    expect(() => g.act(0).activate(PINGER.name, { targets: [DRAKE.name] })).toThrow();
    const other = table(CARDS, (b) => b.seat(0).hand(ZAP.name).seat(2).battlefield(DRAKE.name));
    other.act(0).cast(ZAP.name, { targets: [DRAKE.name], pay: true });
    settle(other);
    expect(zoneNames(other, other.state.battlefield)).not.toContain(DRAKE.name);
  });
});
