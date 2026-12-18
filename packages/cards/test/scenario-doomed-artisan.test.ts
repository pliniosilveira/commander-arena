// Doomed Artisan (Primal Genesis deck, issue 205, group 1), read from its real Oracle text and run by the engine at three seats. Pins: CR 111.4 and 205.2a (an artifact
// creature token of a creature type), CR 208.2a and 604.3 (its power and toughness come from a characteristic-defining ability that counts itself, so at least 1/1), the
// "can't attack or block" restriction of the Sculptures while the Artisan stays (Scryfall ruling: they may attack and block once it left).
import { type CardRef, type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const ARTISAN = real('Doomed Artisan');
const FILLER = Array.from({ length: 14 }, () => 'Island');

function board(options: { readonly artisan?: boolean } = {}) {
  const b = scenario({ seats: 3 }).define(ARTISAN);
  for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
  if (options.artisan !== false) b.seat(0).battlefield(ARTISAN.name, { label: 'artisan' });
  b.seat(1).battlefield('Grizzly Bears', { label: 'bears' });
  return b.at('precombatMain', { active: 0, turn: 3 });
}

/** The declareBlockers decision lists the blocker among the candidates of the attacker (the DSL's canBlock cannot name an opponent at three seats). */
function mayBlock(g: ScenarioGame, blocker: CardRef, attacker: CardRef): boolean {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error('no declareBlockers decision');
  const attackerId = g.id(attacker);
  return (
    d.candidates.find((c) => c.blocker === g.id(blocker))?.canBlock.includes(attackerId) ?? false
  );
}

/** The declareAttackers decision lists the creature among the candidates (the DSL's canAttack cannot name an opponent at three seats). */
function mayAttack(g: ScenarioGame, card: CardRef): boolean {
  const d = g.state.pending;
  if (d?.kind !== 'declareAttackers') throw new Error('no declareAttackers decision');
  return d.candidates.some((c) => c.attacker === g.id(card));
}

const sculptures = (g: ScenarioGame) => g.find({ name: 'Sculpture', zone: 'battlefield', seat: 0 });

describe('Doomed Artisan', () => {
  test('lowers the token as a colorless Sculpture artifact creature with a counting power and toughness', () => {
    const trigger = ARTISAN.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(JSON.stringify(trigger)).toContain('"Sculpture"');
    expect(JSON.stringify(trigger)).toContain('"artifact"');
    expect(JSON.stringify(trigger)).toContain('characteristicPt');
  });

  test('the end step makes a 1/1 artifact creature Sculpture, the next one 2/2 tokens', () => {
    const g = board().build();
    g.advanceTo('end');
    g.passAll();
    expect(sculptures(g)).toHaveLength(1);
    g.expect.derived(
      { name: 'Sculpture', seat: 0 },
      { types: ['artifact', 'creature'], subtypes: ['Sculpture'], colors: [] },
    );
    g.expect.pt({ name: 'Sculpture', seat: 0 }, 1, 1);
    // Turns 4 and 5 belong to the other seats; the next end step of seat 0 is turn 6.
    g.advanceTo('end', { turn: 6 });
    g.passAll();
    expect(sculptures(g)).toHaveLength(2);
    g.expect.pt({ name: 'Sculpture', seat: 0, nth: 0 }, 2, 2);
    g.expect.pt({ name: 'Sculpture', seat: 0, nth: 1 }, 2, 2);
    g.expect.invariants();
  });

  test('the Sculptures cannot attack or block while the Artisan stays, but the Artisan can', () => {
    const g = board().build();
    g.advanceTo('end');
    g.passAll();
    // Seat 1 attacks seat 0 on turn 4: the Sculpture may not block.
    g.advanceTo('declareAttackers', { turn: 4, attack: false });
    g.act(1).declareAttackers([{ attacker: 'bears', target: { player: 0 } }]);
    g.passAll();
    const bears = { name: 'Grizzly Bears', seat: 1 };
    expect(mayBlock(g, { name: 'Sculpture', seat: 0 }, bears)).toBe(false);
    expect(mayBlock(g, 'artisan', bears)).toBe(true);
    g.act(0).declareBlockers([]);
    g.advanceTo('declareAttackers', { turn: 6, attack: false });
    expect(mayAttack(g, { name: 'Sculpture', seat: 0 })).toBe(false);
    expect(mayAttack(g, 'artisan')).toBe(true);
  });

  test('once the Artisan left the battlefield the Sculptures attack and block again', () => {
    const b = board();
    b.seat(1).hand('Lightning Bolt').battlefield('Mountain');
    const g = b.build();
    g.advanceTo('end');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 4 });
    g.act(1).cast('Lightning Bolt', { targets: ['artisan'], pay: true });
    g.passAll();
    g.expect.noObject(ARTISAN.name, { zone: 'battlefield' });
    g.advanceTo('declareAttackers', { turn: 4, attack: false });
    g.act(1).declareAttackers([{ attacker: 'bears', target: { player: 0 } }]);
    g.passAll();
    expect(mayBlock(g, { name: 'Sculpture', seat: 0 }, { name: 'Grizzly Bears', seat: 1 })).toBe(
      true,
    );
    g.act(0).declareBlockers([]);
    g.advanceTo('declareAttackers', { turn: 6, attack: false });
    expect(mayAttack(g, { name: 'Sculpture', seat: 0 })).toBe(true);
  });
});
