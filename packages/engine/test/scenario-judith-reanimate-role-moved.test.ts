// Not Dead After All (issue 948): "When this creature dies, return it to the battlefield tapped under its owner's control, then create a Wicked Role token attached to it." (CR 303.7,
// 400.7j, 603.6c). The Role is attached to the new object that the return put onto the battlefield (`createToken.attachTo` `moved`). The Wicked Role is the engine's predefined token.
// Cards: the SYNTHETIC Phoenix Cub of this file and the real Lightning Bolt and Forest.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCardStructure } from '../src/ast/validate';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const CUB = 'SYNTHETIC Role Phoenix Cub';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const dies: Ability = {
  kind: 'triggered',
  trigger: { kind: 'dies', what: { kind: 'this' } },
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'moveToZone',
        objects: { kind: 'triggerCard' },
        to: 'battlefield',
        controller: 'owner',
        tapped: true,
      },
      {
        kind: 'createToken',
        token: { kind: 'preset', preset: 'Wicked Role' },
        count: 1,
        attachTo: { kind: 'moved' },
      },
    ],
  },
};

const cub = singleFaceCard({
  name: CUB,
  manaCost: ['1', 'R'],
  types: ['creature'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText: 'Test.',
  abilities: [dies],
});

const board = () =>
  scenario()
    .define(cub)
    .seat(0)
    .library(...LIBRARY)
    .hand('Lightning Bolt')
    .battlefield(CUB, 'Mountain')
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Forest')
    .at('precombatMain', { active: 0 })
    .build();

describe('a Role attached to the creature that just returned (CR 303.7, 400.7j)', () => {
  test('the creature returns tapped and the Wicked Role is attached to the new object', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: [CUB], pay: true });
    g.passAll();
    const [back] = g.find({ name: CUB });
    expect(back?.zone).toBe('battlefield');
    expect(back?.tapped).toBe(true);
    const roles = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token?.characteristics.name === 'Wicked Role',
    );
    expect(roles).toHaveLength(1);
    expect(roles[0]?.attachedTo).toBe(back?.id);
    g.expect.pt(CUB, 3, 3);
    g.expect.invariants();
  });

  test('the structure check accepts a moved host after a move and refuses it with none before it', () => {
    expect(validateCardStructure(cub).map((i) => i.message)).toEqual([]);
    const bare = singleFaceCard({
      name: 'SYNTHETIC Role Bare Moved',
      manaCost: ['1'],
      types: ['creature'],
      colors: [],
      colorIdentity: [],
      power: 1,
      toughness: 1,
      oracleText: 'Test.',
      abilities: [
        {
          kind: 'triggered',
          trigger: { kind: 'dies', what: { kind: 'this' } },
          effect: {
            kind: 'createToken',
            token: { kind: 'preset', preset: 'Wicked Role' },
            count: 1,
            attachTo: { kind: 'moved' },
          },
        } as Ability,
      ],
    });
    expect(validateCardStructure(bare).length).toBeGreaterThan(0);
  });
});
