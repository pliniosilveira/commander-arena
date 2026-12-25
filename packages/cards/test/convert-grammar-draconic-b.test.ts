// Fist of Suns, Monastery Siege (the Dragons bullet) and Orator of Ojutai (Draconic Domination deck): the lowered abilities. The lines are the cards' Oracle text; the card
// frames around them are SYNTHETIC.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';

const { readFileSync } = process.getBuiltinModule('node:fs');
const golden = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function lowered(name: string) {
  const card = golden.find((c) => c.name === name);
  if (card === undefined) throw new Error(`no golden row for ${name}`);
  return importCard(fromGoldenCard(card));
}

const statics = (name: string) => lowered(name).definition?.faces[0]?.abilities ?? [];

describe('Draconic Domination, group b', () => {
  test.each(['Fist of Suns', 'Monastery Siege', 'Orator of Ojutai'])('%s is supported', (name) => {
    expect(lowered(name).support).toMatchObject({ status: 'supported' });
  });

  test('Fist of Suns grants the five colors instead of the mana cost', () => {
    expect(statics('Fist of Suns')).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantManaAlternative',
          what: { controller: 'you' },
          symbols: ['W', 'U', 'B', 'R', 'G'],
        },
      },
    ]);
  });

  test('the Dragons bullet taxes spells that target you or your permanents, only if chosen', () => {
    expect(statics('Monastery Siege').at(-1)).toEqual({
      kind: 'static',
      static: {
        kind: 'costIncrease',
        spells: {
          controller: 'opponent',
          anyOf: [
            { targetsPlayer: 'you' },
            { targetsObject: { zone: 'battlefield', controller: 'you' } },
          ],
        },
        amount: 2,
      },
      condition: { kind: 'chosenOption', option: 'Dragons' },
    });
  });
});

describe('the lowered Orator of Ojutai in a game', () => {
  const orator = () => {
    const definition = lowered('Orator of Ojutai').definition;
    if (definition === undefined || definition === null) throw new Error('not lowered');
    return definition;
  };
  const DRAGON = {
    oracleId: null,
    name: 'SYNTHETIC Hatchling',
    layout: 'normal',
    colorIdentity: ['R'],
    support: 'supported',
    faces: [
      {
        name: 'SYNTHETIC Hatchling',
        manaCost: ['4', 'R'],
        supertypes: [],
        types: ['creature'],
        subtypes: ['Dragon'],
        colors: ['R'],
        power: 2,
        toughness: 2,
        loyalty: null,
        defense: null,
        oracleText: '',
        abilities: [],
        spell: null,
      },
    ],
  } as const;

  test('revealing a Dragon from the hand draws a card as it enters, not revealing does not', () => {
    for (const reveal of [true, false]) {
      const s = scenario({ seats: 3 })
        .define(orator())
        .define(DRAGON as never);
      s.seat(0)
        .hand('Orator of Ojutai', DRAGON.name)
        .battlefield('Plains', 'Plains')
        .library('Plains', 'Plains');
      const g = s.at('precombatMain', { active: 0 }).build();
      g.act(0).cast('Orator of Ojutai', { pay: true });
      g.act(0).chooseCards(...(reveal ? [DRAGON.name] : []));
      g.passAll();
      expect(g.state.seats[0]?.hand.length).toBe(reveal ? 2 : 1);
    }
  });
});
