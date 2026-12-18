// Emmara Tandris (Primal Genesis deck, issue 205, group 2), read from its real Oracle text and run by the engine at three seats. Pins: CR 615.1 (a prevention effect applies as the
// damage would be dealt, so it covers noncombat and combat damage alike, Scryfall ruling), the recipients are creature TOKENS the controller controls (a nontoken creature of its
// controller and the tokens of an opponent take damage), and damage dealt at the same time as Emmara herself is lethal to her still prevents the tokens' share (Scryfall ruling).
// The token makers and the sweeper are SYNTHETIC cards through the same grammar.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const EMMARA = real('Emmara Tandris');
const MAKER = parseOnly(
  syntheticCard({
    name: 'SYNTHETIC Bear Maker',
    manaCost: '{G}',
    typeLine: 'Sorcery',
    oracleText: 'Create a 2/2 green Bear creature token.',
  }),
).definition;
const SWEEP = parseOnly(
  syntheticCard({
    name: 'SYNTHETIC Big Sweep',
    manaCost: '{R}',
    typeLine: 'Instant',
    oracleText: 'SYNTHETIC Big Sweep deals 7 damage to each creature.',
  }),
).definition;
const FILLER = Array.from({ length: 14 }, () => 'Island');
const BOLT = 'Lightning Bolt';
const MINE = { name: 'Bear', seat: 0 } as const;
const THEIRS = { name: 'Bear', seat: 1 } as const;

/** Seat 0: Emmara, a Maker and a nontoken Grizzly Bears. Seat 1: a Maker. Seat 2: two Bolts. */
function board(): ScenarioGame {
  const b = scenario({ seats: 3 }).define(EMMARA).define(MAKER).define(SWEEP);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .battlefield(EMMARA.name, { label: 'emmara' })
    .battlefield('Grizzly Bears', { label: 'my bears' })
    .battlefield('Forest')
    .hand(MAKER.name);
  b.seat(1)
    .battlefield('Forest')
    .battlefield('Grizzly Bears', { label: 'their bears' })
    .hand(MAKER.name);
  b.seat(2).battlefield('Mountain', { count: 4 }).hand(BOLT, BOLT, SWEEP.name);
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.act(0).cast(MAKER.name, { pay: true });
  g.passAll();
  return g;
}

/** Seat 1 makes its Bear (a sorcery) on its own turn; the priority is then passed on to seat 2. */
function withTheirBear(): ScenarioGame {
  const g = board();
  g.advanceTo('precombatMain', { turn: 4 });
  g.act(1).cast(MAKER.name, { pay: true });
  g.passAll();
  return g;
}

/** Pass priority until `seat` holds it (the stack is empty, so the others' passes do not end the step before it). */
function priorityTo(g: ScenarioGame, seat: number): void {
  while (g.deciding !== seat) g.pass();
}

describe('Emmara Tandris', () => {
  test('lowers to a prevention of all damage to the tokens the controller controls', () => {
    const text = JSON.stringify(EMMARA.faces[0]?.abilities);
    expect(text).toContain('preventDamageAround');
    expect(text).toContain('dealtToYour');
    expect(text).toContain('"token":true');
  });

  test('noncombat damage to a creature token of its controller is prevented, to a nontoken creature and to an opponent token it is not', () => {
    const g = withTheirBear();
    g.expect.pt(MINE, 2, 2);
    priorityTo(g, 2);
    g.act(2).cast({ name: BOLT, nth: 0 }, { targets: [MINE], pay: true });
    g.passAll();
    g.expect.damage(MINE, 0);
    priorityTo(g, 2);
    g.act(2).cast({ name: BOLT, nth: 0 }, { targets: [THEIRS], pay: true });
    g.passAll();
    g.expect.noObject('Bear', { seat: 1, zone: 'battlefield' });
    g.expect.invariants();
  });

  test('a nontoken creature of its controller dies to the same damage', () => {
    const g = board();
    priorityTo(g, 2);
    g.act(2).cast({ name: BOLT, nth: 0 }, { targets: ['my bears'], pay: true });
    g.passAll();
    g.expect.noObject('Grizzly Bears', { seat: 0, zone: 'battlefield' });
  });

  test('combat damage dealt to a creature token it protects is prevented, and the token still deals its own', () => {
    const g = board();
    g.advanceTo('end');
    g.advanceTo('declareAttackers', { turn: 4, attack: false });
    g.act(1).declareAttackers([{ attacker: 'their bears', target: { player: 0 } }]);
    g.passAll();
    g.act(0).declareBlockers([{ blocker: MINE, attacker: 'their bears' }]);
    g.passAll();
    g.expect.damage(MINE, 0);
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.life(0, 40);
  });

  test('damage dealt at once to Emmara herself, lethal to her, still is prevented for the tokens (CR 615.1)', () => {
    const g = withTheirBear();
    priorityTo(g, 2);
    g.act(2).cast(SWEEP.name, { pay: true });
    g.passAll();
    g.expect.noObject(EMMARA.name, { zone: 'battlefield' });
    g.expect.noObject('Grizzly Bears', { seat: 0, zone: 'battlefield' });
    g.expect.noObject('Bear', { seat: 1, zone: 'battlefield' });
    g.expect.noObject('Grizzly Bears', { seat: 1, zone: 'battlefield' });
    g.expect.zone('Bear', 'battlefield', { seat: 0 });
  });
});
