// Unwinding Clock (issue 80, We Are The Borg): "Untap all artifacts you control during each other player's untap step." The REAL card of the golden
// corpus read through the grammar only, played in a 3-seat game (CR 502.3: each player's untap step untaps that player's permanents; the static
// ability adds the artifacts of its controller to the ones that untap in the step of every other player, once per step). Stand-ins are SYNTHETIC.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const found = cards.find((c) => c.name === 'Unwinding Clock');
if (found === undefined) throw new Error('Unwinding Clock is not in the golden corpus');
const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
const CLOCK = imported.definition;

const FILLER = Array.from({ length: 30 }, () => 'Island');
const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const GADGET = parsed('SYNTHETIC Gadget', 'Artifact', '', { manaCost: '{1}' });
const STUBBORN = parsed(
  'SYNTHETIC Stubborn Gadget',
  'Artifact',
  "~ doesn't untap during your untap step.",
  { manaCost: '{1}' },
);

/** Seat 0 holds the Clock and tapped permanents; it is the end of seat 0's turn 1: the untap steps of seats 1, 2 and then 0 follow. */
function board() {
  return scenario({ seats: 3 })
    .define(CLOCK)
    .define(BEAR)
    .define(GADGET)
    .define(STUBBORN)
    .seat(0)
    .library(...FILLER)
    .battlefield(CLOCK.name, { tapped: true })
    .battlefield(GADGET.name, { tapped: true, label: 'mine' })
    .battlefield(STUBBORN.name, { tapped: true })
    .battlefield(BEAR.name, { tapped: true })
    .battlefield('Plains', { tapped: true })
    .seat(1)
    .library(...FILLER)
    .seat(2)
    .library(...FILLER)
    .battlefield(GADGET.name, { tapped: true, label: 'theirs' })
    .at('end', { active: 0, turn: 1 })
    .build();
}

describe('Unwinding Clock (untap all artifacts you control during each other player’s untap step)', () => {
  test('is read by the grammar and supported', () => {
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
  });

  test('the artifacts of its controller untap in the untap step of the next player, and nothing else', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    g.expect.tapped(CLOCK.name, false);
    g.expect.tapped('mine', false);
    // "Doesn't untap during your untap step" is about the controller's own step: this extra untap still happens (CR 502.3).
    g.expect.tapped(STUBBORN.name, false);
    // A creature and a land are not artifacts.
    g.expect.tapped(BEAR.name, true);
    g.expect.tapped('Plains', true);
    g.expect.invariants();
  });

  test('the Clock does not untap the artifacts of another player', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 'next' }); // seat 1: the artifact of seat 2 stays tapped
    g.expect.tapped('theirs', true);
  });

  test('it untaps in the untap step of each other player, and not as an extra in its own', () => {
    const g = board();
    g.advanceTo('upkeep', { turn: 'next' }); // seat 1
    g.advanceTo('upkeep', { turn: 'next' }); // seat 2
    expect(g.state.turn.activeSeat).toBe(2);
    g.expect.tapped(CLOCK.name, false);
    g.expect.tapped(BEAR.name, true);
    g.advanceTo('upkeep', { turn: 'next' }); // seat 0: the creature and the land untap as usual
    expect(g.state.turn.activeSeat).toBe(0);
    g.expect.tapped(BEAR.name, false);
    g.expect.tapped('Plains', false);
    g.expect.invariants();
  });

  test('an untapped artifact stays untapped and is not reported as untapped', () => {
    const g = scenario({ seats: 3 })
      .define(CLOCK)
      .define(GADGET)
      .seat(0)
      .library(...FILLER)
      .battlefield(CLOCK.name)
      .battlefield(GADGET.name)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('end', { active: 0, turn: 1 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.tapped(GADGET.name, false);
    g.expect.noEvent({ kind: 'untapped', object: g.id(GADGET.name) });
  });
});
