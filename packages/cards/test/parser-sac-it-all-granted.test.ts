// Temporarily granted triggered abilities (Furnace Reins, Presumed Dead): the real Oracle text, parsed through the grammar only, then played through applyAction at three seats.
// Pins: CR 611.2a and 514.2 (an effect of a resolving spell lasts until end of turn), CR 613.1f (it adds the ability and haste), CR 120.2a and 510.2 (combat damage to a player,
// a battle or a creature), CR 603.10a and 603.6d (a leaves-the-battlefield trigger looks back), CR 400.7 (a new object), CR 110.2a and 108.3 (it returns under its owner's
// control), CR 701.60a-c (suspect: menace and "can't block" until it leaves the battlefield). The card text is real (golden corpus); the other cards are fixtures.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const REINS_TEXT =
  'Gain control of target creature until end of turn. Untap that creature. Until end of turn, it gains haste and "Whenever this creature deals combat damage to a player or battle, create a Treasure token."';
const DEAD_TEXT =
  'Until end of turn, target creature gets +2/+0 and gains "When this creature dies, return it to the battlefield under its owner\'s control and suspect it."';

const reins = parsed('Furnace Reins', 'Sorcery', REINS_TEXT, { manaCost: '{2}{R}' });
const dead = parsed('Presumed Dead', 'Instant', DEAD_TEXT, { manaCost: '{1}{B}' });

const BEARS = 'Grizzly Bears';
const BATTLE = 'SYNTHETIC Vanilla Battle';
const BOLT = 'Lightning Bolt';
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains'];

/** Seat 0 attacks `target` with `attacker`; the defending seat (when a player is attacked) declares no blockers. */
function attackAndDamage(
  g: ReturnType<typeof table>,
  attacker: string,
  target: unknown,
  defender: 1 | 2 | null,
) {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker, target } as never]);
  g.advanceTo('declareBlockers', { attack: false, block: false });
  if (g.state.pending?.kind === 'declareBlockers' && defender !== null) {
    g.act(defender).declareBlockers([]);
  }
  g.advanceTo('combatDamage', { attack: false, block: false });
}

/** Three seats: seat 0 casts from hand; seats 1 and 2 each have a Bear (`b1`, `b2`), seat 0 has its own (`mine`). */
function table(hand: readonly string[], extra: readonly string[] = []) {
  const b = scenario({ seats: 3 }).define(reins).define(dead);
  for (let s = 0; s < 3; s += 1) b.seat(s).library(...LIBRARY);
  b.seat(0)
    .hand(...hand)
    .battlefield('Mountain', { count: 4 })
    .battlefield('Swamp', { count: 2 })
    .battlefield(BEARS, { label: 'mine' })
    .battlefield(...extra);
  b.seat(1).battlefield(BEARS, { label: 'b1' });
  b.seat(2).battlefield(BEARS, { label: 'b2' });
  return b.at('precombatMain', { active: 0, turn: 4 }).build();
}

describe('the real text of both cards is valid and fully supported', () => {
  test.each([reins, dead] as readonly CardDefinition[])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

describe('Furnace Reins (CR 611.2a, 613.1f, 120.2a)', () => {
  test('the creature is stolen, untapped and has haste, and a Treasure comes with its combat damage to a player', () => {
    const g = table([reins.name]);
    g.act(0).cast(reins.name, { targets: ['b1'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 2 });
    g.expect.tapped('b1', false);
    g.expect.derived('b1', { keywords: ['haste'] });
    attackAndDamage(g, 'b1', { player: 2 }, 2);
    g.expect.life(2, 38);
    g.expect.stack(['Grizzly Bears (ability)']);
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
  });

  test('it works against either opponent, the same Treasure going to the controller of the ability', () => {
    for (const [label, hit] of [
      ['b1', 2],
      ['b2', 1],
    ] as const) {
      const g = table([reins.name]);
      g.act(0).cast(reins.name, { targets: [label], pay: true });
      g.passAll();
      attackAndDamage(g, label, { player: hit }, hit);
      g.passAll();
      g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });
      g.expect.zone('Treasure', 'battlefield', { seat: hit === 1 ? 2 : 1, count: 0 });
    }
  });

  test('combat damage to a battle makes a Treasure too, and one to a blocking creature does not', () => {
    const g = table([reins.name], [BATTLE]);
    g.act(0).cast(reins.name, { targets: ['b1'], pay: true });
    g.passAll();
    attackAndDamage(g, 'b1', BATTLE, null);
    g.expect.stack(['Grizzly Bears (ability)']);
    g.passAll();
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 1 });

    const blocked = table([reins.name]);
    blocked.act(0).cast(reins.name, { targets: ['b1'], pay: true });
    blocked.passAll();
    blocked.advanceTo('declareAttackers', { attack: false });
    blocked.act(0).declareAttackers([{ attacker: 'b1', target: { player: 2 } }]);
    blocked.advanceTo('declareBlockers', { attack: false, block: false });
    blocked.act(2).declareBlockers([{ blocker: 'b2', attacker: 'b1' } as never]);
    blocked.advanceTo('combatDamage', { attack: false, block: false });
    blocked.expect.stack([]);
    blocked.expect.zone('Treasure', 'battlefield', { count: 0 });
  });

  test('at the end of the turn the creature goes back and the granted trigger is gone (CR 514.2)', () => {
    const g = table([reins.name]);
    g.act(0).cast(reins.name, { targets: ['b1'], pay: true });
    g.passAll();
    expect(g.state.continuousEffects.length).toBeGreaterThanOrEqual(3);
    g.advanceTo('upkeep');
    g.expect.zone(BEARS, 'battlefield', { seat: 1, count: 1 });
    g.expect.derived('b1', { keywords: [] });
    expect(g.state.continuousEffects).toEqual([]);
  });
});

describe('Presumed Dead (CR 603.10a, 400.7, 701.60a-c)', () => {
  test('+2/+0 until end of turn', () => {
    const g = table([dead.name]);
    g.act(0).cast(dead.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.expect.pt('mine', 4, 2);
  });

  test("when it dies it returns under its owner's control, suspected: menace and it can't block", () => {
    const g = table([dead.name, BOLT]);
    g.act(0).cast(dead.name, { targets: ['b1'], pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: ['b1'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 1, count: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 0 });
    const back = Object.values(g.state.objects).find(
      (o) => o.zone === 'battlefield' && o.owner === 1 && o.suspected !== undefined,
    );
    expect(back).toBeDefined();
    g.expect.derived(back?.id as never, { keywords: ['menace'] });
  });

  test('a creature stolen from another opponent returns to its owner, not to its controller', () => {
    const g = table([reins.name, dead.name, BOLT]);
    g.act(0).cast(reins.name, { targets: ['b2'], pay: true });
    g.passAll();
    g.act(0).cast(dead.name, { targets: ['b2'], pay: true });
    g.passAll();
    g.act(0).cast(BOLT, { targets: ['b2'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 2, count: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0, count: 1 });
    expect(
      Object.values(g.state.objects).some(
        (o) => o.zone === 'battlefield' && o.owner === 2 && o.suspected !== undefined,
      ),
    ).toBe(true);
  });

  test('it is only until end of turn: the bonus and the granted ability are gone at the next turn', () => {
    const g = table([dead.name]);
    g.act(0).cast(dead.name, { targets: ['b1'], pay: true });
    g.passAll();
    expect(g.state.continuousEffects.length).toBeGreaterThanOrEqual(2);
    g.advanceTo('upkeep');
    g.expect.pt('b1', 2, 2);
    expect(g.state.continuousEffects).toEqual([]);
  });
});
