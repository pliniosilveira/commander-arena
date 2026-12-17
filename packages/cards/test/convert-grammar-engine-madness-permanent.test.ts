// Grave Scrabbler and From Under the Floorboards through the grammar, from its REAL Oracle text (fixtures/corpus/golden.jsonl) with no override, played through applyAction on three seats. "When this creature enters, if its
// madness cost was paid, you may return target creature card from a graveyard to its owner's hand" (CR 702.35a, 118.9, 603.4, 400.7): the permanent remembers the alternative cost its spell was cast
// for; a creature that entered any other way (cast from the hand, returned by a flicker, a token copy) was not cast for it. A Ruling of 2021-03-19: a cost changed by another effect still counts as paid.
// The discarder and the owner of the returned card are other seats than the caster of the discard spell.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const SCRABBLER = real('Grave Scrabbler');
const NAME = 'Grave Scrabbler';
const NIBBLE = 'SYNTHETIC Mind Nibble'; // {B} sorcery: each opponent discards a card
const FLICKER = 'SYNTHETIC Flicker Spell'; // {1}{U}: exile target creature, return it
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
// A madness creature that can copy itself, with the same enters trigger: the copy token was not cast for anything.
const COPIER = parsed(
  'SYNTHETIC Parsed Scrabble Copier',
  'Creature — Zombie',
  "Madness {1}{B}\n{1}: Create a token that's a copy of ~.\nWhen ~ enters, if its madness cost was paid, you gain 5 life.",
  { manaCost: '{3}{B}', power: '2', toughness: '2', colors: ['B'] },
);

describe('Grave Scrabbler is valid and lists a madness cost', () => {
  test('the lowering', () => {
    expect(validateCard(SCRABBLER)).toEqual([]);
    expect(SCRABBLER.faces[0]?.alternativeCosts?.some((a) => a.kind === 'madness')).toBe(true);
    expect(SCRABBLER.faces[0]?.abilities.some((a) => a.kind === 'triggered')).toBe(true);
  });
});

describe('Grave Scrabbler (CR 702.35a, 603.4)', () => {
  /** Seat 0 casts Mind Nibble, so seat 1 discards the card in `hand`; seat 2 has a Grizzly Bears in its graveyard, seat 0 a Llanowar Elves. */
  const table = (card: CardDefinition, swamps: number): ScenarioGame => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .life(20)
      .hand(NIBBLE)
      .battlefield('Swamp')
      .graveyard('Llanowar Elves', { label: 'elves' })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand(card.faces[0]?.name ?? '')
      .battlefield('Swamp', { count: swamps })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .graveyard('Grizzly Bears', { label: 'bears' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NIBBLE, { pay: true });
    g.passAll();
    return g;
  };

  test('cast for its madness cost it returns a creature card of another graveyard to its owner', () => {
    const g = table(SCRABBLER, 2);
    g.expect.zone(NAME, 'exile', { seat: 1 });
    g.act(1).accept();
    g.act(1).payAuto();
    g.expect.eventLog([{ kind: 'spellCast', seat: 1, fromZone: 'exile', alternative: 'madness' }]);
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 1 });
    // The trigger waits for its target (a creature card in any graveyard); choose seat 2's.
    g.act(1).chooseTargets('bears');
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 2 });
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('"you may": it can be declined, and a card of the controller\'s own graveyard can be the target', () => {
    const g = table(SCRABBLER, 2);
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.act(1).chooseTargets('elves');
    g.passAll();
    g.act(1).decline();
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 0 });
    g.expect.zone('Grave Scrabbler', 'battlefield', { seat: 1 });
  });

  test('the discarded card cast for its madness cost remembers it: the object says so', () => {
    const g = table(SCRABBLER, 2);
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    expect(g.state.objects[g.id(NAME)]?.alt).toBe('madness');
  });

  test('cast from the hand for its mana cost, nothing triggers', () => {
    const g = scenario({ seats: 3 })
      .define(SCRABBLER)
      .seat(0)
      .life(20)
      .hand(NAME)
      .battlefield('Swamp', { count: 4 })
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    expect(g.state.objects[g.id(NAME)]?.alt).toBeUndefined();
  });

  test('flickered after a madness cast, it is a new object that was not cast: nothing triggers (CR 400.7)', () => {
    const g = scenario({ seats: 3 })
      .define(SCRABBLER)
      .seat(0)
      .life(20)
      .hand(NIBBLE, FLICKER)
      .battlefield('Swamp')
      .battlefield('Island', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand(NAME)
      .battlefield('Swamp', { count: 2 })
      .graveyard('Grizzly Bears')
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NIBBLE, { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.act(1).decline();
    g.expect.zone(NAME, 'battlefield', { seat: 1 });
    g.act(0).cast(FLICKER, { targets: [NAME], pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 1 });
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.objects[g.id(NAME)]?.alt).toBeUndefined();
  });
});

describe('a token copy of a creature cast for madness was not cast (CR 707.2)', () => {
  test('the original gains 5 life, its copy nothing', () => {
    const name = COPIER.faces[0]?.name ?? '';
    const g = scenario({ seats: 3 })
      .define(COPIER)
      .seat(0)
      .life(20)
      .hand(NIBBLE)
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand(name)
      .battlefield('Swamp', { count: 4 })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NIBBLE, { pay: true });
    g.passAll();
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.life(1, 25);
    g.act(0).pass();
    g.act(1).activate(name, { pay: true });
    g.passAll();
    expect(g.find({ name, zone: 'battlefield' })).toHaveLength(2);
    g.expect.life(1, 25);
    expect(g.state.stack).toHaveLength(0);
  });
});

describe('From Under the Floorboards (CR 702.35a, 107.3a, 608.2c, 111.4, 614.1a)', () => {
  const FLOOR = real('From Under the Floorboards');
  const FNAME = 'From Under the Floorboards';

  test('the card is valid, an X spell with a madness cost of {X}{B}{B}', () => {
    expect(validateCard(FLOOR)).toEqual([]);
    const face = FLOOR.faces[0];
    expect(face?.alternativeCosts).toEqual([
      { kind: 'madness', cost: [{ kind: 'mana', symbols: ['X', 'B', 'B'] }] },
    ]);
    expect(face?.spell?.x).toBe(true);
    const effect = JSON.stringify(face?.spell?.effect);
    expect(effect).toContain('"conditional"');
    expect(effect).toContain('"castForAlternative"');
  });

  const zombies = (g: ScenarioGame) => g.find({ name: 'Zombie', zone: 'battlefield', seat: 1 });

  test('cast from the hand: three tapped 2/2 Zombies and 3 life', () => {
    const g = scenario({ seats: 3 })
      .define(FLOOR)
      .seat(0)
      .life(20)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand(FNAME)
      .battlefield('Swamp', { count: 5 })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(FNAME, { pay: true });
    g.passAll();
    g.expect.life(1, 23);
    const made = zombies(g);
    expect(made).toHaveLength(3);
    for (const z of made) expect(z.tapped).toBe(true);
    g.expect.life(0, 20);
    g.expect.life(2, 20);
    g.expect.invariants();
  });

  /** Seat 0 makes seat 1 discard the card; seat 1 has `swamps` Swamps. */
  const discarded = (swamps: number): ScenarioGame => {
    const g = scenario({ seats: 3 })
      .define(FLOOR)
      .seat(0)
      .life(20)
      .hand(NIBBLE)
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .life(20)
      .hand(FNAME)
      .battlefield('Swamp', { count: swamps })
      .library(...FILLER)
      .seat(2)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(NIBBLE, { pay: true });
    g.passAll();
    return g;
  };

  test('cast for its madness cost with X = 3: three tokens (tapped) and 3 life instead of the printed ones, X is the madness X', () => {
    const g = discarded(5); // {X}{B}{B}: X = 3
    g.act(1).accept();
    g.act(1).chooseX(3);
    g.act(1).payAuto();
    g.expect.eventLog([{ kind: 'spellCast', seat: 1, fromZone: 'exile', alternative: 'madness' }]);
    g.passAll();
    expect(zombies(g)).toHaveLength(3);
    g.expect.life(1, 23);
    for (const z of zombies(g)) expect(z.tapped).toBe(true);
    g.expect.zone(FNAME, 'graveyard', { seat: 1 });
  });

  test('X = 5 makes five tokens and 5 life, not three and three', () => {
    const g = discarded(7);
    g.act(1).accept();
    g.act(1).chooseX(5);
    g.act(1).payAuto();
    g.passAll();
    expect(zombies(g)).toHaveLength(5);
    g.expect.life(1, 25);
    for (const z of zombies(g)) expect(z.tapped).toBe(true);
    g.expect.invariants();
  });

  test('X = 0 through madness makes no tokens and gains no life (the printed three do not apply)', () => {
    const g = discarded(5); // {X}{B}{B}: the player announces X = 0
    g.act(1).accept();
    g.act(1).chooseX(0);
    g.act(1).payAuto();
    g.passAll();
    expect(zombies(g)).toHaveLength(0);
    g.expect.life(1, 20);
    g.expect.zone(FNAME, 'graveyard', { seat: 1 });
  });
});
