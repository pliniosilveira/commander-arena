// The Wade into Battle deck (issue 213), damage group: the real lines of Meteor Blast, Disaster Radius, Breath of Darigaaz and Desolation Giant read through the whole pipeline, and near
// misses (SYNTHETIC) the grammar must not read. The engine runs what is lowered in convert-grammar-engine-wade-damage.test.ts.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

const NOT_READ = (text: string, type: 'sorcery' | 'creature' = 'sorcery') => {
  expect(read(text, type).unparsed.length, text).toBeGreaterThan(0);
};

describe('Meteor Blast: "to each of X targets"', () => {
  test('the real line: exactly X targets of any kind', () => {
    const parsed = readAll('~ deals 4 damage to each of X targets.', 'sorcery');
    expect(parsed.spell?.targets).toEqual([
      { id: 't1', what: { kind: 'anyTarget' }, countX: true },
    ]);
    expect(parsed.spell?.x).toBe(true);
  });

  test.each(['~ deals 4 damage to each of X creatures.', '~ deals 4 damage to each of Y targets.'])(
    'near miss (SYNTHETIC): %s',
    (text) => NOT_READ(text),
  );

  test('near miss (SYNTHETIC): an ability has no X to announce', () => {
    NOT_READ('When ~ enters, it deals 4 damage to each of X targets.', 'creature');
  });
});

describe('Disaster Radius: "where X is the revealed card\'s mana value"', () => {
  const COST = 'As an additional cost to cast this spell, reveal a creature card from your hand.';

  test('the real text: the damage is the revealed card amount', () => {
    const parsed = readAll(
      `${COST}\n~ deals X damage to each creature your opponents control, where X is the revealed card's mana value.`,
      'sorcery',
    );
    expect(JSON.stringify(parsed.spell)).toContain('"kind":"revealedCard","stat":"manaValue"');
  });

  test('near miss (SYNTHETIC): a triggered ability has no card revealed for its cost', () => {
    NOT_READ(
      "When ~ enters, it deals X damage to each creature your opponents control, where X is the revealed card's mana value.",
      'creature',
    );
  });
});

describe('Breath of Darigaaz: the kicked sentence repeats the recipients', () => {
  test('"it" is the spell, not the creatures the first sentence named', () => {
    const parsed = readAll(
      'Kicker {2}\n~ deals 1 damage to each creature without flying and each player. If ~ was kicked, it deals 4 damage to each creature without flying and each player instead.',
      'sorcery',
    );
    const json = JSON.stringify(parsed.spell);
    expect(json).toContain('"condition":{"kind":"kicked"}');
    expect(json).not.toContain('"from"');
  });
});

describe('Desolation Giant: "If it was kicked, destroy all other creatures instead."', () => {
  const ENTERS = 'When ~ enters, destroy all other creatures you control.';

  test('the real text: the kicked permanent destroys all other creatures', () => {
    const parsed = readAll(
      `Kicker {W}{W}\n${ENTERS} If it was kicked, destroy all other creatures instead.`,
      'creature',
    );
    expect(JSON.stringify(parsed.abilities)).toContain('"condition":{"kind":"kicked"}');
  });

  test.each([
    'Destroy all creatures you control. If it was kicked, destroy all creatures instead.',
    'Destroy target creature. If it was kicked, destroy all creatures instead.',
  ])('near miss (SYNTHETIC), a spell where "it" is not the permanent: %s', (text) => {
    NOT_READ(text);
  });
});
