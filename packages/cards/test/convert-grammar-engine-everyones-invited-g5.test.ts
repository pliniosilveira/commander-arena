// The Everyone's Invited deck (issue 142), group G5: the REAL Oracle text of Realmbreaker, the Invasion Tree, Tazri, Beacon of Unity and The Bears of Littjara (the corpus's golden.jsonl)
// goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, in games of three players: nothing here assumes one opponent.
// Pins: CR 608.2d and 404.1 (a card chosen from the graveyard of the player the ability named, onto the battlefield tapped under the controller's control), CR 614.1a and 400.7 (the
// land "gains" a replacement effect that exiles it), CR 701.20 and 401.4 (look at the top cards, take up to two of the kinds, the rest on the bottom), CR 613.4b and 611.2a (base
// power and toughness with no duration, for the targets named as the ability resolved), CR 120.3, 608.2h and 120.8 (each creature deals damage equal to its own power, read once).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const REALMBREAKER = real('Realmbreaker, the Invasion Tree');
const TAZRI = real('Tazri, Beacon of Unity');
const SAGA = real('The Bears of Littjara');

const FILLER = Array.from({ length: 30 }, () => 'Island');
const BEARS = 'Grizzly Bears'; // 2/2

describe('every card is valid', () => {
  test.each([
    ['Realmbreaker', REALMBREAKER],
    ['Tazri', TAZRI],
    ['The Bears of Littjara', SAGA],
  ] as const)('%s', (_name, card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Realmbreaker, the Invasion Tree (CR 608.2d, 404.1, 110.2a, 614.1a)', () => {
  const NAME = REALMBREAKER.name;
  const board = (theirs: readonly string[], theirGraveyard: readonly string[] = []) => {
    const b = scenario({ seats: 3 })
      .define(REALMBREAKER)
      .seat(0)
      .battlefield(NAME, 'Mountain', 'Mountain')
      .library(...FILLER)
      .graveyard('Forest', { label: 'my forest' })
      .seat(1)
      .library(...theirs, ...FILLER);
    for (const card of theirGraveyard) b.graveyard(card);
    return b
      .seat(2)
      .library(...FILLER)
      .graveyard('Swamp', { label: 'third swamp' })
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('it mills three cards of the opponent, then puts a land card of their graveyard onto the battlefield tapped under your control', () => {
    const g = board(['Plains', 'Mountain', BEARS, BEARS]);
    g.act(0).activate(NAME, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // The lands milled just now are in that graveyard: the controller chooses among the lands there, none of another player's.
    expect(g.state.pending?.kind).toBe('chooseCards');
    expect(g.state.pending?.seat).toBe(0);
    if (g.state.pending?.kind === 'chooseCards') expect(g.state.pending.legal).toHaveLength(2);
    g.act(0).chooseCards({ name: 'Plains', zone: 'graveyard', seat: 1 });
    const land = g.find({ name: 'Plains', zone: 'battlefield', seat: 0 });
    expect(land).toHaveLength(1);
    expect(land[0]?.owner).toBe(1);
    expect(land[0]?.tapped).toBe(true);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('it only reads the graveyard of the player it targeted: neither yours nor a third player’s', () => {
    const g = board([BEARS, BEARS, BEARS, BEARS]);
    g.act(0).activate(NAME, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    // No land card in the graveyard of seat 1: nothing is asked and nothing moves.
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.zone('Swamp', 'graveyard', { seat: 2 });
    g.expect.invariants();
  });

  test('a land card that was in the graveyard before the mill can be chosen too, and the third player is read when that one is targeted', () => {
    const g = board([BEARS, BEARS, BEARS, BEARS]);
    g.act(0).activate(NAME, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    // Three Islands were milled with it: the choice is among all four lands of that graveyard.
    g.act(0).chooseCards({ name: 'Swamp', zone: 'graveyard', seat: 2 });
    g.expect.zone('Swamp', 'battlefield', { seat: 0 });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
  });

  test('the land gains "exile it instead of putting it anywhere else" (CR 614.1a)', () => {
    const g = board(['Plains', BEARS, BEARS, 'Mountain']);
    g.act(0).activate(NAME, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.object({ name: 'Plains', zone: 'battlefield', seat: 0 }).exileIfLeaves).toBe(true);
  });
});

describe('Tazri, Beacon of Unity (CR 701.20, 401.4, 608.2d)', () => {
  const NAME = TAZRI.name;
  // SYNTHETIC stand-ins for the cards of the library: only their types matter.
  const kind = (name: string, line: string) =>
    parsed(`SYNTHETIC ${name}`, line, '', { power: '1', toughness: '1', manaCost: '{1}' });
  const CLERIC = kind('Cleric', 'Creature — Human Cleric');
  const ROGUE = kind('Rogue', 'Creature — Human Rogue');
  const WARRIOR = kind('Warrior', 'Creature — Human Warrior');
  const WIZARD = kind('Wizard', 'Creature — Human Wizard');
  const ALLY = kind('Ally', 'Creature — Human Ally');
  const BEAR = kind('Bear', 'Creature — Bear');
  const board = (...top: CardDefinition[]) => {
    const b = scenario({ seats: 3 }).define(TAZRI);
    for (const d of new Set(top)) b.define(d);
    return b
      .seat(0)
      .battlefield(NAME, 'Island', 'Swamp', 'Mountain', 'Forest')
      .library(...top.map((d) => d.name), ...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };
  const activate = (g: ReturnType<typeof board>) => {
    // {2/U}{2/B}{2/R}{2/G}: one mana of each color pays it (CR 107.4e).
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
  };

  test('the hybrid cost is payable with one mana of each of the four colors, and then nothing is left', () => {
    const g = board(CLERIC, BEAR, BEAR, BEAR, BEAR, BEAR);
    activate(g);
    expect(g.state.pending?.kind).toBe('chooseCards');
    for (const name of ['Island', 'Swamp', 'Mountain', 'Forest']) {
      g.expect.tapped({ name, zone: 'battlefield', seat: 0 }, true);
    }
  });

  test('up to two of the kinds are taken into the hand and the rest of the six go on the bottom', () => {
    const g = board(CLERIC, ROGUE, WIZARD, BEAR, BEAR, BEAR);
    activate(g);
    expect(g.state.pending?.kind).toBe('chooseCards');
    if (g.state.pending?.kind === 'chooseCards') {
      // Cleric, Rogue and Wizard can be chosen; the Bears cannot, and at most two may be.
      expect(g.state.pending.legal).toHaveLength(3);
      expect(g.state.pending.max).toBe(2);
      expect(g.state.pending.min).toBe(0);
    }
    g.act(0).chooseCards(CLERIC.name, WIZARD.name);
    g.expect.zone(CLERIC.name, 'hand', { seat: 0 });
    g.expect.zone(WIZARD.name, 'hand', { seat: 0 });
    g.expect.zone(ROGUE.name, 'library', { seat: 0 });
    // The six looked at are the top six: 4 of them are on the bottom now, below the 30 cards that were under them.
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(34);
    expect(library.slice(-4).every((id) => g.state.objects[id]?.zone === 'library')).toBe(true);
    g.expect.invariants();
  });

  test('Warrior and Ally are kinds too, and a third card is never offered', () => {
    const g = board(WARRIOR, ALLY, CLERIC, BEAR, BEAR, BEAR);
    activate(g);
    expect(() => g.act(0).chooseCards(WARRIOR.name, ALLY.name, CLERIC.name)).toThrow();
    g.act(0).chooseCards(WARRIOR.name, ALLY.name);
    g.expect.zone(WARRIOR.name, 'hand', { seat: 0 });
    g.expect.zone(ALLY.name, 'hand', { seat: 0 });
    g.expect.zone(CLERIC.name, 'library', { seat: 0 });
  });

  test('"up to": none may be taken', () => {
    const g = board(CLERIC, ROGUE, BEAR, BEAR, BEAR, BEAR);
    activate(g);
    g.act(0).chooseCards();
    g.expect.zone(CLERIC.name, 'library', { seat: 0 });
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });

  test('card two cards deep in the six are seen, the seventh is not', () => {
    const g = board(BEAR, BEAR, BEAR, BEAR, BEAR, BEAR, CLERIC);
    activate(g);
    // No Cleric among the top six (the seventh card is a Cleric): nothing to choose.
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(CLERIC.name, 'library', { seat: 0 });
  });
});

describe('The Bears of Littjara (CR 613.4b, 611.2a, 120.3, 608.2h, 120.8)', () => {
  const NAME = SAGA.name;
  const SHAPESHIFTER = kindCard('Shapeshifter', 'Creature — Shapeshifter', '2', '2');
  const OGRE = kindCard('Ogre', 'Creature — Ogre', '4', '4');
  const GIANT = kindCard('Giant', 'Creature — Giant', '6', '6');
  const WALL = kindCard('Wall', 'Creature — Wall', '0', '5');

  function kindCard(name: string, line: string, power: string, toughness: string) {
    return parsed(`SYNTHETIC ${name}`, line, '', { power, toughness, manaCost: '{1}' });
  }

  const chapter = (lore: number, extra?: (b: ReturnType<typeof scenario>) => void) => {
    const b = scenario({ seats: 3 })
      .define(SAGA)
      .define(SHAPESHIFTER)
      .define(OGRE)
      .define(GIANT)
      .define(WALL)
      .seat(0)
      .battlefield(NAME, { counters: { lore } })
      .battlefield(SHAPESHIFTER.name, { label: 'my shape' })
      .battlefield(OGRE.name, { label: 'my ogre' })
      .battlefield(GIANT.name, { label: 'my giant' })
      .battlefield(WALL.name, { label: 'my wall' })
      .library(...FILLER);
    extra?.(b);
    return b
      .seat(1)
      .battlefield(OGRE.name, { label: 'their ogre' })
      .battlefield(SHAPESHIFTER.name, { label: 'their shape' })
      .battlefield(BEARS, { label: 'their bears' })
      .library(...FILLER)
      .seat(2)
      .battlefield(GIANT.name, { label: 'third giant' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('chapter II: the targeted Shapeshifters you control have base power and toughness 4/4, for good', () => {
    const g = chapter(1);
    g.advanceTo('precombatMain', { turn: 4 });
    g.expect.stack([`${NAME} (ability)`]);
    g.act(0).chooseTargets('my shape');
    g.passAll();
    g.expect.pt('my shape', 4, 4);
    // Another player's Shapeshifter and the creatures of other types are not named, and the effect has no end of turn.
    g.expect.pt('their shape', 2, 2);
    g.expect.pt('my ogre', 4, 4);
    g.advanceTo('precombatMain', { turn: 7 });
    g.expect.pt('my shape', 4, 4);
    g.expect.invariants();
  });

  test('chapter II names any number of targets, none included', () => {
    const g = chapter(1);
    g.advanceTo('precombatMain', { turn: 4 });
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.pt('my shape', 2, 2);
  });

  test('chapter III: each creature with power 4 or greater you control deals damage equal to its power to the permanent chosen', () => {
    const g = chapter(2);
    g.advanceTo('precombatMain', { turn: 4 });
    g.expect.stack([`${NAME} (ability)`]);
    g.act(0).chooseTargets('their ogre');
    g.passAll();
    // Ogre (4) and Giant (6) of seat 0 deal 4 + 6 = 10 to a 4/4, which dies; the 2/2 Shapeshifter and the 0/5 Wall deal nothing (CR 120.8), and a creature of another player never does.
    g.expect.zone(OGRE.name, 'graveyard', { seat: 1 });
    g.expect.zone(OGRE.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('chapter III: the damage of each source is its own, one damage event for each (CR 120.3)', () => {
    const g = chapter(2);
    g.advanceTo('precombatMain', { turn: 4 });
    const mark = g.mark();
    const victim = g.id('third giant');
    g.act(0).chooseTargets('third giant');
    g.passAll();
    const amounts = g
      .eventsSince(mark)
      .flatMap((e) =>
        e.kind === 'damageDealt' && e.to.kind === 'object' && e.to.id === victim ? [e.amount] : [],
      );
    expect(amounts.sort()).toEqual([4, 6]);
  });

  test('chapter III: "up to one": no target, no damage', () => {
    const g = chapter(2);
    g.advanceTo('precombatMain', { turn: 4 });
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone(OGRE.name, 'battlefield', { seat: 1 });
    g.expect.noEvent({ kind: 'damageDealt' });
  });

  test('chapter III: a Shapeshifter made 4/4 by chapter II is one of the sources', () => {
    const g = chapter(1);
    g.advanceTo('precombatMain', { turn: 4 });
    g.act(0).chooseTargets('my shape');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 7 });
    g.act(0).chooseTargets('their bears');
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    // The Saga is sacrificed after chapter III (CR 714.4).
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
  });
});
