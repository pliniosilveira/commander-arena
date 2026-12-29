// "If a triggered ability of <permanents> triggers, that ability triggers an additional time." (CR 603.2d) with the groups of Fractured Realm ("a permanent you control"), Jabs, Mistress of
// Mockery ("a permanent you control but don't own"), Splinter, Radical Rat ("a Ninja creature you control") and Twinflame Travelers ("another Elemental you control ... it triggers").
// SYNTHETIC creatures with the real wordings.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const statics = (text: string): unknown[] => {
  const card = parsed('SYNTHETIC Parsed Doubler', 'Creature — Ninja', text, {
    manaCost: '{2}{G}',
    colors: ['G'],
    power: '2',
    toughness: '2',
  }) as CardDefinition;
  expect(validateCard(card)).toEqual([]);
  return (card.faces[0]?.abilities ?? []).flatMap((a) => (a.kind === 'static' ? [a.static] : []));
};

describe('the groups whose triggers are doubled', () => {
  test('a permanent you control', () => {
    expect(
      statics(
        'If a triggered ability of a permanent you control triggers, that ability triggers an additional time.',
      ),
    ).toMatchObject([
      { kind: 'doubleTriggers', subject: { kind: 'filter', filter: { controller: 'you' } } },
    ]);
  });

  test("a permanent you control but don't own", () => {
    expect(
      statics(
        "If a triggered ability of a permanent you control but don't own triggers, that ability triggers an additional time.",
      ),
    ).toMatchObject([
      {
        kind: 'doubleTriggers',
        subject: { kind: 'filter', filter: { controller: 'you', notOwnedByYou: true } },
      },
    ]);
  });

  test('a Ninja creature you control', () => {
    expect(
      statics(
        'If a triggered ability of a Ninja creature you control triggers, that ability triggers an additional time.',
      ),
    ).toMatchObject([
      { kind: 'doubleTriggers', subject: { kind: 'filter', filter: { subtypes: ['Ninja'] } } },
    ]);
  });

  test('another Elemental you control, in the "it triggers" wording', () => {
    expect(
      statics(
        'If a triggered ability of another Elemental you control triggers, it triggers an additional time.',
      ),
    ).toMatchObject([
      {
        kind: 'doubleTriggers',
        subject: { kind: 'filter', other: true, filter: { subtypes: ['Elemental'] } },
      },
    ]);
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'If a triggered ability of a permanent triggers, that ability triggers an additional time.',
    "If a triggered ability of a permanent you don't control triggers, that ability triggers an additional time.",
    'If a triggered ability of a permanent you control triggers, that ability triggers two additional times.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature'), text).toBeDefined();
  });
});
