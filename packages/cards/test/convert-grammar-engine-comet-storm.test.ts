// Arm for Battle deck (issue 193), group G2: the REAL Comet Storm of the golden corpus, read through the grammar only (no override) and played through applyAction at a table of three seats,
// so the targets are spread across opponents, never read for one. Pins: CR 702.33c (Multikicker: the cost is paid any number of times, the kicks counted), CR 601.2b-c (the kicks are
// announced with X, then one target and one more for each kick are chosen), CR 115.3 (a target is chosen once), CR 120.3 (damage), CR 608.2b (the targets still legal are dealt the damage).
// Rulings 2010-03-01: the number of targets is one more than the kicks; X 4 with two kicks costs {6}{R}{R}; any legal target at resolution is dealt the damage. The creatures that stand in
// for the board are real engine fixtures.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parseOnly, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4
const ELVES = 'Llanowar Elves'; // 1/1
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 8 }, () => 'Plains');

const storm = real('Comet Storm');

test('Comet Storm is valid: Multikicker and one slot of any target counted by the kicks, X damage to each', () => {
  expect(validateCard(storm)).toEqual([]);
  const face = storm.faces[0];
  expect(face?.abilities).toContainEqual({
    kind: 'keyword',
    keyword: { kind: 'multikicker', cost: [{ kind: 'mana', symbols: ['1'] }] },
  });
  expect(face?.spell).toMatchObject({
    x: true,
    targets: [{ id: 't1', what: { kind: 'anyTarget' }, countKicks: true }],
    effect: { kind: 'dealDamage', amount: { kind: 'x' }, to: { kind: 'target', id: 't1' } },
  });
});

describe('the wording is read only as the card says it', () => {
  const read = (text: string, type: 'Instant' | 'Sorcery' = 'Instant') =>
    parseOnly(
      spellCard('SYNTHETIC Kick Reader', `Multikicker {1}\n${text}`, {
        type,
        manaCost: '{X}{R}{R}',
      }),
    ).support.status;
  const SAME =
    'Choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them.';

  test('a spell with the wording and a multikicker is read', () => {
    expect(read(SAME.replace(/~/g, 'SYNTHETIC Kick Reader'))).toBe('supported');
  });

  test.each([
    ['a creature instead of any target', SAME.replace('any target', 'target creature')],
    ['no kicks', SAME.replace(' for each time ~ was kicked', '')],
    ['another amount of targets', SAME.replace('each of them', 'one of them')],
    ['the damage of a number the text does not give', SAME.replace('X damage', 'damage')],
  ])('not read: %s', (_name, text) => {
    expect(read(text.replace(/~/g, 'SYNTHETIC Kick Reader'))).not.toBe('supported');
  });

  test('without a multikicker the kicks are no number: the card is not supported', () => {
    const card = spellCard(
      'SYNTHETIC Kick Reader',
      'Choose any target, then choose another target for each time ~ was kicked. ~ deals X damage to each of them.'.replace(
        /~/g,
        'SYNTHETIC Kick Reader',
      ),
      { manaCost: '{X}{R}{R}' },
    );
    expect(parseOnly(card).support.status).not.toBe('supported');
  });
});

describe('Comet Storm: X damage to each of one target and one more for each time it was kicked', () => {
  const board = () =>
    scenario({ seats: 3 })
      .define(storm)
      .seat(0)
      .library(...LIBRARY)
      .hand(storm.name)
      .battlefield('Mountain', { count: 9 })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield(SPIDER, { label: 'a1' })
      .battlefield(ELVES, { label: 'a2' })
      .seat(2)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .at('precombatMain', { active: 0 })
      .build();

  test('X = 4 and two kicks: {6}{R}{R}, three different targets across two opponents each take 4', () => {
    const g = board();
    g.act(0).cast(storm.name, { kicks: 2, x: 4, targets: ['a1', 'b1', { player: 2 }], pay: true });
    g.expect.stack([storm.name]);
    expect(g.object({ name: storm.name, zone: 'stack' }).stack).toMatchObject({ kicks: 2, x: 4 });
    g.passAll();
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.life(2, 36);
    g.expect.life(1, 40);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('unkicked it is one target, kicked once two, and the engine asks for exactly that many', () => {
    for (const kicks of [0, 1, 3]) {
      const g = board();
      g.act(0).cast(storm.name, { kicks, x: 1 });
      const d = g.state.pending;
      if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
      expect(d.specs[0], `kicks ${kicks}`).toMatchObject({ min: kicks + 1, max: kicks + 1 });
    }
  });

  test('the same target twice, or one too few or too many, is refused (CR 115.3)', () => {
    const g = board();
    expect(() =>
      g.act(0).cast(storm.name, { kicks: 1, x: 1, targets: ['a1', 'a1'], pay: true }),
    ).toThrow();
    expect(() =>
      g.act(0).cast(storm.name, { kicks: 1, x: 1, targets: ['a1'], pay: true }),
    ).toThrow();
    expect(() =>
      g.act(0).cast(storm.name, { kicks: 1, x: 1, targets: ['a1', 'a2', 'b1'], pay: true }),
    ).toThrow();
  });

  test('a target that is gone when it resolves is skipped, the others are still dealt the damage', () => {
    const g = board();
    g.act(0).cast(storm.name, { kicks: 2, x: 2, targets: ['a2', 'b1', { player: 1 }], pay: true });
    g.pass(0);
    g.act(1).cast(BOLT, { targets: ['a2'], pay: true });
    g.passAll();
    g.expect.zone(ELVES, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.life(1, 38);
    g.expect.invariants();
  });
});
