// Buster Sword (top-1000 group G2), read from its real Oracle text and run by the engine: "Whenever equipped creature deals combat damage to a player, draw a card, then you may cast a spell
// from your hand with mana value less than or equal to that damage without paying its mana cost." The limit is the damage of the event that caused the trigger.
// Pins (read from the CR text): CR 510.2 (combat damage is dealt simultaneously), CR 603.2 (triggered abilities), CR 608.2g and 118.9 (casting a spell as an effect resolves without paying
// its mana cost), CR 202.3 (mana value), CR 305.1 (a land is played, never cast: it is no spell), CR 301.5 (Equipment).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const SWORD = real('Buster Sword');
const creature = (name: string, mana: string) =>
  parsed(`SYNTHETIC Parsed ${name}`, 'Creature — Beast', '', {
    manaCost: mana,
    colors: ['G'],
    power: '1',
    toughness: '1',
  });
// The carrier is a 0/4: with the Sword's +3/+2 it deals 3 combat damage.
const CARRIER = parsed('SYNTHETIC Parsed Carrier', 'Creature — Beast', '', {
  manaCost: '{G}',
  colors: ['G'],
  power: '0',
  toughness: '2',
});
const TWO = creature('Two Drop', '{1}{G}');
const THREE = creature('Three Drop', '{2}{G}');
const FOUR = creature('Four Drop', '{3}{G}');
const FILLER = Array.from({ length: 8 }, () => 'Forest');

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(SWORD as CardDefinition)).toEqual([]);
  });

  test('the parsed trigger draws, then casts a spell from the hand up to the damage', () => {
    const abilities = SWORD.faces[0]?.abilities ?? [];
    expect(abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'attached' }, to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'draw', player: { kind: 'you' }, count: 1 },
          {
            kind: 'castFree',
            objects: {
              kind: 'choose',
              filter: {
                zone: 'hand',
                notTypes: ['land'],
                manaValueAtMost: { kind: 'triggerDamage' },
              },
            },
          },
        ],
      },
    });
  });
});

describe('the grammar reads the damage limit and nothing near it (SYNTHETIC lines)', () => {
  const trigger = 'Whenever ~ deals combat damage to a player, ';
  test('that damage is read in the trigger of a combat damage event', () => {
    const [ability] = readAll(
      `${trigger}you may cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost.`,
      'creature',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      // The engine's `castFree` asks the controller, who may decline: the "you may" is that question.
      effect: { kind: 'castFree', objects: { kind: 'choose' } },
    });
  });

  test('without a damage event there is no damage: the card is not supported', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC No Damage',
        typeLine: 'Creature — Beast',
        manaCost: '{1}{G}',
        power: '1',
        toughness: '1',
        oracleText:
          'At the beginning of your upkeep, you may cast a spell from your hand with mana value less than or equal to that damage without paying its mana cost.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test.each([
    'you may cast a creature spell from your hand with mana value less than or equal to that damage without paying its mana cost.',
    'you may cast a spell from your graveyard with mana value less than or equal to that damage without paying its mana cost.',
    'you may cast a spell from your hand with mana value less than that damage without paying its mana cost.',
    'you may cast a spell from your hand with mana value less than or equal to that damage.',
  ])('another wording is dropped, never half read: %s', (text) => {
    expect(dropped(`${trigger}${text}`, 'creature')).toBeDefined();
  });
});

describe('Buster Sword is played', () => {
  const game = (hand: readonly CardDefinition[], seats: 2 | 3 | 4 = 2, drawn?: CardDefinition) => {
    let b = scenario({ seats })
      .define(SWORD)
      .define(CARRIER)
      .define(TWO)
      .define(THREE)
      .define(FOUR)
      .seat(0)
      .battlefield(CARRIER.name)
      .battlefield(SWORD.name, { attachedTo: CARRIER.name })
      .hand(...hand.map((c) => c.name), 'Forest')
      .library(...(drawn === undefined ? [] : [drawn.name]), ...FILLER)
      .seat(1)
      .library(...FILLER);
    if (seats > 2) b = b.seat(2).library(...FILLER);
    if (seats > 3) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };
  const attackWith = (g: ReturnType<typeof game>, target: 1 | 2 | 3) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(CARRIER.name, { player: target });
    g.advanceTo('combatDamage');
    g.passAll();
    // The trigger is on the stack now; it resolves.
    g.passAll();
  };

  test('the Sword is attached to the carrier first', () => {
    const g = scenario()
      .define(SWORD)
      .define(CARRIER)
      .seat(0)
      .battlefield(CARRIER.name)
      .battlefield(SWORD.name, { attachedTo: CARRIER.name })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.pt(CARRIER.name, 3, 4);
  });

  test.each([2, 3, 4] as const)(
    'at %i seats, 3 combat damage draws a card and offers the spells of mana value 3 or less, not a land and not a four drop (CR 510.2, 202.3)',
    (seats) => {
      const g = scenario({ seats })
        .define(SWORD)
        .define(CARRIER)
        .define(TWO)
        .define(THREE)
        .define(FOUR)
        .seat(0)
        .battlefield(CARRIER.name)
        .battlefield(SWORD.name, { attachedTo: CARRIER.name })
        .hand(TWO.name, THREE.name, FOUR.name, 'Forest')
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .at('precombatMain', { active: 0 })
        .build();
      const target = seats > 2 ? 2 : 1;
      attackWith(g, target);
      g.expect.life(target, 37);
      // One card was drawn, then the hand is offered: the three and the two, not the four, not the land.
      g.expect.handSize(0, 5);
      const d = g.state.pending;
      expect(d?.kind).toBe('chooseCards');
      const legal = d?.kind === 'chooseCards' ? d.legal : [];
      const hand = (name: string) => g.id({ name, zone: 'hand', seat: 0 });
      expect([...legal].sort()).toEqual([hand(TWO.name), hand(THREE.name)].sort());
      g.act(0).chooseCards(THREE.name);
      g.passAll();
      g.expect.zone(THREE.name, 'battlefield', { seat: 0 });
      g.expect.zone(FOUR.name, 'hand', { seat: 0 });
      g.expect.invariants();
    },
  );

  test('the card just drawn can be the spell cast (the draw comes first)', () => {
    const g = scenario()
      .define(SWORD)
      .define(CARRIER)
      .define(TWO)
      .seat(0)
      .battlefield(CARRIER.name)
      .battlefield(SWORD.name, { attachedTo: CARRIER.name })
      .library(TWO.name, ...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(CARRIER.name, { player: 1 });
    g.advanceTo('combatDamage');
    g.passAll();
    g.passAll();
    g.act(0).chooseCards(TWO.name);
    g.passAll();
    g.expect.zone(TWO.name, 'battlefield', { seat: 0 });
  });

  test('declining the cast keeps the hand', () => {
    const g = game([THREE]);
    attackWith(g, 1);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(THREE.name, 'hand', { seat: 0 });
    g.expect.life(1, 37);
  });

  test('with nothing in the hand that fits nothing is asked (a four drop and a land only)', () => {
    const g = game([FOUR]);
    attackWith(g, 1);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(FOUR.name, 'hand', { seat: 0 });
  });
});
