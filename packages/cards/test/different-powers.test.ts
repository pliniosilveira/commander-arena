// The cards of "different powers" (CR 208.1, 608.2d): Celebrate the Harvest, Celestial Judgment, Sigarda's Vanguard and Sigardian Zealot are read by the parser, with no override, into
// the engine's `chooseObjects.differentPowers` and `differentPowersAmong`. The Oracle text is the golden corpus's.
import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CARDS = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function imported(name: string) {
  const card = CARDS.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the corpus`);
  const result = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  return { result, json: JSON.stringify(result.definition) };
}

describe.each([
  'Celebrate the Harvest',
  'Celestial Judgment',
  "Sigarda's Vanguard",
  'Sigardian Zealot',
])('%s', (name) => {
  test('is supported with no unparsed text', () => {
    const { result } = imported(name);
    expect(result.support.status).toBe('supported');
    expect(result.support.unparsed).toEqual([]);
  });
});

describe('the engine nodes', () => {
  test('Celebrate the Harvest searches for up to the number of different powers among your creatures', () => {
    const { json } = imported('Celebrate the Harvest');
    expect(json).toContain(
      '"maxAmount":{"kind":"differentPowersAmong","filter":{"types":["creature"],"controller":"you"}}',
    );
  });
  test('Celestial Judgment chooses one creature of each power, then destroys the others', () => {
    const { json } = imported('Celestial Judgment');
    expect(json).toContain('"exactly":true,"differentPowers":true');
    expect(json).toContain('"except":{"kind":"chosen","id":"perPower"}');
  });
  test("Sigarda's Vanguard chooses any number of creatures with different powers on both triggers", () => {
    const { json } = imported("Sigarda's Vanguard");
    expect(json.match(/"anyNumber":true,"differentPowers":true/g)).toHaveLength(2);
    expect(json).toContain('"keyword":{"kind":"doubleStrike"}');
  });
  test("Sigardian Zealot's X is the Zealot's power, and the creatures chosen gain vigilance", () => {
    const { json } = imported('Sigardian Zealot');
    expect(json).toContain('"power":{"kind":"powerOf","of":{"kind":"this"}}');
    expect(json).toContain('"keyword":{"kind":"vigilance"}');
  });
});
