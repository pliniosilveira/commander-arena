// Draconic Destruction deck (issue 157), group 2: Hunter's Insight and Hunter's Prowess. REAL Oracle text from the golden corpus, read through the grammar only (no override) and played
// through applyAction. CR 603.7, 603.7c (a delayed triggered ability about the creature chosen), 510.2, 514.2 ("this turn" ends with the turn), 702.19 (trample), 613.1f (ability granting).
// Stand-in creatures and the planeswalker are SYNTHETIC (invented stats).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const LIBRARY = Array.from({ length: 30 }, () => 'Island');
const BEAR = parsed('SYNTHETIC Hunter Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const WALL = parsed('SYNTHETIC Hunter Wall', 'Creature — Wall', '', {
  manaCost: '{1}',
  power: '0',
  toughness: '5',
});
const WALKER = parsed('SYNTHETIC Hunter Walker', 'Legendary Planeswalker — Hunter', '', {
  manaCost: '{3}',
  loyalty: '6',
});

describe("Hunter's Insight", () => {
  const INSIGHT = real("Hunter's Insight");

  const board = () =>
    scenario({ seats: 3 })
      .define(INSIGHT)
      .define(BEAR)
      .define(WALL)
      .define(WALKER)
      .seat(0)
      .library(...LIBRARY)
      .hand(INSIGHT.name)
      .battlefield(BEAR.name, { label: 'mine' })
      .battlefield(BEAR.name, { label: 'other' })
      .battlefield('Forest', { count: 3 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(WALL.name, { label: 'wall' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(WALKER.name, { label: 'walker' })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the AST: a target creature you control and a delayed combat damage ability for the turn', () => {
    expect(INSIGHT.faces[0]?.spell).toMatchObject({
      targets: [{ what: { kind: 'object', filter: { types: ['creature'], controller: 'you' } } }],
      effect: {
        kind: 'delayedCombatDamage',
        to: 'playerOrPlaneswalker',
        until: 'endOfTurn',
        effect: { kind: 'draw' },
      },
    });
  });

  test('the chosen creature deals combat damage to a player: draw that many cards; another creature draws nothing', () => {
    const g = board();
    g.act(0).cast(INSIGHT.name, { pay: true, targets: ['mine'] });
    g.passAll();
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.playCombat({
      attack: [
        { attacker: 'mine', target: { player: 2 } },
        { attacker: 'other', target: { player: 2 } },
      ],
      until: 'postcombatMain',
    });
    g.expect.life(2, 40 - 4);
    g.expect.handSize(0, hand + 2);
    g.expect.invariants();
  });

  test('damage to a planeswalker draws as well (the damage dealt, CR 510.2)', () => {
    const g = board();
    g.act(0).cast(INSIGHT.name, { pay: true, targets: ['mine'] });
    g.passAll();
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.playCombat({
      attack: [{ attacker: 'mine', target: 'walker' }],
      until: 'postcombatMain',
    });
    g.expect.handSize(0, hand + 2);
    g.expect.invariants();
  });

  test('damage to a blocking creature draws nothing', () => {
    const g = board();
    g.act(0).cast(INSIGHT.name, { pay: true, targets: ['mine'] });
    g.passAll();
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.playCombat({
      attack: [{ attacker: 'mine', target: { player: 1 } }],
      block: [{ blocker: 'wall', attacker: 'mine' }],
      until: 'postcombatMain',
    });
    g.expect.handSize(0, hand);
  });

  test('it ends with the turn (CR 514.2)', () => {
    const g = board();
    g.act(0).cast(INSIGHT.name, { pay: true, targets: ['mine'] });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.delayedTriggers).toEqual([]);
  });
});

describe("Hunter's Prowess", () => {
  const PROWESS = real("Hunter's Prowess");

  const board = () =>
    scenario({ seats: 3 })
      .define(PROWESS)
      .define(BEAR)
      .define(WALL)
      .seat(0)
      .library(...LIBRARY)
      .hand(PROWESS.name)
      .battlefield(BEAR.name, { label: 'mine' })
      .battlefield(BEAR.name, { label: 'other' })
      .battlefield('Forest', { count: 5 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(WALL.name, { label: 'wall' })
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the AST: +3/+3, trample and a granted combat damage trigger, until end of turn', () => {
    const text = JSON.stringify(PROWESS.faces[0]?.spell);
    expect(text).toContain('"modifyPt"');
    expect(text).toContain('"grantKeyword"');
    expect(text).toContain('"grantAbility"');
    expect(text).toContain('"trample"');
  });

  test('the creature gets +3/+3 and trample and draws as many cards as the damage it deals to a player', () => {
    const g = board();
    g.act(0).cast(PROWESS.name, { pay: true, targets: ['mine'] });
    g.passAll();
    g.expect.pt('mine', 5, 5);
    g.expect.derived('mine', { keywords: ['trample'] });
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.playCombat({
      attack: [
        { attacker: 'mine', target: { player: 2 } },
        { attacker: 'other', target: { player: 2 } },
      ],
      until: 'postcombatMain',
    });
    g.expect.life(2, 40 - 5 - 2);
    // 5 damage by the chosen creature: five cards; the other creature draws nothing.
    g.expect.handSize(0, hand + 5);
    g.expect.invariants();
  });

  test('blocked by a wall that soaks all of it: no damage to the player, no cards', () => {
    const g = board();
    g.act(0).cast(PROWESS.name, { pay: true, targets: ['mine'] });
    g.passAll();
    const hand = g.state.seats[0]?.hand.length ?? 0;
    g.playCombat({
      attack: [{ attacker: 'mine', target: { player: 1 } }],
      block: [{ blocker: 'wall', attacker: 'mine' }],
      until: 'postcombatMain',
    });
    g.expect.life(1, 40);
    g.expect.handSize(0, hand);
  });

  test('it all ends with the turn (CR 514.2)', () => {
    const g = board();
    g.act(0).cast(PROWESS.name, { pay: true, targets: ['mine'] });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('mine', 2, 2);
    g.expect.derived('mine', { keywords: [] });
  });
});
