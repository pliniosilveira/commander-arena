// "Enchanted creature gets +2/+2 and has mentor." (Nyxborn Unicorn bestowed, CR 702.134a, 702.134b, 613.1f): Mentor given by a static ability of an Aura. `derive` gives the
// enchanted creature the attack trigger, whose source is that creature: it targets an attacking creature with less power than the enchanted creature has (the +2/+2 counted), and
// each instance triggers separately. The Aura is a SYNTHETIC card defined here; Grizzly Bears, Llanowar Elves and Serra Angel are fixtures of real cards.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import { type CardDefinition, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const MANTLE = 'SYNTHETIC Mentor Mantle';
const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const ANGEL = 'Serra Angel'; // 4/4 flying vigilance
const LIBRARY = ['Island', 'Island', 'Island'] as const;

const mantle: CardDefinition = singleFaceCard({
  name: MANTLE,
  manaCost: ['1', 'W'],
  types: ['enchantment'],
  subtypes: ['Aura'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: '',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['creature'] } } },
    {
      kind: 'static',
      static: { kind: 'modifyPt', subject: { kind: 'attached' }, power: 2, toughness: 2 },
    },
    {
      kind: 'static',
      static: { kind: 'grantKeyword', subject: { kind: 'attached' }, keyword: { kind: 'mentor' } },
    },
  ] satisfies Ability[],
});

function attackWith(g: ScenarioGame, ...attackers: string[]): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).attack(attackers);
}

describe('CR 702.134a: mentor given by an Aura', () => {
  test('the Aura is valid', () => {
    expect(validateCard(mantle)).toEqual([]);
  });

  test('the enchanted creature mentors an attacking creature with less power than its own, +2/+2 included', () => {
    const g = scenario()
      .define(mantle)
      .seat(0)
      .battlefield(BEARS, ELVES, ANGEL)
      .battlefield(MANTLE, { attachedTo: BEARS })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    g.expect.pt(BEARS, 4, 4);
    attackWith(g, BEARS, ELVES, ANGEL);
    // The Elves (1) qualify; the Angel (4) does not have less power than the 4-power Bears: one legal target, chosen by the engine.
    g.expect.stack([`${BEARS} (ability)`]);
    g.passAll();
    g.expect.counters(ELVES, { '+1/+1': 1 });
    g.expect.counters(ANGEL, {});
    g.expect.invariants();
  });

  test('two Auras: two instances, each triggers separately (CR 702.134b)', () => {
    const g = scenario()
      .define(mantle)
      .seat(0)
      .battlefield(BEARS, ELVES)
      .battlefield(MANTLE, { attachedTo: BEARS, count: 2 })
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    attackWith(g, BEARS, ELVES);
    g.expect.stack([`${BEARS} (ability)`, `${BEARS} (ability)`]);
    g.passAll();
    g.passAll();
    g.expect.counters(ELVES, { '+1/+1': 2 });
  });

  test('a creature with no Aura does not mentor', () => {
    const g = scenario()
      .define(mantle)
      .seat(0)
      .battlefield(BEARS, ELVES)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .build();
    attackWith(g, BEARS, ELVES);
    g.expect.stack([]);
  });
});
