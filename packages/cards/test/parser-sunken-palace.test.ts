// Sunken Palace (Tricky Terrain deck, issue 117): "{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}. When you spend this mana to cast a spell or activate an ability,
// copy that spell or ability. You may choose new targets for the copy." The lines are the real Oracle text of the acceptance card of the golden corpus read through the whole
// pipeline; the other lines are SYNTHETIC siblings and the near misses the grammar must not read. The engine runs what is lowered in
// packages/engine/test/scenario-xx-exile-mana.test.ts, with SYNTHETIC cards of the same shape.
import { describe, expect, test, vi } from 'vitest';

vi.mock('@commander-arena/engine', async (importOriginal) =>
  (await import('./blocked-features')).blockFeatures(
    await importOriginal<typeof import('@commander-arena/engine')>(),
  ),
);

import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, withoutFeature } from './parser-p5-helpers';

const RIDER =
  'When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy.';
const PALACE = `{1}{U}, {T}, Exile seven cards from your graveyard: Add {U}. ${RIDER}`;

describe('"Exile seven cards from your graveyard" as the cost of a mana ability (CR 118.3, 406.1, 605.3b)', () => {
  test('the real ability: the cost is a fixed number of cards of any kind, and the rider copies a spell or an ability', () => {
    const parsed = readAll(PALACE, 'land');
    expect(parsed.abilities).toEqual([
      {
        kind: 'mana',
        cost: [
          { kind: 'mana', symbols: ['1', 'U'] },
          { kind: 'tap' },
          { kind: 'exileFromGraveyard', filter: {}, count: 7 },
        ],
        production: { kind: 'fixed', mana: ['U'] },
        spentRider: { orAbility: true, spells: {}, grants: { copySpell: 'may' } },
      },
    ]);
  });

  test('the whole land: enters tapped, the plain tap ability and the exile ability (CR 614.1d)', () => {
    const parsed = readAll(`This land enters tapped.\n{T}: Add {U}.\n${PALACE}`, 'land', ['Cave']);
    expect(parsed.abilities.map((a) => a.kind)).toEqual(['replacement', 'mana', 'mana']);
  });

  test('a smaller number, a kind of card, and no mana rider are read the same way (SYNTHETIC)', () => {
    const two = readAll('{T}, Exile two cards from your graveyard: Add {U}.', 'land');
    expect(two.abilities).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }, { kind: 'exileFromGraveyard', filter: {}, count: 2 }],
        production: { kind: 'fixed', mana: ['U'] },
      },
    ]);
    const creature = readAll('{T}, Exile a creature card from your graveyard: Add {B}.', 'land');
    expect(
      JSON.stringify(creature.abilities[0]?.kind === 'mana' ? creature.abilities[0].cost : []),
    ).toContain('"kind":"exileFromGraveyard","filter":{"types":["creature"]},"count":1');
  });

  test.each([
    // an X is announced for a spell or an ability that uses the stack, never for a mana ability
    '{X}, {T}, Exile X cards from your graveyard: Add {U}.',
    // two costs that exile cards are two choices to name
    '{T}, Exile two cards from your graveyard, Exile a creature card from your graveyard: Add {U}.',
    // another player's graveyard, or another zone
    '{T}, Exile two cards from an opponent’s graveyard: Add {U}.',
    '{T}, Exile two cards from your hand: Add {U}.',
  ])('another cost is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'land').abilities).toEqual([]);
  });
});

describe('"When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy." (CR 707.10, 707.10c, 603.2)', () => {
  test('the rider alone after a plain tap ability (SYNTHETIC)', () => {
    const parsed = readAll(`{T}: Add {U}. ${RIDER}`, 'artifact');
    expect(parsed.abilities).toEqual([
      {
        kind: 'mana',
        cost: [{ kind: 'tap' }],
        production: { kind: 'fixed', mana: ['U'] },
        spentRider: { orAbility: true, spells: {}, grants: { copySpell: 'may' } },
      },
    ]);
  });

  test.each([
    // the second sentence is part of the rider
    '{T}: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability.',
    // one kind alone
    '{T}: Add {U}. When you spend this mana to cast a spell, copy that spell. You may choose new targets for the copy.',
    '{T}: Add {U}. When you spend this mana to activate an ability, copy that ability. You may choose new targets for the copy.',
    // another wording of the copy
    '{T}: Add {U}. When you spend this mana to cast a spell or activate an ability, copy it. You may choose new targets for the copy.',
    '{T}: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You choose new targets for the copy.',
    '{T}: Add {U}. When you spend this mana to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy and draw a card.',
    '{T}: Add {U}. When you spend this mana to cast a spell or activate an ability, you may copy that spell or ability. You may choose new targets for the copy.',
    // "that mana" is the wording of the other rider
    '{T}: Add {U}. When that mana is spent to cast a spell or activate an ability, copy that spell or ability. You may choose new targets for the copy.',
  ])('another wording is dropped, never half read (SYNTHETIC): %s', (text) => {
    expect(read(text, 'artifact').abilities).toEqual([]);
  });

  test('outside a mana ability the sentence is read and not run (SYNTHETIC)', () => {
    const parsed = read(`{T}: You gain 1 life. ${RIDER}`, 'artifact');
    expect(parsed.abilities).toEqual([]);
  });
});

describe('a line whose engine feature is not listed names it (D-068)', () => {
  const CASES = [
    ['manaCost:exileFromGraveyard', PALACE, 'land'],
    ['ability:manaSpentRiderCopyAbility', `{T}: Add {U}. ${RIDER}`, 'artifact'],
  ] as const;

  test.each(CASES)('without %s', (ref, text, type) => {
    const missing = withoutFeature(ref, text, type);
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain(ref);
  });

  test('a blocked line leaves the face with no ability (never half-executed)', () => {
    for (const [ref, text, type] of CASES) {
      BLOCKED.clear();
      BLOCKED.add(ref);
      try {
        expect(read(text, type).abilities, `${ref}: ${text}`).toEqual([]);
      } finally {
        BLOCKED.clear();
      }
    }
  });

  test('an unrelated line is not blocked', () => {
    BLOCKED.clear();
    BLOCKED.add('ability:manaSpentRiderCopyAbility');
    try {
      expect(dropped(`{T}: Add {U}. ${RIDER}`, 'artifact').reason).toBe('notRunnable');
      expect(
        read('{T}, Exile two cards from your graveyard: Add {U}.', 'land').abilities,
      ).toHaveLength(1);
    } finally {
      BLOCKED.clear();
    }
  });
});
