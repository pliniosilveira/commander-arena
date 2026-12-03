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
