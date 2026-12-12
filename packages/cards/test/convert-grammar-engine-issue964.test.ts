// Issue 964: Supernatural Stamina's granted return and Choreographed Sparks' copy of a spell, played through applyAction with the real cards of
// the golden corpus as the app imports them. The other cards are SYNTHETIC, read through the grammar only.
import { readFileSync } from 'node:fs';
import type { Action, CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const STAMINA = real('Supernatural Stamina');
const KILL = parsed('SYNTHETIC Parsed Kill', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
  colors: ['B'],
});
const SPARKS = real('Choreographed Sparks');
const SHOCK = parsed('SYNTHETIC Parsed Shock', 'Instant', '~ deals 2 damage to any target.', {
  manaCost: '{R}',
  colors: ['R'],
});
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
  colors: ['G'],
});
const FILLER = Array.from({ length: 10 }, () => 'Island');

/** Passes priority until the stack is empty, answering a trigger order or an optional question with the first offer. */
function settle(g: ScenarioGame) {
  for (let i = 0; i < 20; i += 1) {
    const d = g.state.pending;
    if (d !== null && d.kind !== 'priority')
      g.choose(d.seat as 0 | 1, g.legalActions(d.seat as 0 | 1)[0] as Action);
    else if (g.state.stack.length > 0) g.passAll();
    else break;
  }
}

describe('Supernatural Stamina (issue 964)', () => {
  test('the creature that dies this turn returns to the battlefield tapped', () => {
    const g = scenario()
      .define(STAMINA)
      .define(KILL)
      .define(BEAR)
      .seat(0)
      .hand(STAMINA.name, KILL.name)
      .battlefield(BEAR.name)
      .battlefield('Swamp', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(STAMINA.name, { targets: [{ name: BEAR.name, zone: 'battlefield' }], pay: true });
    settle(g);
    g.act(0).cast(KILL.name, { targets: [{ name: BEAR.name, zone: 'battlefield' }], pay: true });
    settle(g);
    const back = g.find({ name: BEAR.name, zone: 'battlefield', seat: 0 });
    expect(back).toHaveLength(1);
    expect(back[0]?.tapped).toBe(true);
  });
});

describe('Choreographed Sparks (issue 964)', () => {
  function withShockOnStack() {
    const g = scenario()
      .define(SPARKS)
      .define(SHOCK)
      .seat(0)
      .hand(SPARKS.name, SHOCK.name)
      .battlefield('Mountain', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(SHOCK.name, { targets: [{ player: 1 }], pay: true });
    return g;
  }

  test('can target an instant spell of its caster on the stack and copies it', () => {
    const g = withShockOnStack();
    g.act(0).cast(SPARKS.name, {
      modes: [0],
      targets: [{ name: SHOCK.name, zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    // "You may choose new targets for the copy" (CR 707.10c): the copy keeps the opponent.
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets({ player: 1 });
    settle(g);
    g.expect.life(1, 36);
  });
});
