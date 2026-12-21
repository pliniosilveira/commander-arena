// Dispelling Exhale and Osseous Exhale (Narset deck, issue 1149): "As an additional cost to cast this spell, you may behold a Dragon." and a rider read when a Dragon was beheld. The REAL
// Oracle text (the corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction, with 3 seats where the payer matters.
// Pins: CR 701.4 (Behold), CR 118.8 and 601.2b (an optional additional cost, chosen as the spell is cast), CR 118.12a and 608.2d (the controller of the target spell decides whether to pay),
// CR 701.20a (the card revealed from the hand stays there), and the ruling that a Dragon that was beheld was beheld whatever happens to it later.
// The Dragon is SYNTHETIC (built by the grammar from invented text).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped } from './parser-p5-helpers';

const DISPELLING = real('Dispelling Exhale');
const OSSEOUS = real('Osseous Exhale');
const DRAGON: CardDefinition = parsed('SYNTHETIC Ember Whelp', 'Creature — Dragon', 'Flying', {
  manaCost: '{1}{R}',
  colors: ['R'],
  power: '2',
  toughness: '2',
});
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 6 }, () => 'Plains');

function pendingOf(g: ScenarioGame) {
  const d = g.state.pending;
  if (d === null) throw new Error('nothing pending');
  return d;
}

describe('the real cards, whole', () => {
  test('they are valid', () => {
    expect(validateCard(DISPELLING)).toEqual([]);
    expect(validateCard(OSSEOUS)).toEqual([]);
  });

  test('an optional behold of a Dragon; the counter asks {4} instead of {2} when one was beheld', () => {
    const face = DISPELLING.faces[0];
    expect(face?.additionalCosts).toEqual([
      { kind: 'behold', filter: { subtypes: ['Dragon'] }, optional: true },
    ]);
    expect(face?.spell?.effect).toMatchObject({
      kind: 'conditional',
      condition: { kind: 'additionalCostPaid' },
      effect: {
        kind: 'counterUnlessPays',
        objects: { kind: 'target', id: 't1' },
        cost: [{ kind: 'mana', symbols: ['4'] }],
      },
      else: {
        kind: 'counterUnlessPays',
        objects: { kind: 'target', id: 't1' },
        cost: [{ kind: 'mana', symbols: ['2'] }],
      },
    });
  });

  test('Osseous Exhale: 5 damage, then 2 life when a Dragon was beheld', () => {
    expect(OSSEOUS.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'dealDamage', amount: 5, to: { kind: 'target', id: 't1' } },
        {
          kind: 'conditional',
          condition: { kind: 'additionalCostPaid' },
          effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 2 },
        },
      ],
    });
  });
});

describe('Dispelling Exhale in a game of three', () => {
  /** Seat 2 casts Grizzly Bears with `forests` Forests (two pay for it); seat 1 holds the Exhale and two Islands, with `dragon` where it is. */
  const start = (forests: number, dragon: 'none' | 'battlefield' | 'hand') => {
    const b = scenario({ seats: 3 })
      .define(DISPELLING)
      .define(DRAGON)
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .hand(DISPELLING.name)
      .battlefield('Island', 'Island');
    if (dragon === 'battlefield') b.battlefield(DRAGON.name);
    if (dragon === 'hand') b.hand(DRAGON.name);
    const g = b
      .seat(2)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield(...Array.from({ length: forests }, () => 'Forest'))
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).cast(BEARS, { pay: true });
    g.act(2).pass();
    g.act(0).pass();
    g.act(1)
      .cast(DISPELLING.name, { targets: [{ name: BEARS, zone: 'stack' }] })
      .pay();
    return g;
  };

  test('no Dragon: nothing is asked, and the controller of the target spell is asked for {2}', () => {
    const g = start(6, 'none');
    g.expect.stack([DISPELLING.name, BEARS]);
    g.passAll();
    const d = pendingOf(g);
    expect(d).toMatchObject({ kind: 'confirmOptional', seat: 2, purpose: 'counterUnlessPays' });
    expect(d.kind === 'confirmOptional' ? d.cost : undefined).toEqual([
      { kind: 'mana', symbols: ['2'] },
    ]);
    g.act(2).accept();
    g.act(2).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });

  test('a Dragon on the battlefield is beheld: {4} instead, and the spell is countered when it cannot be paid', () => {
    const g = start(5, 'battlefield');
    const d = pendingOf(g);
    expect(d).toMatchObject({ kind: 'chooseCards', purpose: 'behold', min: 0, max: 1, seat: 1 });
    g.act(1).chooseCards({ name: DRAGON.name, zone: 'battlefield', seat: 1 });
    g.expect.stack([DISPELLING.name, BEARS]);
    g.passAll();
    // Three Forests are left untapped: {4} cannot be paid, so nobody is asked (CR 118.3).
    g.expect.eventLog([{ kind: 'countered' }]);
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.zone(DRAGON.name, 'battlefield', { seat: 1 });
  });

  test('a Dragon card revealed from the hand is beheld and stays there: the controller is asked for {4}', () => {
    const g = start(6, 'hand');
    g.act(1).chooseCards(DRAGON.name);
    g.expect.zone(DRAGON.name, 'hand', { seat: 1 });
    g.expect.eventLog([{ kind: 'cardsRevealed', from: 'hand' }, { kind: 'spellCast' }]);
    g.passAll();
    const d = pendingOf(g);
    expect(d.kind === 'confirmOptional' ? d.cost : undefined).toEqual([
      { kind: 'mana', symbols: ['4'] },
    ]);
    expect(d.seat).toBe(2);
    g.act(2).accept();
    g.act(2).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
  });

  test('declining the behold though a Dragon could be beheld: {2}', () => {
    const g = start(6, 'battlefield');
    g.act(1).chooseCards();
    g.passAll();
    const d = pendingOf(g);
    expect(d.kind === 'confirmOptional' ? d.cost : undefined).toEqual([
      { kind: 'mana', symbols: ['2'] },
    ]);
  });

  test('the Dragon that was beheld dies before the Exhale resolves: it was still beheld, {4} is asked', () => {
    const g = scenario({ seats: 3 })
      .define(DISPELLING)
      .define(DRAGON)
      .seat(0)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .hand(DISPELLING.name)
      .battlefield('Island', 'Island', DRAGON.name)
      .seat(2)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield(...Array.from({ length: 6 }, () => 'Forest'))
      .at('precombatMain', { active: 2 })
      .build();
    g.act(2).cast(BEARS, { pay: true });
    g.act(2).pass();
    g.act(0).pass();
    g.act(1)
      .cast(DISPELLING.name, { targets: [{ name: BEARS, zone: 'stack' }] })
      .pay();
    g.act(1).chooseCards({ name: DRAGON.name, zone: 'battlefield', seat: 1 });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast('Lightning Bolt', { targets: [DRAGON.name], pay: true });
    g.passAll();
    g.expect.zone(DRAGON.name, 'graveyard', { seat: 1 });
    g.passAll();
    const d = pendingOf(g);
    expect(d).toMatchObject({ kind: 'confirmOptional', seat: 2, purpose: 'counterUnlessPays' });
    expect(d.kind === 'confirmOptional' ? d.cost : undefined).toEqual([
      { kind: 'mana', symbols: ['4'] },
    ]);
  });
});

describe('Osseous Exhale', () => {
  test('only an attacking or blocking creature is a target', () => {
    const g = scenario({ seats: 3 })
      .define(OSSEOUS)
      .seat(0)
      .library(...LIBRARY)
      .hand(OSSEOUS.name)
      .battlefield('Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).pass();
    g.expect.illegal(0, { cast: OSSEOUS.name });
  });

  test.each([
    [true, 42],
    [false, 40],
  ])('beheld %s: the attacker takes 5 damage, and the caster has %i life', (behold, life) => {
    const g = scenario({ seats: 3 })
      .define(OSSEOUS)
      .define(DRAGON)
      .seat(0)
      .library(...LIBRARY)
      .hand(OSSEOUS.name, DRAGON.name)
      .battlefield('Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 0 });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0)
      .cast(OSSEOUS.name, { targets: [BEARS] })
      .pay();
    if (behold) g.act(0).chooseCards(DRAGON.name);
    else g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.life(0, life);
    g.expect.invariants();
  });

  test('with no Dragon anywhere, nothing is asked', () => {
    const g = scenario({ seats: 3 })
      .define(OSSEOUS)
      .seat(0)
      .library(...LIBRARY)
      .hand(OSSEOUS.name)
      .battlefield('Plains', 'Plains')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 0 });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0)
      .cast(OSSEOUS.name, { targets: [BEARS] })
      .pay();
    g.expect.stack([OSSEOUS.name]);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.life(0, 40);
  });
});

describe('the grammar reads only the whole wording', () => {
  test.each([
    'As an additional cost to cast ~, you may behold two Dragons.',
    'As an additional cost to cast ~, you may behold a Dragon and discard a card.',
    'As an additional cost to cast ~, you may behold a Dragon or pay {1}.',
  ])('is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(dropped(text, 'instant').text).toBe(text);
  });

  test('"If a Dragon was beheld" with no optional behold on the face is not supported (SYNTHETIC)', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Beheld Draw',
        manaCost: '{U}',
        typeLine: 'Instant',
        oracleText: 'Draw a card. If a Dragon was beheld, draw two cards instead.',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});
