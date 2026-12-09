// Combat damage triggers of the Teenage Mutant Ninja Turtles Commander deck, read by the grammar and played through applyAction. The cards are SYNTHETIC: the text is the real Oracle
// text of the line (packages/cards/test/fixtures/corpus/golden.jsonl), the names and bodies are not.
//  - Bebop, Skull & Crossbones: "Whenever ~ deals combat damage to a player, you may draw X cards, where X is the number of counters on ~. If you do, you lose X life." (CR 107.3c, 122.1,
//    510.2, 608.2c, ruling: X is calculated only once)
//  - Foot Chopper: "Whenever equipped creature deals combat damage to a player, you may sacrifice it. If you do, draw cards equal to its power." (CR 701.21a, 510.2, 603.2, 113.7a, 608.2h,
//    ruling: the sacrificed creature's power as it last existed on the battlefield)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp', 'Mountain', 'Island'] as const;

describe('Bebop: draw X cards where X is the counters on it, then lose X life', () => {
  const TEXT =
    'Whenever ~ deals combat damage to a player, you may draw X cards, where X is the number of counters on ~. If you do, you lose X life.';

  test('the grammar reads the offer and the loss of life with the same count', () => {
    const [ability] = readAll(TEXT, 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'may',
            effect: { kind: 'draw', count: { kind: 'countersOn', of: { kind: 'this' } } },
          },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'loseLife', amount: { kind: 'countersOn', of: { kind: 'this' } } },
          },
        ],
      },
    });
  });

  test.each([
    ['another amount for the loss', TEXT.replace('lose X life', 'lose Y life')],
    ['a count of another object', TEXT.replace('counters on ~', 'counters on target creature')],
    ['a different where on the loss', TEXT.replace('X life.', 'X life, where X is 3.')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });

  const bebop = parsed('SYNTHETIC Parsed Bebop', 'Legendary Creature — Boar Mutant', TEXT, {
    manaCost: '{1}{B}',
    colors: ['B'],
    power: '2',
    toughness: '1',
  });

  test('is valid', () => {
    expect(validateCard(bebop)).toEqual([]);
  });

  const attack = (counters: number, accept: boolean) => {
    const g = scenario({ seats: 3 })
      .define(bebop)
      .seat(0)
      .library(...FILLER)
      .battlefield(bebop.name, { label: 'bebop', counters: { '+1/+1': counters, charge: 1 } })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'bebop', target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') {
      if (accept) g.act(0).accept();
      else g.act(0).decline();
    }
    g.passAll();
    return { g, handBefore };
  };

  test('with three counters of two kinds: draws 3 cards and loses 3 life', () => {
    const { g, handBefore } = attack(2, true);
    expect(g.state.seats[0]?.hand.length).toBe(handBefore + 3);
    g.expect.life(0, 37);
    g.expect.life(1, 36);
  });

  test('declined: nothing is drawn and no life is lost', () => {
    const { g, handBefore } = attack(2, false);
    expect(g.state.seats[0]?.hand.length).toBe(handBefore);
    g.expect.life(0, 40);
  });
});

describe('Foot Chopper: sacrifice the equipped creature, draw cards equal to its power', () => {
  const TRIGGER =
    'Whenever equipped creature deals combat damage to a player, you may sacrifice it. If you do, draw cards equal to its power.';

  test('the grammar reads a sacrifice of the creature whose event it was, and its power as it was', () => {
    const triggered = readAll(`Equipped creature has flying.\n${TRIGGER}\nEquip {2}`, 'artifact', [
      'Equipment',
    ]).abilities.find((a) => a.kind === 'triggered');
    expect(triggered).toMatchObject({
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'attached' }, to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'sacrifice', objects: { kind: 'triggerSubject' } } },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'draw', count: { kind: 'powerOf', of: { kind: 'triggerSubject' } } },
          },
        ],
      },
    });
  });

  const chopper = parsed(
    'SYNTHETIC Parsed Chopper',
    'Artifact — Equipment',
    `Equipped creature has flying.\n${TRIGGER}\nEquip {2}`,
    { manaCost: '{1}{B}' },
  );
  const tough = parsed('SYNTHETIC Parsed Brute', 'Creature — Human', 'Vigilance', {
    manaCost: '{2}{R}',
    colors: ['R'],
    power: '3',
    toughness: '3',
  });

  test('is valid', () => {
    expect(validateCard(chopper)).toEqual([]);
  });

  const attack = (accept: boolean) => {
    const g = scenario({ seats: 3 })
      .define(chopper)
      .define(tough)
      .seat(0)
      .library(...FILLER)
      .battlefield(tough.name, { label: 'brute', counters: { '+1/+1': 2 } })
      .battlefield(chopper.name, { label: 'chopper', attachedTo: 'brute' })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'brute', target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') {
      if (accept) g.act(0).accept();
      else g.act(0).decline();
    }
    g.passAll();
    return { g, handBefore };
  };

  test('accepted: the creature is sacrificed and its power as it last was (5) cards are drawn', () => {
    const { g, handBefore } = attack(true);
    g.expect.life(1, 35);
    g.expect.zone(tough.name, 'graveyard', { seat: 0 });
    g.expect.zone(chopper.name, 'battlefield');
    expect(g.state.seats[0]?.hand.length).toBe(handBefore + 5);
  });

  test('declined: the creature stays and nothing is drawn', () => {
    const { g, handBefore } = attack(false);
    g.expect.zone(tough.name, 'battlefield');
    expect(g.state.seats[0]?.hand.length).toBe(handBefore);
  });
});
