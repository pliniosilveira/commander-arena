// "When this creature enters, you may cast an instant or sorcery spell with mana value less than or equal to the number of Spirits you control from a graveyard without paying its mana cost.
// If that spell would be put into a graveyard, exile it instead." (deck support issue 178, Spectral Arcanist; CR 608.2g, 118.9, 202.3, 614.1a, 400.7): the spell is chosen among the
// instant and sorcery cards of every graveyard, with a mana value no more than the number of Spirits the controller has; it is exiled instead of going to a graveyard. SYNTHETIC cards.
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const SPIRIT = singleFaceCard({
  name: 'SYNTHETIC Graveyard Spirit',
  manaCost: ['W'],
  types: ['creature'],
  subtypes: ['Spirit'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 1,
  oracleText: 'SYNTHETIC: a Spirit.',
});

const ARCANIST = singleFaceCard({
  name: 'SYNTHETIC Grave Arcanist',
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Spirit', 'Wizard'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 1,
  toughness: 2,
  oracleText: 'SYNTHETIC: describes what the AST does.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      optional: true,
      effect: {
        kind: 'castFree',
        anyGraveyard: true,
        exileInstead: true,
        objects: {
          kind: 'choose',
          filter: {
            zone: 'graveyard',
            anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
            manaValueAtMost: {
              kind: 'countOf',
              filter: {
                zone: 'battlefield',
                types: ['creature'],
                subtypes: ['Spirit'],
                controller: 'you',
              },
            },
          },
        },
      },
    },
  ],
});

const spell = (name: string, mv: number) =>
  singleFaceCard({
    name,
    manaCost: [String(mv)],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'You gain 3 life.',
    spell: {
      effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
    },
  });
const CHEAP = spell('SYNTHETIC Cheap Gain', 2);
const DEAR = spell('SYNTHETIC Dear Gain', 5);
const THEIRS = spell('SYNTHETIC Their Gain', 1);

function table(seats: 3 | 4): ScenarioGame {
  let b = scenario({ seats })
    .define(ARCANIST)
    .define(SPIRIT)
    .define(CHEAP)
    .define(DEAR)
    .define(THEIRS);
  for (let seat = 0; seat < seats; seat += 1) {
    b = b.seat(seat).library(...Array.from({ length: 12 }, () => 'Plains'));
    if (seat === 0) {
      b = b
        .hand(ARCANIST.name)
        .battlefield('Plains', { count: 2 })
        .battlefield(SPIRIT.name)
        .graveyard(CHEAP.name, DEAR.name);
    }
    if (seat === 1) b = b.graveyard(THEIRS.name);
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('cast a spell from a graveyard with a mana value up to the number of Spirits', () => {
  test('the card is valid', () => expect(validateCard(ARCANIST)).toEqual([]));

  test('offers the spells of every graveyard that are within the limit (3 seats)', () => {
    const g = table(3);
    g.act(0).cast(ARCANIST.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('no choice pending');
    const names = d.legal.map((id) => g.state.objects[id as `o${number}`]?.zone === 'graveyard');
    expect(names).toHaveLength(2);
    g.expect.invariants();
  });

  test('casting a spell of another player graveyard for free exiles it afterwards (4 seats)', () => {
    const g = table(4);
    g.act(0).cast(ARCANIST.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards({ name: THEIRS.name, zone: 'graveyard', seat: 1 });
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone(THEIRS.name, 'exile', { seat: 1 });
    g.expect.zone(DEAR.name, 'graveyard', { seat: 0 });
  });

  test('a spell above the limit is not offered', () => {
    const g = table(3);
    g.act(0).cast(ARCANIST.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('no choice pending');
    const dear = d.legal.some(
      (id) =>
        g.state.objects[id as `o${number}`]?.card !== null &&
        g.find({ name: DEAR.name, zone: 'graveyard', seat: 0 }).some((o) => o.id === id),
    );
    expect(dear).toBe(false);
  });
});
