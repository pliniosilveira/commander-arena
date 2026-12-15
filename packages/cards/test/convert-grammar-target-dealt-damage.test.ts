// "Destroy target creature that was dealt damage this turn." (You Are Already Dead, Crushing Pain, Stingblade Assassin and the other removal that needs a damaged target; CR 120.3, 115.1,
// 701.8): the target filter carries the engine's `dealtDamageThisTurn`, read where the target is chosen. SYNTHETIC cards; the Oracle wordings are those of reports/families.json.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;
const KILL = parsed(
  'SYNTHETIC Finisher',
  'Instant',
  'Destroy target creature that was dealt damage this turn.',
  { manaCost: '{B}', colors: ['B'] },
);
const PING = parsed('SYNTHETIC Ping', 'Instant', '~ deals 1 damage to target creature.', {
  manaCost: '{R}',
  colors: ['R'],
});
const BURN = parsed(
  'SYNTHETIC Burn Finisher',
  'Instant',
  '~ deals 6 damage to target creature that was dealt damage this turn.',
  { manaCost: '{R}', colors: ['R'] },
);

describe('the grammar reads the wording', () => {
  test('the cards are valid', () => {
    expect(validateCard(KILL)).toEqual([]);
    expect(validateCard(BURN)).toEqual([]);
  });

  test('the filter names the damage', () => {
    expect(JSON.stringify(KILL.faces[0])).toContain('dealtDamageThisTurn');
  });

  test.each([
    'Destroy target creature that was dealt damage.',
    'Destroy target creature that was dealt damage this game.',
    'Destroy target creature that was dealt combat damage this turn.',
  ])('%s is not read', (text) => {
    expect(dropped(text, 'instant')).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  const board = () =>
    scenario()
      .define(KILL)
      .define(PING)
      .define(BURN)
      .seat(0)
      .library(...FILLER)
      .hand(KILL.name, PING.name, BURN.name)
      .battlefield('Swamp', 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'hurt' })
      .battlefield('Grizzly Bears', { label: 'fresh' })
      .at('precombatMain', { active: 0 })
      .build();

  test('destroys the creature that was dealt damage this turn', () => {
    const g = board();
    g.act(0).cast(PING.name, { targets: ['hurt'], pay: true });
    g.passAll();
    g.act(0).cast(KILL.name, { targets: ['hurt'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('a creature that was not dealt damage is not a legal target', () => {
    const g = board();
    g.act(0).cast(PING.name, { targets: ['hurt'], pay: true });
    g.passAll();
    expect(() => g.act(0).cast(KILL.name, { targets: ['fresh'], pay: true })).toThrow();
  });

  test('the damage spell form: only the damaged creature may be chosen', () => {
    const g = board();
    g.act(0).cast(PING.name, { targets: ['hurt'], pay: true });
    g.passAll();
    g.act(0).cast(BURN.name, { targets: ['hurt'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });
});
