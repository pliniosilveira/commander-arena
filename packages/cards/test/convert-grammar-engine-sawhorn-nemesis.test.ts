// Sawhorn Nemesis (issue 116), the REAL card of the golden corpus read through the grammar only: "As this creature enters, choose a player." and "If a source would deal damage to the
// chosen player or a permanent they control, it deals double that damage instead." (CR 614.12a the choice as it enters, CR 607.2d what reads it, CR 614.1a, CR 120.3: the same source
// deals the doubled damage). Played at 3 seats: only the chosen player and their permanents are affected, whoever controls the source. The CR text was not available here: the rules are
// cited as the code and docs already cite them.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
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

const nemesis = real('Sawhorn Nemesis');
const NAME = nemesis.name;
const BOLT = 'Lightning Bolt';
const ANGEL = 'Serra Angel';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

/** Seat 0 casts the Nemesis and chooses `chosen`; seat 1 has a Serra Angel, seat 2 a Grizzly Bears. */
const game = (chosen: 0 | 1 | 2) => {
  const b = scenario({ seats: 3 }).define(nemesis).at('precombatMain', { active: 0, turn: 2 });
  b.seat(0)
    .hand(NAME, BOLT, BOLT)
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Plains', 'Plains', 'Plains')
    .library(...FILLER);
  b.seat(1)
    .battlefield(ANGEL)
    .library(...FILLER);
  b.seat(2)
    .battlefield('Grizzly Bears')
    .library(...FILLER);
  const g = b.build();
  g.act(0).cast(NAME, { pay: true });
  g.passAll();
  g.act(0).chooseOption(`seat:${chosen}`);
  return g;
};

test('the card is valid and says what the engine runs', () => {
  expect(validateCard(nemesis)).toEqual([]);
  expect(nemesis.faces[0]?.abilities).toMatchObject([
    { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'player' } },
    { kind: 'replacement', replacement: { kind: 'damageDouble', recipients: 'chosenPlayer' } },
  ]);
});

test('damage to the chosen player is doubled, whoever deals it (the controller of the Nemesis too)', () => {
  const g = game(1);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  g.expect.life(1, 34);
  g.expect.life(0, 40);
  g.expect.life(2, 40);
});

test('damage to a permanent the chosen player controls is doubled (a 4/4 dies to a Bolt)', () => {
  const g = game(1);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ name: ANGEL }], pay: true });
  g.passAll();
  g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
});

test('another player and their permanents are not affected', () => {
  const g = game(1);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
  g.passAll();
  g.expect.life(2, 37);
  g.expect.life(1, 40);
});

test('choosing another player moves the doubling: the first one is no longer doubled', () => {
  const g = game(2);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 1 }], pay: true });
  g.passAll();
  g.expect.life(1, 37);
  g.act(0).cast(`${BOLT}[0]`, { targets: [{ player: 2 }], pay: true });
  g.passAll();
  g.expect.life(2, 34);
  g.expect.invariants();
});
