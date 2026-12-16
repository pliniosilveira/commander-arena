// "Players can't cast spells of the chosen type." (Archon of Valor's Reach; CR 101.2, 601.2, 604.1, 607.2d) with its "As ~ enters, choose artifact, enchantment, instant, sorcery, or
// planeswalker." (CR 614.12a, 205.2a): the engine's `playersCantCastSpells` of `chosenCardType` and the `asEntersChoose` of `cardType` among listed `options`. SYNTHETIC names; the
// Oracle wording is that of the golden corpus. Played through applyAction, with more than two seats.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import type { ImportedCard } from '../src/index';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const ARCHON_TEXT =
  "Flying, vigilance, trample\nAs this creature enters, choose artifact, enchantment, instant, sorcery, or planeswalker.\nPlayers can't cast spells of the chosen type.";

const parse = (name: string, typeLine: string, text: string, manaCost: string): ImportedCard =>
  parseOnly(
    syntheticCard({
      name,
      typeLine,
      oracleText: text,
      manaCost,
      colors: ['G', 'W'],
      power: '5',
      toughness: '6',
    }),
  );

const supported = (imported: ImportedCard): CardDefinition => {
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.reasons).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  return imported.definition;
};

const ARCHON = supported(
  parse('SYNTHETIC Valor Archon', 'Creature — Archon', ARCHON_TEXT, '{4}{G}{W}'),
);
const FILLER = Array.from({ length: 12 }, () => 'Island');
const BOLT = 'Lightning Bolt'; // instant
const DIVINATION = 'Divination'; // sorcery
const BEARS = 'Grizzly Bears'; // creature

describe('the grammar reads the lines', () => {
  test('the choice is a card type among the five listed, and the static is the players restriction', () => {
    const { abilities, unparsed } = readAll(ARCHON_TEXT, 'creature', ['Archon']);
    expect(unparsed).toEqual([]);
    expect(abilities).toContainEqual({
      kind: 'replacement',
      replacement: {
        kind: 'asEntersChoose',
        what: 'cardType',
        options: ['artifact', 'enchantment', 'instant', 'sorcery', 'planeswalker'],
      },
    });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'playersCantCastSpells', spells: { chosenCardType: true } },
    });
  });

  test.each([
    "Players can't cast spells of the chosen type",
    "Players can't cast spells.",
    "Players can't cast creature spells of the chosen type.",
    "Your opponents can't cast spells of the chosen type.",
    "Each opponent can't cast spells of the chosen type.",
    "Players can't cast spells of the chosen type during combat.",
    "Players can't cast spells of the chosen type and you draw a card.",
  ])('%s stays unread', (text) => {
    dropped(text, 'creature', ['Archon']);
  });

  test('the restriction without the choice it reads is refused, never guessed', () => {
    const lone = parse(
      'SYNTHETIC Lone Archon',
      'Creature — Archon',
      "Players can't cast spells of the chosen type.",
      '{4}{G}{W}',
    );
    expect(lone.support.status).not.toBe('supported');
  });
});

describe('the card in play', () => {
  const table = (seats: 2 | 3 | 4, chosen: 'instant' | 'sorcery' | 'artifact') => {
    let b = scenario({ seats }).define(ARCHON);
    for (let s = 0; s < seats; s += 1) {
      b = b
        .seat(s)
        .hand(BOLT, DIVINATION, BEARS)
        .battlefield('Mountain', 'Island', 'Island', 'Forest', 'Forest', 'Plains')
        .library(...FILLER);
    }
    return b
      .seat(0)
      .battlefield(ARCHON.name, { chosen: { cardType: chosen } })
      .build();
  };

  test('the chosen type is closed to the controller and to every other player (3 and 4 seats)', () => {
    for (const seats of [3, 4] as const) {
      const g = table(seats, 'instant');
      g.expect.illegal(0, { cast: BOLT });
      for (let s = 1; s < seats; s += 1) {
        g.pass(s - 1);
        g.expect.illegal(s, { cast: BOLT });
      }
    }
  });

  test('another type is not closed', () => {
    const g = table(3, 'artifact');
    for (const name of [BOLT, DIVINATION, BEARS]) g.expect.legal(0, { cast: name });
    g.pass(0);
    g.expect.legal(1, { cast: BOLT });
  });

  test('as it enters the controller chooses one of the five types and the restriction follows', () => {
    const g = scenario({ seats: 3 })
      .define(ARCHON)
      .seat(0)
      .hand(ARCHON.name, DIVINATION, BOLT)
      .battlefield('Mountain', 'Mountain', 'Forest', 'Forest', 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .build();
    g.act(0).cast(ARCHON.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption') throw new Error(`expected chooseOption, got ${d?.kind}`);
    expect(d.options).toEqual(['artifact', 'enchantment', 'instant', 'sorcery', 'planeswalker']);
    g.act(0).chooseOption('sorcery');
    g.expect.chosen(ARCHON.name, { cardType: 'sorcery' });
    g.expect.illegal(0, { cast: DIVINATION });
    g.expect.legal(0, { cast: BOLT });
  });
});
