// The wordings of the Mind Seize deck, group B (issue 239): each line is read and lowered to what the engine runs (the engine runs those nodes in
// scenario-xx-mind-seize-b.test.ts and the copy scenarios). The card names are SYNTHETIC. Pins: CR 101.4, 122.1, 702.16k, 702.61a, 707.10, 607.2a.
import { describe, expect, test } from 'vitest';
import { read, readAll } from './parser-p5-helpers';

describe('Eye of Doom', () => {
  test('each player chooses and counters', () => {
    const { abilities } = readAll(
      'When ~ enters, each player chooses a nonland permanent and puts a doom counter on it.',
      'artifact',
    );
    expect(abilities).toMatchObject([
      {
        kind: 'triggered',
        effect: {
          kind: 'eachPlayerChoosesCounter',
          filter: { zone: 'battlefield', notTypes: ['land'] },
          counter: 'doom',
        },
      },
    ]);
  });
});

describe('True-Name Nemesis', () => {
  test('protection from the chosen player is a static grant to itself', () => {
    const { abilities } = readAll(
      'As ~ enters, choose a player.\n~ has protection from the chosen player.',
      'creature',
    );
    expect(abilities).toMatchObject([
      { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'player' } },
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: { kind: 'this' },
          keyword: { kind: 'protection', from: 'chosenPlayer' },
        },
      },
    ]);
  });
});

describe('Molten Disaster', () => {
  test('split second only when kicked', () => {
    const { abilities } = readAll('Kicker {R}\nIf ~ was kicked, it has split second.', 'sorcery');
    expect(abilities).toContainEqual({
      kind: 'keyword',
      keyword: { kind: 'splitSecond', onlyKicked: true },
    });
  });
});

describe("Jeleva, Nephalia's Scourge", () => {
  const TEXT =
    'When ~ enters, each player exiles the top X cards of their library, where X is the amount of mana spent to cast ~.\nWhenever ~ attacks, you may cast an instant or sorcery spell from among cards exiled with ~ without paying its mana cost.';

  test('every player exiles the cards, linked, and the attack casts among them', () => {
    const { abilities } = readAll(TEXT, 'creature');
    expect(abilities).toMatchObject([
      {
        effect: {
          kind: 'exileTop',
          count: { kind: 'manaSpent' },
          from: { kind: 'eachPlayer' },
          linked: true,
        },
      },
      {
        effect: {
          kind: 'castFree',
          objects: { kind: 'linkedExile' },
          filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
        },
      },
    ]);
  });

  test('the mana spent is not read where the permanent did not enter', () => {
    const parsed = read(
      'Whenever a creature attacks, each player exiles the top X cards of their library, where X is the amount of mana spent to cast ~.',
      'creature',
    );
    expect(parsed.unparsed).toHaveLength(1);
  });
});

describe('Echo Mage', () => {
  test('copies twice a spell of anybody, with new targets', () => {
    const { abilities } = readAll(
      '{U}{U}, {T}: Copy target instant or sorcery spell twice. You may choose new targets for the copies.',
      'creature',
    );
    expect(abilities).toMatchObject([
      { kind: 'activated', effect: { kind: 'copySpell', newTargets: 'may', count: 2 } },
    ]);
  });
});
