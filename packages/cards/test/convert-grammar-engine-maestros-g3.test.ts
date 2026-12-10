// The Maestros Massacre deck (issue 173), group 3: the REAL Oracle text of Clone Legion, Rekindling Phoenix, Mimic Vat and the first ability of Parnesse, the Subtle Brush goes
// through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction. Pins: CR 707.2 and 111.4 (a token that is a copy), CR 201.2 (a
// card named like the source), CR 607.2a (a card exiled with a permanent), CR 701.6 and 118.12a (counter unless a player pays).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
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
  return imported.definition;
}

const FILLER = Array.from({ length: 14 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';

const cloneLegion = real('Clone Legion');
const phoenix = real('Rekindling Phoenix');
const vat = real('Mimic Vat');
const CLONE = cloneLegion.name;
const PHOENIX = phoenix.name;
const VAT = vat.name;

type Game = ReturnType<ReturnType<typeof scenario>['build']>;
const onBattlefield = (g: Game, seat: 0 | 1, name: string) =>
  g.find({ name, zone: 'battlefield', seat });

describe('the real cards are valid', () => {
  test.each([cloneLegion, phoenix, vat])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Clone Legion: "For each creature target player controls, create a token that\'s a copy of that creature."', () => {
  test('one token copy for each creature of the target player, made by the caster (CR 707.2, 111.4)', () => {
    const g = scenario()
      .define(cloneLegion)
      .seat(0)
      .hand(CLONE)
      .battlefield('Island', { count: 9 })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .battlefield(ELVES)
      .battlefield('Plains')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(CLONE, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(onBattlefield(g, 0, BEARS)).toHaveLength(1);
    expect(onBattlefield(g, 0, ELVES)).toHaveLength(1);
    expect(onBattlefield(g, 0, 'Plains')).toHaveLength(0);
    // The originals stay with their controller.
    expect(onBattlefield(g, 1, BEARS)).toHaveLength(1);
    expect(onBattlefield(g, 1, ELVES)).toHaveLength(1);
  });

  test('a target player with no creature gives no token', () => {
    const g = scenario()
      .define(cloneLegion)
      .seat(0)
      .hand(CLONE)
      .battlefield('Island', { count: 9 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(CLONE, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(getView(g.state, 0).battlefield.filter((o) => o.name !== 'Island')).toHaveLength(0);
  });
});

describe('Rekindling Phoenix: the token returns the card named Rekindling Phoenix at the upkeep', () => {
  test('when it dies it leaves a 0/1 red Elemental; at the next upkeep the token is sacrificed and the Phoenix returns (CR 201.2, 701.21)', () => {
    const g = scenario()
      .define(phoenix)
      .seat(0)
      .battlefield(PHOENIX)
      .library(...FILLER)
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ name: PHOENIX }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(PHOENIX, 'graveyard', { seat: 0 });
    g.expect.pt({ name: 'Elemental', zone: 'battlefield', seat: 0 }, 0, 1);
    g.expect.derived({ name: 'Elemental', zone: 'battlefield', seat: 0 }, { colors: ['R'] });
    // Seat 0's next upkeep: the token's trigger targets the card named Rekindling Phoenix in the graveyard.
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    g.expect.zone(PHOENIX, 'battlefield', { seat: 0 });
    g.expect.noObject('Elemental', { zone: 'battlefield' });
    // "It gains haste until end of turn."
    expect(g.object({ name: PHOENIX, zone: 'battlefield', seat: 0 }).id).toBeDefined();
    g.expect.derived(
      { name: PHOENIX, zone: 'battlefield', seat: 0 },
      { keywords: ['flying', 'haste'] },
    );
  });

  test('only the card of that name returns: another card in the graveyard stays (CR 201.2)', () => {
    const g = scenario()
      .define(phoenix)
      .seat(0)
      .battlefield(PHOENIX)
      .graveyard(BEARS)
      .library(...FILLER)
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ name: PHOENIX }], pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(PHOENIX, 'battlefield', { seat: 0 });
  });
});

describe('Mimic Vat: Imprint, and the token copy of the card exiled with it', () => {
  const start = () =>
    scenario()
      .define(vat)
      .seat(0)
      .battlefield(VAT)
      .battlefield(BEARS)
      .battlefield(ELVES)
      .battlefield('Island', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .hand('Lightning Bolt', 'Lightning Bolt')
      .battlefield('Mountain', { count: 2 })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const bolt = (g: ReturnType<typeof start>, target: string) => {
    g.act(1).cast('Lightning Bolt[0]', { targets: [{ name: target }], pay: true });
    g.passAll();
  };

  test('a nontoken creature that dies may be exiled with it (CR 607.2a); declining leaves it in the graveyard', () => {
    const g = start();
    g.act(0).pass();
    bolt(g, BEARS);
    g.act(0).decline();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.noObject(BEARS, { zone: 'exile' });
  });

  test("exiling a second card returns the first to its owner's graveyard, and {3},{T} makes a hasty token copy of the card exiled that is exiled at the next end step", () => {
    const g = start();
    g.act(0).pass();
    bolt(g, BEARS);
    g.act(0).accept();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    // The second creature: the first card goes back to the graveyard.
    g.act(0).pass();
    bolt(g, ELVES);
    g.act(0).accept();
    g.expect.zone(ELVES, 'exile', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // {3}, {T}: a token that is a copy of Llanowar Elves, with haste.
    g.act(0).activate(VAT, { pay: true });
    g.passAll();
    const copy = g.find({ name: ELVES, zone: 'battlefield', seat: 0 });
    expect(copy).toHaveLength(1);
    g.expect.derived({ name: ELVES, zone: 'battlefield', seat: 0 }, { keywords: ['haste'] });
    // "Exile it at the beginning of the next end step."
    g.advanceTo('end');
    g.passAll();
    g.expect.noObject(ELVES, { zone: 'battlefield' });
    g.expect.zone(ELVES, 'exile', { seat: 0 });
  });

  test('with no card exiled with it the ability makes nothing', () => {
    const g = start();
    g.act(0).activate(VAT, { pay: true });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('a token that dies is not imprinted (nontoken only)', () => {
    const g = start();
    g.act(0).pass();
    bolt(g, BEARS);
    g.act(0).accept();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    // The token copy of it dies as well: it is a token, so the Vat is not asked.
    g.act(0).activate(VAT, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt[0]', {
      targets: [{ name: BEARS, seat: 0, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.zone(BEARS, 'exile', { seat: 0 });
  });
});

describe('Parnesse, the Subtle Brush, first ability: "counter that spell or ability unless that player pays 4 life"', () => {
  const parnesse = importCard(
    syntheticCard({
      name: 'SYNTHETIC Parnesse First Ability',
      manaCost: '{1}{U}{R}',
      typeLine: 'Legendary Creature — Human Wizard',
      oracleText:
        'Whenever you or a permanent you control becomes the target of a spell or ability an opponent controls, counter that spell or ability unless that player pays 4 life.',
      power: '2',
      toughness: '2',
    }),
    undefined,
    NO_OVERRIDES,
  );
  const PARNESSE = parnesse.definition.name;

  const start = () =>
    scenario()
      .define(parnesse.definition)
      .seat(0)
      .battlefield(PARNESSE)
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the ability is supported', () => {
    expect(parnesse.support.unparsed).toEqual([]);
    expect(parnesse.support.status).toBe('supported');
  });

  test('a spell of an opponent that targets a permanent you control is countered unless the opponent pays 4 life (CR 118.12a)', () => {
    const g = start();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ name: BEARS }], pay: true });
    g.passAll();
    // Seat 1 is asked to pay: paying lets the spell resolve.
    g.act(1).accept();
    g.passAll();
    g.expect.life(1, 36);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('declining the payment counters the spell', () => {
    const g = start();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ name: BEARS }], pay: true });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    g.expect.life(1, 40);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
  });

  test('it also triggers when the spell targets you, the player', () => {
    const g = start();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.act(1).decline();
    g.passAll();
    g.expect.life(0, 40);
  });
});

describe("Zndrsplt's Judgment: friend or foe for each player", () => {
  const judgment = real("Zndrsplt's Judgment");
  const J = judgment.name;
  test('the card is valid', () => expect(validateCard(judgment)).toEqual([]));

  function table(seats: 2 | 3 | 4) {
    let b = scenario({ seats }).define(judgment);
    for (let seat = 0; seat < seats; seat += 1) {
      b = b.seat(seat);
      if (seat === 0) b = b.hand(J).battlefield('Island', { count: 9 });
      b = b.battlefield(seat === 0 ? ELVES : BEARS).library(...FILLER);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  test('three seats: the caster answers for every player; friends copy their own creature, foes return one (CR 101.4, 111.2)', () => {
    const g = table(3);
    g.act(0).cast(J, { pay: true });
    g.passAll();
    g.act(0).chooseOption('friend'); // for seat 0
    g.act(0).chooseOption('foe'); // for seat 1
    g.act(0).chooseOption('friend'); // for seat 2
    g.act(0).choosePermanents({ name: ELVES, seat: 0 });
    g.act(2).choosePermanents({ name: BEARS, seat: 2 });
    expect(g.find({ name: ELVES, zone: 'battlefield', seat: 0 })).toHaveLength(2);
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 2 })).toHaveLength(2);
    // the token of a friend is theirs, not the caster's.
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(0);
    // the foe returned their creature to its owner's hand.
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(0);
    expect(g.find({ name: BEARS, zone: 'hand', seat: 1 })).toHaveLength(1);
  });
});

describe('Make an Example: each opponent separates their creatures into two piles', () => {
  const example = real('Make an Example');
  const E = example.name;
  test('the card is valid', () => expect(validateCard(example)).toEqual([]));

  test('three seats: every opponent separates, the caster picks a pile for each, each sacrifices it (CR 700.3, 701.21)', () => {
    let b = scenario({ seats: 3 }).define(example);
    b = b
      .seat(0)
      .hand(E)
      .battlefield('Swamp', { count: 4 })
      .battlefield(ELVES)
      .library(...FILLER);
    b = b
      .seat(1)
      .battlefield(BEARS)
      .battlefield('Serra Angel')
      .library(...FILLER);
    b = b
      .seat(2)
      .battlefield('Giant Spider')
      .library(...FILLER);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast(E, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 1);
    g.act(1).chooseCards({ name: BEARS, seat: 1 });
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards(); // all of seat 2's creatures in pile 2, pile 1 empty
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('pile2'); // seat 1: Serra Angel
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('pile2'); // seat 2: Giant Spider
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 1 })).toHaveLength(1);
    expect(g.find({ name: 'Serra Angel', zone: 'battlefield', seat: 1 })).toHaveLength(0);
    expect(g.find({ name: 'Giant Spider', zone: 'battlefield', seat: 2 })).toHaveLength(0);
    expect(g.find({ name: ELVES, zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});
