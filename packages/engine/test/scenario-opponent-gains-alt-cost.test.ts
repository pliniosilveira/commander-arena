// "You may have an opponent gain 3 life rather than pay this spell's mana cost" (Invigorate): the `payMana` alternative cost with `opponentGainsLife`. Pins (checked with `pnpm rule`):
// CR 118.9 (alternative costs), CR 119.7 (a cost that has a player gain life can't be paid if that player can't gain life), CR 601.2h. Cards are SYNTHETIC, written as AST.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const PUMP: CardDefinition = singleFace({
  name: 'SYNTHETIC Gift Surge',
  manaCost: ['2', 'G'],
  types: ['instant'],
  colors: ['G'],
  colorIdentity: ['G'],
  oracleText: '',
  alternativeCosts: [
    { kind: 'payMana', cost: [{ kind: 'mana', symbols: ['0'] }], opponentGainsLife: 3 },
  ],
  spell: { targets: [], effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
});

const NO_GAIN: CardDefinition = singleFace({
  name: 'SYNTHETIC Withered Ward',
  manaCost: ['1'],
  types: ['enchantment'],
  colors: [],
  colorIdentity: [],
  oracleText: "Players can't gain life.",
  abilities: [{ kind: 'static', static: { kind: 'cantGainLife', who: 'players' } }],
});

const WATCHER: CardDefinition = singleFace({
  name: 'SYNTHETIC Glad Watcher',
  manaCost: ['1', 'W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 1,
  oracleText: 'Whenever you gain life, draw a card.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'lifeGained', who: 'you' },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

const table = (blocked: boolean) => {
  let s = scenario({ seats: 3 }).define(PUMP).define(NO_GAIN).define(WATCHER);
  s = s.seat(0).hand(PUMP.name).library('Plains', 'Plains');
  s = s.seat(2).battlefield(WATCHER.name).library('Plains', 'Plains');
  if (blocked) s = s.seat(1).battlefield(NO_GAIN.name);
  return s.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('opponentGainsLife', () => {
  test('the card is valid, and the field is only for payMana', () => {
    expect(validateCard(PUMP)).toEqual([]);
    const bad = singleFace({
      ...PUMP.faces[0],
      name: 'SYNTHETIC Bad',
      manaCost: ['2', 'G'],
      types: ['instant'],
      colors: ['G'],
      colorIdentity: ['G'],
      oracleText: '',
      alternativeCosts: [
        {
          kind: 'payLife',
          cost: [{ kind: 'mana', symbols: ['0'] }],
          life: 1,
          opponentGainsLife: 3,
        },
      ],
    } as unknown as Parameters<typeof singleFace>[0]);
    expect(validateCard(bad).map((i) => i.path)).toEqual([
      'faces[0].alternativeCosts[0].opponentGainsLife',
    ]);
  });

  test('the named opponent gains the life and nothing else is paid', () => {
    const g = table(false);
    g.act(0).cast(PUMP.name, { alternative: 'payMana' });
    g.act(0).chooseOption('seat:2');
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(1, 40);
    g.expect.life(2, 43);
    g.expect.life(0, 40);
    // The gain of a cost is a life gain like any other: the opponent's ability triggers.
    expect(g.state.seats[2]?.hand).toHaveLength(1);
  });

  test('an opponent who cannot gain life cannot be named: with none, the cost cannot be paid', () => {
    table(true).expect.illegal(0, { cast: PUMP.name, alternative: 'payMana' });
  });
});
