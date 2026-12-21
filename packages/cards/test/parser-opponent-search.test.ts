// The two lines of Opposition Agent (CR 723.2, 723.5, 701.23, 609.4b) through the whole pipeline: static abilities of the permanent, read only in their exact wording. The engine runs what
// is lowered in convert-grammar-engine-opposition-agent.test.ts and packages/engine/test/scenario-opposition-agent.test.ts.
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const CONTROL = "You control your opponents while they're searching their libraries.";
const EXILE =
  'While an opponent is searching their library, they exile each card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.';

describe('the lines are static abilities of the permanent (CR 604.1)', () => {
  test.each([
    [CONTROL, { kind: 'controlOpponentsSearching' }],
    [
      'You control your opponents while they’re searching their libraries.',
      { kind: 'controlOpponentsSearching' },
    ],
    [EXILE, { kind: 'opponentSearchExiles' }],
  ])('%s', (text, effect) => {
    expect(readAll(text, 'creature').abilities).toEqual([{ kind: 'static', static: effect }]);
  });

  test('both together, as on the real card', () => {
    const parsed = readAll(`${CONTROL}\n${EXILE}`, 'creature');
    expect(parsed.abilities.map((a) => (a.kind === 'static' ? a.static.kind : a.kind))).toEqual([
      'controlOpponentsSearching',
      'opponentSearchExiles',
    ]);
  });
});

describe('near misses are not read', () => {
  test.each([
    "You control an opponent while they're searching their library.",
    "You control each opponent while they're searching their libraries.",
    "You control your opponents while they're searching their libraries until end of turn.",
    'While an opponent is searching their library, they exile each card they find.',
    'While an opponent is searching their library, they exile the first card they find. You may play those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.',
    'While an opponent is searching their library, they exile each card they find. You may cast those cards for as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them.',
    'While an opponent is searching their library, they exile each card they find. You may play those cards this turn, and you may spend mana as though it were mana of any color to cast them.',
  ])('%s', (text) => {
    expect(dropped(text, 'creature')).toMatchObject({ reason: 'unrecognised' });
  });
});
