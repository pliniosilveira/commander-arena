// Swift Demise (Teenage Mutant Ninja Turtles Commander deck): "~ deals 1 damage to target creature. Then destroy each creature you don't control that was dealt damage this turn." Read by
// `effect.destroy` with the damage-this-turn suffix and played through applyAction (CR 120.3, 701.8, 608.2c). The card is SYNTHETIC; the text is the real Oracle text.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const TEXT =
  '~ deals 1 damage to target creature. Then destroy each creature you don’t control that was dealt damage this turn.';
const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

describe('the grammar reads the line', () => {
  test.each([
    ['a target', TEXT.replace('destroy each creature', 'destroy target creature')],
    ['a missing period', TEXT.slice(0, -1)],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'instant')).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  const demise = parsed('SYNTHETIC Parsed Swift Demise', 'Instant', TEXT, {
    manaCost: '{B}',
    colors: ['B'],
  });

  test('is valid', () => {
    expect(validateCard(demise)).toEqual([]);
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(demise)
      .seat(0)
      .library(...FILLER)
      .hand(demise.name)
      .battlefield('Swamp')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'hit' })
      .battlefield('Grizzly Bears', { label: 'untouched' })
      .seat(2)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'third' })
      .at('precombatMain', { active: 0 })
      .build();

  test('destroys the creature that was dealt damage, and only the creatures of others', () => {
    const g = board();
    g.act(0).cast(demise.name, { targets: ['hit'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.damage('mine', 0);
    g.expect.invariants();
  });

  test('keeps the creatures that were not dealt damage', () => {
    const g = board();
    g.act(0).cast(demise.name, { targets: ['hit'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 2 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  });

  test('a creature of yours that was dealt damage is not destroyed', () => {
    const g = board();
    g.act(0).cast(demise.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.damage('mine', 1);
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1, count: 2 });
  });
});
