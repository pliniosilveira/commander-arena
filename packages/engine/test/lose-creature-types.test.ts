// "Target creature loses all creature types until end of turn" (`setTypes.loseCreatureTypes`, CR 205.3m, 613.1d, 613.3): the node validates only alone, and a later effect can give types back.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const spellWith = (change: Record<string, unknown>) =>
  singleFaceCard({
    name: 'SYNTHETIC Type Eraser',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Target creature loses all creature types until end of turn.',
    spell: {
      targets: [
        {
          id: 't1',
          what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
        },
      ],
      effect: {
        kind: 'setTypes',
        objects: { kind: 'target', id: 't1' },
        duration: 'untilEndOfTurn',
        ...change,
      },
    },
  } as never);

describe('validation', () => {
  test('loseCreatureTypes alone is valid', () => {
    expect(validateCard(spellWith({ loseCreatureTypes: true }))).toEqual([]);
  });

  test.each([
    ['allCreatureTypes', { allCreatureTypes: true }],
    ['subtypes', { subtypes: ['Elf'] }],
    ['types', { types: ['artifact'] }],
    ['additive', { additive: true }],
  ])('with %s it is refused', (_name, extra) => {
    expect(validateCard(spellWith({ loseCreatureTypes: true, ...extra })).length).toBeGreaterThan(
      0,
    );
  });

  test('false is refused', () => {
    expect(validateCard(spellWith({ loseCreatureTypes: false })).length).toBeGreaterThan(0);
  });
});

describe('play', () => {
  test('a creature loses its creature types and keeps its card types', () => {
    const eraser = spellWith({ loseCreatureTypes: true });
    const g = scenario()
      .define(eraser)
      .seat(0)
      .hand(eraser.name)
      .battlefield('Island')
      .battlefield('Grizzly Bears')
      .seat(1)
      .build();
    g.expect.derived('Grizzly Bears', { types: ['creature'], subtypes: ['Bear'] });
    g.act(0).cast(eraser.name, { targets: [{ name: 'Grizzly Bears' }], pay: true });
    g.passAll();
    g.expect.derived('Grizzly Bears', { types: ['creature'], subtypes: [] });
  });
});
