// "You may have ~ enter as a copy of any creature on the battlefield, except its name is ~, it's legendary in addition to its other types, and it has \"{2}{U}{U}: Return ~ to its
// owner's hand at the beginning of the next end step.\"" (Sakashima the Impostor): the replacement `entersAsCopy` with `keepName`, `addSupertypes` and `addActivated`.
// Pins (rule numbers the repository's own comments already use; the CR text file was not in the worktree, so none was looked up): CR 614.12 and 707.9 (it enters as the copy),
// CR 707.9a (the name exception), CR 707.9b (the added ability is a copiable value), CR 603.7 and 603.7c (the delayed return is about the permanent), CR 400.7. SYNTHETIC card.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const IMPOSTOR = 'SYNTHETIC Mirror Impostor';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Mountain');

const returnSelf = {
  kind: 'activated',
  cost: [{ kind: 'mana', symbols: ['2', 'U', 'U'] }],
  effect: {
    kind: 'delayedTrigger',
    at: { step: 'endStep', whose: 'each' },
    effect: { kind: 'moveToZone', objects: { kind: 'this' }, to: 'hand' },
  },
} as const;

const impostor = singleFace({
  name: IMPOSTOR,
  manaCost: ['3', 'U', 'U'],
  types: ['creature'],
  subtypes: ['Shapeshifter'],
  power: 3,
  toughness: 1,
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText: 'You may have this creature enter as a copy of any creature on the battlefield.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'] },
        optional: true,
        duration: 'permanent',
        keepName: true,
        addSupertypes: ['legendary'],
        addActivated: [returnSelf],
      },
    },
  ],
});

const LANDS = Array.from({ length: 9 }, () => 'Island');

const game = () =>
  scenario()
    .define(impostor)
    .seat(0)
    .library(...LIBRARY)
    .hand(IMPOSTOR)
    .battlefield(...LANDS, BEARS)
    .seat(1)
    .library(...LIBRARY)
    .build();

describe('the shape is checked', () => {
  const withRule = (rule: Record<string, unknown>) =>
    ({
      ...impostor,
      faces: [
        {
          ...impostor.faces[0],
          abilities: [
            {
              kind: 'replacement',
              replacement: {
                kind: 'entersAsCopy',
                what: { types: ['creature'] },
                duration: 'permanent',
                ...rule,
              },
            },
          ],
        },
      ],
    }) as never;

  test('valid, and refused when empty or not activated', () => {
    expect(validateCard(impostor)).toEqual([]);
    expect(validateCard(withRule({ addActivated: [] })).length).toBeGreaterThan(0);
    expect(
      validateCard(withRule({ addActivated: [{ kind: 'static', effect: { kind: 'noop' } }] }))
        .length,
    ).toBeGreaterThan(0);
  });
});

describe('the copy', () => {
  test('it enters as the creature, keeps its name, is legendary and has the ability', () => {
    const g = game();
    g.act(0).cast(IMPOSTOR, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEARS, zone: 'battlefield', seat: 0 });
    g.expect.pt(IMPOSTOR, 2, 2);
    g.expect.derived(IMPOSTOR, { supertypes: ['legendary'], subtypes: ['Bear'], colors: ['G'] });
    g.expect.invariants();
  });

  test('the ability returns it to hand at the next end step', () => {
    const g = game();
    g.act(0).cast(IMPOSTOR, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEARS, zone: 'battlefield', seat: 0 });
    g.expect.zone(IMPOSTOR, 'battlefield');
    g.act(0).activate(IMPOSTOR, { pay: true });
    g.passAll();
    g.expect.zone(IMPOSTOR, 'battlefield');
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(IMPOSTOR, 'hand');
    g.expect.invariants();
  });

  test('declining: it enters as itself, without the ability', () => {
    const g = game();
    g.act(0).cast(IMPOSTOR, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.pt(IMPOSTOR, 3, 1);
    expect(() => g.act(0).try.activate(IMPOSTOR)).toThrow(/no activated ability/);
  });
});
