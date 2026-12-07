// "~ deals 2 damage to each opponent. Each player dealt damage this way gets an emblem with \"At the beginning of your upkeep, this emblem deals 3 damage to you.\"" (the shape of Chandra,
// Fire of Kaladesh's -7; CR 114.1, 114.2, 120.3, 608.2c, 603.2; rule numbers unchecked, the CR text was not available): the players the damage was really dealt to (after prevention) are
// the ones that get an emblem, each its own, which it owns and controls, so "you" in it is that player. The card is the SYNTHETIC "Brand Rite", written to the AST the parser lowers.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getView, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const RITE = 'SYNTHETIC Brand Rite';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const rite = singleFace({
  name: RITE,
  manaCost: ['2', 'R'],
  types: ['sorcery'],
  colors: ['R'],
  colorIdentity: ['R'],
  oracleText:
    'SYNTHETIC: deals 2 damage to each opponent. Each player dealt damage this way gets an emblem with "At the beginning of your upkeep, this emblem deals 3 damage to you."',
  spell: {
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage', amount: 2, to: { kind: 'eachOpponent' } },
        {
          kind: 'createEmblem',
          player: { kind: 'damagedThisWay' },
          text: 'At the beginning of your upkeep, this emblem deals 3 damage to you.',
          abilities: [
            {
              kind: 'triggered',
              trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
              effect: { kind: 'dealDamage', amount: 3, to: { kind: 'you' } },
            },
          ],
        },
      ],
    },
  },
});

const emblems = (g: ReturnType<ReturnType<typeof scenario>['build']>, seat: 0 | 1 | 2) =>
  getView(g.state, seat).seats[seat]?.command.filter((o) => o.name === 'Emblem') ?? [];

const board = () =>
  scenario({ seats: 3 })
    .define(rite)
    .seat(0)
    .library(...LIBRARY)
    .hand(RITE)
    .battlefield('Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(rite)).toEqual([]);
  });

  test('the players of "this way" need a damage effect before them in the same sequence', () => {
    const bad = JSON.parse(JSON.stringify(rite));
    bad.faces[0].spell.effect = bad.faces[0].spell.effect.effects[1];
    expect(
      validateCard(bad)
        .map((i) => i.message)
        .join('\n'),
    ).toMatch(/damagedThisWay/);
  });
});

describe('"Each player dealt damage this way gets an emblem"', () => {
  test('each opponent dealt damage gets one, and the player who cast it does not (CR 114.1)', () => {
    const g = board();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    expect(emblems(g, 0)).toHaveLength(0);
    expect(emblems(g, 1)).toHaveLength(1);
    expect(emblems(g, 2)).toHaveLength(1);
    expect(g.state.seats[1]?.life).toBe(38);
    expect(g.state.seats[2]?.life).toBe(38);
  });

  test('the emblem deals 3 damage to its owner at the beginning of their upkeep, not the caster', () => {
    const g = board();
    g.act(0).cast(RITE, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(35);
    expect(g.state.seats[2]?.life).toBe(38);
    expect(g.state.seats[0]?.life).toBe(40);
  });
});
