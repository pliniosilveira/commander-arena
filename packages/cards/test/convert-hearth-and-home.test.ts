// Sword of Hearth and Home, its REAL Oracle text from the golden corpus, through the grammar with no override and played. Pins: CR 603.6a (the card exiled and the land enter at the
// same time), CR 110.2a (under your control), CR 115.6 (no target still searches), CR 608.2b (an illegal target stops the whole ability), CR 111.7 (a token does not come back).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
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

const SWORD = real('Sword of Hearth and Home');
const COURSER = real('Courser of Kruphix');
const HERALD = real('Wall of Omens');
const SWORDS = real('Swords to Plowshares');
const HERD = real('Storm Herd');

const LIBRARY = ['Plains', 'Island', 'Island', 'Island', 'Island'];

/** Grizzly Bears attacks seat 1, unblocked, up to the Sword's trigger. */
function attack(g: ScenarioGame): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 1 } }]);
  g.advanceTo('combatDamage', { block: false });
}

/** Seat 0 attacks seat 1 with a Sword-wielding Grizzly Bears and stops at the trigger's targets. */
function game(setup: { creature?: CardDefinition; controller?: 0 | 1; answer?: CardDefinition }) {
  let s = scenario({ seats: 3 }).define(SWORD);
  if (setup.answer !== undefined) s = s.define(setup.answer);
  if (setup.creature !== undefined) s = s.define(setup.creature);
  let seat = s
    .seat(0)
    .library(...LIBRARY)
    .battlefield('Grizzly Bears')
    .battlefield(SWORD.name, { attachedTo: 'Grizzly Bears' });
  if (setup.creature !== undefined) {
    seat = seat.battlefield(setup.creature.name, { controller: setup.controller ?? 0 });
  }
  let other = seat.seat(1).library(...LIBRARY);
  if (setup.answer !== undefined) other = other.hand(setup.answer.name).battlefield('Plains');
  const g = other
    .seat(2)
    .library(...LIBRARY)
    .build();
  attack(g);
  return g;
}

test('the card is valid', () => {
  expect(validateCard(SWORD)).toEqual([]);
});

describe('Sword of Hearth and Home', () => {
  test('the creature and the basic land enter together: the creature sees the land', () => {
    const g = game({ creature: COURSER });
    g.act(0).chooseTargets(COURSER.name);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.expect.zone(COURSER.name, 'battlefield', { seat: 0 });
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.life(0, 41);
    // CR 603.6a: one event of two entries, not one after the other.
    const entered = g.events.filter((e) => e.kind === 'zoneChanged' && e.toZone === 'battlefield');
    expect(entered).toHaveLength(2);
    expect(entered.every((e) => e.kind === 'zoneChanged' && e.simultaneous === true)).toBe(true);
    g.expect.invariants();
  });

  test('a stolen creature you own comes back under your control', () => {
    const g = game({ creature: HERALD, controller: 1 });
    g.act(0).chooseTargets(HERALD.name);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.expect.zone(HERALD.name, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('with no target it still finds a land', () => {
    const g = game({ creature: COURSER });
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Plains');
    g.passAll();
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    g.expect.life(0, 41);
    g.expect.invariants();
  });

  test('finding no land still brings the creature back', () => {
    const g = game({ creature: HERALD });
    g.act(0).chooseTargets(HERALD.name);
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(HERALD.name, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('a chosen target that is no longer legal stops the whole ability: no search (CR 608.2b)', () => {
    const g = game({ creature: HERALD, answer: SWORDS });
    g.act(0).chooseTargets(HERALD.name);
    g.pass(0);
    g.act(1).cast(SWORDS.name, { targets: [HERALD.name], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.librarySize(0, LIBRARY.length);
    g.expect.invariants();
  });

  test('a token you own stays in exile and does not come back (CR 111.7)', () => {
    const g = scenario({ seats: 3 })
      .define(SWORD)
      .define(HERD)
      .seat(0)
      .life(2)
      .hand(HERD.name)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears')
      .battlefield(SWORD.name, { attachedTo: 'Grizzly Bears' })
      .battlefield(...Array<string>(10).fill('Plains'))
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .build();
    g.act(0).cast(HERD.name, { pay: true });
    g.passAll();
    const pegasus = g.find({ name: 'Pegasus' })[0];
    if (pegasus === undefined) throw new Error('no token');
    attack(g);
    g.act(0).chooseTargets(pegasus.id);
    g.passAll();
    g.act(0).chooseCards('Plains');
    g.passAll();
    expect(g.find({ name: 'Pegasus' })).toHaveLength(1);
    g.expect.invariants();
  });
});
