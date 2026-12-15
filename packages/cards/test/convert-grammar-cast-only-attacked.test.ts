// "Cast ~ only during the declare attackers step and only if you've been attacked this step." (Harsh Justice, Heavy Fog, Deep Wood, Rally the Troops, Scorching Winds and the other Fogs of
// the old sets; CR 101.2, 601.3, 508.1, 508.6): the card can be cast only while it is that step and a creature was declared attacking its caster as a player. The engine's `cantCastThis`
// with the negation of `duringStep` and `youWereAttackedThisCombat`. SYNTHETIC cards; the Oracle wording is that of reports/families.json. Played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const TEXT =
  "Cast ~ only during the declare attackers step and only if you've been attacked this step.\nYou gain 3 life.";
const FOG = parsed('SYNTHETIC Parsed Heavy Fog', 'Instant', TEXT, {
  manaCost: '{1}{G}',
  colors: ['G'],
});
const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

describe('the grammar reads the line', () => {
  test('is valid', () => {
    expect(validateCard(FOG)).toEqual([]);
  });

  test.each([
    ['another step', TEXT.replace('declare attackers', 'declare blockers')],
    ['a second clause', TEXT.replace('been attacked', 'been dealt damage')],
    ['this turn', TEXT.replace('this step.', 'this turn.')],
    ['a missing period', TEXT.replace('this step.', 'this step')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'instant')).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  // Seat 1 is the active player and may attack; seat 0 holds the card.
  const board = () =>
    scenario()
      .define(FOG)
      .seat(0)
      .library(...FILLER)
      .hand(FOG.name)
      .battlefield('Forest', 'Forest')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'theirs' })
      .at('precombatMain', { active: 1 })
      .build();

  test('can be cast in the declare attackers step when you were attacked', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).attack('theirs');
    g.act(1).pass();
    expect(g.state.turn.step).toBe('declareAttackers');
    expect(g.act(0).try.cast(FOG.name).ok).toBe(true);
  });

  test('cannot be cast before attackers are declared', () => {
    const g = board();
    expect(g.act(0).try.cast(FOG.name).ok).toBe(false);
  });

  test('cannot be cast in the declare attackers step of a turn of its own caster', () => {
    const g = scenario()
      .define(FOG)
      .seat(0)
      .library(...FILLER)
      .hand(FOG.name)
      .battlefield('Forest', 'Forest')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('mine');
    expect(g.state.turn.step).toBe('declareAttackers');
    expect(g.act(0).try.cast(FOG.name).ok).toBe(false);
  });

  test('cannot be cast after blockers', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(1).attack('theirs');
    g.advanceTo('declareBlockers');
    g.act(0).noBlocks();
    expect(g.state.turn.step).toBe('declareBlockers');
    expect(g.act(0).try.cast(FOG.name).ok).toBe(false);
  });
});
