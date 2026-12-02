// "Exile cards from the top of a library until a nonland card is exiled. You may cast that card by paying life equal to the spell's mana value rather than paying its mana cost."
// (Bismuth Mindrender shape): `castFree` with `lifeForMana`. Pins: CR 701.13 (the lands exiled before stay in exile), CR 608.2g (the card is cast as the effect resolves), CR 118.9
// (the life is an alternative cost, paid rather than the mana cost), CR 119.4 (life greater than the life total cannot be paid; a life total equal to it can), CR 202.3e and 107.3b
// (an {X} counts as 0: the cost paid has no X). Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const NONLAND = { notTypes: ['land'] } as const;

const LIFE_CAST: Effect = {
  kind: 'castFree',
  objects: { kind: 'moved' },
  filter: NONLAND,
  lifeForMana: true,
};

const sorcery = (name: string, castFree: Effect): CardDefinition =>
  singleFace({
    name,
    manaCost: ['B'],
    types: ['sorcery'],
    colors: ['B'],
    colorIdentity: ['B'],
    oracleText: 'test',
    spell: {
      targets: [],
      effect: {
        kind: 'sequence',
        effects: [{ kind: 'exileUntilFound', players: { kind: 'you' }, filter: NONLAND }, castFree],
      },
    },
  });

const DIG = 'SYNTHETIC Life Dig';
const dig = sorcery(DIG, LIFE_CAST);

const OGRE = 'SYNTHETIC Three Drop Ogre Life';
const ogre: CardDefinition = singleFace({
  name: OGRE,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Ogre'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 3,
  toughness: 3,
  oracleText: 'test',
});

const BEARS = 'Grizzly Bears'; // {1}{G}
const X_RITE = 'SYNTHETIC X Burn Free Rite'; // {X}{R}: mana value 1 in exile
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

describe('the card is valid', () => {
  const issues = (effect: Effect) =>
    validateCard(sorcery('SYNTHETIC Life Check', effect)).map((i) => i.message);

  test('lifeForMana is for the cards an effect before moved, with no other cost', () => {
    expect(issues(LIFE_CAST)).toEqual([]);
    expect(issues({ ...LIFE_CAST, objects: { kind: 'linkedExile' } })).not.toEqual([]);
    expect(issues({ ...LIFE_CAST, energyForMana: true })).not.toEqual([]);
    expect(issues({ ...LIFE_CAST, payInstead: [{ kind: 'discard', count: 1 }] })).not.toEqual([]);
    expect(issues({ ...LIFE_CAST, play: true })).not.toEqual([]);
    expect(issues({ ...LIFE_CAST, player: { kind: 'you' } })).not.toEqual([]);
  });
});

describe('cast that card by paying life equal to its mana value (CR 118.9, 119.4)', () => {
  const table = (top: readonly string[], life = 40) =>
    scenario({ seats: 3 })
      .define(dig)
      .define(ogre)
      .seat(0)
      .life(life)
      .library(...top, ...FILLER)
      .hand(DIG)
      .battlefield('Swamp')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const castDig = (g: ReturnType<typeof table>) => {
    g.act(0).cast(DIG, { pay: true });
    g.passAll();
  };

  test('the lands stay exiled and the nonland card is cast for two life, with no mana', () => {
    const g = table(['Forest', 'Island', BEARS]);
    castDig(g);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    expect(chooseCardsDecision(g).legal).toEqual([g.id({ name: BEARS, zone: 'exile' })]);
    expect(chooseCardsDecision(g).prompt).toContain('paying life');
    g.act(0).chooseCards({ name: BEARS, seat: 0, zone: 'exile' });
    g.expect.life(0, 38);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('a life total equal to the mana value can pay it (CR 119.4)', () => {
    const g = table([OGRE], 3);
    castDig(g);
    g.act(0).chooseCards({ name: OGRE, seat: 0, zone: 'exile' });
    g.expect.life(0, 0);
  });

  test('a life total below the mana value cannot: the card is not offered and stays in exile (CR 119.4)', () => {
    const g = table([OGRE], 2);
    castDig(g);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(OGRE, 'exile', { seat: 0 });
    g.expect.life(0, 2);
  });

  test('declining leaves the card in exile and the life unpaid', () => {
    const g = table([BEARS]);
    castDig(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.life(0, 40);
  });

  test('an {X} counts as 0: the spell costs its other symbols in life and X is 0 (CR 202.3e, 107.3b)', () => {
    const g = table([X_RITE]);
    castDig(g);
    g.act(0).chooseCards({ name: X_RITE, seat: 0, zone: 'exile' });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(0, 39);
    g.expect.life(1, 40);
  });
});
