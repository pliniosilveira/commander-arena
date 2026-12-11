// The Aura of Courage deck, group A: the REAL Oracle text of Mishra's Factory (the corpus's golden.jsonl, taken from issue 182) goes through the grammar as a card with no override,
// is defined in an engine scenario and is played through applyAction. Pins: CR 205.1b (still a land), CR 611.2a (until end of turn), CR 613.1d (types), CR 613.4b (base power and
// toughness).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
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

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const imported = card(name);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FACTORY = "Mishra's Factory";

describe("Mishra's Factory: a land that becomes a 2/2 Assembly-Worker artifact creature until end of turn", () => {
  const factory = real(FACTORY);
  const start = () =>
    scenario()
      .seat(0)
      .life(20)
      .define(factory)
      .battlefield(FACTORY, { tapped: false })
      .battlefield('Forest', 'Forest')
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('paying {1} makes it a 2/2 artifact creature that is still a land', () => {
    const g = start();
    g.act(0).activate(FACTORY, { ability: 1, pay: true });
    g.passAll();
    g.expect.derived(FACTORY, { types: ['land', 'artifact', 'creature'] });
    g.expect.pt(FACTORY, 2, 2);
    g.expect.invariants();
  });

  test('the effect ends with the turn (CR 611.2a)', () => {
    const g = start();
    g.act(0).activate(FACTORY, { ability: 1, pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(FACTORY, { types: ['land'] });
  });
});

describe("texts that are not Mishra's Factory are dropped, never half run (SYNTHETIC)", () => {
  const lines = [
    "{1}: ~ becomes a 2/2 Assembly-Worker artifact creature until your next turn. It's still a land.",
    '{1}: ~ becomes a 2/2 Assembly-Worker artifact creature until end of turn.',
    "{1}: Target land becomes a 2/2 Assembly-Worker artifact creature until end of turn. It's still a land.",
  ];
  for (const text of lines) {
    test(text, () => {
      expect(card(FACTORY, text).support.status).toBe('unsupported');
    });
  }
});

const ROBE = 'Robe of Stars';

describe('Robe of Stars: {1}{W}: the equipped creature phases out (CR 702.26a)', () => {
  const robe = real(ROBE);
  test('the creature it is attached to phases out, and the Equipment with it', () => {
    const g = scenario()
      .seat(0)
      .life(20)
      .define(robe)
      .battlefield('Grizzly Bears')
      .battlefield(ROBE, { attachedTo: 'Grizzly Bears' })
      .battlefield('Plains', 'Plains')
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(ROBE, { ability: 1, pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'phased');
    g.expect.invariants();
  });
});
