// Cards of the Tannuk deck (issue 895): Atarka's Command ("Your opponents can't gain life this turn." as a mode), Nissa's Pilgrimage and Druid Class. Each block parses the REAL Oracle
// text from the golden corpus, whole, then runs the result through `applyAction` with the scenario DSL.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const GOLDEN: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const LIB = Array.from({ length: 14 }, () => 'Forest');

describe('the real cards, whole', () => {
  test.each(["Atarka's Command"])('%s is supported', (name) => {
    const imported = real(name);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

describe("Atarka's Command: opponents can't gain life this turn, 3 damage to each opponent", () => {
  const COMMAND = real("Atarka's Command").definition;
  const MEND = 'SYNTHETIC Mend'; // gain 3 life, instant {W}

  const build = () =>
    scenario()
      .seat(0)
      .library(...LIB)
      .define(COMMAND)
      .hand(COMMAND.name)
      .battlefield('Mountain', 'Forest')
      .seat(1)
      .library(...LIB)
      .life(20)
      .hand(MEND)
      .battlefield('Plains')
      .at('precombatMain')
      .build();

  test('modes 0 and 1: each opponent takes 3 and the same opponent then gains no life', () => {
    const g = build();
    g.act(0).cast(COMMAND.name, { modes: [0, 1], pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.act(0).pass();
    g.act(1).cast(MEND, { pay: true });
    g.passAll();
    g.expect.life(1, 17);
  });

  test('without the mode an opponent gains life as ever', () => {
    const g = build();
    g.act(0).cast(COMMAND.name, { modes: [1, 3], pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.act(0).pass();
    g.act(1).cast(MEND, { pay: true });
    g.passAll();
    g.expect.life(1, 20);
  });
});
