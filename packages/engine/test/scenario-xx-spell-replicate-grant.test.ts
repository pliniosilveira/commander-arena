// "Artifact spells you cast have replicate {2}{U}." (Hugh, First of Many): `grantKeywordToSpells` of `replicate` with a cost.
// Pins: CR 702.56a (the count is asked as the spell is cast, the cost is paid once for each time, each payment is a copy), CR 601.2b (additional costs are chosen as the spell is cast),
// CR 613.1f (an ability given to an object), CR 707.10f (a copy of a permanent spell becomes a token), CR 707.10 (copies are not cast), CR 702.56b (a replicate cost of the spell's own).
// Cards: the SYNTHETIC Borg Replicator of this file and the real Sol Ring, Grizzly Bears and basic lands.
import { describe, expect, test } from 'vitest';
import { getView, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';
import { chooseXDecision } from './pending-helpers';

const BORG = 'SYNTHETIC Borg Replicator';
const SOL = 'Sol Ring';
const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

/** "Artifact spells you cast have replicate {2}{U}." */
const borg = singleFaceCard({
  name: BORG,
  manaCost: ['1', 'U'],
  types: ['artifact', 'creature'],
  subtypes: ['Borg'],
  colors: ['U'],
  colorIdentity: ['U'],
  power: 3,
  toughness: 4,
  oracleText: 'Artifact spells you cast have replicate {2}{U}.',
  abilities: [
    {
      kind: 'static',
      static: {
        kind: 'grantKeywordToSpells',
        what: { types: ['artifact'], controller: 'you' },
        keyword: { kind: 'replicate', cost: [{ kind: 'mana', symbols: ['2', 'U'] }] },
      },
    },
  ],
});

/** Seat 0 holds `hand`, with `islands` Islands and Mountains to spare, and the permanent on the battlefield. */
function game(hand: readonly string[], islands: number, withBorg = true): ScenarioGame {
  const b = scenario()
    .define(borg)
    .seat(0)
    .library(...FILLER)
    .hand(...hand)
    .battlefield('Island', { count: islands })
    .battlefield('Mountain', { count: 3 })
    .battlefield('Forest');
  if (withBorg) b.battlefield(BORG);
  return b
    .seat(1)
    .library(...FILLER)
    .build();
}

const onBattlefield = (g: ScenarioGame, name: string) => g.find({ name, zone: 'battlefield' });

describe('the card is valid', () => {
  test(BORG, () => {
    expect(validateCard(borg)).toEqual([]);
  });
});

describe('"Artifact spells you cast have replicate {2}{U}" (CR 702.56a)', () => {
  test('an artifact spell asks for the replicate count with the granted cost', () => {
    const g = game([SOL], 4);
    g.act(0).cast(SOL);
    const d = chooseXDecision(g);
    expect(d.purpose).toBe('replicate');
    expect(d.cost).toEqual([{ kind: 'mana', symbols: ['2', 'U'] }]);
    // 4 Islands, 3 Mountains and a Forest: {1} for the spell, then {2}{U} for each copy, two at most.
    expect(d.max).toBe(2);
  });

  test('paying it twice copies the spell twice and the copies become tokens', () => {
    const g = game([SOL], 4);
    g.act(0).cast(SOL, { replicas: 2, pay: true });
    g.passAll();
    const all = onBattlefield(g, SOL);
    expect(all).toHaveLength(3);
    expect(all.filter((o) => o.token !== null)).toHaveLength(2);
    g.expect.invariants();
  });

  test('paying it no times casts the spell once', () => {
    const g = game([SOL], 4);
    g.act(0).cast(SOL, { replicas: 0, pay: true });
    g.passAll();
    expect(onBattlefield(g, SOL)).toHaveLength(1);
  });

  test('the blue mana of each payment is needed', () => {
    // One Island: {1} for the spell from another land, and one {2}{U} payment at most.
    const g = game([SOL], 1);
    g.act(0).cast(SOL);
    expect(chooseXDecision(g).max).toBe(1);
  });

  test('a spell that is not an artifact gets none', () => {
    const g = game([BEARS], 4);
    g.act(0).cast(BEARS);
    expect(getView(g.state, 0).pending?.kind).not.toBe('chooseX');
  });

  test('without the permanent an artifact spell has no replicate', () => {
    const g = game([SOL], 4, false);
    g.act(0).cast(SOL);
    expect(getView(g.state, 0).pending?.kind).not.toBe('chooseX');
  });

  test('an artifact spell of the opponent gets none: the spells are the ones its controller casts', () => {
    const g = scenario()
      .define(borg)
      .seat(0)
      .library(...FILLER)
      .battlefield(BORG)
      .seat(1)
      .library(...FILLER)
      .hand(SOL)
      .battlefield('Island', { count: 4 })
      .at('precombatMain', { active: 1, priority: 1 })
      .build();
    g.act(1).cast(SOL);
    expect(getView(g.state, 1).pending?.kind).not.toBe('chooseX');
  });

  test('with three seats the permanent of an opponent gives no replicate to the others', () => {
    for (const caster of [0, 2] as const) {
      const g = scenario({ seats: 3 })
        .define(borg)
        .seat(0)
        .library(...FILLER)
        .seat(1)
        .library(...FILLER)
        .battlefield(BORG)
        .seat(2)
        .library(...FILLER)
        .seat(caster)
        .hand(SOL)
        .battlefield('Island', { count: 4 })
        .at('precombatMain', { active: caster, priority: caster })
        .build();
      g.act(caster).cast(SOL);
      expect(getView(g.state, caster).pending?.kind).not.toBe('chooseX');
    }
  });

  test('the copies of a spell are not cast and are not asked about replicate again', () => {
    const g = game([SOL], 7);
    g.act(0).cast(SOL, { replicas: 1, pay: true });
    g.passAll();
    expect(onBattlefield(g, SOL)).toHaveLength(2);
    expect(getView(g.state, 0).pending?.kind).toBe('priority');
  });
});
