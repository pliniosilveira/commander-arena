// Entwine (CR 702.42a, unverified here: no CR text in this checkout) and flavor-name labels on modes ("• Plain, Simple Garak — Exile target card ..."): the Oracle text is read by the grammar and run by the
// engine. Names start with SYNTHETIC; the text is the shape of the real cards of the issue 948 corpus entries (Wail of the Nim, Test of Loyalty).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const entwined = parsed(
  'SYNTHETIC Parsed Entwine',
  'Instant',
  'Choose one —\n• You gain 3 life.\n• Draw a card.\nEntwine {B}',
  { manaCost: '{2}{B}', colors: ['B'] },
);

describe('Entwine {B}', () => {
  test('is the engine keyword with its cost, next to a "choose one" modal text', () => {
    const [face] = entwined.faces;
    expect(face?.abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'entwine', cost: [{ kind: 'mana', symbols: ['B'] }] },
    });
    expect(face?.spell?.chooseModes).toEqual({ min: 1, max: 1 });
    expect(face?.spell?.modes).toHaveLength(2);
  });

  test('the engine offers both modes only with the entwine cost, and runs both', () => {
    const build = (swamps: number) =>
      scenario()
        .define(entwined)
        .seat(0)
        .hand(entwined.name)
        .battlefield('Swamp', { count: swamps })
        .library('Plains', 'Plains')
        .seat(1)
        .build();
    const poor = build(3);
    poor.act(0).cast(entwined.name);
    expect(poor.state.pending).toMatchObject({ kind: 'chooseModes', sets: [[0], [1]] });
    const rich = build(4);
    rich.act(0).cast(entwined.name).modes(0, 1).pay();
    rich.passAll();
    rich.expect.life(0, 43);
    rich.expect.handSize(0, 1);
    rich.expect.invariants();
  });
});

describe('a flavor name before each mode', () => {
  const labelled = parsed(
    'SYNTHETIC Parsed Labels',
    'Sorcery',
    'Choose one —\n• Plain, Simple Name — You gain 3 life.\n• Of the Other Order — Draw a card.',
    { manaCost: '{B}', colors: ['B'] },
  );

  test('is not part of the mode', () => {
    expect(labelled.faces[0]?.spell?.modes).toHaveLength(2);
    expect(labelled.faces[0]?.spell?.modes?.[0]?.effect).toMatchObject({ kind: 'gainLife' });
    expect(labelled.faces[0]?.spell?.modes?.[1]?.effect).toMatchObject({ kind: 'draw' });
  });
});
