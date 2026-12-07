// The cost of a batch of tokens on a big board, counted without a clock: how many permanents are derived afresh (a new pair of a game state and an object given to
// `derive`) and how many times the attack targets are listed while one instruction creates many tokens tapped and attacking (CR 508.4). The replacement effects that modify
// how the tokens enter are read once from the game before the batch (CR 614.12, 608.2f) and the targets once for the batch, so the work grows with the board plus the batch,
// not with their product. The cards are SYNTHETIC (written below) or real fixtures.
import { describe, expect, test, vi } from 'vitest';

const counts = vi.hoisted(() => ({
  pairs: 0,
  attackTargets: 0,
  seen: new WeakMap<object, WeakSet<object>>(),
}));

vi.mock('../src/rules/derive', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/rules/derive')>();
  return {
    ...original,
    derive: (
      state: Parameters<typeof original.derive>[0],
      obj: Parameters<typeof original.derive>[1],
    ) => {
      let objects = counts.seen.get(state);
      if (objects === undefined) {
        objects = new WeakSet();
        counts.seen.set(state, objects);
      }
      if (!objects.has(obj)) {
        objects.add(obj);
        counts.pairs += 1;
      }
      return original.derive(state, obj);
    },
  };
});

vi.mock('../src/rules/attack-targets', async (importOriginal) => {
  const original = await importOriginal<typeof import('../src/rules/attack-targets')>();
  return {
    ...original,
    attackTargets: (...args: Parameters<typeof original.attackTargets>) => {
      counts.attackTargets += 1;
      return original.attackTargets(...args);
    },
  };
});

// The counting mocks reach only modules loaded after them. Test files share their modules (`isolate: false`, vitest.config.ts),
// so the engine may already be loaded with the real `derive`: load it afresh, after the mocks.
vi.resetModules();
const { validateCard } = await import('../src/index');
const { scenario } = await import('../src/testing/index');
const { singleFaceCard } = await import('./dsl-helpers');

const BATCH = 30;
const BOARD = 40;

const HORDE = 'SYNTHETIC Great Horde Caller';
const horde = singleFaceCard({
  name: HORDE,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Goblin'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText:
    'Whenever one or more Goblins you control attack, create thirty 1/1 red Goblin creature tokens that are tapped and attacking.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'you', atLeast: 1, what: { subtypes: ['Goblin'] } },
      effect: {
        kind: 'createToken',
        token: {
          kind: 'custom',
          definition: {
            name: 'Goblin',
            manaCost: null,
            supertypes: [],
            types: ['creature'],
            subtypes: ['Goblin'],
            colors: ['R'],
            power: 1,
            toughness: 1,
            loyalty: null,
            defense: null,
            oracleText: '',
            abilities: [],
          },
        },
        count: BATCH,
        tapped: true,
        attacking: { at: { kind: 'triggerAttackedPlayer' }, controllerChooses: true },
      },
    },
  ],
});

const LIBRARY = Array.from({ length: 12 }, () => 'Mountain');

describe('a batch of tokens tapped and attacking on a big board', () => {
  test('the card is valid', () => {
    expect(validateCard(horde)).toEqual([]);
  });

  test('the work grows with the board plus the batch, not with their product', () => {
    const g = scenario()
      .seat(0)
      .define(horde)
      .library(...LIBRARY)
      .battlefield(HORDE, { label: 'horde' })
      // An "enters with" effect on the board: each token gets its counter (CR 614.12).
      .battlefield('SYNTHETIC Mutating Elder')
      .battlefield('Grizzly Bears', { count: BOARD })
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { count: BOARD })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'horde', target: { player: 1 } }]);
    const permanents = g.state.battlefield.length;
    counts.pairs = 0;
    counts.attackTargets = 0;
    g.passAll();
    const made = g.find({ name: 'Goblin', zone: 'battlefield', seat: 0 });
    expect(made).toHaveLength(BATCH);
    for (const token of made) expect(token.counters['+1/+1']).toBe(2);
    expect(g.state.combat?.attackers).toHaveLength(BATCH + 1);
    // The mocks counted: without them every bound below would hold with nothing counted.
    expect(counts.attackTargets).toBeGreaterThan(0);
    expect(counts.pairs).toBeGreaterThan(0);
    // One player to attack: nobody is asked, and the targets are listed once for the batch.
    expect(counts.attackTargets).toBeLessThanOrEqual(2);
    // Listing the effects again for each token would derive the whole board once per token: BATCH * permanents pairs and more.
    expect(counts.pairs).toBeLessThan(12 * (permanents + BATCH));
    expect(counts.pairs).toBeLessThan((BATCH * permanents) / 2);
  });
});
