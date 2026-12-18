// Yuriko deck (issue 1120): Wingcrafter, "Soulbond / As long as this creature is paired with another creature, both creatures have flying.", the real card read through the grammar
// with no override. Pins: CR 702.95a (Soulbond), 702.95b (the pair; an ability may refer to the creature it is paired with), 702.95e (the pair ends when either leaves), 611.3a (the
// grant is whatever the pair is now), 613.1f (a keyword is given in layer 6). The stand-ins are SYNTHETIC. Three seats: the opponents' creatures get nothing.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 20 }, () => 'Island');

describe('Wingcrafter', () => {
  const WINGCRAFTER = real('Wingcrafter');
  const BEAR = parsed('SYNTHETIC Wing Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
  });
  const FOE = parsed('SYNTHETIC Wing Foe', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
  });

  test('is the soulbond keyword and a flying grant to the pair, only while it is paired', () => {
    expect(WINGCRAFTER.faces[0]?.abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'soulbond' } },
      {
        kind: 'static',
        static: { kind: 'grantKeyword', subject: { kind: 'pair' }, keyword: { kind: 'flying' } },
        condition: { kind: 'paired' },
      },
    ]);
  });

  const game = () =>
    scenario({ seats: 3 })
      .define(WINGCRAFTER)
      .define(BEAR)
      .define(FOE)
      .seat(0)
      .hand(WINGCRAFTER.name, 'Lightning Bolt')
      .battlefield('Island', 'Mountain')
      .battlefield(BEAR.name, { label: 'bear' })
      .library(...FILLER)
      .seat(1)
      .battlefield(FOE.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const enter = () => {
    const g = game();
    g.act(0).cast(WINGCRAFTER.name, { pay: true });
    g.passAll(); // Wingcrafter resolves
    g.passAll(); // its soulbond ability resolves
    return g;
  };

  test('unpaired, nothing has flying', () => {
    const g = enter();
    g.act(0).choosePermanents();
    g.expect.unpaired(WINGCRAFTER.name);
    g.expect.derived(WINGCRAFTER.name, { keywords: ['soulbond'] });
    g.expect.derived('bear', { keywords: [] });
  });

  test('paired, both creatures have flying and no other creature does', () => {
    const g = enter();
    g.act(0).choosePermanents('bear');
    g.expect.paired(WINGCRAFTER.name, 'bear');
    g.expect.derived(WINGCRAFTER.name, { keywords: ['soulbond', 'flying'] });
    g.expect.derived('bear', { keywords: ['flying'] });
    g.expect.derived(FOE.name, { keywords: [] });
    g.expect.invariants();
  });

  test('the partner dies: the pair ends and Wingcrafter loses flying (CR 702.95e)', () => {
    const g = enter();
    g.act(0).choosePermanents('bear');
    g.act(0).cast('Lightning Bolt', { targets: ['bear'], pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.unpaired(WINGCRAFTER.name);
    g.expect.derived(WINGCRAFTER.name, { keywords: ['soulbond'] });
  });
});

describe('a +N/+N and a keyword given to "both creatures" of a pair (SYNTHETIC)', () => {
  const BOND = parsed(
    'SYNTHETIC Bond Adept',
    'Creature — Human Wizard',
    'Soulbond\nAs long as ~ is paired with another creature, both creatures get +1/+1 and have trample.',
    { manaCost: '{U}', power: '1', toughness: '1' },
  );
  const BEAR = parsed('SYNTHETIC Bond Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
  });

  test('each creature of the pair gets +1/+1 and trample', () => {
    const g = scenario()
      .define(BOND)
      .define(BEAR)
      .seat(0)
      .hand(BOND.name)
      .battlefield('Island')
      .battlefield(BEAR.name, { label: 'bear' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BOND.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).choosePermanents('bear');
    const pt = (name: string) => {
      const o = g.view(0).battlefield.find((x) => x.name === name);
      return [o?.power, o?.toughness];
    };
    expect(pt(BOND.name)).toEqual([2, 2]);
    expect(pt(BEAR.name)).toEqual([3, 3]);
    g.expect.derived('bear', { keywords: ['trample'] });
  });
});

describe('ward given to "each of those creatures" of a pair (SYNTHETIC, CR 702.21a)', () => {
  const WARDER = parsed(
    'SYNTHETIC Ward Adept',
    'Creature — Human Wizard',
    'Soulbond\nAs long as ~ is paired with another creature, each of those creatures has ward {2}.',
    { manaCost: '{U}', power: '1', toughness: '1' },
  );
  const BEAR = parsed('SYNTHETIC Ward Bear', 'Creature — Bear', '', {
    manaCost: '{1}{G}',
    power: '2',
    toughness: '2',
  });

  test('an opponent’s spell targeting the partner is countered unless that opponent pays {2}', () => {
    const g = scenario({ seats: 3 })
      .define(WARDER)
      .define(BEAR)
      .seat(0)
      .hand(WARDER.name)
      .battlefield('Island')
      .battlefield(BEAR.name)
      .library(...FILLER)
      .seat(1)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(WARDER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).choosePermanents(BEAR.name);
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt', { targets: [BEAR.name], pay: true });
    g.expect.stack([`${BEAR.name} (ability)`, 'Lightning Bolt']);
    // The ward ability resolves: the opponent has no mana left for {2}, so the Bolt is countered.
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });
});
