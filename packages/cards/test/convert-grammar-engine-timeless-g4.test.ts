// Parsed text is only worth something if the engine runs it as written. These tests import SYNTHETIC cards through the grammar (never through a fixture), define them in an
// engine scenario and play them through applyAction: the Timeless Wisdom deck's "pay {X}. If you do" cycling trigger (CR 107.3f, 118.1, 608.2c, 702.29c), the first creation of
// tokens each turn (CR 111.2, 603.2) and "cycle this card or cycle another card while ~ is on the battlefield" (CR 702.29a, 702.29c). Every card name starts with "SYNTHETIC";
// the wording of each text is that of the real cards of the slice, names replaced by ~. No real card's text is claimed.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Plains');

const tokensNamed = (g: ScenarioGame, name: string): number =>
  g.events.filter((e) => e.kind === 'tokenCreated' && e.name === name).length;

describe('"When you cycle this card, you may pay {X}. If you do, create X 1/1 white Soldier creature tokens."', () => {
  const payer = parsed(
    'SYNTHETIC Parsed Pay Cycler',
    'Creature — Angel',
    'Cycling {1}\nWhen you cycle this card, you may pay {X}. If you do, create X 1/1 white Soldier creature tokens.',
    { manaCost: '{4}{W}', colors: ['W'], power: '3', toughness: '3' },
  );

  test('the card is valid', () => {
    expect(validateCard(payer)).toEqual([]);
  });

  const game = (lands: number) =>
    scenario()
      .seat(0)
      .define(payer)
      .hand(payer.name)
      .battlefield('Plains', { count: lands })
      .library('Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('X is chosen as the trigger resolves, and that many Soldiers are made', () => {
    const g = game(4);
    g.act(0).activate(payer.name, { pay: true });
    g.passAll();
    g.act(0).chooseX(2);
    g.act(0).payAuto();
    g.passAll();
    expect(tokensNamed(g, 'Soldier')).toBe(2);
  });

  test('paying nothing makes no tokens', () => {
    const g = game(4);
    g.act(0).activate(payer.name, { pay: true });
    g.passAll();
    g.act(0).chooseX(0);
    g.passAll();
    expect(tokensNamed(g, 'Soldier')).toBe(0);
  });

  test('X is limited by the mana the player can pay', () => {
    const g = game(2);
    g.act(0).activate(payer.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`expected chooseX, got ${d?.kind}`);
    expect(d.max).toBe(1);
  });
});

describe('"Whenever you create one or more tokens for the first time each turn, create a 1/1 white Bird creature token with flying."', () => {
  const birds = parsed(
    'SYNTHETIC Parsed Bird Maker',
    'Creature — Human',
    'Whenever you create one or more tokens for the first time each turn, create a 1/1 white Bird creature token with flying.',
    { manaCost: '{2}{W}', colors: ['W'], power: '2', toughness: '2' },
  );
  const treasureCycler = parsed(
    'SYNTHETIC Parsed Treasure Cycler',
    'Creature — Demon',
    'Cycling {1}\nWhen you cycle this card, create a Treasure token.',
    { manaCost: '{4}{B}', colors: ['B'], power: '3', toughness: '3' },
  );

  test('the cards are valid', () => {
    expect(validateCard(birds)).toEqual([]);
    expect(validateCard(treasureCycler)).toEqual([]);
  });

  test('the first creation of the turn makes a Bird, the second does not', () => {
    const g = scenario()
      .seat(0)
      .define(birds)
      .define(treasureCycler)
      .hand(treasureCycler.name, treasureCycler.name)
      .battlefield(birds.name)
      .battlefield('Plains', { count: 4 })
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).activate({ name: treasureCycler.name, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    expect(tokensNamed(g, 'Bird')).toBe(1);
    g.act(0).activate({ name: treasureCycler.name, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    expect(tokensNamed(g, 'Treasure')).toBe(2);
    expect(tokensNamed(g, 'Bird')).toBe(1);
  });
});

describe('"Whenever you cycle this card or cycle another card while ~ is on the battlefield, you gain 1 life."', () => {
  const drift = parsed(
    'SYNTHETIC Parsed Drift',
    'Creature — Spirit',
    'Cycling {1}\nWhenever you cycle this card or cycle another card while ~ is on the battlefield, you gain 1 life.',
    { manaCost: '{3}{W}', colors: ['W'], power: '2', toughness: '2' },
  );
  const plain = parsed('SYNTHETIC Parsed Plain Cycler', 'Creature — Bear', 'Cycling {1}', {
    manaCost: '{2}{G}',
    colors: ['G'],
    power: '2',
    toughness: '2',
  });

  test('the cards are valid', () => {
    expect(validateCard(drift)).toEqual([]);
    expect(validateCard(plain)).toEqual([]);
  });

  const game = (battlefield: readonly string[], hand: readonly string[]) =>
    scenario()
      .seat(0)
      .life(20)
      .define(drift)
      .define(plain)
      .hand(...hand)
      .battlefield(...battlefield)
      .battlefield('Plains', { count: 3 })
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('cycling another card while it is on the battlefield gains life', () => {
    const g = game([drift.name], [plain.name]);
    g.act(0).activate(plain.name, { pay: true });
    g.passAll();
    g.expect.life(0, 21);
  });

  test('cycling the card itself gains life too', () => {
    const g = game([], [drift.name]);
    g.act(0).activate(drift.name, { pay: true });
    g.passAll();
    g.expect.life(0, 21);
  });

  test('cycling another card while it is not on the battlefield gains nothing', () => {
    const g = game([], [plain.name]);
    g.act(0).activate(plain.name, { pay: true });
    g.passAll();
    g.expect.life(0, 20);
  });
});
