// Raphael, the Muscle (Teenage Mutant Ninja Turtles Commander deck): "Double all damage that creatures you control with counters on them would deal." Read by the grammar
// (`replacement.damage-double-counters`), lowered to the engine's `damageDouble` with a source filter of counters, and played through applyAction (CR 614.1a, 120.3, 122.1,
// 614.5, 616.1). The card is SYNTHETIC: the text is the real Oracle text (packages/cards/test/fixtures/corpus/golden.jsonl), the name and the body are not.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT = 'Double all damage that creatures you control with counters on them would deal.';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';

describe('the grammar reads the line', () => {
  test('a damageDouble of the creatures with a counter on them, on the battlefield', () => {
    expect(readAll(TEXT, 'creature').abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'damageDouble',
          sources: {
            types: ['creature'],
            controller: 'you',
            hasCounter: true,
            zone: 'battlefield',
          },
        },
      },
    ]);
  });

  test.each([
    ['a missing period', TEXT.slice(0, -1)],
    ['no controller', TEXT.replace(' you control', '')],
    ['an opponent', TEXT.replace('you control', 'an opponent controls')],
    ['no counters', TEXT.replace(' with counters on them', '')],
    ['a named counter', TEXT.replace('with counters', 'with +1/+1 counters')],
    ['another multiplier', TEXT.replace('Double', 'Triple')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  const muscle = parsed('SYNTHETIC Parsed Muscle', 'Legendary Creature — Turtle', TEXT, {
    manaCost: '{3}{R}',
    colors: ['R'],
    power: '4',
    toughness: '4',
  });

  test('is valid', () => {
    expect(validateCard(muscle)).toEqual([]);
  });

  test('combat damage: the creature with a counter deals double, the one without does not', () => {
    const g = scenario()
      .seat(0)
      .define(muscle)
      .battlefield(muscle.name)
      .battlefield(BEARS, { label: 'plain' })
      .battlefield(BEARS, { label: 'counted', counters: { '+1/+1': 1 } })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['plain', 'counted']);
    g.advanceTo('endOfCombat');
    // 2 undoubled + (2 + 1 counter) doubled = 8.
    g.expect.life(1, 32);
  });

  test('the creature with the counters deals double noncombat damage to a creature too', () => {
    const g = scenario()
      .seat(0)
      .define(muscle)
      .battlefield(muscle.name)
      .battlefield('SYNTHETIC Spark Pinger', { label: 'pinger', counters: { '+1/+1': 1 } })
      .seat(1)
      .battlefield('SYNTHETIC Vanilla 5/5', { label: 'theirs' })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('SYNTHETIC Spark Pinger', { targets: ['theirs'] });
    g.passAll();
    g.expect.damage('theirs', 4);
  });

  test('a creature without a counter, a spell, and the creatures of another player are not doubled', () => {
    const g = scenario()
      .seat(0)
      .define(muscle)
      .battlefield(muscle.name, 'Mountain')
      .hand(BOLT)
      .seat(1)
      .battlefield(BEARS, { label: 'theirs', counters: { '+1/+1': 1 } })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 37);
  });

  test('a lone creature with a counter: 3 combat damage becomes 6', () => {
    const g = scenario()
      .seat(0)
      .define(muscle)
      .battlefield(muscle.name)
      .battlefield(BEARS, { label: 'counted', counters: { '+1/+1': 1 } })
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['counted']);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 34);
  });
});
