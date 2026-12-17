// Nature of the Beast deck (issue 240), group A: lines the grammar now reads with engine features that already exist. Every card here is SYNTHETIC: its only text is a
// real line of the deck (the name replaced by ~), run through `applyAction` with the scenario DSL. The tests hold with more opponents: the ones with 3 seats say so.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

describe('"Mountaincycling {2}, forestcycling {2}" (CR 702.29e)', () => {
  const rannet = parsed(
    'SYNTHETIC Valley Beast',
    'Creature — Beast',
    'Mountaincycling {2}, forestcycling {2}',
    { manaCost: '{4}{R}{G}', power: '6', toughness: '3', colors: ['R', 'G'] },
  );
  const build = () =>
    scenario()
      .define(rannet)
      .seat(0)
      .hand(rannet.name)
      .battlefield('Island', 'Island')
      .library('Mountain', 'Forest', 'Island')
      .seat(1)
      .build();

  test('two typecycling abilities, one for each type', () => {
    const kinds = rannet.faces[0]?.abilities.map((a) => a.kind === 'keyword' && a.keyword);
    expect(kinds).toEqual([
      {
        kind: 'typecycling',
        filter: { subtypes: ['Mountain'] },
        cost: [{ kind: 'mana', symbols: ['2'] }],
      },
      {
        kind: 'typecycling',
        filter: { subtypes: ['Forest'] },
        cost: [{ kind: 'mana', symbols: ['2'] }],
      },
    ]);
  });

  for (const [ability, found] of [
    [2, 'Mountain'],
    [3, 'Forest'],
  ] as const) {
    test(`the ability chosen as it is activated decides the search: ${found}`, () => {
      const g = build();
      g.act(0).activate(rannet.name, { ability, pay: true });
      g.passAll();
      g.act(0).chooseCards(found);
      g.expect.zone(found, 'hand', { seat: 0 });
      g.expect.zone(rannet.name, 'graveyard', { seat: 0 });
    });
  }
});

describe('"When ~ enters or leaves the battlefield, return another target creature card from your graveyard to your hand." (CR 603.6c, 603.10a)', () => {
  const treefolk = parsed(
    'SYNTHETIC Deadwood Elder',
    'Creature — Treefolk',
    'When ~ enters or leaves the battlefield, return another target creature card from your graveyard to your hand.',
    { manaCost: '{1}{G}', power: '3', toughness: '6', colors: ['G'] },
  );
  const build = () =>
    scenario()
      .define(treefolk)
      .seat(0)
      .hand(treefolk.name, 'Murder')
      .battlefield('Forest', 'Forest', 'Swamp', 'Swamp', 'Swamp')
      .graveyard('Grizzly Bears', 'Llanowar Elves')
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
  type Game = ReturnType<typeof build>;
  const legalTargets = (g: Game) => {
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    return (d.specs[0]?.legal ?? []).map((t) => (t.kind === 'object' ? t.id : null));
  };

  test('it triggers as it enters and again as it leaves; it never returns itself', () => {
    const g = build();
    g.act(0).cast(treefolk.name, { pay: true });
    g.passAll();
    expect(legalTargets(g).sort()).toEqual([g.id('Grizzly Bears'), g.id('Llanowar Elves')].sort());
    g.act(0).chooseTargets('Grizzly Bears');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });

    g.act(0).cast('Murder', { targets: [treefolk.name], pay: true });
    g.passAll();
    g.expect.zone(treefolk.name, 'graveyard', { seat: 0 });
    // "Another": the Treefolk now in the graveyard is not a legal target of its own leaves-the-battlefield ability, so the one legal target was chosen.
    g.passAll();
    g.expect.zone(treefolk.name, 'graveyard', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'hand', { seat: 0 });
  });
});

describe('"Creature spells you control with power 5 or greater can\'t be countered." (CR 101.2, 208.1, 701.6a)', () => {
  const behemoth = parsed(
    'SYNTHETIC Spellbreaker Brute',
    'Creature — Beast',
    "This spell can't be countered.\nCreature spells you control with power 5 or greater can't be countered.",
    { manaCost: '{1}{R}{G}{G}', power: '5', toughness: '5', colors: ['R', 'G'] },
  );
  const big = parsed('SYNTHETIC Big Beast', 'Creature — Beast', 'Trample', {
    manaCost: '{1}',
    power: '5',
    toughness: '5',
    colors: ['G'],
  });
  const small = parsed('SYNTHETIC Small Beast', 'Creature — Beast', 'Trample', {
    manaCost: '{1}',
    power: '4',
    toughness: '4',
    colors: ['G'],
  });
  const build = (seats: 2 | 3) => {
    let b = scenario({ seats })
      .define(behemoth)
      .define(big)
      .define(small)
      .seat(0)
      .hand(big.name, small.name)
      .battlefield(behemoth.name, 'Forest', 'Forest');
    for (let s = 1; s < seats; s += 1) {
      b = b
        .seat(s as 1 | 2)
        .hand('Counterspell')
        .battlefield('Island', 'Island');
    }
    return b.at('precombatMain', { active: 0 }).build();
  };

  test('a creature spell with power 5 is not countered; one with power 4 is', () => {
    const g = build(2);
    g.act(0).cast(big.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', { targets: [{ name: big.name, zone: 'stack' }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(big.name, 'battlefield', { seat: 0 });
    g.expect.zone('Counterspell', 'graveyard', { seat: 1 });

    const h = build(2);
    h.act(0).cast(small.name, { pay: true });
    h.act(0).pass();
    h.act(1).cast('Counterspell', { targets: [{ name: small.name, zone: 'stack' }], pay: true });
    h.passAll();
    h.expect.zone(small.name, 'graveyard', { seat: 0 });
  });

  test('with more opponents, a counter from any of them fails', () => {
    const g = build(3);
    g.act(0).cast(big.name, { pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast('Counterspell', { targets: [{ name: big.name, zone: 'stack' }], pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone(big.name, 'battlefield', { seat: 0 });
  });
});
