// The Chaos Incarnate deck: the REAL Oracle text of Reign of the Pit, Indulgent Tormentor and Dredge the Mire (the corpus's golden.jsonl) goes through the grammar with no override, is
// defined in an engine scenario with three seats and is played through applyAction. Pins: CR 101.4 (APNAP choices), CR 701.21a (Sacrifice), CR 608.2h (the creatures as they last were),
// CR 118.12a (a cost paid to stop an instruction), CR 118.3 (a cost that cannot be paid), CR 404.1 (Graveyard), CR 110.2a (the controller of what an effect puts onto the battlefield).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const ELVES = 'Llanowar Elves'; // 1/1
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ANGEL = 'Serra Angel'; // 4/4
const LIBRARY = Array.from({ length: 8 }, () => 'Swamp');

describe('Reign of the Pit: "Each player sacrifices a creature of their choice. Create an X/X black Demon creature token with flying, where X is the total power of the creatures sacrificed this way."', () => {
  const reign = real('Reign of the Pit');

  const board = (mine: readonly string[], one: readonly string[], two: readonly string[]) => {
    const b = scenario({ seats: 3 })
      .define(reign)
      .seat(0)
      .library(...LIBRARY);
    b.hand(reign.name).pool('BBBBBB');
    for (const name of mine) b.battlefield(name);
    const s1 = b.seat(1).library(...LIBRARY);
    for (const name of one) s1.battlefield(name);
    const s2 = s1.seat(2).library(...LIBRARY);
    for (const name of two) s2.battlefield(name);
    return s2.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('every player sacrifices a creature in APNAP order and the Demon has the total of their powers (1 + 2 + 4 = 7)', () => {
    const g = board([ELVES, SPIDER], [BEARS], [ANGEL]);
    g.act(0).cast(reign.name, { pay: true });
    g.passAll();
    // Seat 0 has two creatures, so they choose; the others have one each.
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents(ELVES);
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 2 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone('Demon', 'battlefield', { seat: 0 });
    g.expect.pt('Demon', 7, 7);
    g.expect.invariants();
  });

  test('a player with no creature sacrifices nothing and adds nothing (2 + 4 = 6)', () => {
    const g = board([BEARS], [], [ANGEL]);
    g.act(0).cast(reign.name, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 2 });
    g.expect.pt('Demon', 6, 6);
    g.expect.invariants();
  });

  test('with no creature anywhere the Demon is 0/0 and does not stay (CR 704.5f)', () => {
    const g = board([], [], []);
    g.act(0).cast(reign.name, { pay: true });
    g.passAll();
    g.expect.noObject('Demon', { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('the Demon is a black Demon with flying', () => {
    const def = reign.faces[0]?.spell?.effect;
    expect(JSON.stringify(def)).toContain('"total":true');
    expect(JSON.stringify(def)).toContain('flying');
  });
});

describe('the total of the creatures sacrificed this way is read as the words say', () => {
  const probe = (text: string) =>
    parseOnly(spellCard('SYNTHETIC Total Probe', text, { type: 'Sorcery' }));
  const SAC = 'Each player sacrifices a creature of their choice.';

  test('"the total power of the creatures sacrificed this way" is the sum, not the greatest', () => {
    const card = probe(
      `${SAC} You gain life equal to the total power of the creatures sacrificed this way.`,
    );
    expect(card.support.status).toBe('supported');
    expect(JSON.stringify(card.definition.faces[0]?.spell?.effect)).toContain(
      '"kind":"greatestAmongSacrificed","stat":"power","total":true',
    );
  });

  test('the greatest power keeps its own reading, and a total with no sacrifice before it is refused', () => {
    const greatest = probe(
      `${SAC} You gain life equal to the greatest power among creatures sacrificed this way.`,
    );
    expect(greatest.support.status).toBe('supported');
    expect(JSON.stringify(greatest.definition.faces[0]?.spell?.effect)).not.toContain('total');
    const none = probe(
      'You gain life equal to the total power of the creatures sacrificed this way.',
    );
    expect(none.support.status).toBe('unsupported');
  });
});

describe('Indulgent Tormentor: "At the beginning of your upkeep, draw a card unless target opponent sacrifices a creature of their choice or pays 3 life."', () => {
  const tormentor = real('Indulgent Tormentor');
  const NAME = tormentor.name;

  const board = (theirs: readonly string[], life = 20) => {
    const b = scenario({ seats: 3 })
      .define(tormentor)
      .seat(0)
      .library('Island', 'Island', 'Island', 'Island')
      .battlefield(NAME)
      .seat(1)
      .life(life)
      .library(...LIBRARY);
    for (const name of theirs) b.battlefield(name);
    const g = b
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('upkeep', { turn: 6 });
    return g;
  };

  test('the trigger targets an opponent (any of them, not a fixed one)', () => {
    const g = board([BEARS]);
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    // Seat 2 is the one asked, and has no creature, so only the life is offered.
    g.expect.pending('confirmOptional', 2);
  });

  test('sacrificing a creature stops the draw', () => {
    const g = board([BEARS, SPIDER]);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
    g.expect.life(1, 20);
    g.expect.invariants();
  });

  test('declining the sacrifice and paying 3 life stops the draw', () => {
    const g = board([BEARS]);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.life(1, 17);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone('Island', 'hand', { seat: 0, count: 0 });
    g.expect.invariants();
  });

  test('a player with no creature is asked about the life alone (CR 118.3), and declining it lets me draw', () => {
    const g = board([]);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.life(1, 20);
    g.expect.invariants();
  });

  test('declining both lets me draw, and nothing is paid', () => {
    const g = board([BEARS]);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.act(1).decline();
    g.act(1).decline();
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.life(1, 20);
    g.expect.invariants();
  });

  test('a player with no creature and less than 3 life cannot pay either, so nobody is asked and I draw', () => {
    const g = board([], 2);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.zone('Island', 'hand', { seat: 0, count: 1 });
    g.expect.life(1, 2);
    g.expect.invariants();
  });
});

describe('the "or pays N life" of an unless is read only as it says', () => {
  const probe = (text: string) =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Unless Probe',
        manaCost: '{2}{B}',
        typeLine: 'Creature — Demon',
        oracleText: `At the beginning of your upkeep, ${text}`,
        power: '1',
        toughness: '1',
      }),
    );

  test('a target player who sacrifices a creature or pays life is an unlessPays with two ways to pay', () => {
    const card = probe('draw a card unless target player sacrifices a creature or pays 2 life.');
    expect(card.support.status).toBe('supported');
    expect(card.definition.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'unlessPays',
        player: { kind: 'target' },
        cost: [{ kind: 'sacrifice', what: { types: ['creature'] } }],
        orCosts: [[{ kind: 'payLife', amount: 2 }]],
      },
    });
  });

  test('another verb or a third way is not read', () => {
    for (const text of [
      'draw a card unless target opponent sacrifices a creature or pay 3 life.',
      'draw a card unless target opponent sacrifices a creature or pays 0 life.',
      // Torment of Hailfire reads "or discards a card"; a card of a kind is still not read.
      'draw a card unless target opponent sacrifices a creature or discards a creature card.',
      'draw a card unless target opponent sacrifices a creature or pays 3 life or pays {2}.',
    ]) {
      expect(probe(text).support.status, text).toBe('unsupported');
    }
  });
});

describe('Dredge the Mire: "Each opponent chooses a creature card in their graveyard. Put those cards onto the battlefield under your control."', () => {
  const dredge = real('Dredge the Mire');

  const board = (mine: readonly string[], one: readonly string[], two: readonly string[]) =>
    scenario({ seats: 3 })
      .define(dredge)
      .seat(0)
      .library(...LIBRARY)
      .hand(dredge.name)
      .pool('BBBB')
      .graveyard(...mine)
      .seat(1)
      .library(...LIBRARY)
      .graveyard(...one)
      .seat(2)
      .library(...LIBRARY)
      .graveyard(...two)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('each opponent chooses a creature card of their own graveyard and all of them enter under my control', () => {
    const g = board([SPIDER], [BEARS, ANGEL], [ELVES, 'Island']);
    g.act(0).cast(dredge.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: ANGEL, seat: 1 });
    // Seat 2 has one creature card (a land card is no creature card): nothing to choose.
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone('Island', 'graveyard', { seat: 2 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('an opponent with no creature card chooses nothing and the next one still does', () => {
    const g = board([], [], [BEARS, ANGEL]);
    g.act(0).cast(dredge.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: BEARS, seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('on an opponent’s turn the opponent whose turn it is chooses first (CR 101.4)', () => {
    const instant = parseOnly(
      spellCard(
        'SYNTHETIC Dredge Flash',
        'Each opponent chooses a creature card in their graveyard. Put those cards onto the battlefield under your control.',
        { type: 'Instant', manaCost: '{B}' },
      ),
    ).definition;
    const g = scenario({ seats: 3 })
      .define(instant)
      .seat(0)
      .library(...LIBRARY)
      .hand(instant.name)
      .pool('B')
      .seat(1)
      .library(...LIBRARY)
      .graveyard(BEARS, ANGEL)
      .seat(2)
      .library(...LIBRARY)
      .graveyard(ELVES, SPIDER)
      .at('precombatMain', { active: 2, turn: 3 })
      .build();
    g.pass(2);
    g.act(0).cast(instant.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: SPIDER, seat: 2 });
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: ANGEL, seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('two sentences are one instruction, and another number, graveyard or destination is not read', () => {
    for (const text of [
      'Each opponent chooses a creature card in their graveyard.',
      'Each opponent chooses a creature card in their graveyard. Put those cards into your hand.',
      'Each player chooses a creature card in their graveyard. Put those cards onto the battlefield under your control.',
    ]) {
      expect(
        parseOnly(spellCard('SYNTHETIC Dredge Probe', text, { type: 'Sorcery' })).support.status,
        text,
      ).toBe('unsupported');
    }
  });
});
