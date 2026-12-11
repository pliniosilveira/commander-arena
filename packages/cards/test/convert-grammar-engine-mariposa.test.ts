// Mariposa Military Base (the Mutant Menace deck, issue #123): "You may have this land enter tapped. If you do, you get two rad counters." The line, then the REAL card of the golden
// corpus read through the grammar only (no override), defined in an engine scenario and played through applyAction. CR 614.1c, 614.12, 122.1i. The Scryfall rulings the card carries
// restate the rad counter rules (CR 122.1i, 728.1) and say nothing about this replacement.
import { readFileSync } from 'node:fs';
import { type Ability, type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import {
  fromGoldenCard,
  type GoldenCard,
  importCard,
  matchAbility,
  parseGolden,
} from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function abilities(text: string): readonly Ability[] {
  const m = matchAbility(text);
  if (!m.ok) throw new Error(`"${text}" stopped at "${m.stoppedAt}" (${m.closestRule})`);
  return m.abilities;
}

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const MARIPOSA = real('Mariposa Military Base');
const FILLER = Array.from({ length: 30 }, () => 'Island');

describe('the line', () => {
  const expected = [
    { kind: 'replacement', replacement: { kind: 'entersTappedMayGainRad', rad: 2 } },
  ];

  test('lowers to the optional enters-tapped replacement with its rad counters', () => {
    expect(abilities('You may have ~ enter tapped. If you do, you get two rad counters.')).toEqual(
      expected,
    );
    expect(
      abilities(
        'You may have ~ enter the battlefield tapped. If you do, you get two rad counters.',
      ),
    ).toEqual(expected);
    expect(abilities('You may have ~ enter tapped. If you do, you get 3 rad counters.')).toEqual([
      { kind: 'replacement', replacement: { kind: 'entersTappedMayGainRad', rad: 3 } },
    ]);
    expect(abilities('You may have ~ enter tapped. If you do, you get a rad counter.')).toEqual([
      { kind: 'replacement', replacement: { kind: 'entersTappedMayGainRad', rad: 1 } },
    ]);
  });

  test('other consequences stay unparsed (honesty: nothing is half read)', () => {
    for (const text of [
      'You may have ~ enter tapped. If you do, you get two energy counters.',
      'You may have ~ enter tapped. If you do, you gain 2 life.',
      'You may have ~ enter tapped. If you do, you get two rad counters and you gain 2 life.',
      'You may have ~ enter tapped.',
    ]) {
      expect(matchAbility(text).ok, text).toBe(false);
    }
  });
});

describe('Mariposa Military Base', () => {
  const game = (seats: 2 | 3 | 4 = 2) => {
    let b = scenario({ seats }).define(MARIPOSA);
    for (let seat = 0; seat < seats; seat += 1) b = b.seat(seat).library(...FILLER);
    return b.seat(0).hand(MARIPOSA.name).at('precombatMain', { active: 0, turn: 1 }).build();
  };
  const rad = (g: ReturnType<typeof game>, seat: number) => g.state.seats[seat]?.rad ?? 0;

  test('is supported, with the replacement before its mana and draw abilities', () => {
    const kinds = MARIPOSA.faces[0]?.abilities.map((a) => a.kind);
    expect(kinds).toEqual(['replacement', 'mana', 'activated']);
  });

  test('entering tapped for two rad counters', () => {
    const g = game();
    g.act(0).playLand(MARIPOSA.name);
    g.act(0).accept();
    g.expect.tapped(MARIPOSA.name, true);
    expect(rad(g, 0)).toBe(2);
    expect(rad(g, 1)).toBe(0);
  });

  test('entering untapped without counters', () => {
    const g = game();
    g.act(0).playLand(MARIPOSA.name);
    g.act(0).decline();
    g.expect.tapped(MARIPOSA.name, false);
    expect(rad(g, 0)).toBe(0);
    g.act(0).tapForMana(MARIPOSA.name);
    expect(g.state.seats[0]?.manaPool.map((m) => m.color)).toEqual(['C']);
  });

  test.each([3, 4] as const)('at a table of %i only its controller gets the counters', (n) => {
    const g = game(n);
    g.act(0).playLand(MARIPOSA.name);
    g.act(0).accept();
    expect(rad(g, 0)).toBe(2);
    for (let seat = 1; seat < n; seat += 1) expect(rad(g, seat)).toBe(0);
  });
});
