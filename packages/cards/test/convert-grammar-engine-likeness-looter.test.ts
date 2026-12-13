// Likeness Looter (Gisa and Geralf deck): the REAL Oracle text of the golden corpus goes through the grammar as a card with no override, is defined in an engine scenario and is played
// through applyAction. Pins: CR 707.2 and 707.9b (the copy has the copiable values of the card, plus flying and the ability that is resolving), CR 613.2a (layer 1, no end).
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function card(name: string, text?: string) {
  const found = GOLDEN.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const [face] = found.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  const source = text === undefined ? found : { ...found, faces: [{ ...face, oracleText: text }] };
  return importCard(fromGoldenCard(source), undefined, NO_OVERRIDES);
}

const LOOTER = 'Likeness Looter';
const BEARS = 'Grizzly Bears'; // 2/2, mana value 2
const ELVES = 'Llanowar Elves'; // 1/1, mana value 1
const FILL = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('Likeness Looter: {X}: becomes a copy of a creature card of your graveyard with mana value X, except it has flying and this ability', () => {
  const imported = card(LOOTER);
  const looter = imported.definition;

  test('the real card reads as supported with no unparsed ability', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
  });

  const start = () =>
    scenario()
      .seat(0)
      .life(20)
      .define(looter)
      .battlefield(LOOTER)
      .battlefield('Forest', 'Forest', 'Forest')
      .graveyard(BEARS, ELVES)
      .library(...FILL)
      .seat(1)
      .life(20)
      .graveyard('Serra Angel')
      .library(...FILL)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  // The index of the third printed ability (flying, the loot, the copy).
  const COPY = { ability: 2 } as const;

  test('X = 2: it becomes a Grizzly Bears with flying, and the card stays in the graveyard (CR 707.9b)', () => {
    const g = start();
    g.act(0).activate(LOOTER, { ...COPY, x: 2, targets: [BEARS], pay: true });
    g.passAll();
    g.expect.derived(LOOTER, { types: ['creature'], subtypes: ['Bear'], keywords: ['flying'] });
    g.expect.pt(LOOTER, 2, 2);
    g.expect.zone(BEARS, 'graveyard', { seat: 0, count: 1 });
    g.expect.invariants();
  });

  test('it has this ability still: it can copy again, and the effect has no end', () => {
    const g = start();
    g.act(0).activate(LOOTER, { ...COPY, x: 2, targets: [BEARS], pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(LOOTER, 2, 2);
  });

  test('the card must have mana value X and be in your graveyard', () => {
    const wrongX = start();
    expect(() =>
      wrongX.act(0).activate(LOOTER, { ...COPY, x: 1, targets: [BEARS], pay: true }),
    ).toThrow();
    const theirs = start();
    expect(() =>
      theirs.act(0).activate(LOOTER, { ...COPY, x: 5, targets: ['Serra Angel'], pay: true }),
    ).toThrow();
  });
});

describe('texts that are not Likeness Looter are dropped, never half run (SYNTHETIC)', () => {
  const lines = [
    '{X}: ~ becomes a copy of target creature card in your graveyard with mana value X until end of turn, except it has flying and this ability. Activate only as a sorcery.',
    '{X}: ~ becomes a copy of target creature card in a graveyard with mana value X, except it has flying and this ability. Activate only as a sorcery.',
    '{X}: ~ becomes a copy of target creature card in your graveyard with mana value X, except it has flying. Activate only as a sorcery.',
  ];
  for (const text of lines) {
    test(text, () => {
      expect(card(LOOTER, text).support.status).toBe('unsupported');
    });
  }
});
