// Fallout deck (issue 139): returning Auras and Equipment from the graveyard.
// Super Mutant Scavenger: "When this creature enters or dies, return up to one target Aura or Equipment card from your graveyard to your hand."
// Brotherhood Outcast: "When this creature enters, choose one - Return target Aura or Equipment card with mana value 3 or less from your graveyard to the battlefield. / Put a shield counter ..."
// Pre-War Formalwear: "When this Equipment enters, return target creature card with mana value 3 or less from your graveyard to the battlefield and attach this Equipment to it."
// Pins: CR 115.1 and 601.2c ("up to one" target: none is legal), CR 303.4f (an Aura put onto the battlefield without being cast is attached to what its controller chooses, and may be
// attached only to what it could enchant), CR 301.5 and 701.3a (an Equipment returned is not attached, and attach moves it onto the creature), CR 202.3 (mana value).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears, Plains and Mountain.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SCAVENGER = 'SYNTHETIC Scavenger';
const OUTCAST = 'SYNTHETIC Outcast';
const FORMALWEAR = 'SYNTHETIC Formalwear';
const CHEAP_AURA = 'SYNTHETIC Cheap Aura'; // mana value 2
const COSTLY_AURA = 'SYNTHETIC Costly Aura'; // mana value 5
const SWORD = 'SYNTHETIC Plain Sword';
const BEARS = 'Grizzly Bears'; // mana value 2
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const attachableFilter = {
  zone: 'graveyard' as const,
  controller: 'you' as const,
  anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
};

const scavenger = singleFaceCard({
  name: SCAVENGER,
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Mutant'],
  colors: [],
  colorIdentity: [],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC',
  abilities: ['entersBattlefield', 'dies'].map((trigger) => ({
    kind: 'triggered' as const,
    trigger: { kind: trigger as 'dies', what: { kind: 'this' as const } },
    targets: [
      { id: 't1', what: { kind: 'object' as const, filter: attachableFilter }, min: 0, max: 1 },
    ],
    effect: {
      kind: 'moveToZone' as const,
      objects: { kind: 'target' as const, id: 't1' },
      to: 'hand' as const,
    },
  })),
});

const outcast = singleFaceCard({
  name: OUTCAST,
  manaCost: ['1'],
  types: ['creature'],
  subtypes: ['Human'],
  colors: [],
  colorIdentity: [],
  power: 2,
  toughness: 2,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: { kind: 'sequence', effects: [] },
      chooseModes: { min: 1, max: 1 },
      modes: [
        {
          text: 'Return target Aura or Equipment card with mana value 3 or less from your graveyard to the battlefield.',
          targets: [
            {
              id: 't1',
              what: {
                kind: 'object',
                filter: { ...attachableFilter, manaValue: { cmp: 'atMost', value: 3 } },
              },
            },
          ],
          effect: {
            kind: 'moveToZone',
            objects: { kind: 'target', id: 't1' },
            to: 'battlefield',
            controller: 'you',
          },
        },
        {
          text: 'Put a shield counter on target creature.',
          targets: [
            {
              id: 't2',
              what: { kind: 'object', filter: { zone: 'battlefield', types: ['creature'] } },
            },
          ],
          effect: {
            kind: 'addCounters',
            objects: { kind: 'target', id: 't2' },
            counter: 'shield',
            count: 1,
          },
        },
      ],
    },
  ],
});

const formalwear = singleFaceCard({
  name: FORMALWEAR,
  manaCost: ['1'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      targets: [
        {
          id: 't1',
          what: {
            kind: 'object',
            filter: {
              zone: 'graveyard',
              types: ['creature'],
              controller: 'you',
              manaValue: { cmp: 'atMost', value: 3 },
            },
          },
        },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: { kind: 'target', id: 't1' },
            to: 'battlefield',
            controller: 'you',
          },
          { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
        ],
      },
    },
  ],
});

const aura = (name: string, cost: string[]) =>
  singleFaceCard({
    name,
    manaCost: cost,
    types: ['enchantment'],
    subtypes: ['Aura'],
    colors: ['W'],
    colorIdentity: ['W'],
    oracleText: 'Enchant creature',
    abilities: [{ kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } }],
  });

const sword = singleFaceCard({
  name: SWORD,
  manaCost: ['1'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: '',
  abilities: [],
});

const start = (hand: string, graveyard: readonly string[], battlefield: readonly string[] = []) => {
  const b = scenario()
    .define(scavenger)
    .define(outcast)
    .define(formalwear)
    .define(aura(CHEAP_AURA, ['1', 'W']))
    .define(aura(COSTLY_AURA, ['3', 'W', 'W']))
    .define(sword)
    .seat(0)
    .hand(hand)
    .library(...LIBRARY)
    .battlefield('Plains', 'Plains', ...battlefield);
  for (const card of graveyard) b.graveyard(card);
  return b
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
};

describe('the cards validate', () => {
  test.each([scavenger, outcast, formalwear])('%#', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Super Mutant Scavenger: "return up to one target Aura or Equipment card from your graveyard to your hand"', () => {
  test('an Aura or an Equipment of the graveyard returns to the hand, and a creature card is no target', () => {
    const g = start(SCAVENGER, [CHEAP_AURA, SWORD, BEARS]);
    g.act(0).cast(SCAVENGER, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(SWORD);
    g.passAll();
    g.expect.zone(SWORD, 'hand', { seat: 0 });
    g.expect.zone(CHEAP_AURA, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('"up to": with no target chosen nothing returns', () => {
    const g = start(SCAVENGER, [CHEAP_AURA]);
    g.act(0).cast(SCAVENGER, { pay: true });
    g.passAll();
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(CHEAP_AURA, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Brotherhood Outcast: "return target Aura or Equipment card with mana value 3 or less from your graveyard to the battlefield"', () => {
  test('an Aura put onto the battlefield is attached to the creature its controller chooses (CR 303.4f), an Equipment enters unattached', () => {
    const g = start(OUTCAST, [CHEAP_AURA], [BEARS]);
    g.act(0).cast(OUTCAST, { pay: true });
    g.passAll();
    g.act(0).chooseModes(0);
    g.passAll();
    g.act(0).choosePermanents(BEARS);
    g.expect.attached(CHEAP_AURA, BEARS);
    g.expect.invariants();
  });

  test('an Equipment returns to the battlefield unattached', () => {
    const g = start(OUTCAST, [SWORD], [BEARS]);
    g.act(0).cast(OUTCAST, { pay: true });
    g.passAll();
    g.act(0).chooseModes(0);
    g.passAll();
    g.expect.zone(SWORD, 'battlefield', { seat: 0 });
    g.expect.attached(SWORD, null);
  });

  test('a card with mana value 4 or more is no target', () => {
    const g = start(OUTCAST, [COSTLY_AURA], [BEARS]);
    g.act(0).cast(OUTCAST, { pay: true });
    g.passAll();
    g.expect.zone(COSTLY_AURA, 'graveyard', { seat: 0 });
    // The mode has no legal target, so the trigger is put on the stack with no mode or not at all: the card stays.
    g.passAll();
    g.expect.zone(COSTLY_AURA, 'graveyard', { seat: 0 });
  });
});

describe('Pre-War Formalwear: "return target creature card with mana value 3 or less from your graveyard to the battlefield and attach this Equipment to it"', () => {
  test('the creature returns and the Equipment is attached to it', () => {
    const g = start(FORMALWEAR, [BEARS]);
    g.act(0).cast(FORMALWEAR, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.attached(FORMALWEAR, { name: BEARS, seat: 0 });
    g.expect.invariants();
  });
});
