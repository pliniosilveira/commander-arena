// Blame Game deck, the damage group: Fiendish Duo ("If a source would deal damage to an opponent, it deals double that damage to that player instead.") and
// Gisela, Blade of Goldnight (the doubling for an opponent or a permanent an opponent controls, and "prevent half that damage, rounded up" for you and your
// permanents). The first block parses the REAL Oracle text from the golden corpus, whole; the second plays the real lines through `applyAction` with the
// scenario DSL on SYNTHETIC copies (names start with "SYNTHETIC"), plus the near misses the grammar must not read. Pins: CR 614.1a, 615.1, 102.2, 120.3, 616.1.
// The engine's own cases (seats, commander damage, ordering) are in `packages/engine/test/scenario-xx-damage-double-halve.test.ts`.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

const real = (name: string) => {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
};

const BOLT = 'Lightning Bolt';
const DUO_LINE =
  'If a source would deal damage to an opponent, it deals double that damage to that player instead.';
const DOUBLE_LINE =
  'If a source would deal damage to an opponent or a permanent an opponent controls, that source deals double that damage to that player or permanent instead.';
const HALF_LINE =
  'If a source would deal damage to you or a permanent you control, prevent half that damage, rounded up.';

describe('the real cards', () => {
  test('Fiendish Duo is supported, whole', () => {
    const imported = real('Fiendish Duo');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
    expect(imported.definition.faces[0]?.abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'damageDouble', sources: {}, recipients: 'opponentPlayers' },
    });
  });

  test('Gisela, Blade of Goldnight is supported, whole', () => {
    const imported = real('Gisela, Blade of Goldnight');
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(imported.definition)).toEqual([]);
    const abilities = imported.definition.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'damageDouble', sources: {}, recipients: 'opponents' },
    });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'preventDamageAround',
        scope: 'all',
        events: 'dealtToYouAndYourPermanents',
        half: true,
      },
    });
  });
});

describe('the lines', () => {
  test.each([
    ['a source of a controller', DUO_LINE.replace('a source', 'a source you control')],
    ['a source of a color', DUO_LINE.replace('a source', 'a red source')],
    ['only combat damage', DUO_LINE.replace('deal damage', 'deal combat damage')],
    ['triple', DUO_LINE.replace('double', 'triple')],
    ['to you', DUO_LINE.replace('an opponent', 'you')],
    ['the half rounded down', HALF_LINE.replace('up', 'down')],
    ['the half of only you', HALF_LINE.replace(' or a permanent you control', '')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });

  test('the lines lower to the engine effects', () => {
    expect(readAll(DOUBLE_LINE, 'creature').abilities).toEqual([
      {
        kind: 'replacement',
        replacement: { kind: 'damageDouble', sources: {}, recipients: 'opponents' },
      },
    ]);
  });
});

describe('the engine runs the parsed lines', () => {
  const duo: CardDefinition = parsed('SYNTHETIC Parsed Duo', 'Creature — Devil', DUO_LINE, {
    manaCost: '{4}{R}{R}',
    colors: ['R'],
    power: '5',
    toughness: '5',
  });
  const angel: CardDefinition = parsed(
    'SYNTHETIC Parsed Angel',
    'Creature — Angel',
    `${DOUBLE_LINE}\n${HALF_LINE}`,
    { manaCost: '{4}{R}{W}{W}', colors: ['R', 'W'], power: '5', toughness: '5' },
  );

  test('the Duo doubles a Bolt at each opponent, and not at its controller (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(duo)
      .seat(0)
      .battlefield(duo.name, 'Mountain', 'Mountain', 'Mountain')
      .hand(BOLT, BOLT, BOLT)
      .seat(1)
      .seat(2)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.life(2, 34);
    g.expect.life(0, 37);
  });

  test('the Angel doubles damage to an opponent and halves, rounded up, the damage to its controller', () => {
    const g = scenario()
      .define(angel)
      .seat(0)
      .battlefield(angel.name, 'Mountain', 'Mountain')
      .hand(BOLT, BOLT)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast(`${BOLT}[0]`, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.expect.life(1, 34);
    g.expect.life(0, 39);
  });
});
