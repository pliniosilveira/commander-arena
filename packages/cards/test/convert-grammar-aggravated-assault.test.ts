// "{3}{R}{R}: Untap all creatures you control. After this main phase, there is an additional combat phase followed by an additional main phase. Activate only as a sorcery."
// (Aggravated Assault). The REAL Oracle text (the golden corpus's golden.jsonl) goes through the grammar as a card with no override and is played through applyAction. Pins: CR 602.5d
// (an ability activated only as a sorcery is activated in its controller's main phase with an empty stack, so it resolves in that main phase, CR 500.2), CR 500.8 (the phases are added
// right after the phase that is going on), CR 505.1a (the added main phase is a postcombat main phase), and the rulings: it is usually activated in the second main phase, and it may be
// activated more than once a turn.
import { readFileSync } from 'node:fs';
import type { Ability, CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ASSAULT = real('Aggravated Assault');
const LIBRARY = Array.from({ length: 10 }, () => 'Mountain');

function board(step: 'postcombatMain' | 'beginningOfCombat', mountains = 5) {
  return scenario({ seats: 2 })
    .define(ASSAULT)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(ASSAULT.name, ...Array.from({ length: mountains }, () => 'Mountain'))
    .battlefield('Grizzly Bears', { label: 'bears', tapped: true })
    .seat(1)
    .library(...LIBRARY)
    .at(step, { active: 0, turn: 3 })
    .build();
}

/** The steps the turn goes through from now to its end step, each once in a row. */
function stepsToEnd(g: ReturnType<typeof board>): string[] {
  const steps: string[] = [];
  for (let i = 0; i < 60 && g.state.turn.step !== 'end'; i += 1) {
    if (steps[steps.length - 1] !== g.state.turn.step) steps.push(g.state.turn.step);
    if (g.state.pending?.kind === 'declareAttackers') g.act(0).attack([]);
    else g.passAll();
  }
  return steps;
}

describe('Aggravated Assault', () => {
  test('the card is valid; the same ability without "Activate only as a sorcery" is not', () => {
    expect(validateCard(ASSAULT)).toEqual([]);
    const face = ASSAULT.faces[0];
    if (face === undefined) throw new Error('no face');
    const anyTime = face.abilities.map((a): Ability => {
      if (a.kind !== 'activated') return a;
      const { timing: _timing, ...rest } = a;
      return rest;
    });
    expect(validateCard({ ...ASSAULT, faces: [{ ...face, abilities: anyTime }] })).not.toEqual([]);
  });

  test('in the second main phase: the creatures untap, then a combat and a main phase are added', () => {
    const g = board('postcombatMain');
    g.act(0).activate(ASSAULT.name, { pay: true });
    g.passAll();
    expect(g.object('bears').tapped).toBe(false);
    const steps = stepsToEnd(g);
    expect(steps.filter((s) => s === 'beginningOfCombat')).toHaveLength(1);
    expect(steps.filter((s) => s === 'postcombatMain')).toHaveLength(2);
    expect(steps.indexOf('beginningOfCombat')).toBeLessThan(steps.lastIndexOf('postcombatMain'));
    g.expect.invariants();
  });

  test('activated twice, it adds two combat phases', () => {
    const g = board('postcombatMain', 10);
    g.act(0).activate(ASSAULT.name, { pay: true });
    g.passAll();
    g.act(0).activate(ASSAULT.name, { pay: true });
    g.passAll();
    const steps = stepsToEnd(g);
    expect(steps.filter((s) => s === 'beginningOfCombat')).toHaveLength(2);
  });

  test('it can not be activated during combat', () => {
    const g = board('beginningOfCombat');
    expect(g.act(0).try.activate(ASSAULT.name).ok).toBe(false);
  });
});
