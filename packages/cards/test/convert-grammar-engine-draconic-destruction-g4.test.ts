// Draconic Destruction deck, group 4 (issue 157): Dragonkin Berserker ("Boast abilities you activate cost {1} less to activate for each Dragon you control.") and Loaming Shaman
// ("When this creature enters, target player shuffles any number of target cards from their graveyard into their library."). The REAL Oracle text (the golden corpus) goes through the
// grammar with no override and is played through applyAction. Rules pinned: CR 702.142a (Boast), CR 601.2f and 602.2b (the reduction is worked out as the ability is activated: only the
// generic mana of its cost), CR 118.7 (never below zero), CR 115.1 and 608.2b (a player and any number of cards of that player's graveyard as targets), CR 701.24 (the player shuffles).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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

const BERSERKER = real('Dragonkin Berserker');
const SHAMAN = real('Loaming Shaman');
const FILLER = Array.from({ length: 10 }, () => 'Island');

// SYNTHETIC: a Dragon with nothing else, a boast creature that makes a Treasure, and a creature with an ordinary activated ability.
const DRAGON = parsed('SYNTHETIC Plain Dragon', 'Creature — Dragon', '', {
  manaCost: '{3}{R}',
  power: '2',
  toughness: '2',
});
const BOASTER = parsed(
  'SYNTHETIC Boaster',
  'Creature — Goblin',
  'Boast — {2}{R}: Create a Treasure token. (Activate only if this creature attacked this turn and only once each turn.)',
  { manaCost: '{1}{R}', power: '1', toughness: '1' },
);
const PLAIN = parsed(
  'SYNTHETIC Plain Ability',
  'Creature — Goblin',
  '{2}{R}: Create a Treasure token.',
  {
    manaCost: '{1}{R}',
    power: '1',
    toughness: '1',
  },
);

describe('Dragonkin Berserker: Boast abilities cost {1} less for each Dragon you control', () => {
  const game = (dragons: number, lands: number, extra: readonly string[] = []) => {
    const b = scenario({ seats: 3 })
      .define(BERSERKER)
      .define(DRAGON)
      .define(BOASTER)
      .define(PLAIN)
      .seat(0)
      .battlefield(BERSERKER.name)
      .battlefield(BOASTER.name)
      .battlefield(PLAIN.name)
      .battlefield('Mountain', { count: lands })
      .library(...FILLER);
    for (let i = 0; i < dragons; i++) b.battlefield(DRAGON.name);
    for (const e of extra) b.battlefield(e);
    return b
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const attack = (g: ReturnType<typeof game>, who: string) => {
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: who, target: { player: 1 } }]);
  };

  test('the card is valid and its own boast reads as an activated ability', () => {
    expect(validateCard(BERSERKER)).toEqual([]);
    expect(BERSERKER.faces[0]?.abilities.filter((a) => a.kind === 'activated')).toHaveLength(1);
  });

  test('reads as a static reduction of Boast abilities and a Boast marker on the ability', () => {
    const abilities = BERSERKER.faces[0]?.abilities ?? [];
    expect(abilities.find((a) => a.kind === 'static')).toMatchObject({
      static: { kind: 'abilityCostReduction', abilities: 'boast' },
    });
    expect(abilities.find((a) => a.kind === 'activated')).toMatchObject({
      boast: true,
      oncePerTurn: true,
      activateOnlyIf: { kind: 'thisAttackedThisTurn' },
    });
  });

  test('with no Dragon the boast costs its full {2}{R}', () => {
    const g = game(0, 2);
    attack(g, BOASTER.name);
    expect(() => g.act(0).activate(BOASTER.name, { pay: true })).toThrow();
  });

  test('one Dragon: {2}{R} costs {1}{R}, so two Mountains pay it', () => {
    const g = game(1, 2);
    attack(g, BOASTER.name);
    g.act(0).activate(BOASTER.name, { pay: true });
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
    g.expect.pool(0, {});
    g.expect.invariants();
  });

  test('the reduction is of generic mana only: three Dragons make {2}{R} cost {R}, never less', () => {
    const g = game(3, 1);
    attack(g, BOASTER.name);
    g.act(0).activate(BOASTER.name, { pay: true });
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('its own boast, {4}{R}, is reduced too: two Dragons leave {2}{R}', () => {
    const g = game(2, 3);
    attack(g, BERSERKER.name);
    g.act(0).activate(BERSERKER.name, { pay: true });
    g.passAll();
    g.expect.zone('Dragon', 'battlefield', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('an ability that is not a Boast ability costs its full {2}{R}', () => {
    const g = game(2, 1);
    expect(() => g.act(0).activate(PLAIN.name, { pay: true })).toThrow();
  });

  test('a Dragon an opponent controls does not count, and the reduction is for the controller only', () => {
    const g = scenario({ seats: 3 })
      .define(BERSERKER)
      .define(DRAGON)
      .define(BOASTER)
      .seat(0)
      .battlefield(BOASTER.name)
      .battlefield('Mountain', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .battlefield(BERSERKER.name)
      .battlefield(DRAGON.name)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BOASTER.name, target: { player: 1 } }]);
    expect(() => g.act(0).activate(BOASTER.name, { pay: true })).toThrow();
  });
});

describe('Loaming Shaman: the player shuffles any number of target cards of their graveyard into their library', () => {
  const game = () =>
    scenario({ seats: 3 })
      .define(SHAMAN)
      .seat(0)
      .hand(SHAMAN.name)
      .battlefield('Forest', { count: 3 })
      .graveyard('Grizzly Bears', 'Llanowar Elves', 'Serra Angel')
      .library(...FILLER)
      .seat(1)
      .graveyard('Typhoid Rats')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is valid', () => {
    expect(validateCard(SHAMAN)).toEqual([]);
  });

  test('all three cards of my own graveyard go into my library', () => {
    const g = game();
    const before = g.state.seats[0]?.library.length ?? 0;
    g.act(0).cast(SHAMAN.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets(
      { player: 0 },
      { name: 'Grizzly Bears', zone: 'graveyard', seat: 0 },
      { name: 'Llanowar Elves', zone: 'graveyard', seat: 0 },
      { name: 'Serra Angel', zone: 'graveyard', seat: 0 },
    );
    g.passAll();
    g.expect.zone('Grizzly Bears', 'library', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'library', { seat: 0 });
    g.expect.zone('Serra Angel', 'library', { seat: 0 });
    expect(g.state.seats[0]?.library.length).toBe(before + 3);
    g.expect.invariants();
  });

  test('any number includes none, and one card of an opponent’s graveyard', () => {
    const g = game();
    g.act(0).cast(SHAMAN.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 }, { name: 'Typhoid Rats', zone: 'graveyard', seat: 1 });
    g.passAll();
    g.expect.zone('Typhoid Rats', 'library', { seat: 1 });
    g.expect.zone('Serra Angel', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('the cards must be in the graveyard of the targeted player (CR 115.1)', () => {
    const g = game();
    g.act(0).cast(SHAMAN.name, { pay: true });
    g.passAll();
    expect(() =>
      g.act(0).chooseTargets({ player: 1 }, { name: 'Serra Angel', zone: 'graveyard', seat: 0 }),
    ).toThrow();
  });
});
