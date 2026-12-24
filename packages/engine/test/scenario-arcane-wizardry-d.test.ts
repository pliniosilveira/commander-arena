// Arcane Wizardry deck, group D (SYNTHETIC cards, src/cards/fixtures/synthetic-arcane-wizardry-d.ts):
// "At the beginning of each player's upkeep, destroy target nonartifact creature that player controls of their choice. It can't be regenerated." (Magus of the Abyss; rulings of
// 2020-08-07: indestructible may be targeted and survives; the ability is the Magus controller's, so hexproof creatures of the chooser can't be targeted).
// "Shuffle your library, then exile the top X cards, where X is one plus the number of spells cast this turn. Until end of turn, you may play lands and cast spells from among cards
// exiled this way without paying their mana costs." (Magus of the Mind).
// "{B}, {T}, Exile X cards from your graveyard: Target creature gets -X/-X until end of turn." (Taigam, Sidisi's Hand; CR 107.3a, 602.2b: X is announced by the cost).
import { describe, expect, test } from 'vitest';
import { getLegalActions, syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const MAW = 'SYNTHETIC Upkeep Maw';
const SPILLER = 'SYNTHETIC Mind Spiller';
const SHRINKER = 'SYNTHETIC Grave Shrinker';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const FILLER = Array.from({ length: 10 }, () => 'Plains');

test('the cards are valid', () => {
  for (const name of [MAW, SPILLER, SHRINKER]) {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  }
});

test('a count of every player’s spells takes only the card types besides', () => {
  const card = syntheticCard(SPILLER);
  const text = JSON.stringify(card).replace(
    '"everySeat":true',
    '"everySeat":true,"notFromHand":true',
  );
  expect(validateCard(JSON.parse(text)).length).toBeGreaterThan(0);
});

describe('a target the upkeep player chooses (CR 603.3d, 115.1)', () => {
  const board = (): ScenarioGame => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(MAW)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, ELVES)
      .library(...FILLER)
      .seat(2)
      .battlefield(BEARS)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    return g;
  };

  test('the player whose upkeep it is chooses, and the ability stays the Maw controller’s', () => {
    const g = board();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(d.seat).toBe(1);
    expect(d.forController).toBe(0);
    const ids = d.specs[0]?.legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])) ?? [];
    // Only that player's creatures: not the Maw, not seat 2's Bears.
    const theirs = [BEARS, ELVES].map((name) => g.find({ name, seat: 1 })[0]?.id);
    expect(ids.sort()).toEqual(theirs.sort());
    g.act(1).chooseTargets({ name: ELVES, seat: 1 });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.invariants();
  });
});

describe('what may be chosen (CR 115.1, 702.11b, 702.12b)', () => {
  const upkeep = (...theirs: readonly string[]): ScenarioGame => {
    const g = scenario({ seats: 2 })
      .seat(0)
      .battlefield(MAW)
      .library(...FILLER)
      .seat(1)
      .battlefield(...theirs)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    return g;
  };

  test('not an artifact creature, and not a creature with hexproof against the ability’s controller', () => {
    const g = upkeep('SYNTHETIC Hexproof Bear', 'SYNTHETIC Choosing Griffin', BEARS);
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone('SYNTHETIC Hexproof Bear', 'battlefield', { seat: 1 });
    g.expect.zone('SYNTHETIC Choosing Griffin', 'battlefield', { seat: 1 });
  });

  test('an indestructible creature may be chosen and survives (ruling of 2020-08-07)', () => {
    const g = upkeep('SYNTHETIC Indestructible 2/2', BEARS);
    g.act(1).chooseTargets({ name: 'SYNTHETIC Indestructible 2/2', seat: 1 });
    g.passAll();
    g.expect.zone('SYNTHETIC Indestructible 2/2', 'battlefield', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });
});

describe('every spell of the turn is counted (CR 601.2i)', () => {
  test('one plus the spells of every player are exiled, and may be played free this turn', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(SPILLER, 'Island')
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library('Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears', 'Grizzly Bears')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .hand('Lightning Bolt')
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).activate(SPILLER, { pay: true });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'exile', seat: 0 })).toHaveLength(3);
    g.expect.zone(SPILLER, 'graveyard', { seat: 0 });
    // No untapped mana is left, and the spell is cast without paying it.
    g.act(0).cast(g.find({ name: BEARS, zone: 'exile', seat: 0 })[0]?.id ?? '', {
      alternative: 'free',
    });
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })).toHaveLength(1);
    g.expect.invariants();
    // CR 611.2a: the permission ends with the turn.
    g.advanceTo('upkeep', { turn: 'next' });
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'castSpell')).toEqual([]);
  });

  test('with no spell cast, one card is exiled', () => {
    const g = scenario({ seats: 2 })
      .seat(0)
      .battlefield(SPILLER, 'Island')
      .library('Plains', 'Plains', 'Plains')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(SPILLER, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Plains', zone: 'exile', seat: 0 })).toHaveLength(1);
  });
});

describe('exiling X graveyard cards is the X of the ability (CR 107.3a, 602.2b)', () => {
  const board = (graveyard: readonly string[]): ScenarioGame =>
    scenario({ seats: 2 })
      .seat(0)
      .battlefield(SHRINKER, 'Swamp')
      .graveyard(...graveyard)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('X = 2 exiles two cards and gives -2/-2, which kills a 2/2', () => {
    const g = board(['Plains', 'Plains', 'Plains']);
    g.act(0).activate(SHRINKER, { x: 2, targets: [{ name: BEARS }], pay: true });
    if (g.state.pending?.kind === 'chooseCards') {
      g.act(0).chooseCards(
        ...g
          .find({ name: 'Plains', zone: 'graveyard' })
          .slice(0, 2)
          .map((o) => o.id),
      );
    }
    g.passAll();
    expect(g.find({ name: 'Plains', zone: 'exile', seat: 0 })).toHaveLength(2);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('the largest X offered is the number of cards in the graveyard', () => {
    const g = board(['Plains', 'Plains']);
    g.act(0).activate(SHRINKER);
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`expected chooseX, got ${d?.kind}`);
    expect(d.max).toBe(2);
    expect(d.min).toBe(0);
    expect(d.perX).toMatchObject({ mana: 0, exile: 1 });
  });

  test('with an empty graveyard X can only be 0, and nothing is asked', () => {
    const g = board([]);
    g.act(0).activate(SHRINKER, { targets: [{ name: BEARS }], pay: true });
    expect(g.state.pending?.kind).not.toBe('chooseX');
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });
});
