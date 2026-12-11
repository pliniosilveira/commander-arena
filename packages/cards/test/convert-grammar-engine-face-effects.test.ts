// Effects that turn permanents face up or face down, and put one back face down: Showstopping Surprise, Obscuring Aether, Ugin's Mastery and Ashcloud Phoenix (REAL cards of the golden
// corpus, issue 127), read through the grammar only and played through applyAction (CR 701.40g, 708.2a, 708.2b, 708.3, 708.8, 712.16, 508.1, 603.2c, 603.10a). Seats 1 and 2 are both
// opponents, so nothing here assumes a single opponent. The creature cards are the engine's own SYNTHETIC test cards or fixtures.
import { readFileSync } from 'node:fs';
import type { GameObject } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const corpus: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const read = (name: string) => {
  const card = corpus.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const SURPRISE = read('Showstopping Surprise');
const AETHER = read('Obscuring Aether');
const MASTERY = read("Ugin's Mastery");
const PHOENIX = read('Ashcloud Phoenix');

const BRUTE = 'SYNTHETIC Manifest Brute'; // {3}{G} 4/4 creature card
const BEARS = 'Grizzly Bears';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

const faceDownOf = (g: ScenarioGame, name: string): GameObject | undefined =>
  g.find({ name, zone: 'battlefield' }).find((o) => o.faceDown !== undefined);

describe.each([
  ['Showstopping Surprise', SURPRISE],
  ['Obscuring Aether', AETHER],
  ["Ugin's Mastery", MASTERY],
  ['Ashcloud Phoenix', PHOENIX],
])('%s as the game reads it', (_name, imported) => {
  test('it is supported, with no ability left unread', () => {
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });
});

describe('Showstopping Surprise (CR 701.40g, 708.8, 120.3)', () => {
  const build = (down: boolean) =>
    scenario({ seats: 3 })
      .define(SURPRISE.definition)
      .seat(0)
      .hand('Showstopping Surprise')
      .battlefield('Mountain', { count: 5 })
      .battlefield(BRUTE, down ? { faceDown: true, label: 'brute' } : { label: 'brute' })
      .battlefield(BEARS, { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS, { label: 'one' })
      .battlefield('Yargle, Glutton of Urborg', { label: 'wurm' })
      .library(...FILLER)
      .seat(2)
      .battlefield(BEARS, { label: 'two' })
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('a face-down creature is turned face up, then deals damage equal to its power to each other creature, of every opponent', () => {
    const g = build(true);
    g.act(0).cast('Showstopping Surprise', { targets: ['brute'], pay: true });
    g.passAll();
    const brute = g.object('brute');
    expect(brute.faceDown).toBeUndefined();
    g.expect.pt('brute', 4, 4);
    // 4 damage to each other creature: both players' Bears die, the Wurm (9/3) dies too, so does the Bears of the caster.
    for (const seat of [0, 1, 2] as const) {
      expect(
        g.find({ name: BEARS, zone: 'graveyard', seat }),
        `bears of seat ${seat}`,
      ).toHaveLength(1);
    }
    expect(g.find({ name: 'Yargle, Glutton of Urborg', zone: 'graveyard' })).toHaveLength(1);
    expect(g.find({ name: BRUTE, zone: 'battlefield' })).toHaveLength(1);
    g.expect.invariants();
  });

  test('a creature that is face up is left as it is and still deals damage', () => {
    const g = build(false);
    g.act(0).cast('Showstopping Surprise', { targets: ['brute'], pay: true });
    g.passAll();
    expect(g.object('brute').faceDown).toBeUndefined();
    for (const seat of [1, 2] as const) {
      expect(g.find({ name: BEARS, zone: 'graveyard', seat })).toHaveLength(1);
    }
    g.expect.invariants();
  });
});

describe('Obscuring Aether (CR 708.2a, 708.2b, 712.16)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(AETHER.definition)
      .seat(0)
      .battlefield('Obscuring Aether', { label: 'aether' })
      .battlefield('Forest', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('its controller turns it face down: the same object, now a 2/2 creature with no name, types or abilities', () => {
    const g = build();
    const before = g.object('aether');
    g.act(0).activate('Obscuring Aether', { pay: true });
    g.passAll();
    const after = g.object('aether');
    expect(after.id).toBe(before.id);
    expect(after.faceDown).toBeDefined();
    expect(after.zone).toBe('battlefield');
    g.expect.pt('aether', 2, 2);
    g.expect.derived('aether', { types: ['creature'], subtypes: [], keywords: [] });
    expect(g.eventsSince(0).some((e) => e.kind === 'turnedFaceDown' && e.object === after.id)).toBe(
      true,
    );
    g.expect.invariants();
  });

  test('it has no way back: no morph cost, so it cannot be turned face up, and it has no ability to turn down again', () => {
    const g = build();
    g.act(0).activate('Obscuring Aether', { pay: true });
    g.passAll();
    g.expect.illegal(0, { turnFaceUp: 'aether' });
    expect(g.legalActions(0).some((a) => a.kind === 'activate')).toBe(false);
  });

  test('the hidden card is not named to the other seats', () => {
    const g = build();
    g.act(0).activate('Obscuring Aether', { pay: true });
    g.passAll();
    for (const seat of [1, 2] as const) {
      const seen = JSON.stringify(g.view(seat).battlefield);
      expect(seen).not.toContain('Obscuring Aether');
    }
  });
});

describe("Ugin's Mastery: total power of the attackers (CR 508.1, 603.2c, 208.1)", () => {
  const build = (second: string) =>
    scenario({ seats: 3 })
      .define(MASTERY.definition)
      .seat(0)
      .battlefield("Ugin's Mastery")
      .battlefield(BRUTE, { label: 'down', faceDown: true })
      .battlefield('Yargle, Glutton of Urborg', { label: 'wurm' })
      .battlefield(second, { label: 'second' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('attackers with total power 6 or more: the controller may turn a face-down creature they control face up', () => {
    const g = build('Grizzly Bears'); // Yargle 9 + Bears 2
    g.advanceTo('declareAttackers');
    g.act(0).attack(['wurm', 'second'], { player: 1 });
    g.passAll();
    g.act(0).choosePermanents('down');
    expect(g.object('down').faceDown).toBeUndefined();
    g.expect.invariants();
  });

  test('"you may": none is a legal choice', () => {
    const g = build('Grizzly Bears');
    g.advanceTo('declareAttackers');
    g.act(0).attack(['wurm', 'second'], { player: 1 });
    g.passAll();
    g.act(0).choosePermanents();
    expect(g.object('down').faceDown).toBeDefined();
  });

  test('total power below 6: nothing triggers', () => {
    const g = build('Grizzly Bears');
    g.advanceTo('declareAttackers');
    g.act(0).attack('second', { player: 1 });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('choosePermanent');
    expect(g.object('down').faceDown).toBeDefined();
  });
});

describe('Ashcloud Phoenix: dies, returns face down (CR 603.10a, 708.2a, 708.3, 702.37e)', () => {
  const build = () =>
    scenario({ seats: 3 })
      .define(PHOENIX.definition)
      .seat(0)
      .battlefield('Ashcloud Phoenix', { label: 'phoenix' })
      .hand('Lightning Bolt')
      .battlefield('Mountain', { count: 7 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('it returns to the battlefield under its owner’s control as a face-down 2/2 creature', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt', { targets: ['phoenix'], pay: true });
    g.passAll();
    const back = faceDownOf(g, 'Ashcloud Phoenix');
    expect(back).toBeDefined();
    expect(back?.zone).toBe('battlefield');
    expect(back?.controller).toBe(0);
    expect(g.find({ name: 'Ashcloud Phoenix', zone: 'graveyard' })).toHaveLength(0);
    g.expect.derived(back?.id ?? 'missing', { types: ['creature'], subtypes: [], keywords: [] });
    g.expect.invariants();
  });

  test('face down it can be turned face up for its morph cost, and its turned-face-up ability hits every player', () => {
    const g = build();
    g.act(0).cast('Lightning Bolt', { targets: ['phoenix'], pay: true });
    g.passAll();
    const back = faceDownOf(g, 'Ashcloud Phoenix');
    if (back === undefined) throw new Error('the Phoenix did not return face down');
    g.act(0).turnFaceUp(back.id, { pay: true });
    expect(g.object(back.id).faceDown).toBeUndefined();
    g.passAll();
    for (const seat of [0, 1, 2] as const) g.expect.life(seat, 38); // 2 damage to each player of the table
  });
});

describe('turning a permanent face down: what is left alone (CR 708.2b, 712.16)', () => {
  const HUSH = parsed('SYNTHETIC Hush', 'Sorcery', 'Turn target creature face down.', {
    manaCost: '{0}',
  });
  const DOUBLE = 'SYNTHETIC Dayfang Cub // Nightfang Wolf';

  const build = () =>
    scenario({ seats: 3 })
      .define(HUSH)
      .seat(0)
      .hand('SYNTHETIC Hush')
      .battlefield('Island', { count: 4 })
      .battlefield(BRUTE, { label: 'down', faceDown: true })
      .battlefield(DOUBLE, { label: 'double' })
      .battlefield(BEARS, { label: 'bears' })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('a face-up creature becomes a face-down 2/2 that it can never be turned up from, a target of any seat', () => {
    const g = build();
    g.act(0).cast('SYNTHETIC Hush', { targets: ['bears'], pay: true });
    g.passAll();
    expect(g.object('bears').faceDown).toBeDefined();
    g.expect.pt('bears', 2, 2);
    g.expect.illegal(0, { turnFaceUp: 'bears' });
    g.expect.invariants();
  });

  test('a face-down permanent stays as it is: nothing happens and no event is emitted', () => {
    const g = build();
    const label = g.object('down').faceDown;
    g.act(0).cast('SYNTHETIC Hush', { targets: ['down'], pay: true });
    g.passAll();
    expect(g.object('down').faceDown).toEqual(label);
    expect(g.eventsSince(0).some((e) => e.kind === 'turnedFaceDown')).toBe(false);
  });

  test('a double-faced permanent cannot be turned face down: nothing happens', () => {
    const g = build();
    g.act(0).cast('SYNTHETIC Hush', { targets: ['double'], pay: true });
    g.passAll();
    expect(g.object('double').faceDown).toBeUndefined();
    expect(g.eventsSince(0).some((e) => e.kind === 'turnedFaceDown')).toBe(false);
  });
});
