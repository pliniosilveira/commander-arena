// "During your turn, you may cast creature spells from among cards you own exiled with this creature by removing three counters from among creatures you control in addition to paying
// their other costs." (Dawnhand Dissident, Lorwyn Eclipsed): the `playFromLinkedExile` permission with `cast`, `ownedByYou` and `removeCounters`. The card is SYNTHETIC; the real one is
// played in packages/cards/test/convert-grammar-engine-auntie-ool.test.ts.
// Pins: CR 607.2a (the cards exiled with this permanent's linked ability), CR 108.3 (the owner of a card), CR 601.2a (casting from exile with a permission), CR 601.2b and 118.8 (an
// additional cost), CR 118.3 (a cost that can't be paid in full can't be paid), CR 122.1 (counters; any kind may come off), CR 733 (cancel rewinds the cast), CR 101.4 (more than one opponent).
import { describe, expect, test } from 'vitest';
import type { Ability, CardDefinition } from '../src/index';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const DISSIDENT = 'SYNTHETIC Exile Dissident'; // {B} 1/2
const SPIDER = 'Giant Spider'; // {3}{G} 2/4
const BEARS = 'Grizzly Bears'; // {1}{G} 2/2
const ANGEL = 'Serra Angel'; // {3}{W}{W}
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const exileAbility: Ability = {
  kind: 'activated',
  cost: [{ kind: 'tap' }],
  targets: [{ id: 't1', what: { kind: 'object', filter: { zone: 'graveyard' } } }],
  effect: { kind: 'exile', objects: { kind: 'target', id: 't1' }, linked: true },
};

const permission: Ability = {
  kind: 'static',
  static: {
    kind: 'playFromLinkedExile',
    what: 'spells',
    cast: { types: ['creature'] },
    ownedByYou: true,
    removeCounters: { count: 3, among: { types: ['creature'], controller: 'you' } },
  },
  condition: { kind: 'yourTurn' },
};

const dissident: CardDefinition = singleFaceCard({
  name: DISSIDENT,
  manaCost: ['B'],
  types: ['creature'],
  subtypes: ['Elf', 'Warlock'],
  colors: ['B'],
  colorIdentity: ['B'],
  power: 1,
  toughness: 2,
  oracleText:
    '{T}: Exile target card from a graveyard.\nDuring your turn, you may cast creature spells from among cards you own exiled with this creature by removing three counters from among creatures you control in addition to paying their other costs.',
  abilities: [exileAbility, permission],
});

/**
 * Seat 0 has the Dissident, four Forests and the Spider with `spiderCounters`; their graveyard holds the Bears and a Lightning Bolt. Seat 1 has a Serra Angel in the graveyard; seat 2 is a
 * second opponent.
 */
function start(spiderCounters: Readonly<Record<string, number>>) {
  return scenario({ seats: 3 })
    .define(dissident)
    .seat(0)
    .library(...LIBRARY)
    .graveyard(BEARS, BOLT)
    .battlefield(DISSIDENT, 'Forest', 'Forest', 'Forest', 'Forest')
    .battlefield(SPIDER, { counters: spiderCounters })
    .seat(1)
    .library(...LIBRARY)
    .graveyard(ANGEL)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

/** Exiles `card` (a card of a graveyard) with the Dissident's first ability. */
function exileWith(g: ScenarioGame, card: string, seat: 0 | 1): void {
  g.act(0).activate(DISSIDENT, { targets: [{ name: card, zone: 'graveyard', seat }] });
  g.passAll();
  g.expect.zone(card, 'exile', { seat });
}

const fromExile = (name: string, seat = 0) => ({ name, zone: 'exile' as const, seat });

describe('the card is valid', () => {
  test('with cast, ownedByYou and removeCounters', () => {
    expect(validateCard(dissident)).toEqual([]);
  });

  test('removeCounters is refused without what: spells, and with a count below 1', () => {
    const bad = (s: object) =>
      validateCard(
        singleFaceCard({
          name: 'SYNTHETIC Bad Dissident',
          manaCost: ['B'],
          types: ['creature'],
          colors: ['B'],
          colorIdentity: ['B'],
          power: 1,
          toughness: 1,
          oracleText: '',
          abilities: [
            exileAbility,
            { kind: 'static', static: { kind: 'playFromLinkedExile', ...s } as never },
          ],
        }),
      );
    expect(bad({ removeCounters: { count: 3, among: { types: ['creature'] } } })).not.toEqual([]);
    expect(
      bad({ what: 'spells', removeCounters: { count: 0, among: { types: ['creature'] } } }),
    ).not.toEqual([]);
    expect(bad({ cast: { types: ['creature'] } })).not.toEqual([]);
  });
});

describe('casting a creature card the permanent exiled, removing three counters (CR 601.2b, 118.8)', () => {
  test('with one kind of counter on one creature there is nothing to choose: the three come off and the spell is cast', () => {
    const g = start({ '+1/+1': 4 });
    exileWith(g, BEARS, 0);
    g.expect.legal(0, { cast: fromExile(BEARS) });
    const mark = g.mark();
    g.act(0).cast(fromExile(BEARS), { pay: true });
    expect(g.eventsSince(mark)).toContainEqual(
      expect.objectContaining({ kind: 'counterRemoved', counter: '+1/+1' }),
    );
    g.expect.counters(SPIDER, { '+1/+1': 1 });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('with several kinds the caster picks each counter (any kind may come off, CR 122.1)', () => {
    const g = start({ '+1/+1': 2, shield: 2 });
    exileWith(g, BEARS, 0);
    g.act(0).cast(fromExile(BEARS));
    g.expect.pending('chooseOption', 0);
    const d = g.state.pending;
    expect(d?.kind === 'chooseOption' && d.purpose).toBe('counterPick');
    expect(d?.kind === 'chooseOption' && d.forCost).toBe(true);
    for (let i = 0; i < 3; i += 1) {
      const p = g.state.pending;
      if (p?.kind !== 'chooseOption') break;
      // Take the shields first, then a +1/+1.
      const option =
        p.options.find((o) => o.toLowerCase().includes('shield')) ?? p.options[0] ?? '';
      g.act(0).chooseOption(option);
    }
    g.expect.counters(SPIDER, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('with fewer than three counters among the creatures the spell cannot be cast this way (CR 118.3)', () => {
    const g = start({ '+1/+1': 2 });
    exileWith(g, BEARS, 0);
    g.expect.illegal(0, { cast: fromExile(BEARS) });
  });

  test('a noncreature card it exiled cannot be cast with it ("creature spells")', () => {
    const g = start({ '+1/+1': 4 });
    exileWith(g, BOLT, 0);
    g.expect.illegal(0, { cast: fromExile(BOLT) });
  });

  test('a card an opponent owns that it exiled cannot be cast with it ("cards you own", CR 108.3)', () => {
    const g = start({ '+1/+1': 4 });
    exileWith(g, ANGEL, 1);
    g.expect.illegal(0, { cast: fromExile(ANGEL, 1) });
  });

  test("not during an opponent's turn", () => {
    const g = start({ '+1/+1': 4 });
    exileWith(g, BEARS, 0);
    g.advanceTo('end');
    g.passAll();
    g.advanceTo('precombatMain');
    expect(g.state.turn.activeSeat).not.toBe(0);
    g.expect.illegal(0, { cast: fromExile(BEARS) });
  });

  test('cancelling while the counters are picked rewinds the cast and puts the counters back (CR 733)', () => {
    const g = start({ '+1/+1': 2, shield: 2 });
    exileWith(g, BEARS, 0);
    g.act(0).cast(fromExile(BEARS));
    const p = g.state.pending;
    if (p?.kind !== 'chooseOption') throw new Error('expected a counter to pick');
    g.act(0).chooseOption(p.options[0] ?? '');
    g.act(0).cancel();
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.counters(SPIDER, { '+1/+1': 2, shield: 2 });
  });
});
