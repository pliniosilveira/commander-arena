// "You may cast this spell as though it had flash if you pay {2} more to cast it." (Rout, CR 601.3b, 601.2f, 118.8, 307.1): the spell's own permission costs {2} more, paid exactly
// when the permission is what lets it be cast now. The card is SYNTHETIC (src/cards/fixtures/synthetic-rout.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ROUT = 'SYNTHETIC Rout Like'; // {3}{W}{W}
const BEARS = 'Grizzly Bears';
const FILLER = Array.from({ length: 14 }, () => 'Plains');

const game = (opts: { lands: number; active: 0 | 1 | 2; seats?: 2 | 3 }) => {
  let b = scenario({ seats: opts.seats ?? 2 })
    .define(syntheticCard(ROUT))
    .seat(0)
    .library(...FILLER)
    .hand(ROUT)
    .battlefield('Plains', { count: opts.lands })
    .battlefield(BEARS)
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS);
  if ((opts.seats ?? 2) === 3)
    b = b
      .seat(2)
      .library(...FILLER)
      .battlefield(BEARS);
  return b.at('precombatMain', { active: opts.active }).build();
};
const untappedLands = (g: ReturnType<typeof game>) =>
  g.find({ name: 'Plains', zone: 'battlefield', seat: 0 }).filter((p) => !p.tapped).length;

describe('flash if you pay {2} more', () => {
  test('the card is valid', () => {
    expect(validateCard(syntheticCard(ROUT))).toEqual([]);
  });

  test('in my own main phase with an empty stack it costs {3}{W}{W} only', () => {
    const g = game({ lands: 7, active: 0 });
    g.act(0).cast(ROUT, { pay: true });
    expect(untappedLands(g)).toBe(2);
  });

  test('on the opponent’s turn it is cast for {5}{W}{W}: two more lands are tapped', () => {
    const g = game({ lands: 7, active: 1 });
    g.act(1).pass();
    g.act(0).cast(ROUT, { pay: true });
    expect(untappedLands(g)).toBe(0);
  });

  test('on the opponent’s turn with only the base cost in lands it cannot be cast', () => {
    const g = game({ lands: 5, active: 1 });
    g.act(1).pass();
    expect(g.act(0).try.cast(ROUT).ok).toBe(false);
  });

  test('in my own main phase five lands are enough', () => {
    const g = game({ lands: 5, active: 0 });
    expect(g.act(0).try.cast(ROUT).ok).toBe(true);
  });

  test('the spell then resolves: all creatures are destroyed', () => {
    const g = game({ lands: 7, active: 1 });
    g.act(1).pass();
    g.act(0).cast(ROUT, { pay: true });
    g.passAll();
    g.expect.zone(ROUT, 'graveyard', { seat: 0 });
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('in a game with three seats it can be cast on another seat’s turn, the extra {2} paid', () => {
    const g = game({ lands: 7, active: 2, seats: 3 });
    g.act(2).pass();
    g.act(0).cast(ROUT, { pay: true });
    expect(untappedLands(g)).toBe(0);
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(0);
  });

  test('in a game with three seats five lands do not allow it on another seat’s turn', () => {
    const g = game({ lands: 5, active: 1, seats: 3 });
    g.act(1).pass();
    expect(g.act(0).try.cast(ROUT).ok).toBe(false);
  });
});

describe('the mana cost of the permission is validated', () => {
  const withStatic = (patch: Record<string, unknown>) => {
    const def = syntheticCard(ROUT);
    const face = def.faces[0];
    if (face === undefined) throw new Error('no face');
    const [ability] = face.abilities;
    if (ability?.kind !== 'static') throw new Error('no static');
    return {
      ...def,
      faces: [{ ...face, abilities: [{ ...ability, static: { ...ability.static, ...patch } }] }],
    } as unknown as typeof def;
  };

  test('a non-empty list of mana costs is required', () => {
    expect(validateCard(withStatic({ instantSpeedMana: [] })).length).toBeGreaterThan(0);
    expect(
      validateCard(withStatic({ instantSpeedMana: [{ kind: 'tap' }] })).length,
    ).toBeGreaterThan(0);
  });

  test('it belongs to the permission of the spell itself', () => {
    expect(
      validateCard(
        withStatic({
          spells: { types: ['artifact'] },
          instantSpeedMana: [{ kind: 'mana', symbols: ['2'] }],
        }),
      ).length,
    ).toBeGreaterThan(0);
  });
});
