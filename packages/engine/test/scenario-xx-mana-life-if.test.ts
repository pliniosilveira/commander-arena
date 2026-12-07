// "{T}: Add one mana of any color. If you control a God, a Demigod, or a legendary enchantment, you gain 1 life." (CR 605.1a, 605.3b, 608.2c): a mana ability whose extra life gain is
// conditional, through the engine. Cards are SYNTHETIC (src/cards/fixtures/synthetic-mana-life-if.ts). The condition reads what the controller of the ability controls, in every seat count.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const STONE = 'SYNTHETIC Pantheon Stone';
const GOD = 'SYNTHETIC Lesser God';
const DEMIGOD = 'SYNTHETIC Demigod Scout';
const SHRINE = 'SYNTHETIC Legendary Shrine';
const PLAIN = 'SYNTHETIC Plain Enchantment';
const LIB = Array.from({ length: 12 }, () => 'Plains');

type Builder = ReturnType<typeof scenario>;

function table(seats: 2 | 3 | 4, mine: (b: Builder) => Builder, other: (b: Builder) => Builder) {
  let b = scenario({ seats });
  for (let i = 0; i < seats; i++) b = b.seat(i).library(...LIB);
  b = other(b.seat(1)).seat(0);
  return mine(b).build();
}

const same = (b: Builder) => b;

describe('the cards are valid', () => {
  test.each([STONE, GOD, DEMIGOD, SHRINE, PLAIN])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test('the extra effect gains your own life, with no otherwise', () => {
    const card = syntheticCard(STONE);
    const face = card.faces[0];
    if (face === undefined) throw new Error('no face');
    const edit = (also: unknown) =>
      validateCard({
        ...card,
        faces: [
          {
            ...face,
            abilities: face.abilities.map((a) => (a.kind === 'mana' ? { ...a, also } : a)),
          },
        ],
      } as never);
    const condition = { kind: 'controlsAtLeast', filter: { subtypes: ['God'] }, count: 1 };
    const gain = { kind: 'gainLife', player: { kind: 'you' }, amount: 1 };
    expect(edit([{ kind: 'conditional', condition, effect: gain }])).toEqual([]);
    expect(
      edit([
        { kind: 'conditional', condition, effect: { ...gain, player: { kind: 'eachPlayer' } } },
      ]),
    ).not.toEqual([]);
    expect(edit([{ kind: 'conditional', condition, effect: gain, else: gain }])).not.toEqual([]);
    expect(
      edit([
        {
          kind: 'conditional',
          condition,
          effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
        },
      ]),
    ).not.toEqual([]);
  });
});

describe.each([2, 3, 4] as const)('the conditional life gain with %i seats', (seats) => {
  test('with nothing to control, the mana is added and no life is gained', () => {
    const g = table(seats, (b) => b.battlefield(STONE), same);
    g.act(0).tapForMana(STONE, { color: 'G' });
    g.expect.pool(0, 'G');
    g.expect.life(0, 40);
  });

  test.each([GOD, DEMIGOD, SHRINE])('controlling %s gains 1 life with the mana', (card) => {
    const g = table(seats, (b) => b.battlefield(STONE).battlefield(card), same);
    g.act(0).tapForMana(STONE, { color: 'G' });
    g.expect.pool(0, 'G');
    g.expect.life(0, 41);
  });

  test('a non-legendary enchantment does not count', () => {
    const g = table(seats, (b) => b.battlefield(STONE).battlefield(PLAIN), same);
    g.act(0).tapForMana(STONE, { color: 'G' });
    g.expect.life(0, 40);
  });

  test("another player's God does not count", () => {
    const g = table(
      seats,
      (b) => b.battlefield(STONE),
      (b) => b.battlefield(GOD),
    );
    g.act(0).tapForMana(STONE, { color: 'G' });
    g.expect.life(0, 40);
    g.expect.life(1, 40);
  });
});
