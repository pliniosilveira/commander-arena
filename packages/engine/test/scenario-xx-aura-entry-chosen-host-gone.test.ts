// A choice of cards put onto the battlefield attached to an object that is gone as the effect resolves ("Target player gains 2 life. You may put an Aura or Equipment
// card from your hand onto the battlefield attached to target creature you control", and the creature died in response: the spell still resolves for its other target).
// Pins: CR 301.5e (Artifacts: an Equipment that is not an Aura, put onto the battlefield attached to an object that is undefined, enters unattached) and CR 303.4i
// (Enchantments: an Aura put onto the battlefield attached to an object that is undefined stays where it is, so it is not offered), CR 608.2b (an illegal target is
// not affected; the spell resolves for the legal one), CR 608.2d (the card is chosen as the effect resolves).
// Cards: the SYNTHETIC cards of this file, the real Grizzly Bears, Lightning Bolt, Plains and Mountain.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseCardsDecision } from './pending-helpers';

const MUSTER = 'SYNTHETIC Field Muster';
const AURA = 'SYNTHETIC Creature Aura';
const SWORD = 'SYNTHETIC Plain Sword';
const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 10 }, () => 'Plains');

const muster = singleFaceCard({
  name: MUSTER,
  manaCost: ['W'],
  types: ['instant'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText:
    'Target player gains 2 life. You may put an Aura or Equipment card from your hand onto the battlefield attached to target creature you control.',
  spell: {
    targets: [
      { id: 't1', what: { kind: 'player', filter: 'any' } },
      {
        id: 't2',
        what: {
          kind: 'object',
          filter: { zone: 'battlefield', types: ['creature'], controller: 'you' },
        },
      },
    ],
    effect: {
      kind: 'sequence',
      effects: [
        { kind: 'gainLife', player: { kind: 'target', id: 't1' }, amount: 2 },
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: {
              zone: 'hand',
              controller: 'you',
              anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
            },
            optional: true,
          },
          to: 'battlefield',
          controller: 'you',
          attachTo: { kind: 'target', id: 't2' },
        },
      ],
    },
  },
});

const aura = singleFaceCard({
  name: AURA,
  manaCost: ['1', 'W'],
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

/** Seat 0 casts the Muster at itself and its Grizzly Bears; seat 1 may bolt the Bears in response; the Muster resolves. */
const board = (hand: readonly string[], bolted: boolean) => {
  const g = scenario()
    .define(muster)
    .define(aura)
    .define(sword)
    .seat(0)
    .life(20)
    .hand(MUSTER, ...hand)
    .library(...LIBRARY)
    .battlefield('Plains', BEARS)
    .seat(1)
    .hand(BOLT)
    .library(...LIBRARY)
    .battlefield('Mountain')
    .at('precombatMain', { active: 0, turn: 1 })
    .build();
  g.act(0).cast(MUSTER, { targets: [{ player: 0 }, BEARS], pay: true });
  if (bolted) {
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [BEARS], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  }
  g.passAll();
  return g;
};

test('the cards validate', () => {
  for (const card of [muster, aura, sword]) expect(validateCard(card)).toEqual([]);
});

describe('the creature is still there', () => {
  test('the chosen Equipment enters attached to it', () => {
    const g = board([SWORD], false);
    g.act(0).chooseCards(SWORD);
    g.expect.attached({ name: SWORD, zone: 'battlefield' }, BEARS);
    g.expect.life(0, 22);
    g.expect.invariants();
  });
});

describe('the creature is gone (CR 301.5e, 303.4i)', () => {
  test('an Equipment is offered and enters unattached', () => {
    const g = board([SWORD, AURA], true);
    const decision = chooseCardsDecision(g);
    // Only the Equipment: the Aura could not enter attached to anything and stays in the hand.
    expect(decision.legal).toEqual([g.id(SWORD)]);
    g.act(0).chooseCards(SWORD);
    g.expect.zone(SWORD, 'battlefield', { seat: 0 });
    g.expect.attached({ name: SWORD, zone: 'battlefield' }, null);
    g.expect.zone(AURA, 'hand', { seat: 0 });
    g.expect.life(0, 22);
    g.expect.invariants();
  });

  test('with only an Aura in hand nothing is asked and the Aura stays in the hand', () => {
    const g = board([AURA], true);
    g.expect.pending('priority', 0);
    g.expect.zone(AURA, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});
