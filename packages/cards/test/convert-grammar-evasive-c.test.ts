// Evasive Maneuvers deck (issue 218), group C: Surveyor's Scope, Tempt with Glory, Thunderstaff and Wash Out, parsed from their Oracle text (under SYNTHETIC names) and played.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 30 }, () => 'Mountain');
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';

describe("Surveyor's Scope: players who control at least two more lands than you (CR 102.1, 107.3c, 701.23)", () => {
  const NAME = 'SYNTHETIC Parsed Scope';
  const scope = parsed(
    NAME,
    'Artifact',
    '{T}, Exile ~: Search your library for up to X basic land cards, where X is the number of players who control at least two more lands than you. Put those cards onto the battlefield, then shuffle.',
    { manaCost: '{2}' },
  );

  const build = (mine: number, one: number, two: number) => {
    const lands = (n: number) => Array.from({ length: n }, () => 'Forest');
    return scenario({ seats: 3 })
      .define(scope)
      .seat(0)
      .library('Island', 'Island', 'Island', ...LIBRARY)
      .battlefield(NAME, ...lands(mine))
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...lands(one))
      .seat(2)
      .library(...LIBRARY)
      .battlefield(...lands(two))
      .at('precombatMain', { active: 0 })
      .build();
  };
  /** Activates and takes as many Islands as the X allows (`take`). */
  const run = (mine: number, one: number, two: number, take: number) => {
    const g = build(mine, one, two);
    g.act(0).activate(NAME);
    g.passAll();
    if (take > 0) {
      g.act(0).chooseCards(...Array.from({ length: take }, (_, i) => `Island[${i}]`));
    }
    return g;
  };
  const found = (g: ReturnType<typeof build>) =>
    getView(g.state, 0).battlefield.filter((o) => o.name === 'Island').length;

  test('the players with two or more lands than you are counted, not those with one more', () => {
    // Seat 1 is two ahead and seat 2 only one: X is 1, so two cards cannot be taken.
    const g = build(1, 3, 2);
    g.act(0).activate(NAME);
    g.passAll();
    expect(() => g.act(0).chooseCards('Island[0]', 'Island[1]')).toThrow();
    g.act(0).chooseCards('Island[0]');
    expect(found(g)).toBe(1);
  });

  test('both opponents far ahead: two basic lands', () => {
    expect(found(run(1, 3, 4, 2))).toBe(2);
  });

  test('nobody two ahead: it still searches and shuffles, and finds nothing (ruling)', () => {
    const g = run(2, 3, 3, 0);
    expect(found(g)).toBe(0);
    g.expect.zone(NAME, 'exile');
  });
});

describe('Tempt with Glory: a tempting offer of +1/+1 counters (CR 101.4, 122.1, 608.2d)', () => {
  const NAME = 'SYNTHETIC Parsed Glory';
  const glory = parsed(
    NAME,
    'Sorcery',
    'Tempting offer — Put a +1/+1 counter on each creature you control. Each opponent may put a +1/+1 counter on each creature they control. For each opponent who does, put a +1/+1 counter on each creature you control.',
    { manaCost: '{5}{W}', colors: ['W'] },
  );

  const run = (first: boolean, second: boolean) => {
    const g = scenario({ seats: 3 })
      .define(glory)
      .seat(0)
      .library(...LIBRARY)
      .hand(NAME)
      .battlefield(BEARS, ...Array.from({ length: 6 }, () => 'Plains'))
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES)
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Serra Angel')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    if (first) g.act(1).accept();
    else g.act(1).decline();
    if (second) g.act(2).accept();
    else g.act(2).decline();
    g.passAll();
    return g;
  };

  test('nobody accepts: one counter on your creatures only', () => {
    const g = run(false, false);
    g.expect.counters(BEARS, { '+1/+1': 1 });
    g.expect.counters(ELVES, { '+1/+1': 0 });
    g.expect.counters('Serra Angel', { '+1/+1': 0 });
  });

  test('one accepts: they get one, you get two', () => {
    const g = run(false, true);
    g.expect.counters(BEARS, { '+1/+1': 2 });
    g.expect.counters(ELVES, { '+1/+1': 0 });
    g.expect.counters('Serra Angel', { '+1/+1': 1 });
  });

  test('both accept: you get three', () => {
    const g = run(true, true);
    g.expect.counters(BEARS, { '+1/+1': 3 });
    g.expect.counters(ELVES, { '+1/+1': 1 });
    g.expect.counters('Serra Angel', { '+1/+1': 1 });
  });
});

describe('Thunderstaff: a prevention while untapped, and a pump of the attackers (CR 611.3a, 615.1, 510.2)', () => {
  const NAME = 'SYNTHETIC Parsed Staff';
  const staff = parsed(
    NAME,
    'Artifact',
    'As long as ~ is untapped, if a creature would deal combat damage to you, prevent 1 of that damage.\n{2}, {T}: Attacking creatures get +1/+0 until end of turn.',
    { manaCost: '{3}' },
  );

  const build = () =>
    scenario({ seats: 3 })
      .define(staff)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME, 'Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .hand('Lightning Bolt')
      .battlefield(BEARS, ELVES, 'Mountain')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();

  test('each creature has 1 of its combat damage to you prevented', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([BEARS, ELVES], { player: 0 });
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.life(0, 39);
  });

  test('noncombat damage and combat damage to another player are not prevented', () => {
    const g = build();
    g.act(1).cast('Lightning Bolt', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    g.advanceTo('declareAttackers');
    g.act(1).attack([BEARS], { player: 2 });
    g.passAll();
    g.advanceTo('endOfCombat');
    g.expect.life(2, 38);
  });

  test('a tapped Staff prevents nothing, and its ability pumps every attacking creature', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(1).attack([BEARS, ELVES], { player: 0 });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.advanceTo('endOfCombat');
    // 3 + 2 damage, nothing prevented.
    g.expect.life(0, 35);
  });
});

describe('Wash Out: return all permanents of the color of your choice (CR 105.1, 608.2d, 400.7)', () => {
  const NAME = 'SYNTHETIC Parsed Wash';
  const wash = parsed(
    NAME,
    'Sorcery',
    "Return all permanents of the color of your choice to their owners' hands.",
    { manaCost: '{3}{U}', colors: ['U'] },
  );

  test('every permanent of the chosen color returns, whoever controls it, and no other', () => {
    const g = scenario({ seats: 3 })
      .define(wash)
      .seat(0)
      .library(...LIBRARY)
      .hand(NAME)
      .battlefield(BEARS, 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES, 'Serra Angel')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).chooseOption('G');
    g.passAll();
    g.expect.zone('Serra Angel', 'battlefield');
    g.expect.zone('Forest', 'battlefield');
    g.expect.handSize(0, 1);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 1);
  });
});
