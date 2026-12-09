// Vigor (Teenage Mutant Ninja Turtles Commander deck): "If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1
// damage prevented this way." Read by the grammar (`static.prevent-to-other-put-counters`), lowered to the engine's `preventDamageAround` with `countersPrevented`, and played through
// applyAction (CR 615.1, 615.5, 122.6, 120.3, 109.4). The cards are SYNTHETIC: the text is the real Oracle text (packages/cards/test/fixtures/corpus/golden.jsonl).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'If damage would be dealt to another creature you control, prevent that damage. Put a +1/+1 counter on that creature for each 1 damage prevented this way.';
const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

describe('the grammar reads the line', () => {
  test('a preventDamageAround of the other creatures, with the counter', () => {
    expect(readAll(TEXT, 'creature').abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'preventDamageAround',
          scope: 'all',
          events: 'dealtToYourOther',
          recipients: { types: ['creature'] },
          countersPrevented: '+1/+1',
        },
      },
    ]);
  });

  test.each([
    ['a missing period', TEXT.slice(0, -1)],
    ['this creature too', TEXT.replace('another creature', 'a creature')],
    ['no controller', TEXT.replace(' you control', '')],
    ['the prevention alone', TEXT.split('. ')[0]?.concat('.') ?? ''],
    ['another counter', TEXT.replace('+1/+1', '-1/-1')],
    ['another amount', TEXT.replace('each 1', 'each 2')],
    ['a trailing sentence', `${TEXT} Draw a card.`],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });
});

describe('the engine plays what the grammar read', () => {
  const vigor = parsed('SYNTHETIC Parsed Vigor', 'Creature — Elemental Incarnation', TEXT, {
    manaCost: '{3}{G}{G}{G}',
    colors: ['G'],
    power: '6',
    toughness: '6',
  });
  const bolt = parsed('SYNTHETIC Parsed Bolt', 'Sorcery', '~ deals 3 damage to target creature.', {
    manaCost: '{R}',
    colors: ['R'],
  });

  test('is valid', () => {
    expect(validateCard(vigor)).toEqual([]);
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(vigor)
      .define(bolt)
      .seat(0)
      .library(...FILLER)
      .hand(bolt.name)
      .battlefield('Mountain')
      .battlefield(vigor.name)
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('another creature of yours is dealt nothing and gets a counter for each damage prevented', () => {
    const g = board();
    g.act(0).cast(bolt.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.damage('mine', 0);
    g.expect.counters('mine', { '+1/+1': 3 });
    g.expect.invariants();
  });

  test('Vigor itself is dealt the damage ("another")', () => {
    const g = board();
    g.act(0).cast(bolt.name, { targets: [vigor.name], pay: true });
    g.passAll();
    g.expect.damage(vigor.name, 3);
    g.expect.counters(vigor.name, {});
  });

  test('a creature of another player is dealt the damage (at any seat)', () => {
    const g = board();
    g.act(0).cast(bolt.name, { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });

  test('a creature of yours that blocks is dealt no combat damage and grows by what was prevented', () => {
    const g = scenario({ seats: 3 })
      .define(vigor)
      .seat(0)
      .library(...FILLER)
      .battlefield(vigor.name)
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Grizzly Bears', { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: 'theirs', target: { player: 0 } }]);
    g.advanceTo('declareBlockers');
    g.act(0).declareBlockers([{ blocker: 'mine', attacker: 'theirs' }]);
    g.advanceTo('endOfCombat');
    g.expect.damage('mine', 0);
    g.expect.counters('mine', { '+1/+1': 2 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });
  test('with a doubling effect on the damage, the player orders the two (CR 616.1): doubling first prevents more, so more counters', () => {
    const g = scenario()
      .define(vigor)
      .seat(0)
      .battlefield(vigor.name, 'SYNTHETIC Brutal Rite', 'SYNTHETIC Spark Pinger')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('SYNTHETIC Spark Pinger', { targets: ['mine'] });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    // The two options are the prevention and the doubling; take each order on its own copy of the game.
    const counters = d.options.map((option) => {
      const copy = scenario()
        .define(vigor)
        .seat(0)
        .battlefield(vigor.name, 'SYNTHETIC Brutal Rite', 'SYNTHETIC Spark Pinger')
        .battlefield('Grizzly Bears', { label: 'mine' })
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .at('precombatMain', { active: 0 })
        .build();
      copy.act(0).activate('SYNTHETIC Spark Pinger', { targets: ['mine'] });
      copy.passAll();
      copy
        .act(copy.state.pending?.kind === 'chooseOption' ? copy.state.pending.seat : 0)
        .chooseOption(option);
      return copy.state.objects[copy.id('mine')]?.counters['+1/+1'] ?? 0;
    });
    expect([...counters].sort()).toEqual([2, 4]);
  });
});
