// Validation of the two costs and effect added for the Deathdancer Xira deck (issue 247, group 1): a buyback that sacrifices (CR 702.27a) and a color change to the chosen
// color (CR 105.3, 613.1e); and a payment whose effect is the payer's (Chain Lightning, CR 707.10).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type CardDefinition, validateCard } from '../src/index';

const sacrificeLand = { kind: 'sacrifice' as const, what: { types: ['land' as const] } };

function sorcery(extra: Record<string, unknown>, effect?: unknown): CardDefinition {
  return singleFace({
    name: 'SYNTHETIC Probe',
    manaCost: ['1'],
    types: ['sorcery'],
    colors: [],
    colorIdentity: [],
    oracleText: 'test',
    abilities: [],
    spell: { effect: (effect ?? { kind: 'draw', player: { kind: 'you' }, count: 1 }) as never },
    ...extra,
  });
}

const messages = (card: CardDefinition): string =>
  validateCard(card)
    .map((i) => i.message)
    .join('\n');

describe('a buyback that sacrifices', () => {
  const buyback = { kind: 'keyword', keyword: { kind: 'buyback', cost: [sacrificeLand] } };

  test('is accepted alone', () => {
    expect(messages(sorcery({ abilities: [buyback] }))).toBe('');
  });

  test('is refused with another sacrifice in the cost of the spell', () => {
    expect(messages(sorcery({ abilities: [buyback], additionalCosts: [sacrificeLand] }))).toContain(
      'a buyback sacrifice with another sacrifice',
    );
  });

  test('sacrifices one permanent of a kind, never itself or a count', () => {
    for (const cost of [
      { kind: 'sacrifice', what: { kind: 'this' } },
      { ...sacrificeLand, count: 2 },
    ]) {
      const bad = { kind: 'keyword', keyword: { kind: 'buyback', cost: [cost] } };
      expect(messages(sorcery({ abilities: [bad] }))).not.toBe('');
    }
  });
});

describe('setColors of the chosen color', () => {
  const set = (extra: Record<string, unknown>) => ({
    kind: 'setColors',
    objects: { kind: 'each', filter: { types: ['creature'] } },
    colors: [],
    chosenColor: true,
    duration: 'untilEndOfTurn',
    ...extra,
  });
  const after = (e: unknown) => ({ kind: 'sequence', effects: [{ kind: 'chooseColor' }, e] });

  test('needs a color chosen in the same resolution', () => {
    expect(messages(sorcery({}, after(set({}))))).toBe('');
    expect(messages(sorcery({}, set({})))).toContain('chosen color');
  });

  test('names no color of its own', () => {
    expect(messages(sorcery({}, after(set({ colors: ['U'] }))))).toContain('chosenColor');
    expect(messages(sorcery({}, after(set({ additive: true }))))).toContain('chosenColor');
  });
});

describe('a payment run as the payer', () => {
  const offer = (extra: Record<string, unknown>) => ({
    kind: 'mayPay',
    cost: [{ kind: 'mana', symbols: ['R'] }],
    runsAs: 'payer',
    effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    ...extra,
  });
  const card = (effect: unknown) =>
    sorcery({ spell: { targets: [{ id: 't1', what: { kind: 'anyTarget' } }], effect } });
  const target = { kind: 'target', id: 't1' };
  const ofIt = { kind: 'controllerOf', of: target };

  test('by the target player or the controller of the target: one player', () => {
    expect(messages(card(offer({ by: { kind: 'all', of: [target, ofIt] } })))).toBe('');
  });

  test('needs `by`, and `by` must name one player', () => {
    expect(messages(card(offer({})))).toContain('only with `by`');
    const two = { kind: 'all', of: [{ kind: 'you' }, ofIt] };
    expect(messages(card(offer({ by: two })))).toContain('reads one player');
  });
});
