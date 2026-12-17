// `moveToZone` to the command zone (Leadership Vacuum, issue 202, CR 903.9, 400.3) is checked by `validateCard`: the objects are an `each` selector of commanders on the battlefield and the
// move has no other field. The cards are SYNTHETIC shapes built from a fixture, not real cards.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';

const base = syntheticCard('SYNTHETIC Cursed Looking Glass');
const face = base.faces[0];
if (face === undefined) throw new Error('no face');
const withEffect = (effect: unknown) =>
  validateCard({
    ...base,
    faces: [
      {
        ...face,
        abilities: [
          {
            kind: 'triggered',
            trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
            effect,
          },
        ],
      },
    ],
  } as never);

const commanders = {
  kind: 'each',
  filter: { zone: 'battlefield', commander: true, controller: 'you' },
};

describe('moveToZone to the command zone', () => {
  test('is valid for each commander on the battlefield', () => {
    expect(withEffect({ kind: 'moveToZone', objects: commanders, to: 'command' })).toEqual([]);
  });

  test('is refused for any creature, not only commanders', () => {
    const issues = withEffect({
      kind: 'moveToZone',
      objects: { kind: 'each', filter: { zone: 'battlefield', types: ['creature'] } },
      to: 'command',
    });
    expect(issues.length).toBeGreaterThan(0);
  });

  test('is refused for commanders in another zone, and with a position, a controller or a choice', () => {
    for (const extra of [{ position: 'top' }, { controller: 'you' }, { tapped: true }]) {
      expect(
        withEffect({ kind: 'moveToZone', objects: commanders, to: 'command', ...extra }).length,
      ).toBeGreaterThan(0);
    }
    expect(
      withEffect({
        kind: 'moveToZone',
        objects: { kind: 'each', filter: { zone: 'graveyard', commander: true } },
        to: 'command',
      }).length,
    ).toBeGreaterThan(0);
    expect(
      withEffect({
        kind: 'moveToZone',
        objects: { kind: 'choose', filter: { zone: 'battlefield', commander: true }, count: 1 },
        to: 'command',
      }).length,
    ).toBeGreaterThan(0);
  });
});
