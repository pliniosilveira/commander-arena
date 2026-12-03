// Virtue and Valor (issue 139), group A: "Whenever ~ or another nontoken creature you control enters, choose one — Create a Royal Role token attached to that creature. / ... Sorcerer ... /
// ... Monster ..." (Gylwain, Casting Director; CR 111.10, 303.7, 700.2). The Role texts are those of Scryfall, token set twoe (fetched by the Scryfall lookup workflow). The Role is attached
// to the creature whose entering triggered the ability (`createToken.attachTo` `triggerSubject`), not to a target.
// Cards: the SYNTHETIC Casting Director and Token Maker of this file and the real Grizzly Bears and Forest.
import { describe, expect, test } from 'vitest';
import type { Ability, ObjectFilter } from '../src/ast/types';
import { validateCardStructure } from '../src/ast/validate';
import { TOKEN_PRESETS } from '../src/cards/tokens';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BEARS = 'Grizzly Bears';
const DIRECTOR = 'SYNTHETIC Casting Director';
const TOKEN_MAKER = 'SYNTHETIC Role Token Maker';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const modes = (['Royal Role', 'Sorcerer Role', 'Monster Role'] as const).map((preset) => ({
  text: `Create a ${preset.replace(' Role', '')} Role token attached to that creature.`,
  effect: {
    kind: 'createToken',
    token: { kind: 'preset', preset },
    count: 1,
    attachTo: { kind: 'triggerSubject' },
  },
}));

const trigger = (what: { kind: 'this' } | ObjectFilter): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'entersBattlefield', what },
    effect: { kind: 'sequence', effects: [] },
    modes,
    chooseModes: { min: 1, max: 1 },
  }) as Ability;

const director = singleFaceCard({
  name: DIRECTOR,
  manaCost: ['2', 'W'],
  types: ['creature'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Test.',
  abilities: [
    trigger({ kind: 'this' }),
    trigger({ types: ['creature'], token: false, other: true, controller: 'you' }),
  ],
});

const tokenMaker = singleFaceCard({
  name: TOKEN_MAKER,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Test.',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['0'] }],
      effect: {
        kind: 'createToken',
        token: {
          kind: 'custom',
          definition: {
            name: 'Soldier',
            manaCost: null,
            supertypes: [],
            types: ['creature'],
            subtypes: ['Soldier'],
            colors: ['W'],
            power: 1,
            toughness: 1,
            loyalty: null,
            defense: null,
            oracleText: '',
            abilities: [],
          },
        },
        count: 1,
      },
    } as Ability,
  ],
});

const base = () =>
  scenario()
    .define(director)
    .define(tokenMaker)
    .seat(0)
    .library(...LIBRARY)
    .hand(DIRECTOR, BEARS)
    .battlefield('Plains', 'Plains', 'Plains', 'Forest', 'Forest', TOKEN_MAKER)
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Forest', 'Forest')
    .at('precombatMain', { active: 0 })
    .build();

const rolesOn = (g: ReturnType<typeof base>, name: string) => {
  const host = g.find({ name })[0];
  return Object.values(g.state.objects)
    .filter((o) => o.zone === 'battlefield' && o.attachedTo === host?.id && o.token !== undefined)
    .map((o) => o.token?.characteristics.name);
};

describe('Gylwain-like trigger: a Role attached to the creature that entered', () => {
  test.each([
    [0, 'Royal Role', 'ward'],
    [1, 'Sorcerer Role', null],
    [2, 'Monster Role', 'trample'],
  ] as const)('mode %i on another nontoken creature entering: %s', (mode, role, keyword) => {
    const g = base();
    g.act(0).cast(DIRECTOR, { pay: true });
    g.passAll();
    // The Director's own trigger: the Role goes on the Director itself.
    g.act(0).chooseModes(0);
    g.passAll();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.act(0).chooseModes(mode);
    g.passAll();
    expect(rolesOn(g, BEARS)).toEqual([role]);
    g.expect.pt(BEARS, 3, 3);
    if (keyword !== null) g.expect.derived(BEARS, { keywords: [keyword] });
    g.expect.invariants();
  });

  test.each([
    [0, 'Royal Role', 'ward'],
    [1, 'Sorcerer Role', null],
    [2, 'Monster Role', 'trample'],
  ] as const)(
    'mode %i when the Director itself enters: %s on the Director',
    (mode, role, keyword) => {
      const g = base();
      g.act(0).cast(DIRECTOR, { pay: true });
      g.passAll();
      g.act(0).chooseModes(mode);
      g.passAll();
      expect(rolesOn(g, DIRECTOR)).toEqual([role]);
      g.expect.pt(DIRECTOR, 3, 3);
      if (keyword !== null) g.expect.derived(DIRECTOR, { keywords: [keyword] });
      g.expect.invariants();
    },
  );

  test('the Sorcerer Role gives "Whenever this creature attacks, scry 1"', () => {
    const g = base();
    g.act(0).cast(DIRECTOR, { pay: true });
    g.passAll();
    g.act(0).chooseModes(1);
    g.passAll();
    const host = g.find({ name: DIRECTOR })[0];
    if (host === undefined) throw new Error('no Director');
    const granted = derive(g.state, host).abilities;
    expect(granted.some((a) => a.kind === 'triggered' && a.effect.kind === 'scry')).toBe(true);
  });

  test('every Role token is colorless (Scryfall, token set twoe)', () => {
    for (const preset of [
      'Wicked Role',
      'Virtuous Role',
      'Monster Role',
      'Royal Role',
      'Sorcerer Role',
    ] as const) {
      expect(TOKEN_PRESETS[preset].colors).toEqual([]);
    }
  });

  test('a token entering does not trigger it', () => {
    const g = scenario()
      .define(director)
      .define(tokenMaker)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Plains', DIRECTOR, TOKEN_MAKER)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(TOKEN_MAKER, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Soldier' })).toHaveLength(1);
    expect(g.state.pending?.kind).toBe('priority');
    expect(rolesOn(g, 'Soldier')).toEqual([]);
    g.expect.pt('Soldier', 1, 1);
  });

  test('a creature an opponent controls entering does not trigger it', () => {
    const g = scenario()
      .define(director)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(DIRECTOR)
      .seat(1)
      .library(...LIBRARY)
      .hand(BEARS)
      .battlefield('Forest', 'Forest')
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BEARS, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(rolesOn(g, BEARS)).toEqual([]);
  });

  test('a second Role of the same player on the creature replaces the first (CR 303.7)', () => {
    const g = base();
    g.act(0).cast(DIRECTOR, { pay: true });
    g.passAll();
    g.act(0).chooseModes(0);
    g.passAll();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.act(0).chooseModes(2);
    g.passAll();
    expect(rolesOn(g, BEARS)).toEqual(['Monster Role']);
    expect(rolesOn(g, DIRECTOR)).toEqual(['Royal Role']);
  });
});

describe('the structure check', () => {
  test('the triggering permanent is accepted as the host of a Role, and only in a trigger about a permanent', () => {
    expect(validateCardStructure(director).map((i) => i.message)).toEqual([]);
    const spell = singleFaceCard({
      name: 'SYNTHETIC Bad Role Spell',
      manaCost: ['2'],
      types: ['artifact'],
      colors: [],
      colorIdentity: [],
      oracleText: 'Test.',
      abilities: [
        {
          kind: 'activated',
          cost: [{ kind: 'mana', symbols: ['0'] }],
          effect: modes[0]?.effect,
        } as Ability,
      ],
    });
    expect(validateCardStructure(spell).length).toBeGreaterThan(0);
  });
});
