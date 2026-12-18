// "Put target permanent you own on the bottom of your library. Reveal cards from the top of your library until you reveal a card that shares a card type with that permanent.
// Put that card onto the battlefield and the rest on the bottom of your library in a random order." (the Reality Scramble shape): the `revealUntil` filter
// `sharesCardTypeWith: 'target'`, and the Aura entry of the card found.
// Pins: CR 205.2a (a card type is a word of the type line: a card with several types shares with any of them), CR 608.2h and 113.7a (the target is read as it last existed on the
// battlefield: an animated land counts as a creature, a token has its types though it has no card), CR 701.20 (reveal until: all the library when nothing matches), CR 401.4 (the rest
// go to the bottom), CR 110.2a (the card found enters under the control of the player doing it), CR 303.4f and 303.4g (an Aura put onto the battlefield chooses what it enchants, and
// stays where it is when it has nothing to enchant). The cards are SYNTHETIC (src/cards/fixtures/synthetic-library-scramble.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const SCRAMBLE = 'SYNTHETIC Library Scramble';
const LIVING_LAND = 'SYNTHETIC Living Land';
const TREASURE_MAKER = 'SYNTHETIC Treasure Maker';
const GOLEM = 'SYNTHETIC Braids Golem'; // an artifact creature
const MIGHT_AURA = 'SYNTHETIC Might Aura'; // enchant creature
const WINGS_AURA = 'SYNTHETIC Wings Aura'; // enchant creature
const LOYAL_AURA = 'SYNTHETIC Loyal Aura'; // enchant creature you control
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const SOL_RING = 'Sol Ring';

const FORESTS = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest'] as const;

const libraryNames = (g: ScenarioGame, seat: 0 | 1 = 0): string[] =>
  (g.state.seats[seat]?.library ?? []).map((id) => {
    const obj = g.state.objects[id];
    const card = obj?.card == null ? undefined : g.state.cards[obj.card];
    return card === undefined ? '?' : (g.state.definitions[card.definition]?.name ?? '?');
  });

/** Seat 0 has `permanents` on the battlefield, the Scramble in hand, five Forests and `library` (top first); seat 1 has a library. */
const game = (permanents: readonly string[], library: readonly string[]): ScenarioGame =>
  scenario()
    .seat(0)
    .hand(SCRAMBLE)
    .battlefield(...FORESTS, ...permanents)
    .library(...library)
    .seat(1)
    .library('Island', 'Island')
    .at('precombatMain')
    .build();

const scramble = (g: ScenarioGame, target: string): void => {
  g.act(0).cast(SCRAMBLE, { targets: [target], pay: true });
  g.passAll();
};

describe('the cards are valid', () => {
  test.each([SCRAMBLE, LIVING_LAND, TREASURE_MAKER])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });

  test("'target' in a revealUntil is refused when the spell has no object target", () => {
    const card = syntheticCard(SCRAMBLE);
    const face = card.faces[0];
    if (face === undefined || face.spell === undefined) throw new Error('no spell');
    const bad = {
      ...card,
      faces: [{ ...face, spell: { ...face.spell, targets: [] } }],
    };
    const issues = validateCard(bad).map((i) => i.message);
    expect(issues.join('\n')).toContain("sharesCardTypeWith 'target' in a revealUntil");
  });
});

describe('the card found shares a card type with the permanent put away', () => {
  test('a creature: the cards before the first creature card go to the bottom, the creature enters under your control (CR 110.2a)', () => {
    const g = game([BEARS], ['Island', 'Plains', SPIDER, 'Swamp']);
    scramble(g, BEARS);
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.zone('Island', 'library', { seat: 0 });
    g.expect.zone('Plains', 'library', { seat: 0 });
    // Bears went to the bottom first; Island and Plains went below it, so the library is Swamp, then Bears, then those two in a random order.
    const library = libraryNames(g);
    expect(library).toHaveLength(4);
    expect(library[0]).toBe('Swamp');
    expect(library[1]).toBe(BEARS);
    expect(new Set(library.slice(2))).toEqual(new Set(['Island', 'Plains']));
    g.expect.invariants();
  });

  test('the permanent put away is itself in the library, so a library with no other match finds it (CR 701.20)', () => {
    const g = game([BEARS], ['Island', 'Plains']);
    scramble(g, BEARS);
    // Island and Plains are revealed, then the Bears card on the bottom.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(libraryNames(g).slice().sort()).toEqual(['Island', 'Plains']);
  });

  test('an artifact creature shares a card type with an artifact and with a creature (CR 205.2a)', () => {
    const withArtifact = game([GOLEM], ['Island', SOL_RING, BEARS]);
    scramble(withArtifact, GOLEM);
    withArtifact.expect.zone(SOL_RING, 'battlefield', { seat: 0 });
    withArtifact.expect.zone(BEARS, 'library', { seat: 0 });

    const withCreature = game([GOLEM], ['Island', BEARS, SOL_RING]);
    scramble(withCreature, GOLEM);
    withCreature.expect.zone(BEARS, 'battlefield', { seat: 0 });
    withCreature.expect.zone(SOL_RING, 'library', { seat: 0 });
  });

  test('a land that is a creature on the battlefield is read as it last existed there: a creature card ends the reveal (CR 608.2h)', () => {
    const g = game([LIVING_LAND], [BEARS, 'Island']);
    g.expect.zone(LIVING_LAND, 'battlefield', { seat: 0 });
    scramble(g, LIVING_LAND);
    // Its card in the library is a land and nothing else; read now, the Bears would be passed over for the Island.
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone('Island', 'library', { seat: 0 });
    g.expect.zone(LIVING_LAND, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('a token is an artifact as it was on the battlefield though it has no card: the first artifact card is found, and with none the whole library is revealed (CR 111.7)', () => {
    const run = (library: readonly string[]) => {
      const g = scenario()
        .seat(0)
        .hand(TREASURE_MAKER, SCRAMBLE)
        .battlefield(...FORESTS, 'Forest')
        .library(...library)
        .seat(1)
        .library('Island', 'Island')
        .at('precombatMain')
        .build();
      g.act(0).cast(TREASURE_MAKER, { pay: true });
      g.passAll();
      const treasure = g.find({ name: 'Treasure', zone: 'battlefield' });
      expect(treasure).toHaveLength(1);
      g.act(0).cast(SCRAMBLE, { targets: ['Treasure'], pay: true });
      g.passAll();
      return g;
    };
    const found = run(['Island', SOL_RING, 'Plains']);
    found.expect.zone(SOL_RING, 'battlefield', { seat: 0 });
    expect(libraryNames(found).slice().sort()).toEqual(['Island', 'Plains']);

    const none = run(['Island', 'Plains']);
    expect(none.find({ name: 'Treasure', zone: 'battlefield' })).toHaveLength(0);
    // Nothing shares a type with the token's lost card: both cards revealed, nothing entered, they go back to the bottom (ruling: a random order).
    expect(libraryNames(none).slice().sort()).toEqual(['Island', 'Plains']);
    expect(none.eventsSince(0).some((e) => e.kind === 'cardsRevealed')).toBe(true);
    none.expect.invariants();
  });
});

describe('an Aura found enters attached to something it can enchant (CR 303.4f, 303.4g)', () => {
  // The permanent put away is an enchantment (an Aura on a creature), so an Aura card is a card that shares its type.
  test('with more than one creature to enchant, the Aura card found asks what it enchants and enters attached to it', () => {
    const g = scenario()
      .seat(0)
      .hand(SCRAMBLE)
      .battlefield(...FORESTS, BEARS)
      .battlefield(MIGHT_AURA, { attachedTo: BEARS })
      .battlefield(SPIDER)
      .library('Island', MIGHT_AURA, 'Plains')
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain')
      .build();
    // The Aura on the battlefield is put away; its twin in the library is found.
    g.act(0).cast(SCRAMBLE, { targets: [{ name: MIGHT_AURA, zone: 'battlefield' }], pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d.purpose).toBe('auraHost');
    g.act(0).choosePermanents(SPIDER);
    g.expect.attached({ name: MIGHT_AURA, zone: 'battlefield' }, SPIDER);
    g.expect.pt(SPIDER, 4, 6);
    g.expect.invariants();
  });

  test('with nothing it could enchant the Aura card found stays in the library (CR 303.4g) and the other cards revealed go to the bottom', () => {
    // Seat 0's Wings Aura enchants seat 1's creature; seat 0 controls no creature, and Loyal Aura enchants only a creature its controller controls.
    const g = scenario()
      .seat(0)
      .hand(SCRAMBLE)
      .battlefield(...FORESTS)
      .battlefield(WINGS_AURA, { attachedTo: BEARS })
      .library('Island', LOYAL_AURA, 'Plains')
      .seat(1)
      .battlefield(BEARS)
      .library('Island', 'Island')
      .at('precombatMain')
      .build();
    g.act(0).cast(SCRAMBLE, { targets: [WINGS_AURA], pay: true });
    g.passAll();
    g.expect.zone(LOYAL_AURA, 'library', { seat: 0 });
    expect(g.find({ name: LOYAL_AURA, zone: 'battlefield' })).toHaveLength(0);
    const library = libraryNames(g);
    expect(library[0]).toBe(LOYAL_AURA);
    expect(library.slice().sort()).toEqual(['Island', LOYAL_AURA, 'Plains', WINGS_AURA].sort());
    g.expect.invariants();
  });
});
