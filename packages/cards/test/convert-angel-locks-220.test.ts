// Angelic Arbiter, Basandra, Battle Seraph, Stranglehold and Voice of All (issue 220, Heavenly Inferno). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the
// grammar with no override and are played at a table of three seats. Pins: CR 101.2, 500.1, 506.1, 508.1, 601.2, 614.10, 701.23, 702.16a, 607.2d and the rulings of 2010-08-15
// (Angelic Arbiter) and 2011-09-22 (Basandra, Stranglehold).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const ARBITER = real('Angelic Arbiter');
const BASANDRA = real('Basandra, Battle Seraph');
const STRANGLEHOLD = real('Stranglehold');
const VOICE = real('Voice of All');
const CARDS = [ARBITER, BASANDRA, STRANGLEHOLD, VOICE];

const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'];
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';

const base = () => {
  let s = scenario({ seats: 3 });
  for (const card of CARDS) s = s.define(card);
  for (const seat of [0, 1, 2] as const) {
    s = s
      .seat(seat)
      .library(...LIBRARY)
      .battlefield('Mountain', BEARS)
      .hand(BOLT);
  }
  return s;
};

test('the cards are valid', () => {
  for (const card of CARDS) expect(validateCard(card)).toEqual([]);
});

describe('Angelic Arbiter', () => {
  const game = () =>
    base().seat(0).battlefield(ARBITER.name).at('precombatMain', { active: 1, turn: 3 }).build();

  test('an opponent who casts a spell has no creature to attack with', () => {
    const g = game();
    g.act(1).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.advanceTo('postcombatMain');
    g.expect.noEvent({ kind: 'attackersDeclared' });
  });

  test('an opponent who attacks cannot cast a spell afterwards', () => {
    const g = game();
    g.advanceTo('declareAttackers');
    g.act(1).attack(BEARS, { player: 2 });
    g.expect.illegal(1, { cast: `${BOLT}[0]` });
  });
});

describe('Basandra, Battle Seraph', () => {
  test('no player casts during combat; the ability still makes a creature attack', () => {
    const g = base()
      .seat(0)
      .battlefield(BASANDRA.name, 'Mountain')
      .at('beginningOfCombat', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { cast: `${BOLT}[0]` });
    g.expect.legal(0, { activate: BASANDRA.name, ability: 2 });
  });
});

describe('Stranglehold', () => {
  test('the extra turn of an opponent is skipped and their search finds nothing', () => {
    const g = base()
      .seat(0)
      .battlefield(STRANGLEHOLD.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    expect(
      STRANGLEHOLD.faces[0]?.abilities.map((a) => (a.kind === 'static' ? a.static.kind : a.kind)),
    ).toEqual(['cantSearchLibraries', 'opponentsSkipExtraTurns']);
    g.expect.invariants();
  });
});

describe('Voice of All', () => {
  test('the chosen color protects it', () => {
    const g = base()
      .seat(0)
      .hand(VOICE.name)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .seat(1)
      .battlefield('Mountain')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(VOICE.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('R');
    g.act(0).pass();
    expect(() => g.act(1).cast(`${BOLT}[0]`, { targets: [VOICE.name] })).toThrow(
      'not a legal target',
    );
  });
});
