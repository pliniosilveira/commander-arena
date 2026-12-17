// Faceless Menace deck (issue 202), Vesuvan Shapeshifter read from its real Oracle text and run by the engine at three seats.
// "As this creature enters or is turned face up, you may choose another creature on the battlefield. If you do, until this creature is turned face down, it becomes a copy of that creature,
// except it has "At the beginning of your upkeep, you may turn this creature face down." Morph {1}{U}"
// Pins: CR 614.12 and 707.9 (enters as a copy, the enters ability of the copy triggers), CR 708.11 (the same choice as it is turned face up), CR 702.37e and 708.8 (turning it up is
// not entering: the enters ability of the copy does not trigger), CR 611.2a (the copy lasts until it is turned face down), CR 707.9a (the upkeep ability is part of what it copies).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SHAPER = real('Vesuvan Shapeshifter');
const WALL = real('Wall of Omens');
const ANGEL = 'Serra Angel';
const BEARS = 'Grizzly Bears';
const NAME = SHAPER.name;
const FILLER = Array.from({ length: 12 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;

function game(mine: (b: Builder) => Builder, seats = 3): ScenarioGame {
  let b = scenario({ seats })
    .define(SHAPER)
    .define(WALL)
    .seat(0)
    .library(...FILLER);
  b = mine(b);
  for (let s = 1; s < seats; s++) b = b.seat(s).library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

const islands = (b: Builder, n: number) => b.battlefield('Island', { count: n });

function asked(g: ScenarioGame) {
  const d = g.state.pending;
  if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
  return d;
}

const handCount = (g: ScenarioGame) => g.find({ name: 'Island', zone: 'hand', seat: 0 }).length;

describe('Vesuvan Shapeshifter', () => {
  test('the card is valid and lowers to the copy replacement, the upkeep ability it gives, and a morph cost of {1}{U}', () => {
    expect(validateCard(SHAPER)).toEqual([]);
    const face = SHAPER.faces[0];
    expect(face?.power).toBe(0);
    expect(face?.toughness).toBe(0);
    expect(face?.abilities.find((a) => a.kind === 'replacement')).toEqual({
      kind: 'replacement',
      replacement: {
        kind: 'entersAsCopy',
        what: { types: ['creature'], other: true },
        optional: true,
        duration: 'permanent',
        orTurnedFaceUp: true,
        untilTurnedFaceDown: true,
        addTriggered: [
          {
            kind: 'triggered',
            trigger: { kind: 'upkeep', whose: 'you' },
            effect: { kind: 'turnFaceDown', objects: { kind: 'this' } },
            optional: true,
          },
        ],
      },
    });
    expect(face?.alternativeCosts).toEqual([
      { kind: 'morph', cost: [{ kind: 'mana', symbols: ['1', 'U'] }] },
    ]);
  });

  test('cast face up it asks what to copy among the creatures of every player but itself, and the enters ability of the copy triggers', () => {
    const g = game((b) => islands(b.seat(0), 5).hand(NAME).battlefield(WALL.name), 3);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    const d = asked(g);
    expect(d).toMatchObject({ purpose: 'entersCopy', min: 0, max: 1, seat: 0 });
    expect(d.legal).toEqual([g.id(WALL.name)]);
    g.act(0).choosePermanents(WALL.name);
    g.expect.pt(NAME, 0, 4);
    g.expect.derived(NAME, { subtypes: ['Wall'] });
    g.passAll();
    expect(handCount(g)).toBe(1); // "when this creature enters, draw a card" of the Wall it copies
    g.expect.invariants();
  });

  test('a creature of an opponent may be copied (3 seats), and declining leaves a 0/0 that dies', () => {
    const g = game((b) => islands(b.seat(0), 5).hand(NAME).seat(2).battlefield(ANGEL).seat(0));
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    expect(asked(g).legal).toEqual([g.id(ANGEL)]);
    g.act(0).choosePermanents({ name: ANGEL, seat: 2 });
    g.expect.pt(NAME, 4, 4);
    g.expect.derived(NAME, { keywords: ['flying', 'vigilance'] });
    const declined = game((b) => islands(b.seat(0), 5).hand(NAME).battlefield(ANGEL));
    declined.act(0).cast(NAME, { pay: true });
    declined.passAll();
    declined.act(0).choosePermanents();
    declined.expect.zone(NAME, 'graveyard');
  });

  test('turned face up by its morph cost it asks the same question; the copy is made as it turns, so its enters ability does not trigger', () => {
    const g = game((b) => islands(b.seat(0), 6).hand(NAME).battlefield(WALL.name));
    g.act(0).cast(NAME, { alternative: 'morph', pay: true });
    g.passAll();
    g.expect.pt(NAME, 2, 2);
    g.expect.pending('priority', 0);
    g.act(0).turnFaceUp(NAME, { pay: true });
    expect(asked(g)).toMatchObject({
      purpose: 'turnUpCopy',
      turnUp: true,
      min: 0,
      max: 1,
      seat: 0,
    });
    g.act(0).choosePermanents(WALL.name);
    g.expect.pt(NAME, 0, 4);
    g.expect.derived(NAME, { subtypes: ['Wall'] });
    g.passAll();
    expect(handCount(g)).toBe(0); // turning a permanent up is not entering the battlefield (CR 702.37e)
    g.expect.invariants();
  });

  test('its upkeep ability turns it face down, ending the copy; its morph cost turns it up again as another copy', () => {
    const g = game((b) => islands(b.seat(0), 5).hand(NAME).battlefield(ANGEL, BEARS));
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(ANGEL);
    g.advanceTo('upkeep', { turn: 6 });
    g.expect.stack([`${NAME} (ability)`]);
    g.passAll();
    g.act(0).accept();
    expect(g.object(NAME).faceDown?.by).toBe('morph');
    g.expect.pt(NAME, 2, 2);
    g.expect.derived(NAME, { subtypes: [], keywords: [] });
    g.advanceTo('precombatMain');
    g.act(0).turnFaceUp(NAME, { pay: true });
    expect(asked(g).purpose).toBe('turnUpCopy');
    g.act(0).choosePermanents(BEARS);
    g.expect.pt(NAME, 2, 2);
    g.expect.derived(NAME, { subtypes: ['Bear'] });
    g.expect.invariants();
  });

  test('declining the upkeep question keeps the copy', () => {
    const g = game((b) => islands(b.seat(0), 5).hand(NAME).battlefield(ANGEL));
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.act(0).choosePermanents(ANGEL);
    g.advanceTo('upkeep', { turn: 6 });
    g.passAll();
    g.act(0).decline();
    g.expect.pt(NAME, 4, 4);
    g.expect.derived(NAME, { keywords: ['flying', 'vigilance'] });
  });
});
