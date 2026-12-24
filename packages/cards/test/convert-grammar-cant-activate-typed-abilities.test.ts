import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "Activated abilities of artifacts can't be activated." (Null Rod, Stony Silence) and "... of creatures your opponents control ..." (Linvala): CR 602.5, 605.1a, 109.2, 101.2.
describe('reads the wordings', () => {
  it.each([
    ['Artifact', "Activated abilities of artifacts can't be activated."],
    ['Artifact', "Activated abilities of creatures can't be activated."],
    ['Enchantment', "Activated abilities of artifacts can't be activated."],
    [
      'Creature — Angel',
      "Activated abilities of creatures your opponents control can't be activated.",
    ],
    [
      'Creature — Ouphe',
      "Activated abilities of artifacts your opponents control can't be activated.",
    ],
  ])('%s: %s', (type, text) => {
    const card = parsed('SYNTHETIC Lock', type, text, {
      manaCost: '{2}',
      ...(type.startsWith('Creature') ? { power: '1', toughness: '1' } : {}),
    });
    expect(JSON.stringify(card)).toContain('"cantActivateTypedAbilities"');
  });
  it('reads the type and the opponents', () => {
    const json = JSON.stringify(
      parsed(
        'SYNTHETIC Lock',
        'Creature — Angel',
        "Activated abilities of creatures your opponents control can't be activated.",
        { manaCost: '{2}', power: '1', toughness: '1' },
      ),
    );
    expect(json).toContain('"types":["creature"]');
    expect(json).toContain('"opponentsOnly":true');
  });
});

const ROD = parsed(
  'SYNTHETIC Rod',
  'Artifact',
  "Activated abilities of artifacts can't be activated.",
  { manaCost: '{2}' },
);
const SHRINE = parsed(
  'SYNTHETIC Shrine',
  'Enchantment',
  "Activated abilities of artifacts your opponents control can't be activated.",
  { manaCost: '{2}' },
);
const ROCK = parsed('SYNTHETIC Rock', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });
const IDOL = parsed('SYNTHETIC Idol', 'Artifact', '{1}: You gain 1 life.', { manaCost: '{1}' });
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '{1}: You gain 1 life.', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

const game = (...mine: string[]) => {
  const b = scenario()
    .define(ROD)
    .define(SHRINE)
    .define(ROCK)
    .define(IDOL)
    .define(BEAR)
    .seat(0)
    .battlefield(...mine, 'Mountain', 'Mountain')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('what it stops', () => {
  test('without the lock an artifact and a creature activate', () => {
    const g = game(IDOL.name, BEAR.name, ROCK.name);
    g.expect.legal(0, { activate: IDOL.name });
    g.expect.legal(0, { activate: BEAR.name });
    g.expect.legal(0, { tap: ROCK.name });
  });
  test('an artifact cannot be activated, a mana ability included', () => {
    const g = game(ROD.name, IDOL.name, BEAR.name, ROCK.name);
    g.expect.illegal(0, { activate: IDOL.name });
    g.expect.illegal(0, { tap: ROCK.name });
  });
  test('a creature is not an artifact: it still activates', () => {
    const g = game(ROD.name, BEAR.name);
    g.expect.legal(0, { activate: BEAR.name });
  });
});

describe('the opponents only', () => {
  test('its controller activates their own artifacts', () => {
    const g = game(SHRINE.name, IDOL.name, ROCK.name);
    g.expect.legal(0, { activate: IDOL.name });
    g.expect.legal(0, { tap: ROCK.name });
  });
  test("the opponent's artifacts are stopped", () => {
    const g = scenario()
      .define(SHRINE)
      .define(IDOL)
      .seat(0)
      .battlefield(SHRINE.name)
      .library(...FILLER)
      .seat(1)
      .battlefield(IDOL.name, 'Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.expect.illegal(1, { activate: IDOL.name });
  });
});
