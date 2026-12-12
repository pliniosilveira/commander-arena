// The Landing Party deck, group A (strange new worlds): the REAL Oracle text of each card (the corpus's golden.jsonl, taken from the issue) goes through the grammar as a card with
// no override, is defined in an engine scenario and is played through applyAction. The shared count is "the number of differently named lands you control" (CR 201.2, 205.4).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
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
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 12 }, () => 'Island');
const christine = real('Christine Chapel, Combat Medic');
const arex = real('Lt. Arex, Ever-Adapting');
const scott = real('Chief Montgomery Scott');
const spock = real('Commander Spock');
const uhura = real('Lieutenant Nyota Uhura');
const clone = real('Colossal Clone Master');

test.each([
  ['Christine', christine],
  ['Arex', arex],
  ['Scott', scott],
  ['Spock', spock],
  ['Uhura', uhura],
  ['Colossal Clone Master', clone],
] as const)('%s is a valid card', (_n, card) => {
  expect(validateCard(card)).toEqual([]);
});

describe('differently named lands (CR 201.2)', () => {
  test('Arex: power and toughness count the names, not the lands', () => {
    const g = scenario()
      .define(arex)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Island')
      .battlefield('Island')
      .battlefield('Forest')
      .battlefield(arex.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0 })
      .build();
    // Island and Forest of its controller; the opponent's Mountain is not counted
    g.expect.pt(arex.name, 2, 2);
    g.expect.invariants();
  });

  test('Arex: no lands is 0/0 and the creature dies', () => {
    const g = scenario()
      .define(arex)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(arex.name)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.pass();
    g.expect.zone(arex.name, 'graveyard', { seat: 0 });
  });

  test('Christine: enters and gains life equal to the names, then grows by two counters', () => {
    const g = scenario()
      .define(christine)
      .seat(0)
      .library(...LIBRARY)
      .hand(christine.name)
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(christine.name, { pay: true });
    g.passAll();
    g.expect.life(0, 42);
    g.expect.counters(christine.name, { '+1/+1': 2 });
    g.expect.pt(christine.name, 4, 4);
    g.expect.invariants();
  });
});

describe('Lt. Arex: draw three, then up to three lands from hand tapped', () => {
  function build() {
    return scenario()
      .define(arex)
      .seat(0)
      .library('Mountain', 'Swamp', 'Plains', ...LIBRARY)
      .hand(arex.name)
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Island')
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('the lands chosen enter tapped and count as new names', () => {
    const g = build();
    g.act(0).cast(arex.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
    g.act(0).chooseCards('Mountain', 'Swamp', 'Plains');
    g.expect.zone('Mountain', 'battlefield', { seat: 0, count: 1 });
    g.expect.tapped('Mountain');
    g.expect.tapped('Swamp');
    g.expect.pt(arex.name, 5, 5);
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('declining every land (up to three) leaves them in the hand', () => {
    const g = build();
    g.act(0).cast(arex.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.handSize(0, 3);
    g.expect.pt(arex.name, 2, 2);
  });
});

describe('Commander Spock: reveal the top card when it attacks', () => {
  function build(top: string[], lands: string[]) {
    let s = scenario()
      .define(spock)
      .seat(0)
      .library(...top, ...LIBRARY);
    s = s.battlefield(spock.name);
    for (const land of lands) s = s.battlefield(land);
    return s
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }
  function attack(g: ReturnType<typeof build>) {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: spock.name }]);
  }

  test('a card with mana value at most the names is cast free, and nothing is drawn', () => {
    const g = build(['Grizzly Bears'], ['Forest', 'Island']);
    attack(g);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('a card that is too expensive stays on top and is drawn', () => {
    const g = build(['Grizzly Bears'], ['Forest']);
    attack(g);
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a land card may be put onto the battlefield tapped, and then the next card is not drawn', () => {
    const g = build(['Mountain', 'Plains'], ['Forest']);
    attack(g);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
    g.expect.tapped('Mountain');
    g.expect.handSize(0, 0);
    g.expect.invariants();
  });

  test('declining the land leaves it on top, so it is drawn', () => {
    const g = build(['Mountain', 'Plains'], ['Forest']);
    attack(g);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Mountain', 'hand', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Lieutenant Nyota Uhura: exile X from a library, cast an instant or sorcery, rest to the bottom', () => {
  function build() {
    return scenario({ seats: 3 })
      .define(uhura)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(uhura.name)
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Island')
      .battlefield('Island')
      .battlefield('Island')
      .seat(1)
      .library('Grizzly Bears', 'Lightning Bolt', 'Plains', ...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  }

  test('with three seats: X cards of the chosen opponent, the instant is cast free, the rest go to the bottom', () => {
    const g = build();
    g.act(0).activate(uhura.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: 'Lightning Bolt', zone: 'exile', seat: 1 });
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    // X is 2 (Forest, Island): Grizzly Bears and Lightning Bolt were exiled
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'library', { seat: 1 });
    g.expect.zone('Plains', 'library', { seat: 1 });
    g.expect.librarySize(1, 14);
    g.expect.life(2, 37);
    g.expect.librarySize(2, 12);
    g.expect.invariants();
  });
});

describe('Chief Montgomery Scott: a creature from the hand with X +1/+1 counters', () => {
  test('the creature enters with one additional counter per name (3 names)', () => {
    const g = scenario()
      .define(scott)
      .seat(0)
      .library(...LIBRARY)
      .hand('Grizzly Bears')
      .battlefield(scott.name)
      .battlefield('Forest')
      .battlefield('Forest')
      .battlefield('Island')
      .battlefield('Island')
      .battlefield('Mountain')
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(scott.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.counters('Grizzly Bears', { '+1/+1': 3 });
    g.expect.pt('Grizzly Bears', 5, 5);
    g.expect.invariants();
  });
});

describe('Colossal Clone Master: a copy that is not legendary and counts the names', () => {
  test('copies a legendary creature, loses legendary and has the count as its power and toughness', () => {
    const g = scenario()
      .define(clone)
      .define(arex)
      .seat(0)
      .library(...LIBRARY)
      .hand(clone.name)
      .battlefield('Island')
      .battlefield('Island')
      .battlefield('Island')
      .battlefield('Island')
      .battlefield('Island')
      .battlefield('Forest')
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Plains')
      .battlefield(arex.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(clone.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: arex.name, zone: 'battlefield', seat: 1 });
    g.expect.derived(clone.name, { supertypes: [], subtypes: ['Edosian', 'Officer'] });
    // the copy's own count: Island, Forest and Mountain
    g.expect.pt(clone.name, 3, 3);
    g.expect.invariants();
  });
});
