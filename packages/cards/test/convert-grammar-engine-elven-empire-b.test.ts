// The Elven Empire deck, group B: the REAL Oracle text of Cultivator of Blades (an attack trigger that pumps the other attackers by its own power), Lys Alana Scarblade (a discard
// cost naming a creature type) and Marwyn, the Nurturer (a mana ability whose amount is its own power) read through the grammar as cards with no override, then played through
// applyAction. Pins: CR 508.1 (attack triggers), CR 603.5 (the "you may" is answered as the ability resolves), CR 611.2c (the affected set and X are fixed as it resolves),
// CR 208.1 (power), CR 701.9 (discard cost), CR 205.3m (creature types), CR 605.1a, 605.3b (mana abilities use no stack, the amount is read as they are activated).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves'; // 1/1 Elf Druid
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const cultivator = real('Cultivator of Blades');
const scarblade = real('Lys Alana Scarblade');
const marwyn = real('Marwyn, the Nurturer');

describe('the real cards are valid and have the engine shape', () => {
  test('every card validates', () => {
    for (const card of [cultivator, scarblade, marwyn]) expect(validateCard(card)).toEqual([]);
  });

  test('Cultivator: an optional attack trigger pumping the other attackers by its power', () => {
    expect(cultivator.faces[0]?.abilities[1]).toEqual({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'modifyPt',
        objects: {
          kind: 'each',
          filter: { zone: 'battlefield', types: ['creature'], other: true, attacking: true },
        },
        power: { kind: 'powerOf', of: { kind: 'this' } },
        toughness: { kind: 'powerOf', of: { kind: 'this' } },
        duration: 'untilEndOfTurn',
      },
      optional: true,
    });
  });

  test('Lys Alana: tap and discard an Elf card, -X/-X with X the Elves you control', () => {
    expect(scarblade.faces[0]?.abilities[0]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'tap' }, { kind: 'discard', count: 1, filter: { subtypes: ['Elf'] } }],
    });
  });

  test('Marwyn: a mana ability of {G} as many times as its power', () => {
    expect(marwyn.faces[0]?.abilities[1]).toEqual({
      kind: 'mana',
      cost: [{ kind: 'tap' }],
      production: { kind: 'fixed', mana: ['G'], times: { kind: 'powerOf', of: { kind: 'this' } } },
    });
  });
});

/** Declares the attackers; the "you may" is asked as the trigger resolves (CR 603.5), and answered then. */
function attack(
  g: ReturnType<ReturnType<typeof scenario>['build']>,
  attackers: readonly string[],
  answer: 'accept' | 'decline',
): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack(attackers);
  g.passAll();
  g.act(0)[answer]();
  g.passAll();
}

describe('Cultivator of Blades: other attacking creatures get +X/+X, X its power', () => {
  const start = (extra: (b: ReturnType<typeof scenario>) => void = () => {}) => {
    const s = scenario()
      .define(cultivator)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(cultivator.name, { label: 'cultivator' })
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(SPIDER, { label: 'spider' });
    extra(s);
    return s
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('accepted: each other attacker gets +X/+X, X the power as it resolves; a creature that stays home does not', () => {
    const g = start((s) => s.battlefield(ELVES, { label: 'elves' }));
    attack(g, ['cultivator', 'bears', 'spider'], 'accept');
    // The Cultivator is a 1/1: X is 1. It does not pump itself.
    g.expect.pt('cultivator', 1, 1);
    g.expect.pt('bears', 3, 3);
    g.expect.pt('spider', 3, 5);
    g.expect.pt('elves', 1, 1);
    g.expect.invariants();
  });

  test('X is the power it has: counters count (CR 208.1)', () => {
    const g = start();
    attack(g, ['cultivator', 'bears'], 'accept');
    g.expect.pt('bears', 3, 3);
  });

  test('with two +1/+1 counters the Cultivator is a 3/3 and X is 3', () => {
    const g = scenario()
      .define(cultivator)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(cultivator.name, { label: 'cultivator', counters: { '+1/+1': 2 } })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    attack(g, ['cultivator', 'bears'], 'accept');
    g.expect.pt('bears', 2 + 3, 2 + 3);
  });

  test('declined: nothing changes (the choice is made as the ability resolves)', () => {
    const g = start();
    attack(g, ['cultivator', 'bears'], 'decline');
    g.expect.pt('bears', 2, 2);
  });

  test('X is read from last-known information when the Cultivator has left the battlefield (CR 608.2h)', () => {
    const g = scenario()
      .define(cultivator)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(cultivator.name, { label: 'cultivator', counters: { '+1/+1': 1 } })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['cultivator', 'bears']);
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: ['cultivator'], pay: true });
    g.passAll();
    g.expect.zone(cultivator.name, 'graveyard', { seat: 0 });
    g.act(0).accept();
    g.passAll();
    // It was a 2/2 as it left: X is 2.
    g.expect.pt('bears', 4, 4);
  });

  test('a power of 0 or less gives +0/+0 (the ruling: X is 0 when the power is negative)', () => {
    const lowly = parsed(
      'SYNTHETIC Negative Cultivator',
      'Creature — Elf Artificer',
      "Whenever ~ attacks, you may have other attacking creatures get +X/+X until end of turn, where X is ~'s power.",
      { manaCost: '{1}{G}', power: '-1', toughness: '3', colors: ['G'] },
    );
    const g = scenario()
      .define(lowly)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(lowly.name, { label: 'lowly' })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    attack(g, ['lowly', 'bears'], 'accept');
    g.expect.pt('bears', 2, 2);
  });
});

describe('Lys Alana Scarblade: tap, discard an Elf card: target creature gets -X/-X', () => {
  const start = (hand: readonly string[]) =>
    scenario()
      .define(scarblade)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(scarblade.name, { label: 'scarblade' })
      .battlefield(ELVES, { label: 'elves' })
      .hand(...hand)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'spider' })
      .at('precombatMain', { active: 0 })
      .build();

  test('the Elf card goes to the graveyard as a cost; X is the Elves you control as it resolves, itself included', () => {
    const g = start([ELVES, BEARS]);
    g.act(0).activate(scarblade.name, { targets: ['spider'] });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.passAll();
    // Lys Alana and the Llanowar Elves on the battlefield: X is 2 (the discarded card is not on the battlefield).
    g.expect.pt('spider', 0, 2);
    g.expect.invariants();
  });

  test('a hand with no Elf card cannot pay the cost (CR 118.3)', () => {
    const g = start([BEARS]);
    expect(g.act(0).try.activate(scarblade.name).ok).toBe(false);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });

  test('with several cards to choose from, the player picks an Elf card', () => {
    const g = start([ELVES, ELVES, BEARS]);
    g.act(0).activate(scarblade.name, { targets: ['spider'] });
    g.act(0).chooseCards(`${ELVES}[0]`);
    g.passAll();
    g.expect.pt('spider', 0, 2);
    g.expect.zone(BEARS, 'hand', { seat: 0 });
  });
});

describe('Marwyn, the Nurturer: grows with each other Elf, taps for {G} equal to its power', () => {
  const start = (counters: number) =>
    scenario()
      .define(marwyn)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(marwyn.name, { label: 'marwyn', counters: { '+1/+1': counters } })
      .hand(ELVES)
      .battlefield('Forest')
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();

  test('tapping adds one {G} for each point of power, with no use of the stack (CR 605.3b)', () => {
    const g = start(2);
    g.act(0).tapForMana('marwyn');
    g.expect.pool(0, 'GGG');
    g.expect.stack([]);
  });

  test('a power of 1 adds {G}', () => {
    const g = start(0);
    g.act(0).tapForMana('marwyn');
    g.expect.pool(0, 'G');
  });

  test('another Elf entering puts a +1/+1 counter on Marwyn, and the mana grows', () => {
    const g = start(0);
    g.act(0).cast(ELVES, { pay: true });
    g.passAll();
    g.expect.counters('marwyn', { '+1/+1': 1 });
    g.act(0).tapForMana('marwyn');
    g.expect.pool(0, 'GG');
  });
});
