// "Enchanted creature gets +2/+2 and has mentor." (Nyxborn Unicorn, issue 1166): an Aura gives mentor to the creature it enchants.
// Pins: CR 702.134a (Mentor: "Whenever this creature attacks, put a +1/+1 counter on target attacking creature with lesser power"),
// CR 613.1f (a granted keyword is a layer 6 effect), CR 113.2c. Scryfall ruling (2024-06-07, Nyxborn Unicorn): the powers are compared
// as the ability goes on the stack and again as it resolves. Cards: the SYNTHETIC "Mentoring Aura" of this file, the real Grizzly Bears,
// Llanowar Elves and basic lands.
import { describe, expect, test } from 'vitest';
import { GRANTABLE_KEYWORDS } from '../src/index';
import { scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const AURA = 'SYNTHETIC Mentoring Aura';
const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const MENTOR = 'SYNTHETIC Mentor Veteran'; // 3/3, Mentor

const aura = singleFaceCard({
  name: AURA,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Enchant creature\nEnchanted creature gets +2/+2 and has mentor.',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: {
        kind: 'modifyPt',
        subject: { kind: 'attached', types: ['creature'] },
        power: 2,
        toughness: 2,
      },
    },
    {
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: { kind: 'attached', types: ['creature'] },
        keyword: { kind: 'mentor' },
      },
    },
  ],
});

function board(seat1Creatures: readonly string[] = []) {
  const b = scenario()
    .seat(0)
    .define(aura)
    .battlefield(BEARS, ELVES)
    .battlefield(AURA, { attachedTo: BEARS })
    .library('Forest', 'Forest')
    .seat(1)
    .library('Forest', 'Forest');
  if (seat1Creatures.length > 0) b.battlefield(...seat1Creatures);
  return b.build();
}

describe('CR 702.134a with CR 613.1f: an Aura that gives mentor', () => {
  test('mentor can be granted', () => {
    expect(GRANTABLE_KEYWORDS).toContain('mentor');
  });

  test('the enchanted creature (4/4) attacking with a 1/1 puts a +1/+1 counter on it', () => {
    const g = board();
    g.expect.pt(BEARS, 4, 4);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([BEARS, ELVES]);
    g.expect.stack([`${BEARS} (ability)`]);
    g.passAll();
    g.expect.counters(ELVES, { '+1/+1': 1 });
    g.expect.counters(BEARS, {});
  });

  test('the creature without the Aura has no mentor: the 1/1 attacking alone puts no counter', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([ELVES]);
    g.expect.stack([]);
    g.expect.counters(ELVES, {});
  });

  test('CR 702.134b: a creature with printed mentor that is given mentor too has two instances, each triggering separately', () => {
    const g = scenario()
      .seat(0)
      .define(aura)
      .battlefield(MENTOR, ELVES)
      .battlefield(AURA, { attachedTo: MENTOR })
      .library('Forest', 'Forest')
      .seat(1)
      .library('Forest', 'Forest')
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack([MENTOR, ELVES]);
    g.expect.stack([`${MENTOR} (ability)`, `${MENTOR} (ability)`]);
    g.passAll();
    g.passAll();
    g.expect.counters(ELVES, { '+1/+1': 2 });
  });
});
