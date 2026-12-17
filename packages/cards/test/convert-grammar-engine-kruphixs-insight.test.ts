// "Reveal the top six cards of your library. Put up to three enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard." (Kruphix's Insight
// deck-support group, CR 701.20a, 608.2d, 404.1): the engine's `lookAtTop` of a reveal that takes at most three cards of one card type. The card is SYNTHETIC (a made-up name and cost) with
// the real Oracle text, imported through the grammar. Every opponent test runs with three seats.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const INSIGHT = parsed(
  'SYNTHETIC Parsed Insight',
  'Sorcery',
  'Reveal the top six cards of your library. Put up to three enchantment cards from among them into your hand and the rest of the revealed cards into your graveyard.',
  { manaCost: '{G}', colors: ['G'] },
);
const ENCHANTMENT = (n: number) =>
  parsed(`SYNTHETIC Parsed Enchantment ${n}`, 'Enchantment', 'Flash', { manaCost: '{1}' });
const E = [1, 2, 3, 4].map(ENCHANTMENT);
const E1 = ENCHANTMENT(1).name;
const E2 = ENCHANTMENT(2).name;
const E3 = ENCHANTMENT(3).name;
const E4 = ENCHANTMENT(4).name;

function board(top: readonly string[]) {
  let b = scenario({ seats: 3 }).define(INSIGHT);
  for (const e of E) b = b.define(e);
  return b
    .seat(0)
    .hand(INSIGHT.name)
    .battlefield('Forest')
    .library(...top, ...Array.from({ length: 6 }, () => 'Island'))
    .seat(1)
    .library(...Array.from({ length: 8 }, () => 'Island'))
    .seat(2)
    .library(...Array.from({ length: 8 }, () => 'Island'))
    .at('precombatMain', { active: 0, turn: 3 })
    .build();
}

const BEARS = 'Grizzly Bears';

describe("Kruphix's Insight (CR 701.20a, 608.2d)", () => {
  test('the grammar reads one revealing instruction', () => {
    const effect = INSIGHT.faces[0]?.spell?.effect;
    expect(effect).toMatchObject({
      kind: 'lookAtTop',
      count: 6,
      revealAll: true,
      take: { max: 3, to: 'hand' },
      rest: 'graveyard',
    });
  });

  test('four enchantments among six: I take three, the other three cards go to the graveyard', () => {
    const g = board([E1, BEARS, E2, E3, 'Mountain', E4]);
    const library = g.state.seats[0]?.library.length ?? 0;
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(E1, E3, E4);
    for (const name of [E1, E3, E4]) g.expect.zone(name, 'hand', { seat: 0 });
    for (const name of [E2, BEARS, 'Mountain']) g.expect.zone(name, 'graveyard', { seat: 0 });
    expect(g.state.seats[0]?.library.length).toBe(library - 6);
    g.expect.invariants();
  });

  test('four cannot be taken', () => {
    const g = board([E1, E2, E3, E4, BEARS, 'Mountain']);
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    expect(g.act(0).try.action({ kind: 'chooseCards', objects: ['o2', 'o3', 'o4', 'o5'] }).ok).toBe(
      false,
    );
    g.expect.pending('chooseCards', 0);
  });

  test('only enchantment cards may be taken: a creature among them is not offered', () => {
    const g = board([E1, BEARS, E2, 'Mountain', 'Island', 'Island']);
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    expect(d.legal).toHaveLength(2);
    expect(d.looked).toHaveLength(6);
  });

  test('taking fewer, or none, is allowed (up to three)', () => {
    const g = board([E1, E2, E3, E4, BEARS, 'Mountain']);
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(E2);
    g.expect.zone(E2, 'hand', { seat: 0 });
    for (const name of [E1, E3, E4, BEARS, 'Mountain'])
      g.expect.zone(name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('one enchantment among them: it is the only choice, and the rest still go to the graveyard', () => {
    const g = board([BEARS, 'Mountain', E1, 'Island', 'Island', 'Island']);
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards(E1);
    g.expect.zone(E1, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('no enchantment among them: everything goes to the graveyard; the other libraries are untouched', () => {
    const g = board([BEARS, 'Mountain', 'Island', 'Island', 'Island', 'Island']);
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.librarySize(1, 8);
    g.expect.librarySize(2, 8);
    g.expect.invariants();
  });

  test('a library of fewer than six cards reveals what is there', () => {
    const g = scenario({ seats: 3 })
      .define(INSIGHT)
      .define(ENCHANTMENT(1))
      .seat(0)
      .hand(INSIGHT.name)
      .battlefield('Forest')
      .library(E1, BEARS)
      .seat(1)
      .library('Island')
      .seat(2)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards(E1);
    g.expect.zone(E1, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.librarySize(0, 0);
  });
});
