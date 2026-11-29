// Unleash (CR 702.98a), "for each attacking creature" and a land card with morph (CR 702.37a), read by the grammar. The lines are the Oracle text of Tesak, Judith's Hellhound
// and Zoetic Cavern with the name replaced by ~ (the reminder text is stripped before a line is read); the sibling lines are SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { syntheticCard } from './convert-helpers';
import { dropped, readAll } from './parser-p5-helpers';

describe('Unleash, printed and granted to a group (CR 702.98a)', () => {
  test('the printed keyword, alone and in a list', () => {
    expect(readAll('Unleash', 'creature', ['Elemental']).abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'unleash' } },
    ]);
    expect(readAll('Flying, unleash', 'creature', ['Elemental']).abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'flying' } },
      { kind: 'keyword', keyword: { kind: 'unleash' } },
    ]);
  });

  test('"Other Dogs you control have unleash." is a grant to the other Dogs of the controller', () => {
    const parsed = readAll('Other Dogs you control have unleash.', 'creature', ['Dog']);
    expect(parsed.abilities).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: {
            kind: 'filter',
            filter: { subtypes: ['Dog'], controller: 'you' },
            other: true,
          },
          keyword: { kind: 'unleash' },
        },
      },
    ]);
  });

  test('a grant of unleash for a turn is not read: it applies as a permanent enters, so nothing is left to choose later', () => {
    expect(dropped('~ gains unleash until end of turn.', 'creature', ['Dog'])).not.toEqual([]);
  });
});

describe('"Whenever ~ attacks, add {R} for each attacking creature." (CR 508.1k, 106.1)', () => {
  test('the mana is counted over every attacking creature, whoever controls it', () => {
    const parsed = readAll('Whenever ~ attacks, add {R} for each attacking creature.', 'creature', [
      'Elemental',
      'Dog',
    ]);
    expect(parsed.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: {
          kind: 'addMana',
          mana: {
            kind: 'fixed',
            mana: ['R'],
            times: { kind: 'countOf', filter: { types: ['creature'], attacking: true } },
          },
        },
      },
    ]);
  });
});

describe('a land card with morph (CR 702.37a)', () => {
  test('"Morph {2}" on a land is the morph alternative cost of the face', () => {
    const parsed = readAll('{T}: Add {C}.\nMorph {2}', 'land');
    expect(parsed.alternativeCosts).toEqual([
      { kind: 'morph', cost: [{ kind: 'mana', symbols: ['2'] }] },
    ]);
  });

  test('a SYNTHETIC land with morph is supported: the card is valid (cast face down as a creature)', () => {
    const card = importCard(
      syntheticCard({
        name: 'SYNTHETIC Morph Land',
        typeLine: 'Land',
        oracleText: '{T}: Add {C}.\nMorph {2}',
      }),
    );
    expect(card.support.reasons).toEqual([]);
    expect(card.support.status).toBe('supported');
  });

  test('morph on a card that is neither a creature nor a land is still refused', () => {
    const card = importCard(
      syntheticCard({
        name: 'SYNTHETIC Morph Sorcery',
        typeLine: 'Sorcery',
        manaCost: '{1}{R}',
        oracleText: 'Draw a card.\nMorph {2}',
      }),
    );
    expect(card.support.status).toBe('unsupported');
  });
});
