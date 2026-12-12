// "During your turn, spells you cast from your hand with mana value X or less have cascade, where X is the total amount of life your opponents have lost this turn" (Abaddon the
// Despoiler): `grantKeywordToSpells` with `manaValueAtMost` of `opponentsLifeLostThisTurn` and the condition `yourTurn`. Pins: CR 702.85a (Cascade), CR 119.3 and 102.2 (the life lost by
// every opponent, added up: three seats here), CR 202.3 (mana value), CR 601.2a (cast from the hand), CR 611.3a and 613.8 (only during the controller's turn), CR 613.1f (layer 6).
// Cards are SYNTHETIC but for the real Lightning Bolt, Mountain and Island.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BOLT = 'Lightning Bolt';
const MARK = 'SYNTHETIC Mark Bearer';
const SMALL = 'SYNTHETIC Small Spell'; // {2}{R} instant, mana value 3
const BIG = 'SYNTHETIC Big Spell'; // {3}{R} instant, mana value 4

const mark: CardDefinition = singleFace({
  name: MARK,
  manaCost: ['2', 'U', 'B', 'R'],
  types: ['creature'],
  subtypes: ['Astartes'],
  colors: ['U', 'B', 'R'],
  colorIdentity: ['U', 'B', 'R'],
  power: 5,
  toughness: 5,
  oracleText: 'SYNTHETIC: during your turn, cheap spells from your hand have cascade.',
  abilities: [
    {
      kind: 'static',
      condition: { kind: 'yourTurn' },
      static: {
        kind: 'grantKeywordToSpells',
        what: {
          controller: 'you',
          castFromHand: true,
          manaValueAtMost: { kind: 'opponentsLifeLostThisTurn' },
        },
        keyword: { kind: 'cascade' },
      },
    },
  ],
});
const instant = (name: string, cost: string[]): CardDefinition =>
  singleFace({
    name,
    manaCost: cost,
    types: ['instant'],
    colors: ['R'],
    colorIdentity: ['R'],
    oracleText: 'SYNTHETIC: you gain 1 life.',
    abilities: [],
    spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
  });

const keywordsOf = (g: ScenarioGame, name: string) =>
  derive(g.state, g.object({ name, zone: 'stack', seat: 0 })).abilities.flatMap((a) =>
    a.kind === 'keyword' ? [a.keyword.kind] : [],
  );

const build = (active: 0 | 1 = 0): ScenarioGame =>
  scenario({ seats: 3 })
    .define(mark)
    .define(instant(SMALL, ['2', 'R']))
    .define(instant(BIG, ['3', 'R']))
    .seat(0)
    .battlefield(MARK)
    .battlefield('Mountain', { count: 14 })
    .hand(BOLT, BOLT, SMALL, SMALL, BIG)
    .library('Island', 'Island', 'Island')
    .seat(1)
    .library('Island', 'Island')
    .seat(2)
    .library('Island', 'Island')
    .at('precombatMain', { active })
    .build();

describe('the card is valid', () => {
  test('the SYNTHETIC granter passes validateCard', () => {
    expect(validateCard(mark)).toEqual([]);
  });
});

describe('cascade for the spells cheaper than the life your opponents lost (CR 702.85a, 119.3, 202.3)', () => {
  test('no life lost: a spell of mana value 3 has no cascade', () => {
    const g = build();
    g.act(0).cast({ name: SMALL, nth: 0 }, { pay: true });
    expect(keywordsOf(g, SMALL)).not.toContain('cascade');
  });

  test('one opponent lost 3: a mana value 3 spell has cascade, a mana value 4 spell has not', () => {
    const g = build();
    g.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast(BIG, { pay: true });
    expect(keywordsOf(g, BIG)).not.toContain('cascade');
    g.passAll();
    g.act(0).cast({ name: SMALL, nth: 0 }, { pay: true });
    expect(keywordsOf(g, SMALL)).toContain('cascade');
  });

  test('the life of every opponent is added up: 3 and 3 make a mana value 4 spell cascade', () => {
    const g = build();
    g.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.act(0).cast(BIG, { pay: true });
    expect(keywordsOf(g, BIG)).toContain('cascade');
  });

  test('not during an opponent\'s turn (CR 611.3a)', () => {
    const g = build(1);
    // The opponents pass in turn until seat 0 has priority with the stack empty.
    g.pass();
    g.pass();
    g.act(0).cast({ name: BOLT, nth: 0 }, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    // The Bolt is gone: the opponents pass again so that seat 0 has priority.
    g.pass();
    g.pass();
    g.act(0).cast({ name: SMALL, nth: 0 }, { pay: true });
    expect(keywordsOf(g, SMALL)).not.toContain('cascade');
  });
});
