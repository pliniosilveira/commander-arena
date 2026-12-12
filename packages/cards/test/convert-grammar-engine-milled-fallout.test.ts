// The Mutant Menace deck, group "milled": the REAL Oracle text of Fraying Sanity, Glowing One, Infesting Radroach, Mirelurk Queen, Screeching Scorchbeast, The Wise Mothman, Tato Farmer,
// The Master, Transcendent and Raul, Trouble Shooter goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction.
// Pins: CR 701.17a (Mill: the cards one player mills in one instruction go to the graveyard together), CR 603.2c ("one or more" triggers once), CR 603.4 (an intervening "if"),
// CR 603.3d (a number that depends on the event is fixed as the trigger goes on the stack), CR 404.1 and 400.3 (a card put into a graveyard), CR 303.4m (an Aura that enchants a player),
// CR 614.12a-free zone change rules (a card that left a graveyard is a new object), CR 102.1 and 800.4 (each opponent in a game of three or four seats).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const LAND = 'Plains';
/** Top of the library first: two nonland cards, a land, a nonland card, then lands. */
const MIXED = [BEARS, BEARS, LAND, BEARS, LAND, LAND, LAND, LAND, LAND, LAND];
const LANDS = Array.from({ length: 10 }, () => LAND);

/** SYNTHETIC: "Target player mills three cards." */
const MILL_THREE = parsed('SYNTHETIC Parsed Grind', 'Instant', 'Target player mills three cards.', {
  manaCost: '{U}',
});
/** SYNTHETIC: "Each player mills two cards." */
const MILL_EACH = parsed('SYNTHETIC Parsed Churn', 'Instant', 'Each player mills two cards.', {
  manaCost: '{U}',
});

describe('the cards are valid and read as the rules say', () => {
  test.each([
    'Fraying Sanity',
    'Glowing One',
    'Infesting Radroach',
    'Mirelurk Queen',
    'Screeching Scorchbeast',
    'The Wise Mothman',
    'Tato Farmer',
    'The Master, Transcendent',
    'Raul, Trouble Shooter',
  ])('%s', (name) => {
    expect(validateCard(real(name))).toEqual([]);
  });

  test('the shapes of the mill triggers and their amounts', () => {
    const abilities = (name: string) => real(name).faces[0]?.abilities ?? [];
    expect(abilities('Glowing One')[2]).toMatchObject({
      trigger: { kind: 'milled', who: 'any', filter: { notTypes: ['land'] }, perCard: true },
    });
    expect(abilities('Infesting Radroach')[2]).toMatchObject({
      effect: { kind: 'gainRad', amount: { kind: 'triggerDamage' } },
    });
    expect(abilities('Infesting Radroach')[3]).toMatchObject({
      trigger: { kind: 'milled', who: 'opponent', perCard: true },
      optional: true,
      interveningIf: { kind: 'thisInYourGraveyard' },
      functionsIn: 'graveyard',
    });
    expect(abilities('Mirelurk Queen')[2]).toMatchObject({
      trigger: { kind: 'milled', who: 'any', together: true },
      oncePerTurn: true,
    });
    expect(abilities('Screeching Scorchbeast')[3]).toMatchObject({
      trigger: { kind: 'milled', together: true },
      optional: true,
      doOnlyOnceEachTurn: true,
      effect: { kind: 'createToken', count: { kind: 'triggerDamage' } },
    });
    expect(abilities('The Wise Mothman')[3]).toMatchObject({
      targets: [{ upToTriggerAmount: true }],
    });
    expect(abilities('Raul, Trouble Shooter')[0]).toEqual({
      kind: 'static',
      static: { kind: 'playFromGraveyardOnceEachTurn', cast: {}, milledThisTurn: true },
    });
    expect(abilities('Fraying Sanity')[1]).toMatchObject({
      trigger: { kind: 'endStep', whose: 'each' },
      effect: {
        kind: 'mill',
        player: { kind: 'enchantedPlayer' },
        count: { kind: 'cardsToGraveyardThisTurn', anywhere: 'enchantedPlayer' },
      },
    });
  });
});

/** A table of `seats` where seat 0 has `cards` on the battlefield and every seat has `library`. */
function table(seats: 2 | 3 | 4, defs: readonly CardDefinition[], battlefield: readonly string[]) {
  let s = scenario({ seats });
  for (const d of defs) s = s.define(d);
  let b = s.seat(0).hand(MILL_THREE.name, MILL_EACH.name).battlefield('Island', { count: 4 });
  for (const card of battlefield) b = b.battlefield(card);
  return b;
}

describe('Glowing One: "Whenever a player mills a nonland card, you gain 1 life."', () => {
  const one = real('Glowing One');
  const start = (seats: 2 | 3 | 4) => {
    let s = table(seats, [one, MILL_THREE, MILL_EACH], [one.name]).library(...LANDS);
    for (let seat = 1; seat < seats; seat += 1) s = s.seat(seat).library(...MIXED);
    return s.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('it triggers once for each nonland card milled, whoever mills them', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = start(seats);
      g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
      g.passAll();
      // Grizzly Bears, Grizzly Bears, Plains: two nonland cards.
      g.expect.life(0, 42);
      g.expect.librarySize(1, 7);
    }
  });

  test('a land card is not a nonland card, and every player that mills counts', () => {
    const g = start(3);
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    // Seat 0 mills two lands, seats 1 and 2 two Grizzly Bears each.
    g.expect.life(0, 44);
    g.expect.invariants();
  });
});

describe('Infesting Radroach: the return from the graveyard', () => {
  const roach = real('Infesting Radroach');
  const start = (seats: 2 | 3 | 4, where: 'graveyard' | 'battlefield') => {
    let s = table(
      seats,
      [roach, MILL_THREE, MILL_EACH],
      where === 'battlefield' ? [roach.name] : [],
    );
    s = s.library(...LANDS);
    if (where === 'graveyard') s = s.graveyard(roach.name);
    for (let seat = 1; seat < seats; seat += 1) s = s.seat(seat).library(...MIXED);
    return s.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('an opponent milling a nonland card lets its controller return it from the graveyard', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = start(seats, 'graveyard');
      g.act(0).cast(MILL_THREE.name, { targets: [{ player: seats - 1 }], pay: true });
      g.passAll();
      g.act(0).accept();
      g.passAll();
      g.expect.zone(roach.name, 'hand');
      g.expect.invariants();
    }
  });

  test('it can be declined, and it does nothing from the battlefield', () => {
    const declined = start(2, 'graveyard');
    declined.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    declined.passAll();
    declined.act(0).decline();
    declined.passAll();
    declined.expect.zone(roach.name, 'graveyard');
    const onField = start(2, 'battlefield');
    onField.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    onField.passAll();
    onField.expect.zone(roach.name, 'battlefield');
  });

  test('its own controller milling nonland cards does not return it', () => {
    const g = start(2, 'graveyard');
    g.act(0).cast(MILL_THREE.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.zone(roach.name, 'graveyard');
  });
});

describe('Mirelurk Queen: "Whenever one or more nonland cards are milled, draw a card, then put a +1/+1 counter. Once each turn."', () => {
  const queen = real('Mirelurk Queen');
  const start = (seats: 2 | 3 | 4) => {
    let s = table(seats, [queen, MILL_THREE, MILL_EACH], [queen.name]).library(...MIXED);
    for (let seat = 1; seat < seats; seat += 1) s = s.seat(seat).library(...MIXED);
    return s.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('every player that mills in one instruction is one event, once each turn', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = start(seats);
      g.act(0).cast(MILL_EACH.name, { pay: true });
      g.passAll();
      g.expect.counters(queen.name, { '+1/+1': 1 });
      // Two mills of the queen's controller: the spell leaves the hand, one card is drawn.
      g.expect.handSize(0, 2);
      g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
      g.passAll();
      g.expect.counters(queen.name, { '+1/+1': 1 });
    }
  });

  test('lands alone do not trigger it', () => {
    const g = scenario({ seats: 2 })
      .define(queen)
      .define(MILL_THREE)
      .seat(0)
      .hand(MILL_THREE.name)
      .battlefield('Island', { count: 3 })
      .battlefield(queen.name)
      .library(...LANDS)
      .seat(1)
      .library(...LANDS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.counters(queen.name, {});
  });
});

describe('Screeching Scorchbeast: "you may create that many 2/2 black Zombie Mutant creature tokens"', () => {
  const beast = real('Screeching Scorchbeast');
  const start = (seats: 2 | 3 | 4) => {
    let s = table(seats, [beast, MILL_THREE, MILL_EACH], [beast.name]).library(...MIXED);
    for (let seat = 1; seat < seats; seat += 1) s = s.seat(seat).library(...MIXED);
    return s.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('as many tokens as nonland cards were milled in the event, once each turn', () => {
    for (const seats of [2, 3, 4] as const) {
      const g = start(seats);
      g.act(0).cast(MILL_EACH.name, { pay: true });
      g.passAll();
      g.act(0).accept();
      g.passAll();
      // Each of the seats mills Grizzly Bears, Grizzly Bears: two nonland cards each.
      g.expect.zone('Zombie Mutant', 'battlefield', { count: 2 * seats });
    }
  });

  test('the second event of the turn does nothing, and the offer can be declined', () => {
    const g = start(2);
    g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Zombie Mutant', 'battlefield', { count: 2 });
    g.act(0).cast(MILL_EACH.name, { pay: true });
    g.passAll();
    g.expect.zone('Zombie Mutant', 'battlefield', { count: 2 });
  });
});

describe('The Wise Mothman: "up to X target creatures, where X is the number of nonland cards milled this way"', () => {
  const moth = real('The Wise Mothman');
  const start = (seats: 2 | 3 | 4) => {
    let s = table(seats, [moth, MILL_THREE, MILL_EACH], [moth.name, BEARS, BEARS, BEARS]).library(
      ...LANDS,
    );
    for (let seat = 1; seat < seats; seat += 1) s = s.seat(seat).library(...MIXED);
    return s.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('the slot takes up to as many targets as nonland cards were milled', () => {
    const g = start(2);
    g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // Two nonland cards: two creatures can get a counter.
    g.act(0).chooseTargets(
      { name: BEARS, zone: 'battlefield', nth: 0 },
      { name: BEARS, zone: 'battlefield', nth: 1 },
    );
    g.passAll();
    g.expect.counters({ name: BEARS, zone: 'battlefield', nth: 0 }, { '+1/+1': 1 });
    g.expect.counters({ name: BEARS, zone: 'battlefield', nth: 1 }, { '+1/+1': 1 });
    g.expect.counters({ name: BEARS, zone: 'battlefield', nth: 2 }, {});
  });
});

describe('Raul, Trouble Shooter: "you may cast a spell from among cards in your graveyard that were milled this turn"', () => {
  const raul = real('Raul, Trouble Shooter');
  const start = (seats: 2 | 3 | 4) => {
    let s = scenario({ seats })
      .define(raul)
      .seat(0)
      .battlefield(raul.name)
      .battlefield('Mountain', { count: 6 })
      .graveyard('Lightning Bolt', { label: 'old bolt' })
      .library('Lightning Bolt', { label: 'milled bolt' })
      .library(...LANDS);
    for (let seat = 1; seat < seats; seat += 1) s = s.seat(seat).library(...LANDS);
    return s.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('a card milled this turn can be cast, a card that was already there cannot', () => {
    const g = start(2);
    g.act(0).activate(raul.name, { pay: true });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { count: 2 });
    g.expect.illegal(0, { cast: 'old bolt' });
    g.expect.legal(0, { cast: 'milled bolt' });
  });
});

describe('Tato Farmer and The Master: a card milled this turn from a graveyard', () => {
  const farmer = real('Tato Farmer');
  const master = real('The Master, Transcendent');

  const startFarmer = () =>
    scenario({ seats: 2 })
      .define(farmer)
      .define(MILL_THREE)
      .seat(0)
      .hand(MILL_THREE.name)
      .battlefield('Island', { count: 3 })
      .battlefield(farmer.name)
      .library(...LANDS)
      .seat(1)
      .graveyard('Forest')
      .library(LAND, BEARS, BEARS, ...LANDS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('Tato Farmer puts a land milled this turn onto the battlefield tapped under your control', () => {
    const g = startFarmer();
    g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).activate(farmer.name, { targets: [{ name: LAND, zone: 'graveyard' }] });
    g.passAll();
    g.expect.zone(LAND, 'battlefield', { seat: 0 });
    g.expect.tapped({ name: LAND, zone: 'battlefield' });
    g.expect.zone('Forest', 'graveyard');
  });

  test('a land that was already in the graveyard is not a target', () => {
    const g = startFarmer();
    g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(() =>
      g.act(0).activate(farmer.name, { targets: [{ name: 'Forest', zone: 'graveyard' }] }),
    ).toThrow();
  });

  test('The Master makes a creature milled this turn a green Mutant 3/3 under your control', () => {
    const g = scenario({ seats: 2 })
      .define(master)
      .define(MILL_THREE)
      .seat(0)
      .hand(MILL_THREE.name)
      .battlefield('Island', { count: 3 })
      .battlefield(master.name)
      .library(...LANDS)
      .seat(1)
      .library(BEARS, LAND, LAND, ...LANDS)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).activate(master.name, { targets: [{ name: BEARS, zone: 'graveyard' }] });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.pt(BEARS, 3, 3);
  });
});

describe('Fraying Sanity: "enchanted player mills X cards, where X is the number of cards put into their graveyard from anywhere this turn"', () => {
  const sanity = real('Fraying Sanity');

  test('at each end step the enchanted player mills as many cards as went to their graveyard', () => {
    for (const seats of [2, 3, 4] as const) {
      let s = scenario({ seats })
        .define(sanity)
        .define(MILL_THREE)
        .seat(0)
        .hand(sanity.name, MILL_THREE.name)
        .battlefield('Island', { count: 6 })
        .library(...LANDS);
      for (let seat = 1; seat < seats; seat += 1) s = s.seat(seat).library(...LANDS);
      const g = s.at('precombatMain', { active: 0, turn: 3 }).build();
      g.act(0).cast(sanity.name, { targets: [{ player: 1 }], pay: true });
      g.passAll();
      g.act(0).cast(MILL_THREE.name, { targets: [{ player: 1 }], pay: true });
      g.passAll();
      g.expect.librarySize(1, 7);
      g.advanceTo('end', { turn: 3 });
      g.passAll();
      // Three cards were put into their graveyard this turn: they mill three more.
      g.expect.librarySize(1, 4);
      for (let seat = 2; seat < seats; seat += 1) g.expect.librarySize(seat, 10);
      g.expect.invariants();
    }
  });
});
