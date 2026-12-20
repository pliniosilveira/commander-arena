// Eldrazi Unbound deck (issue 130), group D: counters, amounts and conditions. The lines are the real Oracle text of the acceptance cards of the golden corpus (names replaced by ~) read
// through the whole pipeline; the other lines are SYNTHETIC siblings and near misses the grammar must not read.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

describe('the cards read as a whole from their real Oracle text', () => {
  const golden = parseGolden(
    readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
  );
  test.each(["Investigator's Journal", 'Myriad Construct', 'Sea Gate Wreckage'])(
    '%s is supported',
    (name) => {
      const card = golden.find((c) => c.name === name);
      if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
      const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
      expect(imported.support.unparsed).toEqual([]);
      expect(imported.support.status).toBe('supported');
    },
  );
});

describe('"enters with a number of suspect counters on it equal to the greatest number of creatures a player controls" (Investigator\'s Journal, CR 614.12, 109.4)', () => {
  test('the real line: the most creatures any one player controls, any player counted', () => {
    const parsed = readAll(
      '~ enters with a number of suspect counters on it equal to the greatest number of creatures a player controls.',
      'artifact',
    );
    expect(parsed.abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersWithCounters',
          counter: 'suspect',
          count: {
            kind: 'greatestCountOfAnOpponent',
            filter: { types: ['creature'] },
            anyPlayer: true,
          },
        },
      },
    ]);
  });

  test('a plural kind only, and "a player controls" ends the sentence (SYNTHETIC near misses)', () => {
    const lines = [
      '~ enters with a number of suspect counters on it equal to the greatest number of creature a player controls.',
      '~ enters with a number of suspect counters on it equal to the greatest number of creatures a player controls and draw a card.',
      '~ enters with a number of suspect counters on it equal to the greatest number of creatures a player',
      '~ enters with a number of suspect counters on it equal to the greatest number of creatures you control.',
    ];
    for (const line of lines) expect(dropped(line, 'artifact')).toBeDefined();
  });

  test('"an opponent controls" keeps its older meaning for a cost reduction (SYNTHETIC)', () => {
    const parsed = readAll(
      '~ enters with a number of suspect counters on it equal to the greatest number of creatures an opponent controls.',
      'artifact',
    );
    expect(JSON.stringify(parsed.abilities)).not.toContain('anyPlayer');
  });
});

describe('"If ~ was kicked, it enters with a +1/+1 counter on it for each nonbasic land your opponents control" (Myriad Construct, CR 702.33d, 614.1c)', () => {
  test('the real line: counters only if kicked, counted among the lands of the opponents', () => {
    const parsed = readAll(
      'If ~ was kicked, it enters with a +1/+1 counter on it for each nonbasic land your opponents control.',
      'creature',
    );
    expect(parsed.abilities).toHaveLength(1);
    const [ability] = parsed.abilities;
    expect(ability).toMatchObject({
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: '+1/+1', onlyIfKicked: true },
    });
    const text = JSON.stringify(ability);
    expect(text).toContain('"countOf"');
    expect(text).toContain('"controller":"opponent"');
    expect(text).toContain('"notSupertypes":["basic"]');
  });

  test('a kicked fixed count still reads (SYNTHETIC)', () => {
    const parsed = readAll('If ~ was kicked, it enters with two +1/+1 counters on it.', 'creature');
    expect(parsed.abilities).toEqual([
      {
        kind: 'replacement',
        replacement: {
          kind: 'entersWithCounters',
          counter: '+1/+1',
          count: 2,
          onlyIfKicked: true,
        },
      },
    ]);
  });

  test('another condition, or two counters for each, stays unread (SYNTHETIC)', () => {
    expect(
      dropped(
        'If you control a Dragon, it enters with a +1/+1 counter on it for each land you control.',
        'creature',
      ),
    ).toBeDefined();
    expect(
      dropped(
        'If ~ was kicked, it enters with two +1/+1 counters on it for each land you control.',
        'creature',
      ),
    ).toBeDefined();
  });
});

describe('"Activate only if you have no cards in hand" (Sea Gate Wreckage, CR 402.1, 602.5b)', () => {
  test('the real line: an activated ability that works only with an empty hand', () => {
    const parsed = readAll(
      '{2}{C}, {T}: Draw a card. Activate only if you have no cards in hand.',
      'land',
    );
    expect(parsed.abilities).toHaveLength(1);
    const text = JSON.stringify(parsed.abilities[0]);
    expect(text).toContain('"activateOnlyIf"');
    expect(text).toContain('"amountIs"');
    expect(text).toContain('"atMost"');
  });

  test('another player, "your hand" and a bare "no cards" stay unread (SYNTHETIC)', () => {
    for (const tail of [
      // "An opponent has no cards in hand" is read since Guul Draz Specter (`condition.opponent-has-cards-in-hand`); "in their hand" is not.
      'Activate only if an opponent has no cards in their hand.',
      'Activate only if you have no cards in your hand.',
      'Activate only if you have no cards.',
    ]) {
      expect(dropped(`{2}, {T}: Draw a card. ${tail}`, 'land')).toBeDefined();
    }
  });
});
