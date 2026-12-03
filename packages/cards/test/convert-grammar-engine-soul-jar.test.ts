// Serpent's Soul-Jar (Elven Empire deck): the REAL Oracle text goes through the grammar with no override and is played through applyAction.
// "Whenever an Elf you control dies, exile it. / {T}, Pay 2 life: Until end of turn, you may cast a creature spell from among cards exiled with this artifact."
// Pins: CR 607.2a (linked abilities: only the cards this Soul-Jar exiled), CR 603.10a (dies trigger), CR 611.2a (until end of turn), CR 601.2 (ordinary timing and cost),
// CR 119.4 (paying life), CR 101.4 (three seats: opponents' Elves are not exiled with it).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const JAR = real("Serpent's Soul-Jar");
const ELVES = 'Llanowar Elves'; // {G} 1/1 Elf Druid
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');
const exiledOf = (name: string, seat: 0 | 1 | 2) => ({ name, zone: 'exile' as const, seat });

const start = () =>
  scenario({ seats: 3 })
    .define(JAR)
    .seat(0)
    .library(...LIBRARY)
    .hand('Lightning Bolt')
    .battlefield(JAR.name, ELVES, 'Mountain', 'Forest', 'Forest')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(ELVES)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe("Serpent's Soul-Jar", () => {
  test('the real card is valid; its exile is linked and its permission is for creature spells', () => {
    expect(validateCard(JAR)).toEqual([]);
    const [dies, cast] = JAR.faces[0]?.abilities ?? [];
    expect(dies).toMatchObject({
      kind: 'triggered',
      effect: { kind: 'exile', objects: { kind: 'triggerSubject' }, linked: true },
    });
    expect(cast).toMatchObject({
      kind: 'activated',
      effect: {
        kind: 'mayPlay',
        objects: { kind: 'linkedExile' },
        lasts: 'endOfTurn',
        castOnly: true,
        creatureSpellsOnly: true,
      },
    });
  });

  test('an Elf of mine dying is exiled, and the permission casts it this turn for its cost', () => {
    const g = start();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: ELVES, seat: 0 }], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'exile', { seat: 0 });
    g.expect.illegal(0, { cast: exiledOf(ELVES, 0) });
    g.act(0).activate(JAR.name);
    g.passAll();
    g.expect.life(0, 38);
    g.expect.legal(0, { cast: exiledOf(ELVES, 0) });
    g.act(0).cast(exiledOf(ELVES, 0), { pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('an Elf another player controls is not exiled with it', () => {
    const g = start();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: ELVES, seat: 1 }], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
  });

  test('the permission ends with the turn (CR 611.2a)', () => {
    const g = start();
    g.act(0).cast('Lightning Bolt', { targets: [{ name: ELVES, seat: 0 }], pay: true });
    g.passAll();
    g.act(0).activate(JAR.name);
    g.passAll();
    g.expect.legal(0, { cast: exiledOf(ELVES, 0) });
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.expect.illegal(0, { cast: exiledOf(ELVES, 0) });
  });
});
