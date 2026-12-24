// "{2}: Search your library for a Dragon permanent card and put it into your graveyard. If you do, ~ becomes a copy of that card until end of turn. Then shuffle." (Scion of the
// Ur-Dragon): `search` to the graveyard, then `becomeCopy` of the card moved, only when it is in the graveyard (`objectMatches` `inZone: 'graveyard'`). Pins: CR 701.23
// (search, may find nothing), CR 707.2 (copiable values), CR 613.2a (layer 1), CR 514.2 (ends in cleanup). The cards are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { derive } from '../src/rules/derive';
import { scenario } from '../src/testing/index';

const SCION = 'SYNTHETIC Scion';
const DRAKE = 'SYNTHETIC Big Dragon';
const scion = singleFace({
  name: SCION,
  manaCost: ['W', 'U', 'B', 'R', 'G'],
  types: ['creature'],
  subtypes: ['Dragon'],
  colors: ['W', 'U', 'B', 'R', 'G'],
  colorIdentity: ['W', 'U', 'B', 'R', 'G'],
  power: 4,
  toughness: 4,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
      kind: 'activated',
      cost: [{ kind: 'mana', symbols: ['2'] }],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'search',
            player: { kind: 'you' },
            filter: { subtypes: ['Dragon'] },
            max: 1,
            destinations: [{ zone: 'graveyard', count: 1 }],
            reveal: false,
            shuffle: true,
          },
          {
            kind: 'conditional',
            condition: {
              kind: 'objectMatches',
              of: { kind: 'moved' },
              filter: {},
              inZone: 'graveyard',
            },
            effect: {
              kind: 'becomeCopy',
              objects: { kind: 'this' },
              of: { kind: 'moved' },
              duration: 'untilEndOfTurn',
            },
          },
        ],
      },
    },
  ],
});
const drake = singleFace({
  name: DRAKE,
  manaCost: ['4', 'R', 'R'],
  types: ['creature'],
  subtypes: ['Dragon'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 7,
  toughness: 7,
  oracleText: 'SYNTHETIC',
});

const build = (...library: string[]) =>
  scenario()
    .define(scion)
    .define(drake)
    .seat(0)
    .library(...library)
    .battlefield(SCION, 'Plains', 'Plains')
    .seat(1)
    .library('Plains', 'Plains')
    .at('precombatMain', { active: 0 })
    .build();

const scionOf = (g: ReturnType<typeof build>) => {
  const obj = Object.values(g.state.objects).find(
    (o) =>
      o.zone === 'battlefield' && o.card !== null && derive(g.state, o).types.includes('creature'),
  );
  if (obj === undefined) throw new Error('no creature');
  return derive(g.state, obj);
};

describe('search a Dragon into the graveyard and become a copy of it', () => {
  test('the card is valid', () => {
    expect(validateCard(scion)).toEqual([]);
  });

  test('the permanent is a copy until end of turn and loses the ability', () => {
    const g = build(DRAKE, 'Plains');
    g.act(0).activate(SCION, { pay: true });
    g.passAll();
    g.act(0).chooseCards(DRAKE);
    g.expect.zone(DRAKE, 'graveyard', { seat: 0 });
    const copy = scionOf(g);
    expect([copy.name, copy.power, copy.toughness]).toEqual([DRAKE, 7, 7]);
    // The copy has the other card's abilities only, so the search cannot be activated again (ruling 2006-09-25).
    expect(g.legalActions(0).some((a) => a.kind === 'activate')).toBe(false);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(scionOf(g).name).toBe(SCION);
  });

  test('finding nothing leaves the permanent as it is', () => {
    const g = build(DRAKE, 'Plains');
    g.act(0).activate(SCION, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    expect(scionOf(g).name).toBe(SCION);
  });
});
