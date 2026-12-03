// Silverquill Statement deck (issue 189), group A: Deathbringer Liege, "Whenever you cast a black spell, you may destroy target creature if it's tapped."
// Pins: CR 603.5 (the "may" is asked as the ability resolves), CR 608.2c (the test of the target is read as the instruction comes up), CR 302.6 (tapped and untapped), CR 701.8 (destroy).
// Scryfall ruling (2010-06-15): the ability can target any creature; when it resolves, a tapped creature may be destroyed and an untapped one is left alone.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const LIEGE = real('Deathbringer Liege');
const BLACK_SPELL = parsed('SYNTHETIC Black Spell', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{B}',
  colors: ['B'],
});
const WHITE_SPELL = parsed('SYNTHETIC White Spell', 'Sorcery', 'You gain 1 life.', {
  manaCost: '{W}',
  colors: ['W'],
});
const REGENT = real('Deathbringer Regent');
const OBLATION = real('Oblation');
const VICTIM = 'Grizzly Bears';

const game = (spell: string, victimTapped: boolean) =>
  scenario()
    .define(LIEGE)
    .define(BLACK_SPELL)
    .define(WHITE_SPELL)
    .seat(0)
    .battlefield(LIEGE.name, 'Swamp', 'Plains')
    .hand(spell)
    .seat(1)
    .library('Forest')
    .battlefield(VICTIM, { tapped: victimTapped })
    .at('precombatMain', { active: 0 })
    .build();

describe('Deathbringer Liege: destroy target creature if it is tapped', () => {
  test('the "it" of the trailing test is the target of the destroy, not the spell that triggered the ability (CR 608.2c)', () => {
    const triggered = LIEGE.faces[0]?.abilities.filter((a) => a.kind === 'triggered') ?? [];
    const destroy = JSON.stringify(triggered.find((a) => JSON.stringify(a).includes('"destroy"')));
    expect(destroy).toContain('"of":{"kind":"target","id":"t1"}');
    expect(destroy).not.toContain('triggerSubject');
  });

  test('a black spell cast, a tapped creature is destroyed when the player accepts (CR 603.5, 608.2c)', () => {
    const g = game(BLACK_SPELL.name, true);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(VICTIM, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('declining leaves the tapped creature alone', () => {
    const g = game(BLACK_SPELL.name, true);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });

  test('an untapped creature is not destroyed, even when the player accepts (CR 608.2c)', () => {
    const g = game(BLACK_SPELL.name, false);
    g.act(0).cast(BLACK_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });

  test('a spell that is not black does not trigger the destroy ability (it is the other ability, the tap, that a white spell triggers)', () => {
    const g = game(WHITE_SPELL.name, true);
    g.act(0).cast(WHITE_SPELL.name, { pay: true });
    g.act(0).chooseTargets(VICTIM);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
  });
});

// Deathbringer Regent: "When this creature enters, if you cast it from your hand and there are five or more other creatures on the battlefield, destroy all other creatures."
// Pins: CR 603.4 (the intervening "if" is checked as the ability triggers and again as it resolves), CR 608.2c, CR 701.8 (destroy), CR 109.4 (the count is of every player's creatures).
// Scryfall ruling (2015-02-25): the last ability destroys all creatures except Deathbringer Regent, including the five required.
describe('Deathbringer Regent: cast from hand with five or more other creatures', () => {
  const board = (others: { mine: number; theirs: number }) => {
    const b = scenario().define(REGENT).seat(0).library('Swamp', { count: 4 });
    b.hand(REGENT.name).battlefield(...Array(7).fill('Swamp'));
    for (let i = 0; i < others.mine; i += 1) b.battlefield(VICTIM);
    const s1 = b.seat(1).library('Forest', { count: 4 });
    for (let i = 0; i < others.theirs; i += 1) s1.battlefield(VICTIM);
    return s1.at('precombatMain', { active: 0 }).build();
  };

  test('with three of mine and two of theirs on the battlefield, every other creature dies and the Regent stays (CR 603.4, 701.8)', () => {
    const g = board({ mine: 3, theirs: 2 });
    g.act(0).cast(REGENT.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(REGENT.name, 'battlefield', { seat: 0 });
    g.expect.zone(VICTIM, 'graveyard', { seat: 0 });
    g.expect.zone(VICTIM, 'graveyard', { seat: 1 });
    g.expect.noObject(VICTIM, { zone: 'battlefield' });
    g.expect.invariants();
  });

  test('with only four other creatures nothing is destroyed (the count is five or more)', () => {
    const g = board({ mine: 2, theirs: 2 });
    g.act(0).cast(REGENT.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(VICTIM, 'battlefield', { seat: 0 });
    g.expect.zone(VICTIM, 'battlefield', { seat: 1 });
    g.expect.noObject(VICTIM, { zone: 'graveyard' });
  });
});

// Oblation: "The owner of target nonland permanent shuffles it into their library, then draws two cards."
// Pins: CR 108.3 (the owner, not the controller), CR 701.24 (shuffle), CR 121.1 (draw). Scryfall has no rulings for it.
describe('Oblation: the owner shuffles the permanent into their library, then draws two', () => {
  const board = () =>
    scenario()
      .define(OBLATION)
      .seat(0)
      .library('Swamp', { count: 5 })
      .hand(OBLATION.name)
      .battlefield('Plains', 'Plains', 'Plains')
      .seat(1)
      .library('Forest', { count: 5 })
      .battlefield(VICTIM)
      .at('precombatMain', { active: 0 })
      .build();

  test("an opponent's permanent goes into their library and they draw two cards, not the caster (CR 108.3, 701.24, 121.1)", () => {
    const g = board();
    g.act(0).cast(OBLATION.name, { targets: [VICTIM], pay: true });
    g.passAll();
    g.expect.noObject(VICTIM, { zone: 'battlefield' });
    g.expect.librarySize(1, 4); // 5 cards, plus the permanent, minus the two drawn
    g.expect.handSize(1, 2);
    g.expect.handSize(0, 0);
    g.expect.librarySize(0, 5);
    g.expect.invariants();
  });
});
