// "Sacrifice it at the beginning of the next end step" after a spell took, put or pumped something (the Threaten family: Slave of Bolas, Fatal Frenzy, Macabre Mockery, Push // Pull, Kami
// of Industry), SYNTHETIC cards with the real wordings.
// Pins (read from the CR text): CR 603.7 and 603.7c (a delayed triggered ability about the object an instruction named or moved, and no other), CR 701.21a (only a permanent its
// controller controls can be sacrificed; the delayed ability's controller is the spell's), CR 110.2 and 613.1b (control), CR 400.7 (a new object after a zone change).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const THREATEN = parsed(
  'SYNTHETIC Parsed Bolas Slave',
  'Sorcery',
  'Gain control of target creature. Untap that creature. It gains haste until end of turn. Sacrifice it at the beginning of the next end step.',
  { manaCost: '{2}{R}', colors: ['R'] },
);
const FRENZY = parsed(
  'SYNTHETIC Parsed Frenzy',
  'Instant',
  'Until end of turn, target creature you control gains trample and gets +X/+0, where X is its power. Sacrifice it at the beginning of the next end step.',
  { manaCost: '{1}{R}', colors: ['R'] },
);
const MOCKERY = parsed(
  'SYNTHETIC Parsed Mockery',
  'Instant',
  "Put target creature card from an opponent's graveyard onto the battlefield under your control. It gets +2/+0 and gains haste until end of turn. Sacrifice it at the beginning of the next end step.",
  { manaCost: '{1}{B}{R}', colors: ['B', 'R'] },
);
const PULL = parsed(
  'SYNTHETIC Parsed Pull',
  'Sorcery',
  'Put up to two target creature cards from a single graveyard onto the battlefield under your control. They gain haste until end of turn. Sacrifice them at the beginning of the next end step.',
  { manaCost: '{2}{B}', colors: ['B'] },
);
const FILLER = Array.from({ length: 6 }, () => 'Forest');

describe('the cards are valid and the delayed sacrifice is read', () => {
  test.each([THREATEN, FRENZY, MOCKERY, PULL])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    // "it" has two targets to mean.
    'Target creature you control fights target creature you don’t control. Sacrifice it at the beginning of the next end step.',
    // Not the next end step.
    'Gain control of target creature. Sacrifice it at the beginning of your next end step.',
    // Nothing before it for "it" to be.
    'Sacrifice it at the beginning of the next end step.',
  ])('%s', (text) => {
    expect(dropped(text, 'sorcery'), text).toBeDefined();
  });
});

const build = (spell: CardDefinition) =>
  scenario()
    .define(spell)
    .define(BEAR)
    .seat(0)
    .hand(spell.name)
    .battlefield('Mountain', { count: 3 })
    .battlefield('Swamp', { count: 3 })
    .battlefield(BEAR.name, { label: 'mine' })
    .library(...FILLER)
    .seat(1)
    .battlefield(BEAR.name, { label: 'theirs' })
    .library(...FILLER);
const at = (b: ReturnType<typeof build>): ScenarioGame =>
  b.at('precombatMain', { active: 0, turn: 3 }).build();

describe('Slave of Bolas: gain control, then sacrifice it', () => {
  test('the creature is theirs to sacrifice at the end step and goes to its owner’s graveyard', () => {
    const g = at(build(THREATEN));
    g.act(0).cast(THREATEN.name, { pay: true, targets: ['theirs'] });
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0, count: 2 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});

describe('Fatal Frenzy: pump a creature you control, then sacrifice it', () => {
  test('the pumped creature is sacrificed at the end step, the other is not', () => {
    const g = at(build(FRENZY));
    g.act(0).cast(FRENZY.name, { pay: true, targets: ['mine'] });
    g.passAll();
    g.expect.pt('mine', 4, 2);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0, count: 1 });
    g.expect.zone(BEAR.name, 'battlefield', { seat: 1, count: 1 });
    g.expect.invariants();
  });
});

describe('Macabre Mockery: put a creature card from a graveyard, then sacrifice it', () => {
  const game = () => at(build(MOCKERY).seat(1).graveyard(BEAR.name));

  test('the returned creature is sacrificed at the end step and goes back to the graveyard', () => {
    const g = game();
    g.act(0).cast(MOCKERY.name, { pay: true, targets: [{ name: BEAR.name, zone: 'graveyard' }] });
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0, count: 2 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });
});
