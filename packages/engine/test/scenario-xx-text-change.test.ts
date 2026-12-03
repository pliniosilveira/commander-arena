// Issue 135 (New Blood), "As an additional cost to cast this spell, tap an untapped Vampire you control. Gain control of target creature. Change the text of that creature by
// replacing all instances of one creature type with Vampire." (CR 612, 613.1c): the engine's layer 3, `changeText`, and the tap additional cost of a spell.
// Pins: CR 612.1 (a text-changing effect changes an object's text), CR 612.2 (only words used as that creature type, never a name), CR 612.3 (an ability another effect gave is not
// text of the object), CR 613.1c and 613.1d (layer 3 comes before the type layer), CR 611.2a (no duration stated: the rest of the game), CR 702.73a (Changeling),
// CR 118.3 and 601.2b (the tap is a cost of the spell), CR 108.3 (the owner stays), CR 707.2 (a copy does not copy text changes).
// Cards: SYNTHETIC cards of this file, and the basic lands.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { derive } from '../src/rules/derive';
import { changeAbilityText } from '../src/rules/text-change';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SPELL = 'SYNTHETIC Blood Tide';
const LORD = 'SYNTHETIC Rat Warden'; // Rat 2/2. Other Rat creatures you control get +1/+1.
const CHIEF = 'SYNTHETIC Rat Chief'; // Rat 2/2. Creatures you control have "Other Rat creatures you control get +1/+1."
const SHIFTER = 'SYNTHETIC Shapeshifter'; // Changeling 1/1. Other Rat creatures you control get +1/+1.
const NONHUMAN = 'SYNTHETIC Humanist'; // Human 2/2. Other non-Human creatures you control get +1/+1.
const BANNER = 'SYNTHETIC Rat Banner'; // Artifact. Creatures you control have "Other Rat creatures you control get +1/+1."
const RAT = 'SYNTHETIC Plain Rat'; // Rat 1/1
const BAT = 'SYNTHETIC Night Bat'; // Vampire 1/1
const BEAR = 'SYNTHETIC Plain Bear'; // Bear 2/2
const FILLER = Array.from({ length: 6 }, () => 'Swamp');

const RATS_YOU_CONTROL = {
  kind: 'filter',
  filter: { types: ['creature'], subtypes: ['Rat'], controller: 'you' },
  other: true,
} as const;
const LORD_STATIC = {
  kind: 'static',
  static: { kind: 'modifyPt', subject: RATS_YOU_CONTROL, power: 1, toughness: 1 },
} as const satisfies Ability;
const GRANT_LORD: Ability = {
  kind: 'static',
  static: {
    kind: 'grantAbility',
    subject: { kind: 'filter', filter: { types: ['creature'], controller: 'you' } },
    ability: LORD_STATIC,
  },
};

const creature = (
  name: string,
  subtypes: readonly string[],
  power: number,
  abilities: readonly Ability[] = [],
  oracleText = '',
) =>
  singleFaceCard({
    name,
    manaCost: ['1', 'B'],
    types: ['creature'],
    subtypes,
    colors: ['B'],
    colorIdentity: ['B'],
    power,
    toughness: power,
    oracleText,
    abilities,
  });

const spell = singleFaceCard({
  name: SPELL,
  manaCost: ['B'],
  types: ['sorcery'],
  colors: ['B'],
  colorIdentity: ['B'],
  oracleText:
    'As an additional cost to cast this spell, tap an untapped Vampire you control.\nGain control of target creature. Change the text of that creature by replacing all instances of one creature type with Vampire.',
  additionalCosts: [
    {
      kind: 'tapPermanents',
      filter: { zone: 'battlefield', subtypes: ['Vampire'], controller: 'you' },
      count: 1,
    },
  ],
  spell: {
    targets: [
      { id: 't1', what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } } },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'gainControl', objects: { kind: 'target', id: 't1' }, duration: 'permanent' },
        { kind: 'chooseCreatureType' },
        {
          kind: 'changeText',
          objects: { kind: 'target', id: 't1' },
          to: 'Vampire',
          duration: 'permanent',
        },
      ],
    },
  },
});

const lord = creature(LORD, ['Rat'], 2, [LORD_STATIC]);
const chief = creature(CHIEF, ['Rat'], 2, [GRANT_LORD]);
const shifter = creature(SHIFTER, ['Shapeshifter'], 1, [
  { kind: 'keyword', keyword: { kind: 'changeling' } },
  LORD_STATIC,
]);
const humanist = creature(NONHUMAN, ['Human'], 2, [
  {
    kind: 'static',
    static: {
      kind: 'modifyPt',
      subject: {
        kind: 'filter',
        filter: { types: ['creature'], notSubtypes: ['Human'], controller: 'you' },
        other: true,
      },
      power: 1,
      toughness: 1,
    },
  },
]);
const banner = singleFaceCard({
  name: BANNER,
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: [],
  oracleText: 'Creatures you control have "Other Rat creatures you control get +1/+1."',
  abilities: [GRANT_LORD],
});

const defineAll = (b: ReturnType<typeof scenario>) =>
  b
    .define(spell)
    .define(lord)
    .define(chief)
    .define(shifter)
    .define(humanist)
    .define(banner)
    .define(creature(RAT, ['Rat'], 1))
    .define(creature(BAT, ['Vampire'], 1))
    .define(creature(BEAR, ['Bear'], 2));

/** Seat 0 has the spell, Swamps and a Vampire; seat 1 has `theirs`. */
function game(theirs: readonly string[], mine: readonly string[] = [BAT]): ScenarioGame {
  return defineAll(scenario())
    .seat(0)
    .hand(SPELL)
    .battlefield('Swamp', ...mine)
    .library(...FILLER)
    .seat(1)
    .battlefield(...theirs)
    .library(...FILLER)
    .at('precombatMain')
    .build();
}

const steal = (g: ScenarioGame, target: string, type: string, seat = 1) => {
  g.act(0).cast(SPELL, { targets: [{ name: target, seat }], pay: true });
  g.passAll();
  g.act(0).chooseOption(type);
};

const view = (g: ScenarioGame, name: string) => derive(g.state, g.object(name));
const pt = (g: ScenarioGame, name: string) => {
  const d = view(g, name);
  return [d.power, d.toughness];
};

describe('the card is valid', () => {
  test(SPELL, () => {
    expect(validateCard(spell)).toEqual([]);
  });

  test('a face that taps for its alternative cost and for an additional cost is refused', () => {
    const both = singleFaceCard({
      name: 'SYNTHETIC Two Taps',
      manaCost: ['B'],
      types: ['sorcery'],
      colors: ['B'],
      colorIdentity: ['B'],
      oracleText: '',
      additionalCosts: [{ kind: 'tapPermanents', filter: { subtypes: ['Vampire'] }, count: 1 }],
      alternativeCosts: [
        {
          kind: 'tapPermanents',
          filter: { subtypes: ['Vampire'] },
          count: 1,
          cost: [{ kind: 'mana', symbols: ['B'] }],
        },
      ],
      spell: { effect: { kind: 'draw', player: { kind: 'you' }, count: 1 } },
    });
    expect(validateCard(both).length).toBeGreaterThan(0);
  });

  test('a text change with no creature type chosen before it, or a word that is no creature type, is refused', () => {
    const bad = (effects: readonly unknown[]) =>
      validateCard({
        ...spell,
        faces: [
          {
            ...spell.faces[0],
            spell: {
              targets: spell.faces[0]?.spell?.targets ?? [],
              effect: { kind: 'sequence', effects },
            },
          },
        ],
      } as never);
    const change = (to: string) => ({
      kind: 'changeText',
      objects: { kind: 'target', id: 't1' },
      to,
      duration: 'permanent',
    });
    expect(bad([change('Vampire')]).length).toBeGreaterThan(0);
    expect(bad([{ kind: 'chooseCreatureType' }, change('Artifact')]).length).toBeGreaterThan(0);
    expect(bad([{ kind: 'chooseCreatureType' }, change('Vampire')])).toEqual([]);
  });
});

describe('the additional cost taps an untapped Vampire (CR 118.3, 601.2b)', () => {
  test('the Vampire is tapped as the spell is cast', () => {
    const g = game([BEAR]);
    g.act(0).cast(SPELL, { targets: [{ name: BEAR, seat: 1 }], pay: true });
    g.expect.tapped(BAT);
    g.expect.invariants();
  });

  test('with no Vampire, or only a tapped one, the spell cannot be cast', () => {
    const none = game([BEAR], []);
    expect(() =>
      none.act(0).cast(SPELL, { targets: [{ name: BEAR, seat: 1 }], pay: true }),
    ).toThrow();
    const spent = defineAll(scenario())
      .seat(0)
      .hand(SPELL)
      .battlefield('Swamp')
      .battlefield(BAT, { tapped: true })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEAR)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    expect(() =>
      spent.act(0).cast(SPELL, { targets: [{ name: BEAR, seat: 1 }], pay: true }),
    ).toThrow();
  });
});

describe('the type line (CR 612.2, 613.1c)', () => {
  test('a Rat becomes a Vampire when Rat is chosen; control changes, the owner and the name stay', () => {
    const g = game([RAT]);
    steal(g, RAT, 'Rat');
    expect(controllerOf(g.state, g.object(RAT))).toBe(0);
    expect(g.object(RAT).owner).toBe(1);
    expect(view(g, RAT).subtypes).toEqual(['Vampire']);
    expect(view(g, RAT).name).toBe(RAT);
    g.expect.invariants();
  });

  test('a type the creature does not have is chosen: it is gained and not a Vampire (the choice need not appear)', () => {
    const g = game([BEAR]);
    steal(g, BEAR, 'Goblin');
    expect(controllerOf(g.state, g.object(BEAR))).toBe(0);
    expect(view(g, BEAR).subtypes).toEqual(['Bear']);
  });

  test('the change has no end: it is still there on the next turn', () => {
    const g = game([RAT]);
    steal(g, RAT, 'Rat');
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(view(g, RAT).subtypes).toEqual(['Vampire']);
    expect(controllerOf(g.state, g.object(RAT))).toBe(0);
  });

  test('with three seats, a creature of the second opponent is taken and changed', () => {
    const g = defineAll(scenario({ seats: 3 }))
      .seat(0)
      .hand(SPELL)
      .battlefield('Swamp', BAT)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEAR)
      .library(...FILLER)
      .seat(2)
      .battlefield(RAT)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    steal(g, RAT, 'Rat', 2);
    expect(controllerOf(g.state, g.object(RAT))).toBe(0);
    expect(g.object(RAT).owner).toBe(2);
    expect(view(g, RAT).subtypes).toEqual(['Vampire']);
    expect(controllerOf(g.state, g.object(BEAR))).toBe(1);
    g.expect.invariants();
  });
});

describe('the groups its abilities name (CR 612.2)', () => {
  test('"Other Rat creatures you control get +1/+1" becomes "Other Vampire creatures ...": the Vampires of the new controller are bigger, the Rats are not', () => {
    const g = game([LORD], [BAT, RAT]);
    expect(pt(g, RAT)).toEqual([1, 1]);
    steal(g, LORD, 'Rat');
    expect(view(g, LORD).subtypes).toEqual(['Vampire']);
    expect(pt(g, BAT)).toEqual([2, 2]);
    expect(pt(g, RAT)).toEqual([1, 1]);
    // the lord itself is not "other"
    expect(pt(g, LORD)).toEqual([2, 2]);
  });

  test('another type chosen leaves the lord alone: it still pumps Rats', () => {
    const g = game([LORD], [BAT, RAT]);
    steal(g, LORD, 'Goblin');
    expect(pt(g, RAT)).toEqual([2, 2]);
    expect(pt(g, BAT)).toEqual([1, 1]);
  });

  test('"non-Human" becomes "non-Vampire" when Human is chosen (part of a word used as a creature type)', () => {
    const g = game([NONHUMAN], [BAT, RAT]);
    // before: the Human gives +1/+1 to other non-Humans (both are bigger once it is ours)
    steal(g, NONHUMAN, 'Human');
    expect(view(g, NONHUMAN).subtypes).toEqual(['Vampire']);
    expect(pt(g, BAT)).toEqual([1, 1]);
    expect(pt(g, RAT)).toEqual([2, 2]);
  });

  test('an ability the creature gives itself in quotes is printed text too', () => {
    const g = game([CHIEF], [BAT, RAT]);
    steal(g, CHIEF, 'Rat');
    // the Chief gives every creature of ours the quoted ability, which now reads Vampires: the Rat and the Chief each give the Vampire +1/+1
    expect(pt(g, BAT)).toEqual([3, 3]);
    expect(pt(g, RAT)).toEqual([1, 1]);
  });
});

describe('an ability another effect gave the creature is not changed (CR 612.3)', () => {
  test('a Banner gives every creature "Other Rat creatures you control get +1/+1": the stolen creature keeps the Rats', () => {
    const g = game([BEAR], [BAT, RAT, BANNER]);
    expect(pt(g, RAT)).toEqual([2, 2]);
    steal(g, BEAR, 'Bear');
    expect(view(g, BEAR).subtypes).toEqual(['Vampire']);
    // the Bear is now ours and has the grant too, which still reads Rats: the Rat gets +1/+1 from the Vampire and from the Bear, and the Vampire gets nothing
    expect(pt(g, RAT)).toEqual([3, 3]);
    expect(pt(g, BAT)).toEqual([1, 1]);
    g.expect.invariants();
  });
});

describe('Changeling and layer 4 come after the text change (CR 702.73a, 613.1d)', () => {
  test('a changeling stays every creature type; its group now names Vampires', () => {
    const g = game([SHIFTER], [BAT, RAT]);
    steal(g, SHIFTER, 'Rat');
    const types = view(g, SHIFTER).subtypes;
    expect(types).toContain('Rat');
    expect(types).toContain('Vampire');
    expect(types).toContain('Shapeshifter');
    expect(pt(g, BAT)).toEqual([2, 2]);
    expect(pt(g, RAT)).toEqual([1, 1]);
  });

  test('choosing the one printed type of a changeling replaces it; it is still every type', () => {
    const g = game([SHIFTER]);
    steal(g, SHIFTER, 'Shapeshifter');
    expect(view(g, SHIFTER).subtypes).toContain('Shapeshifter');
    expect(view(g, SHIFTER).subtypes).toContain('Vampire');
  });
});

describe('what the layer changes in the abilities of the AST (CR 612.2)', () => {
  const abilities: readonly Ability[] = [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { types: ['creature'], subtypes: ['Rat'], other: true } },
      effect: {
        kind: 'createToken',
        count: 1,
        token: { kind: 'custom', definition: { name: 'Rat', subtypes: ['Rat'] } },
      },
    } as unknown as Ability,
  ];

  test('the filter of a trigger and the types of a token it makes change, the name of the token does not', () => {
    const out = JSON.stringify(changeAbilityText(abilities, [{ from: 'Rat', to: 'Vampire' }]));
    expect(out).toContain('"subtypes":["Vampire"]');
    expect(out).not.toContain('"subtypes":["Rat"]');
    expect(out).toContain('"name":"Rat"');
  });

  test('a word that is not the chosen one is left, and the same list is returned when nothing changes', () => {
    const same = changeAbilityText(abilities, [{ from: 'Goblin', to: 'Vampire' }]);
    expect(same).toBe(abilities);
  });

  test('changes apply in order, and a type that is already there is not repeated', () => {
    const list: readonly Ability[] = [
      {
        kind: 'static',
        static: {
          kind: 'modifyPt',
          subject: { kind: 'filter', filter: { subtypes: ['Rat', 'Vampire'] } },
          power: 1,
          toughness: 1,
        },
      },
    ];
    const out = JSON.stringify(changeAbilityText(list, [{ from: 'Rat', to: 'Vampire' }]));
    expect(out).toContain('"subtypes":["Vampire"]');
  });
});
