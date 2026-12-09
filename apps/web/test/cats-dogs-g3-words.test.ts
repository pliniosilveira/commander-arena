// The words of group 3 of the Raining Cats and Dogs deck, read from the engine's SYNTHETIC fixtures (`synthetic-cats-dogs-g3.ts`): the split draw and the choice of tokens, and the
// log line of a split draw.
import { type Ability, syntheticCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { describeEvent } from '../src/game/describe';
import { replacementWording } from '../src/game/static-text';

const replacementOf = (name: string) => {
  const abilities: readonly Ability[] = syntheticCard(name).faces[0]?.abilities ?? [];
  const found = abilities.find((a) => a.kind === 'replacement');
  if (found?.kind !== 'replacement') throw new Error('no replacement');
  return found.replacement;
};

test('an opponent would draw two or more cards', () => {
  expect(replacementWording(replacementOf('SYNTHETIC Split Collector'))).toBe(
    'If an opponent would draw two or more cards, instead you and that player each draw a card',
  );
});

test('you may instead create that many of one token or of the other', () => {
  expect(replacementWording(replacementOf('SYNTHETIC Cat or Dog'))).toBe(
    'If you would create one or more tokens, you may instead create that many 2/2 green Cat creature tokens with haste or that many 3/1 green Dog creature tokens with vigilance',
  );
});

test('the log line of a split draw names the permanent', () => {
  const g = scenario().seat(0).battlefield('SYNTHETIC Split Collector').seat(1).build();
  const source = g.state.battlefield[0];
  if (source === undefined) throw new Error('no permanent');
  const text = describeEvent({ kind: 'drawSplit', seat: 1, source }, g.state, g.state, 0)?.text;
  expect(text).toBe(
    "SYNTHETIC Split Collector replaces opponent's draw: its controller and Opponent each draw a card instead.",
  );
});
