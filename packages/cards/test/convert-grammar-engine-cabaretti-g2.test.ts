// Cabaretti Cacophony deck, group 2 (issue 172): the REAL cards of the golden corpus read through the grammar only (no override) and played through applyAction.
// Master of Ceremonies: "each opponent chooses money, friends, or secrets", then "for each player who chose money, you and that player each create a Treasure token" and the two
// like it (CR 101.4: each opponent chooses in turn order, the active player first; CR 608.2c, 608.2d, 111.10a, 121.1), with two, three and four seats.
// Cabaretti Confluence: "Choose three. You may choose the same mode more than once." (CR 700.2d) with a token copy that gains haste and is sacrificed at the next end step (CR 707.2,
// 111.2, 603.7), "Exile target artifact or enchantment", and "Creatures target player controls get +1/+1 and gain first strike until end of turn" (CR 115.1, 611.2).
// The creature and artifact bodies are real engine fixtures (Grizzly Bears, Giant Spider, Sol Ring).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const MASTER = real('Master of Ceremonies');
const CONFLUENCE = real('Cabaretti Confluence');
const FILLER = Array.from({ length: 12 }, () => 'Plains');
const CITIZEN = 'Citizen';

describe('Master of Ceremonies', () => {
  test('the card is valid and chooses among the three words', () => {
    expect(validateCard(MASTER)).toEqual([]);
    const text = JSON.stringify(MASTER.faces[0]);
    expect(text).toContain('"money","friends","secrets"');
    expect(text).toContain('eachPlayerWhoChose');
  });

  /** The Master of seat 1 (its controller's upkeep is turn 2); every seat has a library to draw from. */
  function table(seats: 2 | 3 | 4) {
    let b = scenario({ seats }).define(MASTER);
    for (let seat = 0; seat < seats; seat += 1) {
      b = b
        .seat(seat)
        .life(20)
        .battlefield(...(seat === 1 ? [MASTER.name] : []))
        .library(...FILLER);
    }
    return b.at('precombatMain', { active: 0 }).build();
  }

  test('two seats: money gives each of you a Treasure', () => {
    const g = table(2);
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('money');
    g.expect.zone('Treasure', 'battlefield', { seat: 1, count: 1 });
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('two seats: friends gives each of you a Citizen token', () => {
    const g = table(2);
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    g.act(0).chooseOption('friends');
    g.expect.zone(CITIZEN, 'battlefield', { seat: 1, count: 1 });
    g.expect.zone(CITIZEN, 'battlefield', { seat: 0, count: 1 });
    g.expect.pt({ name: CITIZEN, seat: 0 }, 1, 1);
    g.expect.invariants();
  });

  test('two seats: secrets has each of you draw a card', () => {
    const g = table(2);
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    g.act(0).chooseOption('secrets');
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.invariants();
  });

  test('four seats: the controller gets one reward for each opponent, each opponent only for their own choice', () => {
    const g = table(4);
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    // seat 1 is the active player and the controller: the opponents choose in turn order after them.
    g.expect.pending('chooseOption', 2);
    g.act(2).chooseOption('money');
    g.expect.pending('chooseOption', 3);
    g.act(3).chooseOption('money');
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('secrets');
    // two chose money: two Treasures for the controller and one each for them; one chose secrets: a card each for seat 1 and seat 0.
    g.expect.zone('Treasure', 'battlefield', { seat: 1, count: 2 });
    g.expect.zone('Treasure', 'battlefield', { seat: 2, count: 1 });
    g.expect.zone('Treasure', 'battlefield', { seat: 3, count: 1 });
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 0 });
    g.expect.handSize(1, 1);
    g.expect.handSize(0, 1);
    g.expect.handSize(2, 0);
    g.expect.handSize(3, 0);
    g.expect.invariants();
  });

  test('three seats: friends and secrets split between the opponents', () => {
    const g = table(3);
    g.advanceTo('upkeep', { turn: 2 });
    g.passAll();
    g.act(2).chooseOption('friends');
    g.act(0).chooseOption('secrets');
    g.expect.zone(CITIZEN, 'battlefield', { seat: 1, count: 1 });
    g.expect.zone(CITIZEN, 'battlefield', { seat: 2, count: 1 });
    g.expect.zone(CITIZEN, 'battlefield', { seat: 0, count: 0 });
    g.expect.handSize(1, 1);
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });
});

describe('Cabaretti Confluence', () => {
  const BEARS = 'Grizzly Bears';
  const SPIDER = 'Giant Spider';
  const SOL_RING = 'Sol Ring';
  const COPY = 0;
  const EXILE = 1;
  const PUMP = 2;

  function game() {
    return scenario({ seats: 2 })
      .define(CONFLUENCE)
      .seat(0)
      .hand(CONFLUENCE.name)
      .battlefield(BEARS)
      .pool('RGWWWW')
      .library(...FILLER)
      .seat(1)
      .battlefield(SOL_RING, SPIDER)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('the card reads as a repeatable choice of three of three modes', () => {
    expect(validateCard(CONFLUENCE)).toEqual([]);
    const spell = CONFLUENCE.faces[0]?.spell;
    expect(spell?.chooseModes).toEqual({ min: 3, max: 3, repeatable: true });
    expect(spell?.modes).toHaveLength(3);
  });

  test('copy, exile, pump: a hasty token copy that is sacrificed at the end step, the artifact exiled, your creatures stronger', () => {
    const g = game();
    g.act(0).cast(CONFLUENCE.name).modes(COPY, EXILE, PUMP);
    g.act(0).chooseTargets(BEARS, SOL_RING, { player: 0 }).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 2 });
    g.expect.zone(SOL_RING, 'exile', { seat: 1 });
    // each of the two Bears (the token was made before the pump resolved) is 3/3 with first strike.
    for (const nth of [0, 1]) {
      g.expect.pt({ name: BEARS, nth }, 3, 3);
      g.expect.derived(
        { name: BEARS, nth },
        { keywords: nth === 0 ? ['firstStrike'] : ['firstStrike', 'haste'] },
      );
    }
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('the first mode twice on the same creature makes two hasty copies; both are sacrificed', () => {
    const g = game();
    g.act(0).cast(CONFLUENCE.name).modes(COPY, COPY, PUMP);
    g.act(0).chooseTargets(BEARS, BEARS, { player: 1 }).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 3 });
    // the pump hit the creatures of seat 1 only.
    g.expect.pt(SPIDER, 3, 5);
    g.expect.derived(SPIDER, { keywords: ['reach', 'firstStrike'] });
    for (const nth of [0, 1, 2]) {
      g.expect.pt({ name: BEARS, nth }, 2, 2);
      g.expect.derived({ name: BEARS, nth }, { keywords: nth === 0 ? [] : ['haste'] });
    }
    g.advanceTo('end');
    // two sacrifice triggers of the two tokens (CR 603.3b): the order does not matter.
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('the third mode three times: each repetition is +1/+1 and first strike on its own', () => {
    const g = game();
    g.act(0).cast(CONFLUENCE.name).modes(PUMP, PUMP, PUMP);
    g.act(0).chooseTargets({ player: 1 }, { player: 1 }, { player: 0 }).payAuto();
    g.passAll();
    g.expect.pt(SPIDER, 4, 6);
    g.expect.derived(SPIDER, { keywords: ['reach', 'firstStrike'] });
    g.expect.pt(BEARS, 3, 3);
    g.expect.derived(BEARS, { keywords: ['firstStrike'] });
    g.expect.invariants();
  });
});
