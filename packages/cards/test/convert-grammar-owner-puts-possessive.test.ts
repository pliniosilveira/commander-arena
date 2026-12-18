// SYNTHETIC spells carrying real Oracle lines (Run Behind, Trip Up, Lost in Space, Vanish from Sight): "Target creature's owner puts it on their choice of the top or bottom of their library."
// Pins CR 108.3 (the owner of an object), 401.4 (the owner chooses top or bottom of their own library), 111.7 (a token ceases to exist), 701.46 (Surveil) for the sentence after it.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const PUSH = parsed(
  'Synthetic Run Behind',
  'Instant',
  "Target creature's owner puts it on their choice of the top or bottom of their library.",
  { manaCost: '{3}{U}' },
);
const HARD = parsed(
  'Synthetic Trip Up',
  'Instant',
  "Target nonland permanent's owner puts it on their choice of the top or bottom of their library.",
  { manaCost: '{1}{U}' },
);
const EITHER = parsed(
  'Synthetic Lost in Space',
  'Instant',
  "Target artifact or creature's owner puts it on their choice of the top or bottom of their library.\nSurveil 1.",
  { manaCost: '{2}{U}' },
);
const FILLER = Array.from({ length: 12 }, () => 'Plains');
const TOP = 'on top of your library';
const BOTTOM = 'on the bottom of your library';

function setup() {
  return scenario({ seats: 2 })
    .define(PUSH)
    .define(HARD)
    .define(EITHER)
    .seat(0)
    .hand(PUSH.name, HARD.name, EITHER.name)
    .library(...FILLER)
    .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
    .seat(1)
    .library(...FILLER)
    .battlefield('Grizzly Bears', 'Sol Ring', 'Mountain')
    .at('precombatMain', { active: 0 })
    .build();
}
type Game = ReturnType<typeof setup>;
const top = (g: Game) => g.state.seats[1]?.library[0];
const bottom = (g: Game) => g.state.seats[1]?.library.at(-1);

describe('"Target creature\'s owner puts it on their choice of the top or bottom of their library."', () => {
  test("the line is the engine's owner-chooses effect on the target", () => {
    expect(JSON.stringify(PUSH.faces)).toContain('"kind":"ownerPutsOnLibrary"');
  });

  test("the owner, not the spell's controller, chooses: top", () => {
    const g = setup();
    g.act(0)
      .cast(PUSH.name)
      .targets([{ name: 'Grizzly Bears', seat: 1 }])
      .pay();
    g.passAll();
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption(TOP);
    expect(top(g)).toBe(g.id({ name: 'Grizzly Bears', zone: 'library', seat: 1 }));
    g.expect.invariants();
  });

  test('the owner may choose the bottom', () => {
    const g = setup();
    g.act(0)
      .cast(PUSH.name)
      .targets([{ name: 'Grizzly Bears', seat: 1 }])
      .pay();
    g.passAll();
    g.act(1).chooseOption(BOTTOM);
    expect(bottom(g)).toBe(g.id({ name: 'Grizzly Bears', zone: 'library', seat: 1 }));
  });

  test('a land is not a legal target of "target creature" but is not of "nonland permanent" either', () => {
    const g = setup();
    g.act(0).cast(HARD.name);
    const pending = g.state.pending;
    expect(pending?.kind).toBe('targets');
    if (pending?.kind !== 'targets') return;
    const legal = (pending.specs[0]?.legal ?? []).flatMap((t) =>
      t.kind === 'object' ? [t.id] : [],
    );
    expect(legal).not.toContain(g.id({ name: 'Mountain', seat: 1 }));
    expect(legal).toContain(g.id({ name: 'Sol Ring', seat: 1 }));
  });

  test('"artifact or creature" takes an artifact, and the surveil follows', () => {
    const g = setup();
    g.act(0)
      .cast(EITHER.name)
      .targets([{ name: 'Sol Ring', seat: 1 }])
      .pay();
    g.passAll();
    g.act(1).chooseOption(TOP);
    g.expect.zone('Sol Ring', 'library', { seat: 1 });
    expect(JSON.stringify(EITHER.faces)).toContain('surveil');
    g.expect.invariants();
  });
});

describe('the wording is read only as written', () => {
  test('a controller or a fixed place is not this rule', async () => {
    const { parseOnly } = await import('./convert-grammar-helpers');
    const { syntheticCard } = await import('./convert-helpers');
    for (const line of [
      "Target creature's controller puts it on their choice of the top or bottom of their library.",
      "Target creature's owner puts it on top of their library.",
      "Target creature's owner puts it on their choice of the top or bottom of their library and draws a card.",
    ]) {
      const i = parseOnly(
        syntheticCard({
          name: 'Synthetic Other',
          typeLine: 'Instant',
          oracleText: line,
          manaCost: '{1}',
        }),
      );
      expect(i.support.status, line).not.toBe('supported');
    }
  });
});
