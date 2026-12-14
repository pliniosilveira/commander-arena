// The Undead Unleashed deck, group 10: "For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under your control. They're black Zombies in
// addition to their other colors and types and they gain decayed." (Ghouls' Night Out). The Ghouls' line is the real Oracle text of the golden corpus, read through the whole pipeline; the
// other lines are SYNTHETIC siblings and the near misses the grammar must not read. The engine runs what is lowered in
// packages/engine/test/scenario-undead-unleashed-f-each-graveyard.test.ts.
import { describe, expect, test } from 'vitest';

import { DECLARED_NEEDS } from '../src/convert/parser/index';
import { BLOCKED } from './blocked-features';
import { dropped, read, readAll, spellEffect, withoutFeature } from './parser-p5-helpers';

const MOVED = { kind: 'moved' };

/** The engine's choice of one card from each graveyard, put onto the battlefield together under the controller's control. */
const putOneFromEach = (type: string) => ({
  kind: 'moveToZone',
  objects: {
    kind: 'choose',
    filter: { types: [type], zone: 'graveyard', controller: 'you' },
    eachGraveyard: true,
  },
  to: 'battlefield',
  controller: 'you',
});

const BLACK_ZOMBIES = [
  { kind: 'setColors', objects: MOVED, colors: ['B'], additive: true, duration: 'permanent' },
  {
    kind: 'setTypes',
    objects: MOVED,
    subtypes: ['Zombie'],
    additive: true,
    duration: 'permanent',
  },
];

const DECAYED = {
  kind: 'grantKeyword',
  objects: MOVED,
  keyword: { kind: 'decayed' },
  duration: 'permanent',
};

const EACH = "For each player, choose a creature card in that player's graveyard.";
const PUT = 'Put those cards onto the battlefield under your control.';

describe('the real line', () => {
  test("Ghouls' Night Out: one creature card from each graveyard, black Zombies with decayed", () => {
    const parsed = readAll(
      `${EACH} ${PUT} They're black Zombies in addition to their other colors and types and they gain decayed. (A creature with decayed can't block. When it attacks, sacrifice it at end of combat.)`,
      'sorcery',
    );
    expect(parsed.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [putOneFromEach('creature'), ...BLACK_ZOMBIES, DECAYED],
    });
  });
});

describe('siblings', () => {
  test('the choice alone, for each card type word', () => {
    expect(spellEffect(`${EACH} ${PUT}`, 'sorcery')).toEqual(putOneFromEach('creature'));
    for (const word of ['artifact', 'enchantment', 'land', 'planeswalker']) {
      const an = word.startsWith('a') || word.startsWith('e') ? 'an' : 'a';
      expect(
        spellEffect(
          `For each player, choose ${an} ${word} card in that player's graveyard. ${PUT}`,
          'sorcery',
        ),
        word,
      ).toEqual(putOneFromEach(word));
    }
  });

  test('"and gains decayed" for the one card of a singular sentence, and a different keyword', () => {
    expect(
      spellEffect(
        `Return target creature card from your graveyard to the battlefield. It's a black Zombie in addition to its other colors and types and gains decayed.`,
        'sorcery',
      ),
    ).toMatchObject({
      kind: 'sequence',
      effects: [expect.anything(), ...BLACK_ZOMBIES, DECAYED],
    });
    const flying = spellEffect(
      `${EACH} ${PUT} They're black Zombies in addition to their other colors and types and they gain flying.`,
      'sorcery',
    );
    expect(flying).toEqual({
      kind: 'sequence',
      effects: [
        putOneFromEach('creature'),
        ...BLACK_ZOMBIES,
        { ...DECAYED, keyword: { kind: 'flying' } },
      ],
    });
  });
});

describe('near misses stay unread', () => {
  test.each([
    `For each player, you may choose a creature card in that player's graveyard. ${PUT}`,
    `For each player, choose up to one creature card in that player's graveyard. ${PUT}`,
    `For each player, choose two creature cards in that player's graveyard. ${PUT}`,
    `For each opponent, choose a creature card in that player's graveyard. ${PUT}`,
    `For each player, choose a creature card in your graveyard. ${PUT}`,
    `For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield tapped under your control.`,
    `For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield under their control.`,
    `For each player, choose a creature card in that player's graveyard. Put those cards onto the battlefield.`,
    `For each player, choose a creature card in that player's graveyard. Put those cards into your hand.`,
    `For each player, choose a nonland card in that player's graveyard. ${PUT}`,
    // A color and a type with no cards put onto the battlefield before it.
    "They're black Zombies in addition to their other colors and types and they gain decayed.",
  ])('%s', (text) => {
    const parsed = read(text, 'sorcery');
    expect(parsed.spell ?? null, text).toBeNull();
    expect(parsed.unparsed.length, text).toBeGreaterThan(0);
  });

  test('a keyword that is not run is not read', () => {
    expect(
      dropped(
        `${EACH} ${PUT} They're black Zombies in addition to their other colors and types and they gain banana.`,
        'sorcery',
      ),
    ).toBeDefined();
  });
});

describe('the line names the feature the engine lacks (D-068)', () => {
  test('without ability:chooseEachGraveyardBattlefield', () => {
    const missing = withoutFeature(
      'ability:chooseEachGraveyardBattlefield',
      `${EACH} ${PUT}`,
      'sorcery',
    );
    expect(missing).toMatchObject({ reason: 'notRunnable' });
    expect(missing.needs).toContain('ability:chooseEachGraveyardBattlefield');
  });

  test('a blocked line leaves the face with no spell (never half-executed)', () => {
    BLOCKED.clear();
    BLOCKED.add('ability:chooseEachGraveyardBattlefield');
    try {
      expect(read(`${EACH} ${PUT}`, 'sorcery').spell ?? null).toBeNull();
    } finally {
      BLOCKED.clear();
    }
  });

  test('the feature is declared', () => {
    expect(DECLARED_NEEDS).toContain('ability:chooseEachGraveyardBattlefield');
  });
});
