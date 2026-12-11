// "Exile it and the top two cards of your library in a face-down pile. If you do, shuffle that pile and put it back on top of your library." (`exilePileShuffleBack`, Triumph of Saint
// Katherine uses six): CR 406.3 (face down), 701.24 (shuffle), 401.4, 603.10a (the card the creature became), the ruling of 2024-01-12 (all or nothing). Cards are SYNTHETIC
// (src/cards/fixtures/synthetic-lose-replacement.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const KNIGHT = 'SYNTHETIC Pile Knight';
const BOLT = 'Lightning Bolt';

const world = (library: string[], seats: 2 | 3 = 2) =>
  scenario({ seats })
    .seat(0)
    .library(...library)
    .battlefield(KNIGHT)
    .seat(1)
    .library('Plains', 'Plains', 'Plains')
    .hand(BOLT)
    .battlefield('Mountain')
    .at('precombatMain', { active: 1 });

const kill = (g: ReturnType<ReturnType<typeof world>['build']>) => {
  g.act(1).cast(BOLT, { targets: [KNIGHT], pay: true });
  g.passAll();
};

describe('the card is valid', () => {
  test('it validates', () => {
    expect(validateCard(syntheticCard(KNIGHT))).toEqual([]);
  });

  test('only "this card" with a positive count', () => {
    const card = syntheticCard(KNIGHT);
    const bad = (effect: unknown) => ({
      ...card,
      faces: card.faces.map((face) => ({
        ...face,
        abilities: face.abilities.map((a) => (a.kind === 'triggered' ? { ...a, effect } : a)),
      })),
    });
    const messages = (effect: unknown) =>
      validateCard(bad(effect) as never)
        .map((i) => i.message)
        .join('|');
    expect(messages({ kind: 'exilePileShuffleBack', objects: { kind: 'this' }, count: 2 })).toMatch(
      /thisCard/,
    );
    expect(
      messages({ kind: 'exilePileShuffleBack', objects: { kind: 'thisCard' }, count: 0 }),
    ).toMatch(/positive/);
  });
});

describe('when the creature dies', () => {
  test('it and the top two cards go back on top of the library, face up, and the cards under them stay in order', () => {
    const g = world(['Forest', 'Island', 'Swamp', 'Mountain', 'Plains']).build();
    const before = g.state.seats[0]?.library ?? [];
    kill(g);
    const library = g.state.seats[0]?.library ?? [];
    g.expect.zone(KNIGHT, 'library', { seat: 0 });
    g.expect.noObject(KNIGHT, { zone: 'graveyard' });
    expect(library.length).toBe(6);
    expect(g.state.exile).toEqual([]);
    for (const id of library) expect(g.state.objects[id]?.exiledFaceDown).toBeUndefined();
    // The three cards under the pile were not touched: the same objects, in the same order.
    expect(library.slice(3)).toEqual(before.slice(2));
    // The pile: the knight, Forest and Island, each as a new object (CR 400.7), in some order.
    const pile = library.slice(0, 3);
    for (const id of pile) expect(before).not.toContain(id);
    expect(g.find({ name: KNIGHT, zone: 'library', seat: 0 }).length).toBe(1);
    expect(g.find({ name: 'Forest', zone: 'library', seat: 0 }).length).toBe(1);
  });

  test('with fewer cards in the library than the pile needs, nothing is exiled', () => {
    const g = world(['Forest']).build();
    kill(g);
    g.expect.zone(KNIGHT, 'graveyard', { seat: 0 });
    g.expect.librarySize(0, 1);
  });

  test('with three players the other libraries are untouched', () => {
    const g = world(['Forest', 'Island', 'Swamp'], 3).seat(2).library('Plains').build();
    kill(g);
    g.expect.librarySize(0, 4);
    g.expect.librarySize(1, 3);
    g.expect.librarySize(2, 1);
  });
});
