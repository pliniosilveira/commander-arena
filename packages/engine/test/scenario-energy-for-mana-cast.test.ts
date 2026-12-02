// "When this creature enters, you get {E}{E}. Then if you cast it from your hand, exile cards from the top of your library until you exile a nonland card. You may cast that card by
// paying an amount of {E} equal to its mana value rather than paying its mana cost." (Amped Raptor shape): `wasCast` with `from` the hand as the "if" of an instruction, and `castFree`
// with `energyForMana`. Pins: CR 601.2a and 608.2c (the zone the spell was cast from, read as the instruction resolves), CR 701.13 (the lands exiled before stay in exile), CR 608.2g
// (the card is cast as the ability resolves), CR 118.9 and 107.14 (energy paid rather than the mana cost), CR 202.3e and 107.3b (an {X} counts as 0: the cost paid has no X).
// Cards: SYNTHETIC, defined here, and real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability, Effect } from '../src/ast/types';
import { validateCard } from '../src/ast/validate';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const NONLAND = { notTypes: ['land'] } as const;

/** The effect of the enters trigger: two energy, then, if the creature was cast from the hand, the exile and the cast for energy. */
const raptorEffect = (castFree: Effect): Effect => ({
  kind: 'sequence',
  effects: [
    { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
    {
      kind: 'conditional',
      condition: { kind: 'wasCast', from: 'hand' },
      effect: {
        kind: 'sequence',
        effects: [{ kind: 'exileUntilFound', players: { kind: 'you' }, filter: NONLAND }, castFree],
      },
    },
  ],
});

const ENERGY_CAST: Effect = {
  kind: 'castFree',
  objects: { kind: 'moved' },
  filter: NONLAND,
  energyForMana: true,
};

const creature = (name: string, manaCost: readonly string[], abilities: readonly Ability[]) =>
  singleFace({
    name,
    manaCost,
    types: ['creature'],
    subtypes: ['Dinosaur'],
    colors: ['R'],
    colorIdentity: ['R'],
    power: 2,
    toughness: 1,
    oracleText: 'test',
    abilities,
  });

const RAPTOR = 'SYNTHETIC Energy Raptor';
const raptor: CardDefinition = creature(
  RAPTOR,
  ['1', 'R'],
  [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: raptorEffect(ENERGY_CAST),
    } as Ability,
  ],
);

/** A creature whose only text is the condition: three life when it was cast from the hand. */
const HERALD = 'SYNTHETIC Hand Herald';
const herald: CardDefinition = creature(
  HERALD,
  ['R'],
  [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'conditional',
        condition: { kind: 'wasCast', from: 'hand' },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
      },
    } as Ability,
  ],
);

const OGRE = 'SYNTHETIC Three Drop Ogre'; // {2}{R}, mana value 3
const ogre: CardDefinition = creature(OGRE, ['2', 'R'], []);

const BEARS = 'Grizzly Bears'; // {1}{G}
const X_RITE = 'SYNTHETIC X Burn Free Rite'; // {X}{R}: mana value 1 in exile
const FILLER = ['Plains', 'Plains', 'Plains'] as const;

describe('the cards are valid', () => {
  test.each([raptor, herald])('$name', (def) => {
    expect(validateCard(def)).toEqual([]);
  });

  const spellWith = (effect: Effect) =>
    validateCard(
      singleFace({
        name: 'SYNTHETIC Energy Spell',
        manaCost: ['1'],
        types: ['sorcery'],
        colors: [],
        colorIdentity: [],
        oracleText: 'test',
        spell: {
          targets: [],
          effect: {
            kind: 'sequence',
            effects: [
              { kind: 'exileUntilFound', players: { kind: 'you' }, filter: NONLAND },
              effect,
            ],
          },
        },
      }),
    ).map((i) => i.message);

  test('energyForMana is for the cards an effect before moved, with no other cost', () => {
    expect(spellWith(ENERGY_CAST)).toEqual([]);
    expect(spellWith({ ...ENERGY_CAST, objects: { kind: 'linkedExile' } })).not.toEqual([]);
    expect(spellWith({ ...ENERGY_CAST, payInstead: [{ kind: 'discard', count: 1 }] })).not.toEqual(
      [],
    );
    expect(spellWith({ ...ENERGY_CAST, play: true })).not.toEqual([]);
  });

  test('wasCast names the hand only', () => {
    const bad = creature(
      'SYNTHETIC Bad Herald',
      ['R'],
      [
        {
          kind: 'triggered',
          trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
          effect: {
            kind: 'conditional',
            condition: { kind: 'wasCast', from: 'graveyard' },
            effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
          },
        } as unknown as Ability,
      ],
    );
    expect(validateCard(bad).map((i) => i.message)).toEqual([expect.stringContaining('hand only')]);
  });
});

describe('"if you cast it from your hand" (CR 601.2a, 608.2c)', () => {
  test('cast from the hand: the instruction is done', () => {
    const g = scenario({ seats: 4 })
      .define(herald)
      .seat(0)
      .life(20)
      .hand(HERALD)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(HERALD, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(HERALD, 'battlefield', { seat: 0 });
    g.expect.life(0, 23);
  });

  test('put onto the battlefield by an effect, it was not cast: nothing happens', () => {
    const g = scenario({ seats: 3 })
      .define(herald)
      .seat(0)
      .life(20)
      .hand('SYNTHETIC Quick Drop', HERALD)
      .battlefield('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Quick Drop', { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(HERALD, 'battlefield', { seat: 0 });
    g.expect.life(0, 20);
  });

  test('cast from the command zone, it was cast but not from the hand: nothing happens', () => {
    const g = scenario({ seats: 4 })
      .define(herald)
      .seat(0)
      .life(40)
      .commander(HERALD)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast({ name: HERALD, zone: 'command' }, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(HERALD, 'battlefield', { seat: 0 });
    g.expect.life(0, 40);
  });
});

describe('cast that card by paying energy equal to its mana value (CR 118.9, 107.14)', () => {
  const table = (top: readonly string[], energy = 0) =>
    scenario({ seats: 4 })
      .define(raptor)
      .define(ogre)
      .seat(0)
      .energy(energy)
      .library(...top, ...FILLER)
      .hand(RAPTOR)
      .battlefield('Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const castRaptor = (g: ReturnType<typeof table>) => {
    g.act(0).cast(RAPTOR, { pay: true });
    g.passAll();
    g.passAll();
  };

  test('the lands stay exiled and the nonland card is cast for two energy, with no mana', () => {
    const g = table(['Forest', 'Island', BEARS]);
    castRaptor(g);
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Island', 'exile', { seat: 0 });
    expect(chooseCardsDecision(g).legal).toEqual([g.id({ name: BEARS, zone: 'exile' })]);
    g.act(0).chooseCards({ name: BEARS, seat: 0, zone: 'exile' });
    g.expect.energy(0, 0);
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    // The two Mountains paid for the creature; nothing else was spent.
    g.expect.energy(0, 0);
  });

  test('with fewer counters than the mana value the card is not offered and stays in exile', () => {
    const g = table([OGRE]);
    castRaptor(g);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(OGRE, 'exile', { seat: 0 });
    g.expect.energy(0, 2);
  });

  test('with enough counters from before, the bigger card is cast for three energy', () => {
    const g = table([OGRE], 1);
    castRaptor(g);
    g.act(0).chooseCards({ name: OGRE, seat: 0, zone: 'exile' });
    g.passAll();
    g.expect.zone(OGRE, 'battlefield', { seat: 0 });
    g.expect.energy(0, 0);
  });

  test('declining leaves the card in exile and the counters unspent', () => {
    const g = table([BEARS]);
    castRaptor(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.energy(0, 2);
  });

  test('an {X} counts as 0: the spell costs its other symbols in energy and X is 0 (CR 202.3e, 107.3b)', () => {
    const g = table([X_RITE]);
    castRaptor(g);
    g.act(0).chooseCards({ name: X_RITE, seat: 0, zone: 'exile' });
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.energy(0, 1);
    g.expect.life(1, 40);
  });

  test('a Raptor put onto the battlefield without being cast only gives the energy', () => {
    const g = scenario({ seats: 3 })
      .define(raptor)
      .seat(0)
      .library(BEARS, ...FILLER)
      .hand('SYNTHETIC Quick Drop', RAPTOR)
      .battlefield('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Quick Drop', { pay: true });
    g.passAll();
    g.passAll();
    g.expect.energy(0, 2);
    g.expect.zone(BEARS, 'library', { seat: 0 });
  });
});
