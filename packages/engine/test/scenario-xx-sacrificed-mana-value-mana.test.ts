// "{T}, Sacrifice another creature: Add an amount of {B} equal to the sacrificed creature's mana value." (Illuminor Szeras; CR 605.1a, 605.3b, 202.3, 701.21a, 113.7a): a mana ability
// whose mana is counted from the permanent its own cost sacrificed, read before it leaves the battlefield. The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const ALTAR = singleFace({
  name: 'SYNTHETIC Soul Altar',
  manaCost: ['2'],
  types: ['artifact'],
  colors: [],
  colorIdentity: ['B'],
  oracleText: 'SYNTHETIC: {T}, Sacrifice another creature: Add {B} for its mana value.',
  abilities: [
    {
      kind: 'mana',
      cost: [{ kind: 'tap' }, { kind: 'sacrifice', what: { types: ['creature'], other: true } }],
      production: { kind: 'perSacrificedManaValue', mana: 'B' },
    },
  ],
});

const BODY = (name: string, mv: number) =>
  singleFace({
    name,
    manaCost: mv === 0 ? null : [String(mv)],
    types: ['creature'],
    colors: [],
    colorIdentity: [],
    power: 1,
    toughness: 1,
    oracleText: 'SYNTHETIC vanilla',
    abilities: [],
  });
const ONE = BODY('SYNTHETIC One', 1);
const THREE = BODY('SYNTHETIC Three', 3);
const ZERO = BODY('SYNTHETIC Zero', 0);

function game(seats: 2 | 3, ...creatures: string[]) {
  let b = scenario({ seats }).define(ALTAR).define(ONE).define(THREE).define(ZERO);
  b = b.seat(0).battlefield(ALTAR.name, ...creatures);
  for (let s = 1; s < seats; s += 1) b = b.seat(s as 1 | 2);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(ALTAR)).toEqual([]);
  });
});

describe('add mana equal to the sacrificed creature’s mana value', () => {
  test.each([2, 3] as const)(
    'the mana is the mana value of the creature named (%i seats)',
    (seats) => {
      const g = game(seats, THREE.name, ONE.name);
      g.act(0).tapForMana(ALTAR.name, { sacrifice: THREE.name });
      g.expect.zone(THREE.name, 'graveyard', { seat: 0 });
      g.expect.zone(ONE.name, 'battlefield', { seat: 0 });
      g.expect.pool(0, { B: 3 });
      g.expect.invariants();
    },
  );

  test('with one creature there is no choice to make', () => {
    const g = game(2, THREE.name);
    g.act(0).tapForMana(ALTAR.name);
    g.expect.pool(0, { B: 3 });
  });

  test('a creature with mana value 0 gives no mana, and is still sacrificed', () => {
    const g = game(2, ZERO.name);
    g.act(0).tapForMana(ALTAR.name);
    g.expect.zone(ZERO.name, 'graveyard', { seat: 0 });
    g.expect.pool(0, {});
  });

  test('with no other creature it can not be activated, and the altar is not a creature to give up', () => {
    const g = game(2);
    expect(g.act(0).try.tapForMana(ALTAR.name).ok).toBe(false);
  });

  test('with more than one creature the activation must name one', () => {
    const g = game(2, THREE.name, ONE.name);
    expect(g.act(0).try.tapForMana(ALTAR.name).ok).toBe(false);
  });

  test('the priority options hold one play for each creature that may be given up', () => {
    const g = game(3, THREE.name, ONE.name);
    const plays = getLegalActions(g.state, 0).filter(
      (a) => a.kind === 'activateAbility' && a.source === g.id(ALTAR.name),
    );
    expect(plays).toHaveLength(2);
  });

  test('the payment planner never gives up a creature by itself', () => {
    const spell = singleFace({
      name: 'SYNTHETIC Tonic',
      manaCost: ['B'],
      types: ['sorcery'],
      colors: ['B'],
      colorIdentity: ['B'],
      oracleText: 'SYNTHETIC',
      spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
    });
    const h = scenario({ seats: 2 })
      .define(ALTAR)
      .define(THREE)
      .define(spell)
      .seat(0)
      .hand(spell.name)
      .battlefield(ALTAR.name, THREE.name)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    expect(h.act(0).try.cast(spell.name).ok).toBe(false);
    h.expect.zone(THREE.name, 'battlefield', { seat: 0 });
    // Control: with a Swamp the same spell is cast, so the refusal above is about the mana.
    const c = scenario({ seats: 2 })
      .define(ALTAR)
      .define(THREE)
      .define(spell)
      .seat(0)
      .hand(spell.name)
      .battlefield(ALTAR.name, THREE.name, 'Swamp')
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    expect(c.act(0).try.cast(spell.name).ok).toBe(true);
    c.expect.zone(THREE.name, 'battlefield', { seat: 0 });
  });
});
