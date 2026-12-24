// "You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast." (`grantManaAlternative`, cast as `manaGrant`).
// Pins: CR 118.9 (an alternative cost an effect applies), 118.9a (one at a time), 118.9d (additional costs, increases and commander tax still apply), 118.6a (it may be paid for a card
// with no mana cost), 107.3b (X is 0: the alternative cost has no X), 613.1f (a permanent without the ability gives nothing). The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type ScenarioGame, scenario } from '../src/testing/index';

const GRANTOR = singleFace({
  name: 'SYNTHETIC Five Color Patron',
  manaCost: ['3'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'You may pay {W}{U}{B}{R}{G} rather than pay the mana cost for spells you cast.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantManaAlternative',
        what: { controller: 'you' },
        symbols: ['W', 'U', 'B', 'R', 'G'],
      },
    },
  ],
});
const BIG = singleFace({
  name: 'SYNTHETIC Big Beast',
  manaCost: ['9', 'G', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 9,
  toughness: 9,
  oracleText: '',
});
const XSPELL = singleFace({
  name: 'SYNTHETIC X Draw',
  manaCost: ['X', 'U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'Draw X cards.',
  spell: { x: true, effect: { kind: 'draw', player: { kind: 'you' }, count: { kind: 'x' } } },
});
const NO_COST = singleFace({
  name: 'SYNTHETIC Costless',
  manaCost: null,
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Draw a card.',
  spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
});
const LIFE_EXTRA = singleFace({
  name: 'SYNTHETIC Paid Draw',
  manaCost: ['6'],
  types: ['instant'],
  colors: [],
  colorIdentity: [],
  oracleText: 'As an additional cost to cast this spell, pay 3 life. Draw a card.',
  additionalCosts: [{ kind: 'payLife', amount: 3 }],
  spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
});

const GRAVE_SHADE = singleFace({
  name: 'SYNTHETIC Grave Shade',
  manaCost: ['9', 'G', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText:
    'You may cast this card from your graveyard by paying {2}{W} rather than paying its mana cost.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'castFromGraveyard',
        cost: [{ kind: 'mana', symbols: ['2', 'W'] }],
      },
    },
  ],
});

const FIVE = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest'] as const;

const board = (hand: readonly string[], grantor = true, lands: readonly string[] = FIVE) => {
  const s = scenario({ seats: 3 })
    .define(GRANTOR)
    .define(BIG)
    .define(XSPELL)
    .define(NO_COST)
    .define(LIFE_EXTRA);
  s.seat(0)
    .hand(...hand)
    .battlefield(...(grantor ? [GRANTOR.name] : []), ...lands)
    .library('Island', 'Island', 'Island');
  s.seat(1)
    .battlefield(...FIVE)
    .hand(BIG.name);
  s.seat(2);
  return s.at('precombatMain', { active: 0 }).build();
};

const offered = (g: ScenarioGame, seat: 0 | 1, name: string) =>
  g.act(seat).try.cast(name, { alternative: 'manaGrant' }).ok;

describe('pay {W}{U}{B}{R}{G} rather than the mana cost of spells you cast (CR 118.9)', () => {
  test('an eleven-mana creature is cast with five lands', () => {
    const g = board([BIG.name]);
    g.act(0).cast(BIG.name, { alternative: 'manaGrant', pay: true });
    g.passAll();
    g.expect.zone(BIG.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('without the permanent the alternative is not offered', () => {
    expect(offered(board([BIG.name], false), 0, BIG.name)).toBe(false);
  });

  test('it pays all five colors: a color missing makes it unaffordable', () => {
    const g = board([BIG.name], true, ['Plains', 'Island', 'Swamp', 'Mountain', 'Mountain']);
    expect(offered(g, 0, BIG.name)).toBe(false);
  });

  test('X is 0 for a spell with {X} (CR 107.3b)', () => {
    const g = board([XSPELL.name]);
    g.act(0).cast(XSPELL.name, { alternative: 'manaGrant', pay: true });
    g.passAll();
    g.expect.zone(XSPELL.name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });

  test('a card with no mana cost may be cast for it (CR 118.6a)', () => {
    const g = board([NO_COST.name]);
    g.act(0).cast(NO_COST.name, { alternative: 'manaGrant', pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
  });

  test('an additional cost is paid as well (CR 118.9d)', () => {
    const g = board([LIFE_EXTRA.name]);
    g.act(0).cast(LIFE_EXTRA.name, { alternative: 'manaGrant', pay: true });
    g.expect.life(0, 37);
  });

  test('commander tax is added to it (CR 118.9d, 903.8)', () => {
    const s = scenario({ seats: 3 }).define(GRANTOR).define(BIG);
    s.seat(0)
      .commander(BIG.name, { casts: 1 })
      .battlefield(GRANTOR.name, ...FIVE);
    s.seat(1);
    s.seat(2);
    const g = s.at('precombatMain', { active: 0 }).build();
    expect(offered(g, 0, BIG.name)).toBe(false);
  });

  test('a graveyard cast with its own alternative cost cannot also use it (CR 118.9a)', () => {
    const s = scenario({ seats: 3 }).define(GRANTOR).define(GRAVE_SHADE);
    s.seat(0)
      .battlefield(GRANTOR.name, ...FIVE)
      .graveyard(GRAVE_SHADE.name);
    s.seat(1);
    s.seat(2);
    const g = s.at('precombatMain', { active: 0 }).build();
    expect(offered(g, 0, GRAVE_SHADE.name)).toBe(false);
    expect(g.act(0).try.cast(GRAVE_SHADE.name).ok).toBe(true);
  });

  test('another player gets nothing from it', () => {
    const g = board([]);
    g.act(0).pass();
    expect(offered(g, 1, BIG.name)).toBe(false);
  });

  test('it is listed among the priority options only when it can be paid', () => {
    const listed = (g: ScenarioGame) => JSON.stringify(g.state.pending).includes('manaGrant');
    expect(listed(board([BIG.name]))).toBe(true);
    expect(listed(board([BIG.name], false))).toBe(false);
  });
});
