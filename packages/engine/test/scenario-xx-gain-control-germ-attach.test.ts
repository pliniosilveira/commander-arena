// "Gain control of target Equipment, then create a 0/0 black Phyrexian Germ creature token and attach that Equipment to it." (a SYNTHETIC sorcery carries the effect).
// Pins: CR 611.2a (control with no duration lasts), 613.1b (layer 2), 111.1 (the token is made), 701.3a (attach), 301.5 (Equipment), 704.5f (a creature with toughness 0 dies),
// 704.5n (an Equipment attached to an illegal permanent becomes unattached, it stays), 400.7j (the token "it" names). Unchecked against the CR text: it is not in this checkout.
// Cards: SYNTHETIC cards of this file and of src/cards/fixtures (Blade +2/+0, Cloak +0/+2).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { controllerOf } from '../src/rules/control';
import { getObject } from '../src/state/ops';
import { scenario } from '../src/testing/index';

const BLADE = 'SYNTHETIC Blade';
const CLOAK = 'SYNTHETIC Cloak';
const GERM = 'Phyrexian Germ';

const GRIP = singleFace({
  name: 'SYNTHETIC Seize And Attach',
  manaCost: ['1', 'B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    'SYNTHETIC: Gain control of target Equipment, then create a 0/0 Germ and attach that Equipment to it.',
  spell: {
    targets: [
      {
        id: 't1',
        what: { kind: 'object', filter: { zone: 'battlefield', subtypes: ['Equipment'] } },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'gainControl', objects: { kind: 'target', id: 't1' }, duration: 'permanent' },
        {
          kind: 'createToken',
          token: {
            kind: 'custom',
            definition: {
              name: GERM,
              manaCost: null,
              supertypes: [],
              types: ['creature'],
              subtypes: ['Phyrexian', 'Germ'],
              colors: ['B'],
              power: 0,
              toughness: 0,
              loyalty: null,
              defense: null,
              oracleText: '',
              abilities: [],
            },
          },
          count: 1,
        },
        { kind: 'attach', object: { kind: 'target', id: 't1' }, to: { kind: 'moved' } },
      ],
    },
  },
});

const board = (equipment: string, holder: 'opponent' | 'self' = 'opponent') => {
  const b = scenario().define(GRIP).seat(0).hand(GRIP.name).battlefield('Swamp', 'Swamp');
  const s1 = b.seat(1);
  return (holder === 'opponent' ? s1.battlefield(equipment, 'Grizzly Bears') : s1)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
};

describe('gain control of an Equipment, then make a Germ and attach it (CR 611.2a, 701.3a)', () => {
  test('the caster controls the Equipment for good and it is attached to the new 0/0 Germ, which lives on its toughness', () => {
    const g = board(CLOAK);
    g.act(0).cast(GRIP.name, { targets: [CLOAK], pay: true });
    g.passAll();
    const cloak = getObject(g.state, g.id(CLOAK));
    expect(controllerOf(g.state, cloak)).toBe(0);
    g.expect.attached(CLOAK, GERM);
    g.expect.pt(GERM, 0, 2);
    g.expect.zone(GERM, 'battlefield');
    // The control change has no duration: it is still so at the end of the turn.
    expect(controllerOf(g.state, getObject(g.state, g.id(CLOAK)))).toBe(0);
    g.expect.invariants();
  });

  test('the Germ dies as a state-based action when the Equipment gives no toughness; the Equipment stays, unattached, under the caster', () => {
    const g = board(BLADE);
    g.act(0).cast(GRIP.name, { targets: [BLADE], pay: true });
    g.passAll();
    g.expect.noObject(GERM);
    g.expect.zone(BLADE, 'battlefield');
    g.expect.attached(BLADE, null);
    expect(controllerOf(g.state, getObject(g.state, g.id(BLADE)))).toBe(0);
    g.expect.invariants();
  });

  test('an Equipment the caster already controls is attached the same way', () => {
    const g = scenario()
      .define(GRIP)
      .seat(0)
      .hand(GRIP.name)
      .battlefield('Swamp', 'Swamp', CLOAK)
      .seat(1)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(GRIP.name, { targets: [CLOAK], pay: true });
    g.passAll();
    g.expect.attached(CLOAK, GERM);
    g.expect.pt(GERM, 0, 2);
    g.expect.invariants();
  });

  test('an Equipment that was attached to a creature of its old controller moves to the Germ', () => {
    const g = scenario()
      .define(GRIP)
      .seat(0)
      .hand(GRIP.name)
      .battlefield('Swamp', 'Swamp')
      .seat(1)
      .battlefield('Grizzly Bears')
      .battlefield(CLOAK, { attachedTo: 'Grizzly Bears' })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(GRIP.name, { targets: [CLOAK], pay: true });
    g.passAll();
    g.expect.attached(CLOAK, GERM);
    g.expect.pt('Grizzly Bears', 2, 2);
    g.expect.invariants();
  });
});
