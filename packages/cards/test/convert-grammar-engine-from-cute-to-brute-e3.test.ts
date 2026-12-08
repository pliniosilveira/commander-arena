// From Cute to Brute deck, group E3. The cards are SYNTHETIC: their names are made up and the abilities carry the Oracle wording of the real cards (read from the golden corpus). Each goes
// through the grammar with no override, is defined in an engine scenario and is played through applyAction. Pins: CR 400.7 and 110.2 (entered under your control this turn), CR 122.1
// (counters), CR 120.3 (damage), CR 603.10a (leaves-the-battlefield look back).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

function golden(
  name: string,
  typeLine: string,
  oracleText: string,
  stats: { power: string; toughness: string } | null,
  manaCost = '{1}',
): GoldenCard {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: [],
    edhrecRank: null,
    faces: [
      {
        name,
        manaCost,
        typeLine,
        oracleText,
        power: stats?.power ?? null,
        toughness: stats?.toughness ?? null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
}

function imported(card: GoldenCard): CardDefinition {
  const result = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(result.support.unparsed, card.name).toEqual([]);
  expect(result.support.status, card.name).toBe('supported');
  return result.definition;
}

const STATS = { power: '1', toughness: '1' };
const body = (name: string, power = '1', toughness = '1') =>
  imported(golden(name, 'Creature — Bear', '', { power, toughness }, '{1}'));

describe('put a +1/+1 counter on each creature that entered the battlefield under your control this turn', () => {
  const COACH = 'SYNTHETIC Entry Coach';
  const OLD = 'SYNTHETIC Veteran';
  const NEW = 'SYNTHETIC Newcomer';
  const THEIRS = 'SYNTHETIC Rival Newcomer';
  const coach = imported(
    golden(
      COACH,
      'Legendary Creature — Bird Cleric',
      '{T}: Put a +1/+1 counter on each creature that entered the battlefield under your control this turn.',
      STATS,
    ),
  );

  test('the nodes are valid', () => {
    expect(validateCard(coach)).toEqual([]);
    expect(JSON.stringify(coach.faces[0]?.abilities)).toContain('"enteredUnderYourControl":true');
  });

  test('played: only the creatures that came in under your control this turn get a counter', () => {
    const g = scenario()
      .define(coach)
      .define(body(OLD))
      .define(body(NEW))
      .define(body(THEIRS))
      .seat(0)
      .hand(NEW)
      .battlefield('Forest', COACH, OLD)
      .seat(1)
      .hand(THEIRS)
      .battlefield('Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NEW, { pay: true });
    g.passAll();
    g.act(0).activate(COACH);
    g.passAll();
    g.expect.counters(NEW, { '+1/+1': 1 });
    g.expect.counters(OLD, {});
    g.expect.counters(COACH, {});
    g.expect.invariants();
  });
});

describe('put a +1/+1 counter on another target creature, then ~ deals 2 damage to that creature', () => {
  const EMB = 'SYNTHETIC Counter Warlock';
  const BIG = 'SYNTHETIC Sturdy Ally';
  const SMALL = 'SYNTHETIC Frail Ally';
  const FOE = 'SYNTHETIC Frail Foe';
  const warlock = imported(
    golden(
      EMB,
      'Legendary Creature — Human Warlock',
      '{T}: Put a +1/+1 counter on another target creature, then ~ deals 2 damage to that creature.\nWhenever a creature you control with a +1/+1 counter on it dies, draw a card.',
      { power: '4', toughness: '4' },
    ),
  );
  const setup = () =>
    scenario()
      .define(warlock)
      .define(body(BIG, '2', '4'))
      .define(body(SMALL))
      .define(body(FOE))
      .seat(0)
      .library('Plains', 'Plains', 'Plains')
      .battlefield(EMB, BIG, SMALL)
      .seat(1)
      .library('Plains', 'Plains')
      .battlefield(FOE)
      .at('precombatMain', { active: 0 })
      .build();

  test('the nodes are valid', () => {
    expect(validateCard(warlock)).toEqual([]);
  });

  test('played: the counter goes on first, so a 2/4 survives with the counter and damage', () => {
    const g = setup();
    g.act(0).activate(EMB, { targets: [{ name: BIG }] });
    g.passAll();
    g.expect.counters(BIG, { '+1/+1': 1 });
    g.expect.zone(BIG, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('played: your creature with a counter that dies draws a card', () => {
    const g = setup();
    g.act(0).activate(EMB, { targets: [{ name: SMALL }] });
    g.passAll();
    g.expect.zone(SMALL, 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('played: an opponent creature that dies does not draw you a card', () => {
    const g = setup();
    g.act(0).activate(EMB, { targets: [{ name: FOE }] });
    g.passAll();
    g.expect.zone(FOE, 'graveyard', { seat: 1 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });
});

describe('draw a card, then exile a card from your hand; if cards with five or more different mana values are exiled with ~, gain 5 life, untap ~, and transform it', () => {
  const FRONT = 'SYNTHETIC Dawn Gateway';
  const BACK = 'SYNTHETIC Dawn Sanctum';
  const card: GoldenCard = {
    oracleId: null,
    name: `${FRONT} // ${BACK}`,
    layout: 'transform',
    colorIdentity: [],
    edhrecRank: null,
    faces: [
      {
        name: FRONT,
        manaCost: '{2}',
        typeLine: 'Legendary Artifact',
        oracleText: `{1}, {T}: Draw a card, then exile a card from your hand. If cards with five or more different mana values are exiled with ${FRONT}, you gain 5 life, untap ${FRONT}, and transform it.`,
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: [],
      },
      {
        name: BACK,
        manaCost: '',
        typeLine: 'Legendary Land',
        oracleText: '{T}: Add X mana of any one color, where X is your life total.',
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
  const gateway = imported(card);
  const costed = (name: string, cost: string) =>
    imported(golden(name, 'Creature — Bear', '', STATS, cost));
  const HAND = [
    ['SYNTHETIC Card One', '{1}'],
    ['SYNTHETIC Card Two', '{2}'],
    ['SYNTHETIC Card Three', '{3}'],
    ['SYNTHETIC Card Four', '{4}'],
    ['SYNTHETIC Card Five', '{5}'],
    ['SYNTHETIC Card Two Again', '{1}{1}'],
  ] as const;

  const build = () => {
    let b = scenario().define(gateway);
    for (const [name, cost] of HAND) b = b.define(costed(name, cost));
    return b
      .seat(0)
      .handSizeMax(30)
      .hand(...HAND.map(([name]) => name))
      .library('Plains', { count: 12 })
      .battlefield(gateway.name, { label: 'gate' })
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Plains', { count: 12 })
      .at('precombatMain', { active: 0 })
      .build();
  };

  /** Activate, draw, and exile the named card from the hand; then untap by passing two turns around the table. */
  const exileOne = (g: ReturnType<typeof build>, name: string) => {
    g.act(0).activate(gateway.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(name);
  };
  const nextOwnTurn = (g: ReturnType<typeof build>) => {
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
  };

  test('the nodes are valid, and the same ability exiles and reads the exile', () => {
    expect(validateCard(gateway)).toEqual([]);
    const text = JSON.stringify(gateway.faces[0]?.abilities);
    expect(text).toContain('"linked":true');
    expect(text).toContain('"exiledWithSource":true');
    expect(text).toContain('"kind":"differentManaValuesAmong"');
  });

  test('four different mana values do not transform it; the fifth does, gaining 5 life and untapping it', () => {
    const g = build();
    const names = HAND.map(([name]) => name);
    for (const name of names.slice(0, 4)) {
      exileOne(g, name);
      g.expect.tapped(gateway.name);
      g.expect.life(0, 40);
      nextOwnTurn(g);
    }
    expect(g.object('gate').face).toBe(0);
    exileOne(g, names[4] ?? '');
    expect(g.object('gate').face).toBe(1);
    g.expect.life(0, 45);
    g.expect.tapped(gateway.name, false);
    g.expect.invariants();
  });

  test('the land side adds as much mana of one color as its controller has life', () => {
    const g = scenario()
      .define(gateway)
      .seat(0)
      .life(7)
      .battlefield(gateway.name, { face: 1 })
      .seat(1)
      .library('Plains', { count: 3 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).tapForMana(gateway.name, { color: 'G' });
    g.expect.pool(0, { G: 7 });
    g.expect.invariants();
  });

  test('a card of a mana value already exiled does not count', () => {
    const g = build();
    const names = HAND.map(([name]) => name);
    for (const name of [...names.slice(0, 4), names[5] ?? '']) {
      exileOne(g, name);
      nextOwnTurn(g);
    }
    expect(g.object('gate').face).toBe(0);
    g.expect.life(0, 40);
  });
});
