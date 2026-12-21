// An optional additional cost of life that a permanent gives the spells its controller casts, with a reduction of colored mana for the spells it was paid for
// (`payLifeColorReduction`, the Defiler cycle): "As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this
// way. This effect reduces only the amount of blue mana you pay." Pins: CR 118.8 and 118.8b (an optional additional cost applied by another effect), CR 601.2b (announced as the
// spell is cast), CR 601.2f (the reduction is part of the total cost), CR 119.4 (life can be paid only with that much life), CR 118.7f (a Phyrexian symbol of the color is
// reduced) and the card's last sentence (no generic mana is taken off). The cards here are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import type { ObjectFilter } from '../src/ast/types';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const BLUE_PERMANENTS: ObjectFilter = {
  controller: 'you',
  colors: ['U'],
  notTypes: ['instant', 'sorcery'],
};

const DEFILER = singleFace({
  name: 'SYNTHETIC Blue Defiler',
  manaCost: ['3', 'U', 'U'],
  types: ['artifact'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'SYNTHETIC: As an additional cost to cast blue permanent spells, you may pay 2 life. Those spells cost {U} less to cast if you paid life this way.',
  abilities: [
    {
      kind: 'static',
      static: { kind: 'payLifeColorReduction', spells: BLUE_PERMANENTS, life: 2, colors: ['U'] },
    },
  ],
});

const DRAKE = singleFace({
  name: 'SYNTHETIC Blue Drake',
  manaCost: ['1', 'U', 'U'],
  types: ['creature'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC: a blue creature.',
});

const PHYREXIAN = singleFace({
  name: 'SYNTHETIC Phyrexian Drake',
  manaCost: ['1', 'U/P'],
  types: ['creature'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC: a blue creature with a Phyrexian symbol.',
});

const INSIGHT = singleFace({
  name: 'SYNTHETIC Blue Insight',
  manaCost: ['U'],
  types: ['instant'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'SYNTHETIC: draw a card.',
  spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
});

const pending = (g: ScenarioGame) => g.state.pending as unknown as Record<string, unknown>;
const tappedIslands = (g: ScenarioGame) =>
  g.find({ name: 'Island' }).filter((o) => o.tapped).length;

describe('payLifeColorReduction (CR 118.8, 601.2b, 601.2f)', () => {
  test('the definitions are valid', () => {
    for (const card of [DEFILER, DRAKE, PHYREXIAN, INSIGHT]) expect(validateCard(card)).toEqual([]);
  });

  test('a blue permanent spell asks; paying 2 life takes {U} off, so {1}{U}{U} is paid with two lands', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(DRAKE)
      .seat(0)
      .hand(DRAKE.name)
      .battlefield(DEFILER.name, 'Island', 'Island', 'Island')
      .build();
    g.act(0).cast(DRAKE.name);
    g.expect.pending('confirmOptional', 0);
    expect(pending(g).purpose).toBe('payLifeColorReduction');
    expect(pending(g).subject).toBe(g.id(DEFILER.name));
    g.act(0).accept();
    g.act(0).payAuto();
    g.expect.life(0, 38);
    expect(tappedIslands(g)).toBe(2);
    g.passAll();
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 0 });
  });

  test('the cast option answers the question: declined, the full cost is paid and no life', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(DRAKE)
      .seat(0)
      .hand(DRAKE.name)
      .battlefield(DEFILER.name, 'Island', 'Island', 'Island')
      .build();
    g.act(0).cast(DRAKE.name, { lifeForReduction: false, pay: true });
    g.expect.life(0, 40);
    expect(tappedIslands(g)).toBe(3);
    g.passAll();
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 0 });
  });

  test('with only two lands the spell is castable, and declining cannot be chosen: the life is recorded as paid', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(DRAKE)
      .seat(0)
      .hand(DRAKE.name)
      .battlefield(DEFILER.name, 'Island', 'Island')
      .build();
    g.expect.legal(0, { cast: DRAKE.name });
    g.act(0).cast(DRAKE.name, { lifeForReduction: true, pay: true });
    g.expect.life(0, 38);
    g.passAll();
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 0 });
  });

  test('a Phyrexian symbol of the color is reduced (CR 118.7f)', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(PHYREXIAN)
      .seat(0)
      .hand(PHYREXIAN.name)
      .battlefield(DEFILER.name, 'Mountain')
      .build();
    g.act(0).cast(PHYREXIAN.name, { lifeForReduction: true, pay: true });
    g.expect.life(0, 38);
    g.passAll();
    g.expect.zone(PHYREXIAN.name, 'battlefield', { seat: 0 });
  });

  test('a blue instant is no permanent spell: nothing is asked', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(INSIGHT)
      .seat(0)
      .hand(INSIGHT.name)
      .battlefield(DEFILER.name, 'Island')
      .build();
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.expect.life(0, 40);
    g.expect.stack([INSIGHT.name]);
  });

  test('a spell of another color is not asked about and not reduced', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .seat(0)
      .hand('Grizzly Bears')
      .battlefield(DEFILER.name, 'Forest')
      .build();
    g.expect.illegal(0, { cast: 'Grizzly Bears' });
  });

  test("an opponent's blue permanent spell is not asked about: the cost is for the controller's spells", () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(DRAKE)
      .seat(0)
      .battlefield(DEFILER.name)
      .seat(1)
      .hand(DRAKE.name)
      .battlefield('Island', 'Island')
      .at('precombatMain', { active: 1 })
      .build();
    g.expect.illegal(1, { cast: DRAKE.name });
  });

  test('with less life than the payment nothing is asked (CR 119.4)', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(DRAKE)
      .seat(0)
      .life(1)
      .hand(DRAKE.name)
      .battlefield(DEFILER.name, 'Island', 'Island', 'Island')
      .build();
    g.act(0).cast(DRAKE.name, { pay: true });
    g.expect.life(0, 1);
    g.passAll();
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 0 });
  });

  test('two such permanents: each is its own additional cost, asked once each, and both reductions apply', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(DRAKE)
      .seat(0)
      .hand(DRAKE.name)
      .battlefield(DEFILER.name, DEFILER.name, 'Island')
      .build();
    g.act(0).cast(DRAKE.name, { lifeForReduction: true, pay: true });
    g.expect.life(0, 36);
    g.passAll();
    g.expect.zone(DRAKE.name, 'battlefield', { seat: 0 });
  });

  test('cancelling rewinds the cast and pays no life (CR 733)', () => {
    const g = scenario({ seats: 3 })
      .define(DEFILER)
      .define(DRAKE)
      .seat(0)
      .hand(DRAKE.name)
      .battlefield(DEFILER.name, 'Island', 'Island', 'Island')
      .build();
    g.act(0).cast(DRAKE.name);
    g.act(0).cancel();
    g.expect.zone(DRAKE.name, 'hand', { seat: 0 });
    g.expect.life(0, 40);
  });
});
