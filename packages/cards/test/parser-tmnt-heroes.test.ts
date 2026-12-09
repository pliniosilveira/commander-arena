// Heroes in a Half Shell (Teenage Mutant Ninja Turtles Commander deck): "Whenever one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player, put a +1/+1
// counter on each of those creatures and draw a card." The trigger is read by `trigger.combat-damage-batch-subtypes`, "those creatures" are the creatures that dealt the damage
// (`triggerSources`), and the engine plays the whole thing through applyAction (CR 603.2c, 510.2, 205.3m, 122.1, 400.7). The cards are SYNTHETIC: the text is the real Oracle text
// (packages/cards/test/fixtures/corpus/golden.jsonl).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const TRIGGER =
  'Whenever one or more Mutants, Ninjas, and/or Turtles you control deal combat damage to a player';
const TEXT = `${TRIGGER}, put a +1/+1 counter on each of those creatures and draw a card.`;
const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

describe('the grammar reads the trigger', () => {
  test('a combatDamageBatch of the creatures of any of the three types, to a player', () => {
    const [ability] = readAll(TEXT, 'enchantment').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'combatDamageBatch',
        to: 'player',
        what: {
          controller: 'you',
          anyOf: [{ subtypes: ['Mutant'] }, { subtypes: ['Ninja'] }, { subtypes: ['Turtle'] }],
        },
      },
    });
  });

  test('two types joined by and/or read too, and the effect names the creatures of the batch', () => {
    const [ability] = readAll(
      'Whenever one or more Mutants and/or Ninjas you control deal combat damage to a player, put a +1/+1 counter on each of those creatures.',
      'enchantment',
    ).abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'combatDamageBatch', what: { anyOf: [{}, {}] } },
      effect: { kind: 'addCounters', objects: { kind: 'triggerSources' }, counter: '+1/+1' },
    });
  });

  test.each([
    ['an opponent', TEXT.replace('to a player', 'to an opponent')],
    ['or instead of and/or', TEXT.replace('and/or Turtles', 'or Turtles')],
    ['a singular type', TEXT.replace('Turtles', 'Turtle')],
    ['no controller', TEXT.replace(' you control', '')],
    ['a repeated type', TEXT.replace('Turtles', 'Mutants')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'enchantment')).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  const heroes = parsed('SYNTHETIC Parsed Heroes', 'Enchantment', TEXT, {
    manaCost: '{2}{G}{W}',
    colors: ['G', 'W'],
  });
  const mutant = parsed('SYNTHETIC Parsed Mutant', 'Creature — Mutant', 'Vigilance', {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '2',
    toughness: '2',
  });
  const ninja = parsed('SYNTHETIC Parsed Ninja', 'Creature — Human Ninja', 'Vigilance', {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '1',
    toughness: '3',
  });
  const turtle = parsed('SYNTHETIC Parsed Turtle', 'Creature — Turtle', 'Vigilance', {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '1',
    toughness: '3',
  });

  test('is valid', () => {
    expect(validateCard(heroes)).toEqual([]);
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(heroes)
      .define(mutant)
      .define(ninja)
      .define(turtle)
      .seat(0)
      .library(...FILLER)
      .battlefield(heroes.name)
      .battlefield(mutant.name, { label: 'mutant' })
      .battlefield(ninja.name, { label: 'ninja' })
      .battlefield(turtle.name, { label: 'turtle' })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'wall' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('one trigger: each Mutant, Ninja or Turtle that dealt damage gets a counter, one card is drawn', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'mutant', target: { player: 1 } },
      { attacker: 'ninja', target: { player: 1 } },
      { attacker: 'bears', target: { player: 1 } },
    ]);
    g.advanceTo('combatDamage');
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    g.expect.counters('mutant', { '+1/+1': 1 });
    g.expect.counters('ninja', { '+1/+1': 1 });
    g.expect.counters('bears', {});
    g.expect.counters('turtle', {});
    expect(g.state.seats[0]?.hand.length).toBe(handBefore + 1);
    g.expect.invariants();
  });

  test('two players damaged: one trigger for each (CR 603.2c), each with the creatures that damaged that player', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'mutant', target: { player: 1 } },
      { attacker: 'ninja', target: { player: 2 } },
      { attacker: 'turtle', target: { player: 2 } },
    ]);
    g.advanceTo('combatDamage');
    const handBefore = g.state.seats[0]?.hand.length ?? 0;
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') g.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    g.passAll();
    g.expect.counters('mutant', { '+1/+1': 1 });
    g.expect.counters('ninja', { '+1/+1': 1 });
    g.expect.counters('turtle', { '+1/+1': 1 });
    expect(g.state.seats[0]?.hand.length).toBe(handBefore + 2);
  });

  test('a Turtle that is blocked deals no damage to a player: nothing triggers', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'turtle', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wall', attacker: 'turtle' }]);
    g.advanceTo('endOfCombat');
    g.expect.counters('turtle', {});
    g.expect.life(1, 40);
  });

  test('a creature of another type alone does not trigger it', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
    g.expect.counters('bears', {});
  });
});
