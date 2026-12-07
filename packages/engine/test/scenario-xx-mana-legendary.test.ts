// "Spend this mana only to cast a creature spell of the chosen type or a legendary creature spell." (CR 106.6, 607.2d; `spendOnly.orLegendary`), through the engine. Cards are
// SYNTHETIC (src/cards/fixtures/synthetic-mana-legendary.ts). Run with 2, 3 and 4 seats: the restriction reads the spell, never the seat order.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const STONE = 'SYNTHETIC Crest Stone';
const ELF = 'SYNTHETIC Crest Elf'; // Elf {G}
const BEAR = 'SYNTHETIC Crest Bear'; // Bear {G}
const LEGEND = 'SYNTHETIC Crest Legend'; // legendary Bear {G}
const RELIC = 'SYNTHETIC Crest Relic'; // legendary artifact {G}
const LIB = Array.from({ length: 12 }, () => 'Plains');

function game(seats: 2 | 3 | 4, chosen: boolean, ...hand: string[]) {
  let b = scenario({ seats });
  for (let i = 0; i < seats; i++) b = b.seat(i).library(...LIB);
  return b
    .seat(0)
    .hand(...hand)
    .battlefield(STONE, chosen ? { chosen: { creatureType: 'Elf' } } : {})
    .at('precombatMain')
    .build();
}

describe('the cards are valid', () => {
  test.each([STONE, ELF, BEAR, LEGEND, RELIC])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('orLegendary needs chosenType and types, and is true when present', () => {
    const card = syntheticCard(STONE);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const edit = (spendOnly: unknown) =>
      validateCard({
        ...card,
        faces: [
          {
            ...face,
            abilities: face.abilities.map((a) => (a.kind === 'mana' ? { ...a, spendOnly } : a)),
          },
        ],
      } as never);
    expect(edit({ types: ['creature'], chosenType: true, orLegendary: false })).not.toEqual([]);
    expect(edit({ types: ['creature'], orLegendary: true })).not.toEqual([]);
    expect(edit({ chosenType: true, orLegendary: true })).not.toEqual([]);
    expect(edit({ types: ['creature'], subtypes: ['Elf'], orLegendary: true })).not.toEqual([]);
  });
});

describe.each([2, 3, 4] as const)('spendOnly.orLegendary with %i seats (CR 106.6)', (seats) => {
  test('the mana waits in the pool, restricted', () => {
    const g = game(seats, true);
    g.act(0).tapForMana(STONE);
    g.expect.pool(0, 'G');
    expect(g.state.seats[0]?.manaPool.every((m) => m.restriction !== null)).toBe(true);
  });

  test('a creature spell of the chosen type can be paid with it', () => {
    const g = game(seats, true, ELF);
    g.expect.legal(0, { cast: ELF });
    g.act(0).cast(ELF, { pay: true });
    g.passAll();
    g.expect.zone(ELF, 'battlefield', { seat: 0 });
  });

  test('a legendary creature spell of another type can be paid with it', () => {
    const g = game(seats, true, LEGEND);
    g.expect.legal(0, { cast: LEGEND });
  });

  test('a creature spell of another type that is not legendary cannot', () => {
    const g = game(seats, true, BEAR);
    g.expect.illegal(0, { cast: BEAR });
  });

  test('a legendary spell that is not a creature spell cannot', () => {
    const g = game(seats, true, RELIC);
    g.expect.illegal(0, { cast: RELIC });
  });

  test('with no type chosen only the legendary creature spell is legal', () => {
    const g = game(seats, false, ELF, LEGEND);
    g.expect.illegal(0, { cast: ELF });
    g.expect.legal(0, { cast: LEGEND });
  });
});
