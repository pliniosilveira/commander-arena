// Urza's Iron Alliance deck, group A (Etched Champion, Vedalken Humiliator, Wire Surgeons): the REAL cards of the golden corpus, read through the grammar only and played through
// applyAction. Pins: CR 702.16a (protection from each color: no source of a color can target, damage, enchant or block it), CR 613.1f and 613.4b (loses all abilities, has base power
// and toughness, until end of turn, for the creatures of every opponent), CR 702.141a (Encore from the graveyard, here for the card's own mana cost), CR 118.9 (the cost),
// CR 603.4 (the intervening "if you control three or more artifacts" is checked on attack and on resolution). Stand-ins are the engine's real fixtures.
import { readFileSync } from 'node:fs';
import { type CardDefinition, getLegalActions } from '@commander-arena/engine';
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
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  return imported.definition;
}

const CHAMPION = real('Etched Champion');
const HUMILIATOR = real('Vedalken Humiliator');
const SURGEONS = real('Wire Surgeons');
const BOLT = 'Lightning Bolt';
const ANGEL = 'Serra Angel';
const BEARS = 'Grizzly Bears';
const RING = 'Sol Ring';

describe('Etched Champion: protection from each color with metalcraft', () => {
  const board = (otherArtifacts: number) =>
    scenario()
      .define(CHAMPION)
      .seat(0)
      .battlefield(CHAMPION.name)
      .battlefield(RING, { count: otherArtifacts })
      .seat(1)
      .battlefield('Mountain')
      .hand(BOLT)
      .at('precombatMain', { active: 1 })
      .build();

  /** The objects the red Lightning Bolt of seat 1 could target. */
  const boltTargets = (g: ReturnType<typeof board>): readonly string[] => {
    g.act(1).cast(BOLT);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    return (d.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'object' ? [t.id] : []));
  };

  test('with three artifacts (itself included) it has protection and a red spell cannot target it', () => {
    const g = board(2);
    g.expect.derived(CHAMPION.name, { keywords: ['protection'] });
    expect(boltTargets(g)).not.toContain(g.id(CHAMPION.name));
  });

  test('with only two artifacts it has no protection and the Bolt can target it', () => {
    const g = board(1);
    g.expect.derived(CHAMPION.name, { keywords: [] });
    expect(boltTargets(g)).toContain(g.id(CHAMPION.name));
  });
});

describe('Vedalken Humiliator: metalcraft attack trigger', () => {
  const board = (artifacts: number, extraSeat: boolean) => {
    const b = scenario({ seats: extraSeat ? 3 : 2 })
      .define(HUMILIATOR)
      .seat(0)
      .battlefield(HUMILIATOR.name)
      .battlefield(RING, { count: artifacts })
      .seat(1)
      .battlefield(ANGEL);
    // A table of three: the Bears of the second opponent, who is not the one attacked.
    return (extraSeat ? b.seat(2).battlefield(BEARS) : b.battlefield(BEARS)).build();
  };

  test('with three artifacts the creatures of the opponent lose their abilities and are 1/1 until end of turn', () => {
    const g = board(3, false);
    g.advanceTo('declareAttackers');
    g.act(0).attack(HUMILIATOR.name);
    g.passAll();
    g.expect.pt(ANGEL, 1, 1);
    g.expect.pt(BEARS, 1, 1);
    g.expect.derived(ANGEL, { keywords: [] });
    g.expect.invariants();
  });

  test('every opponent of a table is affected, not only the one that is attacked', () => {
    const g = board(3, true);
    g.advanceTo('declareAttackers');
    g.act(0).attack(HUMILIATOR.name, { player: 1 });
    g.passAll();
    g.expect.pt(ANGEL, 1, 1);
    g.expect.pt(BEARS, 1, 1);
    g.expect.derived(ANGEL, { keywords: [] });
    g.expect.invariants();
  });

  test('with fewer than three artifacts the trigger does nothing', () => {
    const g = board(2, false);
    g.advanceTo('declareAttackers');
    g.act(0).attack(HUMILIATOR.name);
    g.passAll();
    g.expect.pt(ANGEL, 4, 4);
    g.expect.derived(ANGEL, { keywords: ['flying', 'vigilance'] });
  });

  test('it wears off at the end of the turn', () => {
    const g = board(3, false);
    g.advanceTo('declareAttackers');
    g.act(0).attack(HUMILIATOR.name);
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.advanceTo('upkeep');
    g.expect.pt(ANGEL, 4, 4);
  });
});

describe('Wire Surgeons: artifact creature cards in the graveyard have encore for their mana cost', () => {
  // SYNTHETIC: an artifact creature card with the mana cost {1}{R}.
  const GOLEM = parsed('SYNTHETIC Brass Golem', 'Artifact Creature — Golem', '', {
    manaCost: '{1}{R}',
    power: '2',
    toughness: '2',
  });
  const base = (graveyard: string[], battlefield: string[] = [SURGEONS.name]) =>
    scenario()
      .define(SURGEONS)
      .define(GOLEM)
      .seat(0)
      .battlefield(...battlefield)
      .battlefield('Mountain', { count: 2 })
      .graveyard(...graveyard)
      .seat(1)
      .build();

  test('the card may be activated for its mana cost, {1}{R}, and makes an attacking token copy', () => {
    const g = base([GOLEM.name]);
    g.expect.legal(0, { activate: GOLEM.name });
    g.act(0).activate(GOLEM.name, { pay: true });
    g.expect.zone(GOLEM.name, 'exile', { seat: 0 });
    g.expect.stack([`${GOLEM.name} (ability)`]);
    // Both Mountains were tapped for the two mana of {1}{R}.
    expect(g.find({ name: 'Mountain', zone: 'battlefield' }).filter((o) => o.tapped)).toHaveLength(
      2,
    );
    g.passAll();
    const tokens = g
      .find({ name: GOLEM.name, zone: 'battlefield', seat: 0 })
      .filter((o) => o.token !== null);
    expect(tokens).toHaveLength(1);
    g.expect.invariants();
  });

  test('a creature card that is not an artifact gets no encore', () => {
    const g = base([BEARS]);
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'activate')).toEqual([]);
  });

  test('without Wire Surgeons on the battlefield the card has none', () => {
    const g = base([GOLEM.name], []);
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'activate')).toEqual([]);
  });

  test('a card in the graveyard of the opponent gets none', () => {
    const g = scenario()
      .define(SURGEONS)
      .define(GOLEM)
      .seat(0)
      .battlefield(SURGEONS.name)
      .battlefield('Mountain', { count: 2 })
      .seat(1)
      .graveyard(GOLEM.name)
      .build();
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'activate')).toEqual([]);
  });

  test('the cost is the mana cost, so one Mountain is not enough', () => {
    const g = scenario()
      .define(SURGEONS)
      .define(GOLEM)
      .seat(0)
      .battlefield(SURGEONS.name)
      .battlefield('Mountain')
      .graveyard(GOLEM.name)
      .seat(1)
      .build();
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'activate')).toEqual([]);
  });
});
