// Ajani Unrelenting (deck support, Sac It All): the real Oracle text read by the parser with no override, and played through applyAction.
// Pins: CR 606.2 (loyalty abilities), 602.2 and 603.2 (a trigger on activation goes on the stack above the ability), 111.1 and 111.4 (a token's characteristics and name),
// 109.1 (what "each creature except for tokens you control" says), 611.2c (a continuous effect from a resolving ability affects the objects at that time).
// Ruling (2026-08-21, unverified here: no Scryfall access): the Cadet is created before the loyalty ability resolves, so the +1 reaches it.
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { NO_OVERRIDES, parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { read } from './parser-p5-helpers';

const NAME = 'Ajani Unrelenting';
const TEXT = [
  'Whenever you activate a loyalty ability, create a 2/2 colorless Wizard Soldier creature token named Cadet.',
  '+1: Creatures you control get +1/+0 and gain haste until end of turn.',
  '−2: Discard your hand, then draw a card for each creature you control.',
  '−3: ~ deals 4 damage to each creature except for tokens you control.',
].join('\n');

function ajani(): CardDefinition {
  return parsed(NAME, 'Legendary Planeswalker — Ajani', TEXT, {
    manaCost: '{4}{R}{R}',
    loyalty: '5',
  });
}

const BEARS = 'Grizzly Bears';

describe('the real text', () => {
  test('imports as supported with nothing unparsed and no override', () => {
    const imported = parseOnly(
      syntheticCard({
        name: NAME,
        typeLine: 'Legendary Planeswalker — Ajani',
        manaCost: '{4}{R}{R}',
        oracleText: TEXT.replaceAll('~', NAME),
        loyalty: '5',
      }),
    );
    expect(NO_OVERRIDES).toBeDefined();
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });

  test('the trigger is an activation of a loyalty ability that makes the named token', () => {
    const [trigger] = ajani().faces[0]?.abilities ?? [];
    expect(trigger).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'activatesAbility', who: 'you', loyalty: true },
      effect: {
        kind: 'createToken',
        count: 1,
        token: {
          kind: 'custom',
          definition: {
            name: 'Cadet',
            types: ['creature'],
            subtypes: ['Wizard', 'Soldier'],
            colors: [],
            power: 2,
            toughness: 2,
          },
        },
      },
    });
  });

  test('the -3 hits every creature that is not a token you control', () => {
    const abilities = ajani().faces[0]?.abilities ?? [];
    expect(abilities[3]).toMatchObject({
      kind: 'activated',
      cost: [{ kind: 'loyalty', change: -3 }],
      effect: {
        kind: 'dealDamage',
        amount: 4,
        to: {
          kind: 'each',
          filter: {
            types: ['creature'],
            anyOf: [{ token: false }, { controller: 'opponent' }],
          },
        },
      },
    });
  });
});

describe('the grammar', () => {
  test('another actor reads as the engine event with that actor', () => {
    const opp = read(
      'Whenever an opponent activates a loyalty ability, you draw a card.',
      'enchantment',
    );
    expect(opp.unparsed).toEqual([]);
    expect(opp.abilities[0]).toMatchObject({
      trigger: { kind: 'activatesAbility', who: 'opponent', loyalty: true },
    });
  });

  test('near misses are not read', () => {
    for (const text of [
      'Whenever you activate a loyalty ability of a planeswalker, you draw a card.',
      'Whenever you activated a loyalty ability, you draw a card.',
      'Whenever you activate loyalty abilities, you draw a card.',
      'Whenever you activate a loyalty ability or cast a spell, you draw a card.',
    ]) {
      const parsedText = read(text, 'enchantment');
      expect(parsedText.abilities, text).toEqual([]);
      expect(parsedText.unparsed.length, text).toBeGreaterThan(0);
    }
    for (const text of [
      'Ajani deals 4 damage to each creature except for tokens.',
      'Ajani deals 4 damage to each creature you control except for tokens you control.',
      'Ajani deals 4 damage to each creature except for tokens you control and artifacts.',
    ]) {
      const parsedText = read(text, 'sorcery');
      expect(parsedText.spell, text).toBeNull();
    }
  });
});

describe('played through the engine', () => {
  const build = (seats: 2 | 3 = 2) => {
    let b = scenario({ seats })
      .define(ajani())
      .seat(0)
      .library('Plains', { count: 10 })
      .hand('Island', 'Island', 'Island')
      .battlefield(NAME, { label: 'ajani' })
      .battlefield(BEARS, { label: 'mine' });
    for (let s = 1; s < seats; s += 1) {
      b = b.seat(s as 1 | 2).library('Plains', { count: 10 });
      b = b.battlefield(BEARS, { label: `theirs${s}` });
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('the +1: the Cadet is made before the ability resolves, so it gets +1/+0 and haste too', () => {
    const g = build();
    g.act(0).activate('ajani', { ability: 1 });
    g.expect.counters('ajani', { loyalty: 6 });
    // The trigger is put on the stack above the loyalty ability and resolves first (CR 603.3b).
    g.expect.stack([`${NAME} (ability)`, `${NAME} (ability)`]);
    g.passAll();
    g.expect.zone('Cadet', 'battlefield', { seat: 0 });
    g.expect.stack([]);
    g.expect.pt('Cadet', 3, 2);
    g.expect.derived('Cadet', {
      types: ['creature'],
      subtypes: ['Wizard', 'Soldier'],
      colors: [],
      keywords: ['haste'],
    });
    g.expect.pt('mine', 3, 2);
    g.expect.pt('theirs1', 2, 2);
    g.expect.invariants();
  });

  test('the -2: the Cadet counts for the creatures drawn for, after the hand is discarded', () => {
    const g = build();
    g.act(0).activate('ajani', { ability: 2 });
    g.passAll();
    g.expect.zone('Island', 'graveyard', { seat: 0, count: 3 });
    // Grizzly Bears and the Cadet: two cards.
    g.expect.handSize(0, 2);
    g.expect.counters('ajani', { loyalty: 3 });
    g.expect.invariants();
  });

  test.each([2, 3] as const)(
    'the -3 at %i seats: my token is spared, my other creatures and every opponent creature take 4',
    (seats) => {
      const g = build(seats);
      g.act(0).activate('ajani', { ability: 3 });
      g.passAll();
      g.expect.zone('Cadet', 'battlefield', { seat: 0 });
      g.expect.damage('Cadet', 0);
      g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
      g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 });
      if (seats === 3) g.expect.zone(BEARS, 'graveyard', { seat: 2, count: 1 });
      g.expect.noObject(BEARS, { zone: 'battlefield' });
      g.expect.counters('ajani', { loyalty: 2 });
      g.expect.invariants();
    },
  );

  test('an opponent activating a loyalty ability of their own makes no Cadet for me', () => {
    const g = scenario()
      .define(ajani())
      .seat(0)
      .battlefield(NAME)
      .seat(1)
      .battlefield('SYNTHETIC Loyalty Walker')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).activate('SYNTHETIC Loyalty Walker', { ability: 0 });
    g.passAll();
    g.expect.noObject('Cadet');
  });
});
