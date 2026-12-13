// "Other creatures you control have evolve." (a static ability that gives evolve to a group): each creature that has it has its own triggered ability, compared against that creature.
// Pins: CR 702.100a (Evolve), CR 613.1f (a granted keyword is a layer 6 effect), CR 113.2c. Scryfall rulings (2022-10-07, Tyranid Prime): the stats are compared power to power and
// toughness to toughness; multiple instances of evolve trigger separately. Cards: the SYNTHETIC "Evolving Overseer" of this file, the real Grizzly Bears, Giant Spider and basic lands.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const OVERSEER = 'SYNTHETIC Evolving Overseer';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';

const overseer = singleFaceCard({
  name: OVERSEER,
  manaCost: ['1', 'G'],
  types: ['creature'],
  subtypes: ['Alien'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 1,
  toughness: 1,
  oracleText: 'Other creatures you control have evolve.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { types: ['creature'], controller: 'you' },
          other: true,
        },
        keyword: { kind: 'evolve' },
      },
    },
  ],
});

function board(opts: { bears: number; hand: string }) {
  return scenario()
    .seat(0)
    .life(20)
    .define(overseer)
    .battlefield(
      OVERSEER,
      ...Array.from({ length: opts.bears }, () => BEARS),
      'Forest',
      'Forest',
      'Forest',
      'Forest',
    )
    .hand(opts.hand)
    .library('Forest', 'Forest')
    .seat(1)
    .life(20)
    .library('Forest', 'Forest')
    .build();
}

describe('CR 702.100a with CR 613.1f: a static ability that gives evolve', () => {
  test('a creature given evolve gets a +1/+1 counter when a creature with greater toughness enters under its controller', () => {
    const g = board({ bears: 1, hand: SPIDER });
    g.act(0).cast(SPIDER, { pay: true });
    g.passAll();
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.pt(BEARS, 3, 3);
  });

  test('the creature that gives it does not have it (other creatures only): a 2/4 entering does not grow the 1/1 overseer', () => {
    const g = board({ bears: 0, hand: SPIDER });
    g.act(0).cast(SPIDER, { pay: true });
    g.passAll();
    g.expect.counters(OVERSEER, {});
    g.expect.pt(OVERSEER, 1, 1);
  });

  test('two creatures given evolve are two instances, and each one that the entering creature beats evolves', () => {
    const g = board({ bears: 2, hand: SPIDER });
    g.act(0).cast(SPIDER, { pay: true });
    g.passAll();
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters({ name: BEARS, zone: 'battlefield', nth: 0 }, { '+1/+1': 1 });
    g.expect.counters({ name: BEARS, zone: 'battlefield', nth: 1 }, { '+1/+1': 1 });
  });

  test('a creature that is not greater in power or toughness than the one with evolve does not trigger it', () => {
    const g = board({ bears: 1, hand: BEARS });
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    expect(g.state.stack.length).toBe(0);
  });
});
