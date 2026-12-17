// Klingon Fury deck (issue 77), the cards the Star Trek Update Bulletin's creature types unlock: Kor, Cause of Vengeance ("Klingons and
// Warriors you control get +2/+2 until end of turn", CR 205.3m, 611.2c, 613.4c) and K't'inga-Class Battle Cruiser ("one or two target
// Klingons and/or Warriors you control gain flying until end of turn", CR 115.1, 601.2c, 603.3d). The deck's cards are the real golden
// corpus cards; the creatures that stand in for the board are SYNTHETIC (named so) or real engine fixtures (Grizzly Bears).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const creature = (name: string, type: string) =>
  parsed(name, `Creature — ${type}`, '', {
    manaCost: '{1}{R}',
    power: '2',
    toughness: '2',
    colors: ['R'],
  });

const FILLER = ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;
const KLINGON = creature('SYNTHETIC Bird of Prey Pilot', 'Klingon');
const WARRIOR = creature('SYNTHETIC Bat Wielder', 'Human Warrior');
const OTHER = creature('SYNTHETIC Ensign', 'Human');

describe('Kor, Cause of Vengeance: "Whenever you attack, you may sacrifice another creature. If you do, draw a card, then Klingons and Warriors you control get +2/+2 until end of turn."', () => {
  const KOR = real('Kor, Cause of Vengeance');
  // Three seats: "whenever you attack" is any attack, whichever opponent it is at, and the pump is only for the attacker's own creatures.
  const board = () =>
    scenario({ seats: 3 })
      .define(KOR)
      .define(KLINGON)
      .define(WARRIOR)
      .define(OTHER)
      .seat(0)
      .battlefield(KOR.name, OTHER.name, 'Grizzly Bears')
      .battlefield(KLINGON.name, { label: 'klingon' })
      .battlefield(WARRIOR.name, { label: 'warrior' })
      .library(...FILLER)
      .seat(1)
      .battlefield(KLINGON.name, { label: 'their klingon' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('sacrificing draws a card and gives +2/+2 to Klingons and Warriors only, the attacker’s own', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack('klingon', { player: 2 });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    if (g.state.pending?.kind === 'choosePermanent') g.act(0).choosePermanents('Grizzly Bears');
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.pt(KOR.name, 6, 6);
    g.expect.pt('klingon', 4, 4);
    g.expect.pt('warrior', 4, 4);
    g.expect.pt(OTHER.name, 2, 2);
    g.expect.pt('their klingon', 2, 2);
    g.expect.invariants();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt('warrior', 2, 2);
  });

  test('declining sacrifices nothing, draws nothing and pumps nothing', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).attack('warrior', { player: 1 });
    g.passAll();
    g.act(0).decline();
    g.expect.handSize(0, 0);
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.pt('warrior', 2, 2);
    g.expect.invariants();
  });
});

describe('K\'t\'inga-Class Battle Cruiser: "Whenever this Spacecraft enters or attacks, one or two target Klingons and/or Warriors you control gain flying until end of turn."', () => {
  const CRUISER = real("K't'inga-Class Battle Cruiser");
  const board = () =>
    scenario({ seats: 3 })
      .define(CRUISER)
      .define(KLINGON)
      .define(WARRIOR)
      .define(OTHER)
      .seat(0)
      .battlefield(OTHER.name)
      .battlefield(KLINGON.name, { label: 'klingon' })
      .battlefield(WARRIOR.name, { label: 'warrior' })
      .hand(CRUISER.name)
      .pool('CCC')
      .library(...FILLER)
      .seat(1)
      .battlefield(WARRIOR.name, { label: 'their warrior' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the slot takes one or two targets, of the two creature types, among the controller’s creatures', () => {
    expect(JSON.stringify(CRUISER.faces[0])).toContain('"min":1,"max":2');
  });

  test('two targets: a Klingon and a Warrior gain flying until end of turn', () => {
    const g = board();
    g.act(0).cast(CRUISER.name, { pay: true });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets('klingon', 'warrior');
    g.passAll();
    g.expect.derived('klingon', { keywords: ['flying'] });
    g.expect.derived('warrior', { keywords: ['flying'] });
    g.expect.derived(OTHER.name, { keywords: [] });
    g.expect.invariants();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived('klingon', { keywords: [] });
  });

  test('one target is enough; another type or an opponent’s Warrior is no legal target', () => {
    const g = board();
    g.act(0).cast(CRUISER.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseTargets(OTHER.name)).toThrow();
    expect(() => g.act(0).chooseTargets('their warrior')).toThrow();
    g.act(0).chooseTargets('warrior');
    g.passAll();
    g.expect.derived('warrior', { keywords: ['flying'] });
    g.expect.derived('klingon', { keywords: [] });
    g.expect.invariants();
  });
});

describe('Koloth, Tribble Hunter: "All Tribbles get +1/+0 and are goaded." (CR 701.15a, 701.15b, 613.4c)', () => {
  const KOLOTH = real('Koloth, Tribble Hunter');
  // Three seats: each player gets Tribbles, and a goaded Tribble attacks a player other than Koloth's controller if able.
  const board = () =>
    scenario({ seats: 3 })
      .define(KOLOTH)
      .seat(0)
      .battlefield(KOLOTH.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const tribbles = (g: ReturnType<typeof board>, seat: 0 | 1 | 2) =>
    g.find({ name: 'Tribble', zone: 'battlefield', seat });

  test('every player gets two Tribbles at the end step; all Tribbles are 2/1', () => {
    const g = board();
    g.advanceTo('end');
    g.passAll();
    for (const seat of [0, 1, 2] as const) {
      expect(tribbles(g, seat)).toHaveLength(2);
      g.expect.pt({ name: 'Tribble', seat, nth: 0 }, 2, 1);
    }
    g.expect.invariants();
  });

  test('on the next player’s turn, their Tribbles must attack, and not Koloth’s controller while another player can be attacked', () => {
    const g = board();
    g.advanceTo('end');
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next' });
    expect(() => g.act(1).noAttackers()).toThrow();
    expect(() =>
      g.act(1).declareAttackers([
        { attacker: { name: 'Tribble', seat: 1, nth: 0 }, target: { player: 0 } },
        { attacker: { name: 'Tribble', seat: 1, nth: 1 }, target: { player: 2 } },
      ]),
    ).toThrow();
    g.act(1).declareAttackers([
      { attacker: { name: 'Tribble', seat: 1, nth: 0 }, target: { player: 2 } },
      { attacker: { name: 'Tribble', seat: 1, nth: 1 }, target: { player: 2 } },
    ]);
    g.expect.invariants();
  });
});
