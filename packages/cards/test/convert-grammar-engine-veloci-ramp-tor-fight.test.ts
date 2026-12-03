// Veloci-Ramp-Tor (issue 137), the group of fights, damage triggers and target-based cost reductions: the REAL cards of the golden corpus read through the grammar only,
// defined in an engine scenario and played through applyAction. No ruling of any card is used.
import { readFileSync } from 'node:fs';
import { type CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 30 }, () => 'Island');
const on = (...defs: CardDefinition[]) => {
  const b = scenario().seat(0);
  for (const d of defs) b.define(d);
  return b
    .library(...FILLER)
    .seat(1)
    .library(...FILLER);
};

// SYNTHETIC creatures: a 2/2 Dinosaur, a 2/2 Bear and a 0/5 Wall.
const DINO = parsed('SYNTHETIC Test Dinosaur', 'Creature — Dinosaur', '', {
  power: '2',
  toughness: '2',
  manaCost: '{1}{G}',
  colors: ['G'],
});
const BEAR = parsed('SYNTHETIC Test Bear', 'Creature — Bear', '', {
  power: '2',
  toughness: '2',
  manaCost: '{1}{G}',
  colors: ['G'],
});
const WALL = parsed('SYNTHETIC Test Wall', 'Creature — Wall', '', {
  power: '0',
  toughness: '5',
  manaCost: '{2}{W}',
  colors: ['W'],
});

const STOMP = real('Savage Stomp');

describe('Savage Stomp (costs {2} less if it targets a Dinosaur you control; a +1/+1 counter, then that creature fights)', () => {
  const game = (mine: string) =>
    on(STOMP, DINO, BEAR, WALL)
      .seat(0)
      .hand(STOMP.name)
      .battlefield('Forest', { count: 2 })
      .battlefield(mine)
      .seat(1)
      .battlefield(WALL.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('with a Dinosaur I control as the first target it costs {G}: two lands are plenty (CR 601.2f)', () => {
    const g = game(DINO.name);
    g.act(0).cast(STOMP.name, { targets: [{ name: DINO.name }, { name: WALL.name }], pay: true });
    g.passAll();
    g.expect.counters(DINO.name, { '+1/+1': 1 });
    // The 3/3 Dinosaur fights the 0/5 Wall: it deals 3 and takes 0.
    g.expect.damage(WALL.name, 3);
    g.expect.damage(DINO.name, 0);
  });

  test('with a creature that is no Dinosaur it costs {2}{G}: two lands cannot pay it', () => {
    const g = game(BEAR.name);
    g.act(0).cast(STOMP.name, { targets: [{ name: BEAR.name }, { name: WALL.name }] });
    expect(() => g.act(0).payAuto()).toThrow();
    g.expect.counters(BEAR.name, {});
  });

  test('the reduction reads a Dinosaur I control, not one an opponent controls', () => {
    const g = on(STOMP, DINO, BEAR)
      .seat(0)
      .hand(STOMP.name)
      .battlefield('Forest', { count: 2 })
      .battlefield(BEAR.name)
      .seat(1)
      .battlefield(DINO.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(STOMP.name, { targets: [{ name: BEAR.name }, { name: DINO.name }] });
    expect(() => g.act(0).payAuto()).toThrow();
  });
});

const WAYTA = real('Wayta, Trainer Prodigy');
const RAPTORS = real('Wrathful Raptors');
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

describe('Wayta, Trainer Prodigy ({2}{G}, {T}: fight; costs {2} less if it targets two creatures you control)', () => {
  const ability = WAYTA.faces[0]?.abilities.findIndex((a) => a.kind === 'activated') ?? -1;
  const game = (lands: number) =>
    on(WAYTA, DINO, BEAR, WALL)
      .seat(0)
      .battlefield(WAYTA.name)
      .battlefield(...Array.from({ length: lands }, () => 'Forest'))
      .battlefield(DINO.name)
      .battlefield(BEAR.name)
      .seat(1)
      .battlefield(WALL.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('two creatures I control: it costs {G}, one Forest is enough (CR 601.2f, 602.2b)', () => {
    const g = game(1);
    g.act(0).activate(WAYTA.name, { ability });
    g.act(0).chooseTargets({ name: DINO.name }, { name: BEAR.name });
    g.act(0).payAuto();
    g.passAll();
    // The two 2/2s fight: each takes 2 and dies.
    g.expect.zone(DINO.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
  });

  test('a creature of an opponent as the other target: the full {2}{G} is due, three Forests pay it', () => {
    const g = game(3);
    g.act(0).activate(WAYTA.name, { ability });
    g.act(0).chooseTargets({ name: DINO.name }, { name: WALL.name });
    g.act(0).payAuto();
    g.passAll();
    g.expect.damage(WALL.name, 2);
  });

  test('a creature of an opponent as the other target: one Forest cannot pay the full cost', () => {
    const g = game(1);
    g.act(0).activate(WAYTA.name, { ability });
    g.act(0).chooseTargets({ name: DINO.name }, { name: WALL.name });
    expect(() => g.act(0).payAuto()).toThrow();
    g.expect.damage(WALL.name, 0);
  });

  test('with no land at all not even the reduced cost can be paid, so the ability is not offered', () => {
    const g = game(0);
    expect(g.act(0).try.activate(WAYTA.name, { ability }).ok).toBe(false);
  });
});

describe('Wrathful Raptors (a Dinosaur you control dealt damage deals that much to any target that is no Dinosaur)', () => {
  const game = () =>
    on(RAPTORS)
      .seat(0)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield(RAPTORS.name)
      .battlefield(BEARS, { label: 'mybear' })
      .seat(1)
      .battlefield(BEARS, { label: 'theirbear' })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('3 damage to my Raptors: it deals 3 to a creature that is no Dinosaur', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ name: RAPTORS.name }], pay: true });
    g.passAll();
    g.act(0).chooseTargets('theirbear');
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.damage(RAPTORS.name, 3);
  });

  test('the Raptors themselves are not a legal target of their trigger', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ name: RAPTORS.name }], pay: true });
    g.passAll();
    expect(() => g.act(0).chooseTargets({ name: RAPTORS.name })).toThrow();
  });
});

describe('Wayta doubles the damage triggers of the Dinosaurs (CR 603.2d)', () => {
  const WATCHER = parsed(
    'SYNTHETIC Damage Watcher',
    'Creature — Bird',
    'Whenever a creature is dealt damage, you gain 1 life.',
    { power: '1', toughness: '1', manaCost: '{W}', colors: ['W'] },
  );
  const game = (...extra: string[]) =>
    on(WAYTA, RAPTORS, WATCHER)
      .seat(0)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield(...extra)
      .battlefield(RAPTORS.name)
      .battlefield(BEARS, { label: 'mybear' })
      .seat(1)
      .battlefield(BEARS, { label: 'theirbear' })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('with Wayta the Raptors trigger twice for one bolt: 3 damage from each', () => {
    const g = game(WAYTA.name);
    g.act(0).cast(BOLT, { targets: [{ name: RAPTORS.name }], pay: true });
    g.passAll();
    g.act(0).chooseTargets('theirbear');
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    expect(g.state.seats[1]?.life).toBe(37);
    g.expect.invariants();
  });

  // A watcher with no target gives a count: one life for each trigger.
  const lifeGained = (g: ReturnType<ReturnType<typeof scenario>['build']>, seat: 0 | 1 | 2 = 0) => {
    const before = g.state.seats[seat]?.life ?? 0;
    g.passAll();
    g.passAll();
    return (g.state.seats[seat]?.life ?? 0) - before;
  };

  test('without Wayta the Raptors trigger once', () => {
    const g = game();
    g.act(0).cast(BOLT, { targets: [{ name: RAPTORS.name }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets({ player: 1 });
    expect(g.state.pending?.kind).not.toBe('targets');
  });

  test('the watcher triggers twice for damage to my creature (CR 603.2d)', () => {
    const g = game(WAYTA.name, WATCHER.name);
    g.act(0).cast(BOLT, { targets: ['mybear'], pay: true });
    expect(lifeGained(g)).toBe(2);
  });

  test('only damage to a creature I control counts: the watcher triggers twice for my creature, once for another player\'s (three seats)', () => {
    const three = (target: string) => {
      const g = scenario({ seats: 3 })
        .define(WAYTA)
        .define(WATCHER)
        .seat(0)
        .hand(BOLT)
        .battlefield('Mountain')
        .battlefield(WAYTA.name, WATCHER.name)
        .battlefield(BEARS, { label: 'mybear' })
        .seat(1)
        .battlefield(BEARS, { label: 'theirbear' })
        .seat(2)
        .battlefield(BEARS, { label: 'otherbear' })
        .at('precombatMain', { active: 0, turn: 1 })
        .build();
      g.act(0).cast(BOLT, { targets: [target], pay: true });
      return lifeGained(g);
    };
    expect(three('mybear')).toBe(2);
    expect(three('theirbear')).toBe(1);
    expect(three('otherbear')).toBe(1);
  });
});
