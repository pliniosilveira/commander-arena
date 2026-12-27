// The last cards of the top 2,500, group 1 (costs and casting permissions): their REAL Oracle texts, played through applyAction.
import { checkInvariants, getLegalActions } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { creature, real, settle, synthetic, table } from './top2500-g1-helpers';

const castable = (g: ReturnType<typeof table>, seat: 0 | 1 | 2) =>
  getLegalActions(g.state, seat).flatMap((a) =>
    a.kind === 'castSpell' || a.kind === 'playLand' ? [a] : [],
  );

describe('Crystal Skull, Isu Spyglass', () => {
  const SKULL = real('Crystal Skull, Isu Spyglass');
  const RELIC = synthetic({
    name: 'SYNTHETIC Relic',
    manaCost: '{1}',
    typeLine: 'Artifact',
    oracleText: '',
  });
  const HERO = synthetic({
    name: 'SYNTHETIC Hero',
    manaCost: '{1}{G}',
    typeLine: 'Legendary Creature — Elf',
    oracleText: '',
    power: '1',
    toughness: '1',
  });
  const PLAIN = creature('SYNTHETIC Plain Bear', 'Creature — Bear', '2', '2');
  const RELIC_LAND = synthetic({
    name: 'SYNTHETIC Artifact Land',
    typeLine: 'Artifact Land',
    oracleText: '{T}: Add {C}.',
  });

  const onTop = (top: string, seats = 3) =>
    table(
      [SKULL, RELIC, HERO, PLAIN, RELIC_LAND],
      (b) =>
        b
          .seat(0)
          .library(top, 'Island', 'Island')
          .battlefield(SKULL.name, 'Forest', 'Forest', 'Forest'),
      seats,
    );

  test.each([RELIC, HERO, RELIC_LAND])('a historic card on top may be used: $faces.0.name', (card) => {
    const g = onTop(card.faces[0].name);
    const top = g.state.seats[0]?.library[0];
    expect(castable(g, 0).some((a) => a.object === top)).toBe(true);
    // Only its controller.
    expect(castable(g, 1).some((a) => a.object === top)).toBe(false);
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test.each([PLAIN.faces[0].name, 'Forest'])('a card that is not historic may not: %s', (name) => {
    const g = onTop(name);
    const top = g.state.seats[0]?.library[0];
    expect(castable(g, 0).some((a) => a.object === top)).toBe(false);
  });

  test('a historic spell is cast from the top for its cost', () => {
    const g = onTop(RELIC.faces[0].name);
    g.act(0).cast(RELIC.faces[0].name, { pay: true });
    settle(g);
    g.expect.zone(RELIC.faces[0].name, 'battlefield');
    expect(checkInvariants(g.state)).toEqual([]);
  });
});

describe('Temur Battlecrier', () => {
  const CRIER = real('Temur Battlecrier');
  const BIG = creature('SYNTHETIC Big', 'Creature — Beast', '4', '4');
  const SPELL = synthetic({
    name: 'SYNTHETIC Divination',
    manaCost: '{2}{U}',
    typeLine: 'Instant',
    oracleText: 'Draw two cards.',
  });

  const setup = (active: 0 | 1, big: number) =>
    table(
      [CRIER, BIG, SPELL],
      (b) =>
        b
          .seat(0)
          .hand(SPELL.name)
          .battlefield(CRIER.name, ...Array.from({ length: big }, () => BIG.name), 'Island')
          .seat(1)
          .battlefield(BIG.name, BIG.name),
      3,
      active,
    );
  const canCast = (g: ReturnType<typeof setup>) => {
    // Priority passes to seat 0 in the turn of another player.
    for (let i = 0; i < 3 && g.state.priority !== 0; i += 1) {
      const seat = g.state.priority;
      if (seat !== null) g.act(seat).pass();
    }
    expect(g.state.priority).toBe(0);
    return castable(g, 0).some((a) => g.state.objects[a.object]?.card === SPELL.name);
  };

  test('costs {1} less for each creature with power 4 or greater you control', () => {
    // {2}{U} with two such creatures costs {U}, which one Island pays; with one it does not.
    expect(canCast(setup(0, 1))).toBe(false);
    const g = setup(0, 2);
    g.act(0).cast(SPELL.name, { pay: true });
    settle(g);
    g.expect.zone(SPELL.name, 'graveyard');
    expect(checkInvariants(g.state)).toEqual([]);
  });

  test("not on another player's turn", () => {
    expect(canCast(setup(1, 2))).toBe(false);
  });
});
