// Undead Unleashed deck (issue 181), groups G11 and G12: the REAL Oracle text of the golden corpus goes through the grammar with no override and is played through applyAction.
// Ravenous Rotbelly ("you may sacrifice up to three Zombies. When you sacrifice one or more Zombies this way, each opponent sacrifices that many creatures of their choice") and
// Empty the Laboratory ("Sacrifice X Zombies, then reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies
// sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order").
// Pins: CR 701.21a (Sacrifice: the player chooses which of their own permanents, up to a number means none, some or all), CR 603.12 (reflexive triggered ability), CR 608.2c ("that many"
// and "this way" count what the instruction before it did), CR 101.4 (opponents choose in turn order), CR 701.20 (Reveal), CR 401.4 (library).
// Every table has three seats: the effects name each opponent, not "the other player".
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ROTBELLY = 'Ravenous Rotbelly';
const LAB = 'Empty the Laboratory';
const ZOMBIE = 'SYNTHETIC Plain Zombie';
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('the cards are valid', () => {
  test.each([ROTBELLY, LAB])('%s', (name) => {
    expect(validateCard(real(name))).toEqual([]);
  });
});

describe('near misses stay unread', () => {
  const read = (typeLine: string, text: string) =>
    parseOnly(syntheticCard({ name: 'SYNTHETIC Near Miss', typeLine, oracleText: text }));

  test('a sacrifice of up to one thing, or of up to X things, is not read', () => {
    expect(
      read('Creature — Zombie', 'When this creature enters, you may sacrifice up to one Zombie.')
        .support.status,
    ).not.toBe('supported');
    expect(
      read('Creature — Zombie', 'When this creature enters, you may sacrifice up to X Zombies.')
        .support.status,
    ).not.toBe('supported');
  });

  test('the reveal counts only the sacrifice of the same creature type', () => {
    expect(
      read(
        'Sorcery',
        'Sacrifice X Zombies, then reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Elves sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order.',
      ).support.status,
    ).not.toBe('supported');
  });

  test('the reveal after something else than a sacrifice is not read', () => {
    expect(
      read(
        'Sorcery',
        'Draw a card, then reveal cards from the top of your library until you reveal a number of Zombie creature cards equal to the number of Zombies sacrificed this way. Put those cards onto the battlefield and the rest on the bottom of your library in a random order.',
      ).support.status,
    ).not.toBe('supported');
  });
});

describe('Ravenous Rotbelly', () => {
  const rotbelly = real(ROTBELLY);
  type Builder = ReturnType<typeof scenario>;

  /** Seat 0 casts the Rotbelly with `zombies` other Zombies in play; seats 1 and 2 hold what the callbacks give. */
  function table(
    zombies: number,
    seat1: (b: Builder) => Builder,
    seat2: (b: Builder) => Builder,
  ): ScenarioGame {
    let b: Builder = scenario({ seats: 3 })
      .define(rotbelly)
      .seat(0)
      .library(...FILLER)
      .hand(ROTBELLY)
      .battlefield('Swamp', { count: 5 });
    for (let i = 0; i < zombies; i++) b = b.battlefield(ZOMBIE, { label: `z${i}` });
    const first = b
      .seat(1)
      .library(...FILLER)
      .life(20);
    return seat2(
      seat1(first)
        .seat(2)
        .library(...FILLER)
        .life(20),
    )
      .at('precombatMain', { active: 0 })
      .build();
  }

  const none = (b: Builder) => b;

  test('two Zombies sacrificed: each opponent sacrifices two creatures of their own choice', () => {
    const g = table(
      3,
      (b) =>
        b
          .battlefield(BEARS, { label: 'bears1' })
          .battlefield(SPIDER, { label: 'spider1' })
          .battlefield(ELVES, { label: 'elves1' }),
      (b) =>
        b
          .battlefield(BEARS, { label: 'bears2' })
          .battlefield(SPIDER, { label: 'spider2' })
          .battlefield(ELVES, { label: 'elves2' }),
    );
    g.act(0).cast(ROTBELLY, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.pending('choosePermanent', 0);
    g.act(0).choosePermanents('z0', 'z1');
    g.passAll();
    g.expect.pending('choosePermanent', 1);
    g.act(1).choosePermanents('bears1', 'elves1');
    g.expect.pending('choosePermanent', 2);
    g.act(2).choosePermanents('spider2', 'elves2');
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 2 });
    g.expect.zone(ELVES, 'graveyard', { seat: 2 });
    g.expect.zone(BEARS, 'battlefield', { seat: 2 });
    g.expect.zone(ZOMBIE, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the Rotbelly may sacrifice itself: it is a Zombie', () => {
    const g = table(0, (b) => b.battlefield(BEARS, { label: 'bears1' }), none);
    g.act(0).cast(ROTBELLY, { pay: true });
    g.passAll();
    g.act(0).accept();
    // It is the only Zombie, so it is the only thing there is to sacrifice; the choice of up to three still asks.
    g.act(0).choosePermanents(ROTBELLY);
    g.expect.zone(ROTBELLY, 'graveyard', { seat: 0 });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('choosing no Zombie makes no reflexive ability and declining sacrifices nothing', () => {
    const none1 = table(2, (b) => b.battlefield(BEARS, { label: 'bears1' }), none);
    none1.act(0).cast(ROTBELLY, { pay: true });
    none1.passAll();
    none1.act(0).accept();
    none1.act(0).choosePermanents();
    expect(none1.state.stack).toHaveLength(0);
    none1.expect.zone(BEARS, 'battlefield', { seat: 1 });

    const declined = table(2, (b) => b.battlefield(BEARS, { label: 'bears1' }), none);
    declined.act(0).cast(ROTBELLY, { pay: true });
    declined.passAll();
    declined.act(0).decline();
    expect(declined.state.stack).toHaveLength(0);
    declined.expect.zone(BEARS, 'battlefield', { seat: 1 });
    declined.expect.zone(ZOMBIE, 'battlefield', { seat: 0 });
  });
});

describe('Empty the Laboratory', () => {
  const lab = real(LAB);
  type Builder = ReturnType<typeof scenario>;

  /** Seat 0 casts it with the given library and `zombies` Zombies in play; seats 1 and 2 have a Zombie each that nothing touches. */
  function table(library: readonly string[], zombies: number): ScenarioGame {
    let b: Builder = scenario({ seats: 3 })
      .define(lab)
      .seat(0)
      .library(...library)
      .hand(LAB)
      .battlefield('Island', { count: 6 });
    for (let i = 0; i < zombies; i++) b = b.battlefield(ZOMBIE, { label: `z${i}` });
    return b
      .seat(1)
      .library(...FILLER)
      .battlefield(ZOMBIE, { label: 'other1' })
      .seat(2)
      .library(...FILLER)
      .battlefield(ZOMBIE, { label: 'other2' })
      .at('precombatMain', { active: 0 })
      .build();
  }

  const zombiesOf = (
    g: ScenarioGame,
    seat: number,
    zone: 'battlefield' | 'library' | 'graveyard',
  ) => g.find({ name: ZOMBIE, zone, seat }).length;

  test('X is 2: two Zombies are sacrificed and the first two Zombie cards revealed enter', () => {
    const g = table([...[FILLER[0], ZOMBIE, BEARS, ZOMBIE, ZOMBIE], ...FILLER], 3);
    g.act(0).cast(LAB, { x: 2, pay: true });
    g.passAll();
    g.act(0).choosePermanents('z0', 'z1');
    // The sacrificed ones are in the graveyard; two cards came from the library; the third Zombie card stays in it.
    expect(zombiesOf(g, 0, 'graveyard')).toBe(2);
    expect(zombiesOf(g, 0, 'battlefield')).toBe(3);
    expect(zombiesOf(g, 0, 'library')).toBe(1);
    expect(g.find({ name: ZOMBIE, zone: 'battlefield', seat: 0 }).every((o) => !o.tapped)).toBe(
      true,
    );
    // The Plains and the Bears that were revealed went to the bottom with the rest, nothing was lost.
    g.expect.librarySize(0, 3 + FILLER.length);
    g.expect.zone(BEARS, 'library', { seat: 0 });
    // Nobody else's Zombie or library was touched.
    expect(zombiesOf(g, 1, 'battlefield')).toBe(1);
    expect(zombiesOf(g, 2, 'battlefield')).toBe(1);
    g.expect.librarySize(1, FILLER.length);
    g.expect.librarySize(2, FILLER.length);
    g.expect.invariants();
  });

  test('fewer Zombies than X: all of them are sacrificed and that many cards are found', () => {
    const g = table([ZOMBIE, ZOMBIE, ZOMBIE, ...FILLER], 2);
    g.act(0).cast(LAB, { x: 4, pay: true });
    g.passAll();
    expect(zombiesOf(g, 0, 'graveyard')).toBe(2);
    expect(zombiesOf(g, 0, 'battlefield')).toBe(2);
    expect(zombiesOf(g, 0, 'library')).toBe(1);
    g.expect.invariants();
  });

  test('the library runs out first: every Zombie card of it enters and the rest stays', () => {
    const g = table([FILLER[0], ZOMBIE, BEARS, ...FILLER], 3);
    g.act(0).cast(LAB, { x: 3, pay: true });
    g.passAll();
    expect(zombiesOf(g, 0, 'graveyard')).toBe(3);
    expect(zombiesOf(g, 0, 'battlefield')).toBe(1);
    g.expect.zone(BEARS, 'library', { seat: 0 });
    g.expect.librarySize(0, 2 + FILLER.length);
    g.expect.invariants();
  });

  test('X is 0: nothing is sacrificed and nothing is revealed', () => {
    const g = table([ZOMBIE, BEARS, ...FILLER], 2);
    g.act(0).cast(LAB, { x: 0, pay: true });
    g.passAll();
    expect(zombiesOf(g, 0, 'battlefield')).toBe(2);
    expect(zombiesOf(g, 0, 'library')).toBe(1);
    g.expect.librarySize(0, 2 + FILLER.length);
  });
});
