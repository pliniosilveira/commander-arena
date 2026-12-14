// The Ancient One and Matzalantli, the Great Door // The Core: the REAL Oracle text of the corpus's golden.jsonl goes through the grammar as cards with no override, is defined in an
// engine scenario and played through applyAction, so the nodes the parser writes are what the engine runs. Every scenario has three seats.
// Rules pinned: CR 508.1a and 509.1a (a creature that can't attack or block unless a condition holds), CR 404.1 (the graveyard), CR 110.4a and 205.2a (permanent cards and permanent types:
// only the types a permanent can have are counted), CR 603.12 (the reflexive ability of "When you discard a card this way"), CR 202.3 (the mana value of the card discarded), CR 701.17a
// (mill), CR 602.5b ("Activate only if"), CR 701.27 (transform). The CR text file is not in this tree, so the numbers are the ones the code already cites.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ANCIENT = 'The Ancient One';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const SPIDER = 'Giant Spider';
const RING = 'Sol Ring';
const AURA = 'SYNTHETIC Drowsy Aura';
const SCOUT = 'SYNTHETIC Doomed Scout'; // an artifact creature
const LIB = Array.from({ length: 20 }, () => 'Plains');

const ancient = real(ANCIENT);
const matz = real('Matzalantli, the Great Door // The Core');
const MATZ = matz.name; // the name of the definition: both faces

describe('the cards are read completely', () => {
  test('both are valid', () => {
    expect(validateCard(ancient)).toEqual([]);
    expect(validateCard(matz)).toEqual([]);
  });

  test('descend 8 is a restriction lifted by eight permanent cards in the graveyard', () => {
    expect(ancient.faces[0]?.abilities[0]).toMatchObject({
      kind: 'static',
      static: {
        kind: 'restrictionUnless',
        restrictions: ['cantAttack', 'cantBlock'],
        unless: { kind: 'amountIs', compare: { cmp: 'atLeast', value: 8 } },
      },
    });
  });

  test('the discard makes a reflexive ability that mills the mana value of the card discarded', () => {
    expect(ancient.faces[0]?.abilities[1]).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'draw' },
          { kind: 'discard' },
          {
            kind: 'reflexive',
            ifThisWay: 'discarded',
            targets: [{ what: { kind: 'player' } }],
            effect: { kind: 'mill', count: { kind: 'thisWay', what: 'discardedValue' } },
          },
        ],
      },
    });
  });

  test('the transform ability is limited to four permanent types among the graveyard cards', () => {
    expect(matz.faces[0]?.abilities[1]).toMatchObject({
      kind: 'activated',
      effect: { kind: 'transform' },
      activateOnlyIf: {
        kind: 'amountIs',
        amount: { kind: 'cardTypesAmong', permanentOnly: true },
        compare: { cmp: 'atLeast', value: 4 },
      },
    });
  });
});

describe('The Ancient One: Descend 8 (CR 508.1a, 509.1a, 404.1)', () => {
  const attackGame = (graveyard: readonly string[]): ScenarioGame => {
    const g = scenario({ seats: 3 })
      .define(ancient)
      .seat(0)
      .library(...LIB)
      .battlefield(ANCIENT)
      .graveyard(...graveyard)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  };
  const seven = Array.from({ length: 7 }, () => 'Island');

  test('seven permanent cards: it can not attack', () => {
    const g = attackGame(seven);
    g.expect.canAttack(ANCIENT, false);
  });

  test('instants and sorceries are no permanent cards: seven and a Bolt are still seven', () => {
    const g = attackGame([...seven, BOLT]);
    g.expect.canAttack(ANCIENT, false);
  });

  test('eight permanent cards of any kind: it attacks', () => {
    const g = attackGame([...seven, BEARS]);
    g.expect.canAttack(ANCIENT, true);
    expect(g.act(0).try.declareAttackers([{ attacker: ANCIENT, target: { player: 2 } }]).ok).toBe(
      true,
    );
  });

  test("only the controller's graveyard counts", () => {
    const g = scenario({ seats: 3 })
      .define(ancient)
      .seat(0)
      .library(...LIB)
      .battlefield(ANCIENT)
      .graveyard(...seven)
      .seat(1)
      .library(...LIB)
      .graveyard('Island', 'Island')
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.canAttack(ANCIENT, false);
  });

  test('it can not block with seven, and can with eight', () => {
    const blockGame = (graveyard: readonly string[]): ScenarioGame => {
      const g = scenario({ seats: 3 })
        .define(ancient)
        .seat(0)
        .library(...LIB)
        .battlefield(BEARS)
        .seat(1)
        .library(...LIB)
        .battlefield(ANCIENT)
        .graveyard(...graveyard)
        .seat(2)
        .library(...LIB)
        .at('precombatMain', { active: 0 })
        .build();
      g.advanceTo('declareAttackers');
      g.act(0).attack(BEARS, { player: 1 });
      g.advanceTo('declareBlockers');
      return g;
    };
    // With no creature able to block, the declare blockers decision is never asked.
    expect(blockGame(seven).state.pending?.kind).not.toBe('declareBlockers');
    const able = blockGame([...seven, 'Island']);
    const d = able.state.pending;
    expect(d?.kind).toBe('declareBlockers');
    if (d?.kind === 'declareBlockers') {
      const candidate = d.candidates.find((c) => c.blocker === able.id(ANCIENT));
      expect(candidate?.canBlock).toContain(able.id(BEARS));
    }
  });
});

describe('The Ancient One: draw, discard, and mill by its mana value (CR 603.12, 202.3, 701.17a)', () => {
  const abilityGame = (hand: readonly string[]): ScenarioGame =>
    scenario({ seats: 3 })
      .define(ancient)
      .seat(0)
      .library(...LIB)
      .hand(...hand)
      .battlefield(ANCIENT, 'Island', 'Island', 'Swamp', 'Swamp')
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();

  test('the player the reflexive ability targets mills the mana value of the discarded card', () => {
    const g = abilityGame([SPIDER, BOLT]);
    g.act(0).activate(ANCIENT, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(SPIDER);
    // The reflexive ability goes on the stack and its controller chooses the target then (CR 603.3d, 603.12).
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.librarySize(2, 20 - 4);
    g.expect.librarySize(1, 20);
    g.expect.invariants();
  });

  test('the controller may mill themself', () => {
    const g = abilityGame([BOLT]);
    g.act(0).activate(ANCIENT, { pay: true });
    g.passAll();
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseTargets({ player: 0 });
    g.passAll();
    // One card was drawn, then three are milled (Lightning Bolt has mana value 1: {R}).
    g.expect.librarySize(0, 20 - 1 - 1);
  });

  test('a land has mana value 0: nothing is milled', () => {
    const g = abilityGame(['Island']);
    g.act(0).activate(ANCIENT, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Island');
    g.passAll();
    g.expect.librarySize(1, 20);
    g.expect.librarySize(2, 20);
  });
});

describe('Matzalantli: four permanent types among the cards of your graveyard (CR 110.4a, 205.2a)', () => {
  const doorGame = (graveyard: readonly string[]): ScenarioGame =>
    scenario({ seats: 3 })
      .define(matz)
      .seat(0)
      .library(...LIB)
      .battlefield(MATZ, 'Island', 'Island', 'Island', 'Island')
      .graveyard(...graveyard)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
  const offered = (g: ScenarioGame): boolean =>
    g
      .legalActions(0)
      .some((a) => a.kind === 'activate' && a.object === g.id(MATZ) && a.abilityIndex === 1);

  test('three permanent types: the ability is not offered', () => {
    expect(offered(doorGame(['Island', RING, BEARS, BEARS, 'Island']))).toBe(false);
  });

  test('an instant adds no permanent type: three and a Bolt are still three', () => {
    expect(offered(doorGame(['Island', RING, BEARS, BOLT]))).toBe(false);
  });

  test('a card with two types counts both: an artifact creature and a land are three', () => {
    expect(offered(doorGame(['Island', SCOUT]))).toBe(false);
    expect(offered(doorGame(['Island', SCOUT, AURA]))).toBe(true);
  });

  test('four permanent types: it transforms, still on the battlefield', () => {
    const g = doorGame(['Island', RING, BEARS, AURA]);
    expect(offered(g)).toBe(true);
    g.act(0).activate(MATZ, { ability: 1, pay: true });
    g.passAll();
    expect(g.object(MATZ).face).toBe(1);
    g.expect.zone(MATZ, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('only the controller graveyard counts', () => {
    const g = scenario({ seats: 3 })
      .define(matz)
      .seat(0)
      .library(...LIB)
      .battlefield(MATZ, 'Island', 'Island', 'Island', 'Island')
      .graveyard('Island', RING)
      .seat(1)
      .library(...LIB)
      .graveyard(BEARS, AURA)
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    expect(offered(g)).toBe(false);
  });
});

describe('The Core: the mana is the number of permanent cards in your graveyard', () => {
  test('X mana of one color, with X the permanent cards (a Bolt is none)', () => {
    const g = scenario({ seats: 3 })
      .define(matz)
      .seat(0)
      .library(...LIB)
      .battlefield(MATZ, { face: 1 })
      .graveyard('Island', RING, BEARS, BOLT)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).tapForMana(MATZ, { color: 'U' });
    g.expect.pool(0, { U: 3 });
  });
});
