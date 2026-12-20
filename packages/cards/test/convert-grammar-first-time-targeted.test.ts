// CR 603.2, 115.1: "becomes the target of a spell or ability you control for the first time each turn" is the engine's once-per-turn trigger.
// SYNTHETIC cards carrying real Oracle lines (Heartfire Hero and its kin). Played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT =
  'Whenever ~ becomes the target of a spell or ability you control for the first time each turn, put a +1/+1 counter on it.';
const MOUSE = parsed('SYNTHETIC Targeted Mouse', 'Creature — Mouse', TEXT, {
  manaCost: '{W}',
  power: '1',
  toughness: '1',
});
const UNLIMITED = parsed(
  'SYNTHETIC Eager Mouse',
  'Creature — Mouse',
  'Whenever ~ becomes the target of a spell or ability you control, put a +1/+1 counter on it.',
  { manaCost: '{W}', power: '1', toughness: '1' },
);
const AIM = parsed('SYNTHETIC Aim', 'Instant', 'Target creature gets +0/+0 until end of turn.', {
  manaCost: '{W}',
});
const AIM2 = parsed(
  'SYNTHETIC Aim Again',
  'Instant',
  'Target creature gets +0/+0 until end of turn.',
  {
    manaCost: '{W}',
  },
);
const FILLER = Array.from({ length: 12 }, () => 'Plains');

function game(creature: typeof MOUSE) {
  return scenario({ seats: 2 })
    .define(creature)
    .define(AIM)
    .define(AIM2)
    .seat(0)
    .hand(AIM.name, AIM2.name)
    .library(...FILLER)
    .battlefield(creature.name, 'Plains', 'Plains')
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();
}

describe('becomes the target ... for the first time each turn (CR 603.2)', () => {
  test('the ability is limited to once each turn', () => {
    expect(JSON.stringify(MOUSE)).toContain('"oncePerTurn":true');
    expect(JSON.stringify(UNLIMITED)).not.toContain('oncePerTurn');
  });

  test('two of your spells in one turn trigger it once', () => {
    const g = game(MOUSE);
    g.act(0).cast(AIM.name, { pay: true, targets: [MOUSE.name] });
    g.passAll();
    g.act(0).cast(AIM2.name, { pay: true, targets: [MOUSE.name] });
    g.passAll();
    g.expect.invariants();
    expect(g.view(0).battlefield.find((p) => p.name === MOUSE.name)?.power).toBe(2);
  });

  test('without the words each spell triggers it', () => {
    const g = game(UNLIMITED);
    g.act(0).cast(AIM.name, { pay: true, targets: [UNLIMITED.name] });
    g.passAll();
    g.act(0).cast(AIM2.name, { pay: true, targets: [UNLIMITED.name] });
    g.passAll();
    g.expect.invariants();
    expect(g.view(0).battlefield.find((p) => p.name === UNLIMITED.name)?.power).toBe(3);
  });
});
