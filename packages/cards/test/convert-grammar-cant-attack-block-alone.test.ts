// "This creature can't attack alone.", "can't block alone." and "can't attack or block alone." (Mogg Flunkies, Loyal Pegasus, Ember Beast, Wojek Bodyguard, Bonded Horncrest, Jackal Familiar, Pet
// Sehlat, Trusty Companion, Raging Kronch, Bonded Construct, Militia Rallier, Craven Hulk; CR 506.5, 508.1a, 509.1a). SYNTHETIC cards with the real wording, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const make = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Human', text, {
    manaCost: '{1}{W}',
    colors: ['W'],
    power: '2',
    toughness: '2',
  });
const BOTH = make('Both', 'This creature can’t attack or block alone.');
const ATTACK = make('Attack', 'This creature can’t attack alone.');
const BLOCK = make('Block', "This creature can't block alone.");
const BEAR = parsed('SYNTHETIC Plain Bear', 'Creature — Bear', 'Vigilance', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const staticsOf = (card: ReturnType<typeof parsed>) =>
  card.faces[0]?.abilities.flatMap((a) =>
    a.kind === 'static' && a.static.kind === 'restriction' ? [a.static.restriction] : [],
  );

describe('what is read', () => {
  test.each([
    ['This creature can’t attack or block alone.', ['cantAttackAlone', 'cantBlockAlone']],
    ["This creature can't attack alone.", ['cantAttackAlone']],
    ["This creature can't block alone.", ['cantBlockAlone']],
  ])('%s', (text, expected) => {
    const card = make('Read', text);
    expect(validateCard(card)).toEqual([]);
    expect(staticsOf(card)).toEqual(expected);
    expect(
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC X',
          typeLine: 'Creature — Human',
          manaCost: '{1}{W}',
          oracleText: text,
          power: '2',
          toughness: '2',
        }),
      ).support.status,
    ).toBe('supported');
  });

  test('the creature keeps its other abilities', () => {
    const card = make('Pegasus', 'Flying\nThis creature can’t attack or block alone.');
    expect(
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC P',
          typeLine: 'Creature — Pegasus',
          manaCost: '{1}{W}',
          oracleText: 'Flying\nThis creature can’t attack or block alone.',
          power: '1',
          toughness: '2',
        }),
      ).support.status,
    ).toBe('supported');
    expect(staticsOf(card)).toEqual(['cantAttackAlone', 'cantBlockAlone']);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    "This creature can't attack alone unless it has a +1/+1 counter on it.",
    "This creature can't attack or block alone unless you control a Dragon.",
    "This creature can't block or attack alone.",
    "This creature can't attack, block alone.",
  ])('%s', (text) => {
    const card = syntheticCard({
      name: 'SYNTHETIC X',
      typeLine: 'Creature — Human',
      manaCost: '{1}{W}',
      oracleText: text,
      power: '2',
      toughness: '2',
    });
    expect(parseOnly(card).support.status, text).not.toBe('supported');
  });
});

describe('in a game', () => {
  const board = () =>
    scenario()
      .define(BOTH)
      .define(ATTACK)
      .define(BLOCK)
      .define(BEAR)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(BOTH.name, ATTACK.name, BLOCK.name, BEAR.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BOTH.name, BEAR.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const at1 = { player: 1 } as const;

  test('"can\'t attack alone" refuses a lone attack, accepts it with a partner', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(0).try.declareAttackers([{ attacker: ATTACK.name, target: at1 }]).ok).toBe(false);
    expect(
      g.act(0).try.declareAttackers([
        { attacker: ATTACK.name, target: at1 },
        { attacker: BEAR.name, target: at1 },
      ]).ok,
    ).toBe(true);
  });

  test('"can\'t block alone" attacks alone freely', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(0).try.declareAttackers([{ attacker: BLOCK.name, target: at1 }]).ok).toBe(true);
  });

  test('"can\'t attack or block alone" refuses both halves', () => {
    const g = board();
    g.advanceTo('declareAttackers', { attack: false });
    expect(g.act(0).try.declareAttackers([{ attacker: BOTH.name, target: at1 }]).ok).toBe(false);
  });

  test('a blocker with it cannot block alone but blocks together with another creature', () => {
    const lone = board();
    lone.advanceTo('declareAttackers', { attack: false });
    lone.act(0).attack([BEAR.name]);
    lone.advanceTo('declareBlockers', { block: false });
    expect(lone.act(1).try.declareBlockers([{ blocker: BOTH.name, attacker: BEAR.name }]).ok).toBe(
      false,
    );
    const pair = board();
    pair.advanceTo('declareAttackers', { attack: false });
    pair.act(0).attack([BEAR.name]);
    pair.advanceTo('declareBlockers', { block: false });
    expect(
      pair.act(1).try.declareBlockers([
        { blocker: BOTH.name, attacker: BEAR.name },
        { blocker: BEAR.name, attacker: BEAR.name },
      ]).ok,
    ).toBe(true);
  });
});
