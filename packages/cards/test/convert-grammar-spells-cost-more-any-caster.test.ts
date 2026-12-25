import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "Noncreature spells cost {1} more to cast." (Thalia, Guardian of Thraben, Thorn of Amethyst, Sphere of Resistance): the tax of every spell it describes, whoever casts it (CR 601.2f, 604.2).
describe('reads the wordings', () => {
  it.each([
    ['Artifact', 'Noncreature spells cost {1} more to cast.'],
    ['Artifact', 'Nonartifact spells cost {1} more to cast.'],
    ['Artifact', 'Spells cost {1} more to cast.'],
    ['Artifact', 'Creature spells cost {2} more to cast.'],
    ['Artifact', 'Red spells cost {2} more to cast.'],
    ['Creature — Human Soldier', 'First strike\nNoncreature spells cost {1} more to cast.'],
  ])('%s: %s', (type, text) => {
    const card = parsed('SYNTHETIC Tax', type, text, {
      manaCost: '{2}',
      ...(type.startsWith('Creature') ? { power: '2', toughness: '1' } : {}),
    });
    expect(JSON.stringify(card)).toContain('"costIncrease"');
  });
  it('reads the amount', () => {
    const json = JSON.stringify(
      parsed('SYNTHETIC Tax', 'Artifact', 'Creature spells cost {2} more to cast.', {
        manaCost: '{2}',
      }),
    );
    expect(json).toContain('"amount":2');
  });
});

const TAX = parsed('SYNTHETIC Tax', 'Artifact', 'Noncreature spells cost {1} more to cast.', {
  manaCost: '{2}',
});
const ROCK = parsed('SYNTHETIC Rock', 'Artifact', '{T}: Add {C}.', { manaCost: '{1}' });
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}',
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

const game = () =>
  scenario()
    .define(TAX)
    .define(ROCK)
    .define(BEAR)
    .seat(0)
    .hand(ROCK.name, BEAR.name)
    .battlefield(TAX.name, 'Mountain')
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the tax', () => {
  test('a noncreature spell costs one more, a creature spell does not', () => {
    const g = game();
    // One Mountain: the creature spell ({1}) is castable, the artifact ({1} plus the tax) is not.
    g.expect.legal(0, { cast: BEAR.name });
    g.expect.illegal(0, { cast: ROCK.name });
  });
  test('with the extra mana it is castable', () => {
    const g = scenario()
      .define(TAX)
      .define(ROCK)
      .seat(0)
      .hand(ROCK.name)
      .battlefield(TAX.name, 'Mountain', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.legal(0, { cast: ROCK.name });
  });
  test('it taxes an opponent too', () => {
    const g = scenario()
      .define(TAX)
      .define(ROCK)
      .seat(0)
      .battlefield(TAX.name)
      .library(...FILLER)
      .seat(1)
      .hand(ROCK.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 4 })
      .build();
    g.expect.illegal(1, { cast: ROCK.name });
  });
});
