// Hellish Rebuke through the grammar as a card with no override and played through applyAction with three seats, so the nodes the parser writes are what the engine runs. The name and
// the line are the real ones; the mana cost is the printed one. The board is the engine's own fixtures (Grizzly Bears, Giant Spider).
// Pins: CR 611.2c (the permanents named as it resolves have the ability), CR 613.1f (an ability given until end of turn), CR 603.2 (it triggers for damage dealt to the player who cast
// the spell, and only for that player), and the Scryfall ruling that the ability gives the permanent's controller the sacrifice and the 2 life. The CR text was not available, so those
// rule numbers are the ones the code already cites; the ruling about a copy that was not cast is built (such a copy gives an ability with no player) and has no test here.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const REBUKE = parsed(
  'Hellish Rebuke',
  'Instant',
  'Until end of turn, permanents your opponents control gain "When this permanent deals damage to the player who cast Hellish Rebuke, sacrifice this permanent. You lose 2 life."',
  { manaCost: '{2}{B}', colors: ['B'] },
);

/** Seat 1 and seat 2 each attack seat 0 or seat 2 with Bears; seat 0 casts Hellish Rebuke (three Swamps) after attackers are declared. */
const table = (attacks: { readonly from: 1 | 2; readonly at: 0 | 1 | 2 }[]) => {
  const g = scenario({ seats: 3 })
    .define(REBUKE)
    .seat(0)
    .library(...LIBRARY)
    .hand(REBUKE.name)
    .battlefield('Swamp', 'Swamp', 'Swamp')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers(
    attacks
      .filter((a) => a.from === 1)
      .map((a) => ({ attacker: { name: BEARS, seat: 1 }, target: { player: a.at } })),
  );
  return g;
};

describe('Hellish Rebuke (CR 611.2c, 613.1f, 603.2)', () => {
  test('the card is read whole', () => {
    expect(REBUKE.faces[0]?.abilities.length).toBe(0);
  });

  test('a permanent of an opponent that damages the caster is sacrificed and its controller loses 2 life', () => {
    const g = table([{ from: 1, at: 0 }]);
    g.pass(1);
    g.pass(2);
    g.act(0).cast(REBUKE.name, { pay: true });
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.life(0, 38);
    // The trigger belongs to the attacker's controller: it is sacrificed and seat 1 loses 2 life.
    g.expect.life(1, 38);
    g.expect.life(2, 40);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('damage dealt to another player than the caster does not trigger it', () => {
    const g = table([{ from: 1, at: 2 }]);
    g.pass(1);
    g.pass(2);
    g.act(0).cast(REBUKE.name, { pay: true });
    g.passAll();
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.life(2, 38);
    g.expect.life(1, 40);
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('a permanent of the caster, which is not an opponent of the caster, does not get the ability', () => {
    const g = scenario({ seats: 3 })
      .define(REBUKE)
      .seat(0)
      .library(...LIBRARY)
      .hand(REBUKE.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', BEARS)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(REBUKE.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: { name: BEARS, seat: 0 }, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    // The Bears are the caster's own: no ability, no sacrifice, no life lost.
    g.expect.life(0, 40);
    g.expect.life(1, 38);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});
