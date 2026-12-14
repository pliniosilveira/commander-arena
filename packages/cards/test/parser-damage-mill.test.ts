// "If a Zombie you control would deal combat damage to a player, instead that player mills that many cards." (Undead Alchemist, the REAL line of the golden corpus):
// read by the grammar (`replacement.damage-mill`), lowered to the engine's `damageMill` and played through applyAction at 2 and 3 seats. The cards played are SYNTHETIC
// (names and mana costs are not real); the text is the real Oracle text. CR 614.1a, 120.3, 701.17a, 510.2.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const LINE =
  'If a Zombie you control would deal combat damage to a player, instead that player mills that many cards.';

const mill = (subtype: string) => ({
  kind: 'replacement',
  replacement: {
    kind: 'damageMill',
    sources: { subtypes: [subtype], controller: 'you' },
    combatOnly: true,
  },
});

describe('the grammar reads the line', () => {
  test('a Zombie you control (a creature face)', () => {
    expect(readAll(LINE, 'creature', ['Zombie']).abilities).toEqual([mill('Zombie')]);
  });

  test('another creature type is the same rule', () => {
    expect(readAll(LINE.replace('Zombie', 'Vampire'), 'creature', ['Vampire']).abilities).toEqual([
      mill('Vampire'),
    ]);
  });

  test.each([
    ['a source of any player', LINE.replace('you control ', '')],
    ['a source an opponent controls', LINE.replace('you control', 'an opponent controls')],
    ['a plural group', LINE.replace('a Zombie you control would', 'Zombies you control would')],
    ['a color, not a creature type', LINE.replace('a Zombie', 'a red source')],
    ['damage that is not combat damage', LINE.replace('combat damage', 'damage')],
    ['an opponent as the only recipient', LINE.replace('to a player', 'to an opponent')],
    ['a permanent as the recipient', LINE.replace('to a player', 'to a creature')],
    ['another number of cards', LINE.replace('that many cards', 'two cards')],
    ['a draw in place of the mill', LINE.replace('mills', 'draws')],
    ['a missing period', LINE.slice(0, -1)],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature', ['Zombie'])).toBeDefined();
  });
});

test('the real Undead Alchemist of the golden corpus is supported, its first ability the replacement', () => {
  const golden = parseGolden(
    readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
  );
  const card = golden.find((c) => c.name === 'Undead Alchemist');
  if (card === undefined) throw new Error('Undead Alchemist is not in the golden corpus');
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed).toEqual([]);
  expect(imported.support.status).toBe('supported');
  expect(validateCard(imported.definition)).toEqual([]);
  expect(imported.definition.faces[0]?.abilities[0]).toEqual(mill('Zombie'));
});

describe('the engine plays what the grammar read', () => {
  const alchemist: CardDefinition = parsed(
    'SYNTHETIC Parsed Alchemist',
    'Creature — Zombie',
    LINE,
    {
      manaCost: '{3}{U}',
      colors: ['U'],
      power: '4',
      toughness: '2',
    },
  );
  const ghoul: CardDefinition = parsed('SYNTHETIC Parsed Ghoul', 'Creature — Zombie', '', {
    manaCost: '{2}{B}',
    colors: ['B'],
    power: '3',
    toughness: '3',
  });

  test('the card is valid and says what the engine runs', () => {
    expect(validateCard(alchemist)).toEqual([]);
    expect(alchemist.faces[0]?.abilities).toEqual([mill('Zombie')]);
  });

  test('2 seats: the defender mills as many cards as the damage and loses no life', () => {
    const g = scenario()
      .define(alchemist)
      .define(ghoul)
      .seat(0)
      .battlefield(alchemist.name, ghoul.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([ghoul.name]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 40);
    g.expect.librarySize(1, FILLER.length - 3);
  });

  test('3 seats: each player attacked mills; the one not attacked does not', () => {
    const g = scenario({ seats: 3 })
      .define(alchemist)
      .define(ghoul)
      .seat(0)
      .battlefield(alchemist.name, ghoul.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: alchemist.name, target: { player: 1 } },
      { attacker: ghoul.name, target: { player: 2 } },
    ]);
    g.advanceTo('endOfCombat');
    g.expect.librarySize(1, FILLER.length - 4);
    g.expect.librarySize(2, FILLER.length - 3);
    g.expect.librarySize(0, FILLER.length);
    g.expect.life(1, 40);
    g.expect.life(2, 40);
  });
});
