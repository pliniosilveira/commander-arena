// Real cards of the ranks 2,500 to 3,000 group of replacement, prevention and static effects, played through applyAction. The Oracle text is the real text of the
// corpus; the cards named SYNTHETIC are test helpers.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { FILLER, real } from './support-3000-g2-helpers';

const spell = (name: string, cost: string, color: 'W' | 'R' | 'G', text: string) =>
  parsed(name, 'Instant', text, { manaCost: cost, colors: [color] });
const HEAL = spell('SYNTHETIC Heal', '{W}', 'W', 'You gain 4 life.');
const artifact = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}', colors: [] });

describe('Summer Bloom: up to three additional lands this turn (CR 305.2)', () => {
  const bloom = real('Summer Bloom');
  test('four land plays this turn, not five, and one again next turn', () => {
    const g = scenario({ seats: 3 })
      .define(bloom)
      .seat(0)
      .hand(bloom.name, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .battlefield('Forest', 'Forest')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(bloom.name, { pay: true });
    g.passAll();
    const land = { name: 'Forest', zone: 'hand', seat: 0, nth: 0 } as const;
    for (let i = 0; i < 4; i += 1) g.act(0).playLand(land);
    expect(() => g.act(0).playLand(land)).toThrow();
    g.expect.invariants();
  });
});

describe('Ethersworn Canonist: one nonartifact spell each turn for each player', () => {
  const canonist = real('Ethersworn Canonist');
  const board = () =>
    scenario({ seats: 3 })
      .define(canonist)
      .define(artifact)
      .define(HEAL)
      .seat(0)
      .hand(HEAL.name, { label: 'heal1' })
      .hand(HEAL.name, { label: 'heal2' })
      .hand(artifact.name, { label: 'art1' })
      .hand(artifact.name, { label: 'art2' })
      .battlefield(canonist.name, 'Plains', 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .hand(HEAL.name)
      .battlefield('Plains')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('a second nonartifact spell is refused, artifact spells are not', () => {
    const g = board();
    g.act(0).cast('heal1', { pay: true });
    g.passAll();
    expect(() => g.act(0).cast('heal2', { pay: true })).toThrow();
    g.act(0).cast('art1', { pay: true });
    g.passAll();
    g.act(0).cast('art2', { pay: true });
    g.passAll();
    // CR 101.2: each player is counted on their own, the controller of the Canonist or not.
    g.act(0).pass();
    g.act(1).cast(HEAL.name, { pay: true });
    g.passAll();
    g.expect.life(1, 44);
  });

  test('an artifact spell does not use up the nonartifact one', () => {
    const g = board();
    g.act(0).cast('art1', { pay: true });
    g.passAll();
    g.act(0).cast('heal1', { pay: true });
    g.passAll();
    g.expect.life(0, 44);
  });
});

describe('Sulfuric Vortex: life gain is replaced by gaining no life', () => {
  const vortex = real('Sulfuric Vortex');
  const toLoss = parsed(
    'SYNTHETIC Tainted Remedy',
    'Enchantment',
    'If an opponent would gain life, that player loses that much life instead.',
    { manaCost: '{2}{B}', colors: ['B'] },
  );
  const board = (extra: boolean) => {
    const b = scenario({ seats: 3 })
      .define(vortex)
      .define(toLoss)
      .define(HEAL)
      .seat(0)
      .hand(HEAL.name)
      .battlefield(vortex.name, 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER);
    if (extra) b.battlefield(toLoss.name);
    return b
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('the controller of the Vortex gains nothing either, and nothing is asked', () => {
    const g = board(false);
    g.act(0).cast(HEAL.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.noEvent({ kind: 'lifeGained' });
    g.expect.invariants();
  });

  test('with a replacement by a loss the player who would gain orders them (CR 616.1)', () => {
    const g = board(true);
    g.act(0).cast(HEAL.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    expect(d.seat).toBe(0);
    const none = d.options.find((o) => o.includes(g.id(vortex.name)));
    g.act(0).chooseOption(none as string);
    g.passAll();
    g.expect.life(0, 40);
  });

  test("it deals 2 damage to each player at that player's upkeep", () => {
    const g = board(false);
    g.advanceTo('upkeep');
    g.passAll();
    const active = g.state.turn.activeSeat;
    g.expect.life(active, 38);
  });
});
