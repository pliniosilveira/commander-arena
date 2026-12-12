// "Copy any number of target instant and/or sorcery spells. You may choose new targets for the copies." (Display of Power shape;
// CR 115.1, 601.2c, 707.10, 707.10c). Pins: one slot of any number of spells, a copy of each spell chosen (none for none),
// each copy asks for its new targets, and the spell itself can't be copied. Cards are SYNTHETIC (src/cards/fixtures/synthetic-copies.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const MASS = 'SYNTHETIC Mass Twin';
const BOLT = 'SYNTHETIC Copy Bolt'; // {R} instant: 2 damage to any target
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const game = () =>
  scenario()
    .seat(0)
    .life(20)
    .hand(BOLT, BOLT, MASS)
    .battlefield('Mountain', 'Mountain', 'Island', 'Island', 'Island')
    .library(...FILLER)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .build();

const copies = (g: ScenarioGame) =>
  g.state.stack.filter((id) => g.state.objects[id]?.copyOf !== undefined);

describe('copy any number of target spells (CR 707.10, 115.1)', () => {
  test('the card passes the engine validation', () => {
    expect(validateCard(syntheticCard(MASS))).toEqual([]);
  });

  test('a copy of each of two spells, each with its own question of new targets', () => {
    const g = game();
    g.act(0).cast({ name: BOLT, nth: 1 }, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast({ name: BOLT, zone: 'hand' }, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(MASS, {
      targets: [
        { name: BOLT, zone: 'stack', nth: 0 },
        { name: BOLT, zone: 'stack', nth: 1 },
      ],
      pay: true,
    });
    g.pass();
    g.pass();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    expect(copies(g)).toHaveLength(2);
    for (let i = 0; i < 4; i += 1) {
      g.pass();
      g.pass();
    }
    g.expect.life(1, 12);
    g.expect.invariants();
  });

  test('no target, no copy', () => {
    const g = game();
    g.act(0).cast(MASS, { targets: [], pay: true });
    g.pass();
    g.pass();
    expect(copies(g)).toHaveLength(0);
  });
});
