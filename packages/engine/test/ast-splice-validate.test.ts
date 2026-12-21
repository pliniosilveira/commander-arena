// Validation of the splice keyword (CR 702.47a, 702.47b, 702.47d): what is accepted, and what is refused with a message, never half run. SYNTHETIC cards.
import { describe, expect, test } from 'vitest';
import { type CardDefinition, syntheticCard, validateCard } from '../src/index';

const messages = (card: CardDefinition) => validateCard(card).map((i) => i.message);

/** The splice card with `change` applied to its face. */
function altered(change: Record<string, unknown>): CardDefinition {
  const card = syntheticCard('SYNTHETIC Splice Ritual');
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, faces: [{ ...face, ...change }] } as never;
}

const splice = (cost: unknown, onto = 'Arcane') => ({
  kind: 'keyword',
  keyword: { kind: 'splice', onto, cost },
});
const mana = (...symbols: string[]) => ({ kind: 'mana', symbols });
const ADD = { kind: 'addMana', mana: { kind: 'fixed', mana: ['R', 'R', 'R'] } };

describe('splice onto Arcane', () => {
  test('a splice card whose text is a plain effect is valid', () => {
    for (const name of [
      'SYNTHETIC Splice Ritual',
      'SYNTHETIC Splice Life',
      'SYNTHETIC Splice Study',
    ]) {
      const card = syntheticCard(name);
      expect(messages(card)).toEqual([]);
    }
  });

  test('refuses a quality other than Arcane, a missing, non-mana or X cost, and a second ability', () => {
    expect(messages(altered({ abilities: [splice([mana('1', 'R')], 'Instant')] })).join()).toMatch(
      /onto Arcane/,
    );
    expect(messages(altered({ abilities: [splice([])] })).join()).toMatch(/needs a cost/);
    expect(
      messages(altered({ abilities: [splice([{ kind: 'payLife', amount: 2 }])] })).join(),
    ).toMatch(/mana only/);
    expect(messages(altered({ abilities: [splice([mana('X', 'R')])] })).join()).toMatch(
      /X in a splice cost/,
    );
    expect(
      messages(altered({ abilities: [splice([mana('R')]), splice([mana('U')])] })).join(),
    ).toMatch(/more than one splice/);
  });

  test('refuses spliced text with targets, modes or X (CR 702.47b, 702.47d), never half run', () => {
    const targeted = altered({
      spell: {
        targets: [{ id: 't1', what: { kind: 'anyTarget' } }],
        effect: {
          kind: 'dealDamage',
          amount: 2,
          to: { kind: 'target', id: 't1' },
        },
      },
    });
    expect(messages(targeted).join()).toMatch(/targets, modes or X/);
    expect(messages(altered({ spell: { effect: ADD, x: true } })).join()).toMatch(
      /targets, modes or X/,
    );
  });

  test('refuses a card that is not an instant or a sorcery, has no spell effect, has another ability or has its own costs', () => {
    expect(messages(altered({ types: ['creature'] })).join()).toMatch(/instant or a sorcery/);
    expect(messages(altered({ spell: null })).join()).toMatch(/spell effect to splice/);
    expect(
      messages(
        altered({
          abilities: [splice([mana('1', 'R')]), { kind: 'keyword', keyword: { kind: 'haste' } }],
        }),
      ).join(),
    ).toMatch(/no other ability/);
    expect(messages(altered({ additionalCosts: [{ kind: 'discard', count: 1 }] })).join()).toMatch(
      /no additional or alternative cost/,
    );
  });
});
