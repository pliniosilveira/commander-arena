// Kellan, the Kid deck (issue 1148), the cards read by grammar over existing primitives: the REAL Oracle text of the golden corpus goes through the grammar with no override, is
// defined in an engine scenario and is played through applyAction.
// Pins: CR 608.2c (a trailing "if" is checked as the instruction comes up: Plan the Heist surveils only with an empty hand, and draws either way); CR 608.2h and 113.7a (Kellan,
// Inquisitive Prodigy: "that permanent" is the target, read under the control it has or had as it left the battlefield; ruling: an artifact that survives still draws if you control it);
// CR 608.2d (Kellan, Daring Traveler: the "may" of the graveyard; ruling: a card kept stays on top); CR 101.4 (Step Between Worlds: every player answers in turn order before anything is done).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

type Game = ReturnType<ReturnType<typeof scenario>['build']>;
const inZone = (g: Game, zone: string, seat: number) =>
  Object.values(g.state.objects).filter((o) => o.zone === zone && o.owner === seat);

const LIBRARY = Array.from({ length: 10 }, (_, i) => (i % 2 === 0 ? 'Island' : 'Forest'));

describe('Plan the Heist: surveil 3 if you have no cards in hand, then draw three cards', () => {
  const HEIST = real('Plan the Heist');
  const game = (extra: readonly string[]) =>
    scenario()
      .define(HEIST)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .hand(HEIST.name, ...extra)
      .seat(1)
      .library(...LIBRARY)
      .build();

  test('with no other card in hand it surveils 3 as it resolves, then draws three', () => {
    const g = game([]);
    g.advanceTo('precombatMain');
    g.act(0).cast(HEIST.name).pay();
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('arrangeCards');
    if (d?.kind !== 'arrangeCards') return;
    expect(d.cards).toHaveLength(3);
    const [first, ...rest] = d.cards;
    g.choose({ kind: 'arrangeCards', top: rest, other: first === undefined ? [] : [first] });
    expect(g.find({ name: HEIST.name, zone: 'graveyard' })).toHaveLength(1);
    expect(inZone(g, 'graveyard', 0)).toHaveLength(2);
    expect(inZone(g, 'hand', 0)).toHaveLength(3);
    g.expect.invariants();
  });

  test('with a card in hand it does not surveil and still draws three', () => {
    const g = game(['Forest']);
    g.advanceTo('precombatMain');
    g.act(0).cast(HEIST.name).pay();
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.events.some((e) => e.kind === 'surveiled')).toBe(false);
    expect(inZone(g, 'hand', 0)).toHaveLength(4);
    g.expect.invariants();
  });
});

describe('Kellan, Inquisitive Prodigy: destroy up to one target artifact; if you controlled it, draw a card', () => {
  const KELLAN = real('Kellan, Inquisitive Prodigy // Tail the Suspect');
  const NAME = KELLAN.name;
  const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });
  const STURDY = parsed('SYNTHETIC Sturdy Trinket', 'Artifact', 'Indestructible', {
    manaCost: '{1}',
  });
  const STEAL = parsed('SYNTHETIC Borrow', 'Sorcery', 'Gain control of target artifact.', {
    manaCost: '{U}',
    colors: ['U'],
  });
  const table = (seats = 2) => {
    let b = scenario({ seats })
      .define(KELLAN)
      .define(TRINKET)
      .define(STURDY)
      .define(STEAL)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME, TRINKET.name, STURDY.name, 'Island')
      .hand(STEAL.name);
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s)
        .library(...LIBRARY)
        .battlefield(TRINKET.name);
    }
    return b.build();
  };
  const attack = (g: Game) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME, { player: 1 });
  };

  test('your own artifact: destroyed, and you draw a card', () => {
    const g = table();
    attack(g);
    g.act(0).chooseTargets({ name: TRINKET.name, seat: 0 });
    g.passAll();
    expect(g.find({ name: TRINKET.name, zone: 'graveyard', seat: 0 })).toHaveLength(1);
    g.expect.librarySize(0, LIBRARY.length - 1);
    g.expect.invariants();
  });

  test("an opponent's artifact (four players): destroyed, and no card", () => {
    const g = table(4);
    attack(g);
    g.act(0).chooseTargets({ name: TRINKET.name, seat: 2 });
    g.passAll();
    expect(g.find({ name: TRINKET.name, zone: 'graveyard', seat: 2 })).toHaveLength(1);
    g.expect.librarySize(0, LIBRARY.length);
    g.expect.invariants();
  });

  test('your indestructible artifact survives, and you still draw (ruling)', () => {
    const g = table();
    attack(g);
    g.act(0).chooseTargets(STURDY.name);
    g.passAll();
    g.expect.zone(STURDY.name, 'battlefield');
    g.expect.librarySize(0, LIBRARY.length - 1);
  });

  test("an opponent's artifact you control: its owner's graveyard, and you draw (CR 608.2h)", () => {
    const g = table();
    g.advanceTo('precombatMain');
    g.act(0)
      .cast(STEAL.name)
      .targets([{ name: TRINKET.name, seat: 1 }])
      .pay();
    g.passAll();
    attack(g);
    g.act(0).chooseTargets({ name: TRINKET.name, seat: 0, nth: 1 });
    g.passAll();
    expect(g.find({ name: TRINKET.name, zone: 'graveyard' })).toHaveLength(1);
    expect(g.find({ name: TRINKET.name, zone: 'graveyard' })[0]?.owner).toBe(1);
    g.expect.librarySize(0, LIBRARY.length - 1);
  });

  test('no target: nothing is destroyed and no card', () => {
    const g = table();
    attack(g);
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.librarySize(0, LIBRARY.length);
  });
});

describe('Kellan, Daring Traveler: reveal the top card; a creature card with mana value 3 or less goes to the hand, another may go to the graveyard', () => {
  const KELLAN = real('Kellan, Daring Traveler // Journey On');
  const attackWith = (top: string, seats = 2) => {
    let b = scenario({ seats })
      .define(KELLAN)
      .seat(0)
      .battlefield(KELLAN.name)
      .library(top, ...LIBRARY);
    for (let s = 1; s < seats; s++) b = b.seat(s).library(...LIBRARY);
    const g = b.build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(KELLAN.name, { player: 1 });
    for (let s = 0; s < seats; s++) g.pass();
    return g;
  };

  test('Grizzly Bears (mana value 2) goes into the hand', () => {
    const g = attackWith('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('a land may go into the graveyard (three players)', () => {
    const g = attackWith('Forest', 3);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    expect(g.find({ name: 'Forest', zone: 'graveyard', seat: 0 })).toHaveLength(1);
  });

  test('a creature card with mana value 5, declined, stays on top (ruling)', () => {
    const g = attackWith('Serra Angel');
    g.act(0).decline();
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    expect(g.state.seats[0]?.library[0]).toBe(g.id({ name: 'Serra Angel', zone: 'library' }));
  });
});

describe('Step Between Worlds: each player may shuffle hand and graveyard in; each who does draws seven; exile it', () => {
  const STEP = real('Step Between Worlds');
  const table = (seats = 2) => {
    let b = scenario({ seats })
      .define(STEP)
      .seat(0)
      .library(...LIBRARY, ...LIBRARY)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .hand(STEP.name, 'Forest')
      .graveyard('Forest');
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s)
        .library(...LIBRARY, ...LIBRARY)
        .hand('Forest', 'Forest')
        .graveyard('Forest');
    }
    const g = b.build();
    g.advanceTo('precombatMain');
    g.act(0).cast(STEP.name).pay();
    for (let s = 0; s < seats; s++) g.pass();
    return g;
  };

  test('the players answer in turn order; those who accept draw seven; the spell is exiled (three players)', () => {
    const g = table(3);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    expect([0, 1, 2].map((s) => inZone(g, 'hand', s).length)).toEqual([7, 2, 7]);
    expect([0, 1, 2].map((s) => inZone(g, 'graveyard', s).length)).toEqual([0, 1, 0]);
    expect(g.find({ name: STEP.name, zone: 'exile' })).toHaveLength(1);
    g.expect.invariants();
  });

  test('nobody accepts: nothing moves, and the spell is still exiled', () => {
    const g = table();
    g.act(0).decline();
    g.act(1).decline();
    expect(inZone(g, 'hand', 0)).toHaveLength(1);
    expect(inZone(g, 'hand', 1)).toHaveLength(2);
    expect(g.find({ name: STEP.name, zone: 'exile' })).toHaveLength(1);
  });
});
