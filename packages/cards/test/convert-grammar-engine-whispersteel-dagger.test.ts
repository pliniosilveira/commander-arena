// Whispersteel Dagger, read from its real Oracle text and run by the engine (Sneak Attack deck):
// "Equipped creature gets +2/+0." "Whenever equipped creature deals combat damage to a player, you may cast a creature spell from that player's graveyard this turn, and you may spend mana
// as though it were mana of any color to cast that spell." "Equip {3}"
// Pins (the CR text was not available here: the numbers are those the repository's own comments cite): CR 601.2 (casting from a graveyard an effect names), CR 611.2a (it lasts this turn),
// CR 108.3 (the spell goes to its owner's graveyard), CR 609.4b (mana as though of any color), CR 101.4 (more than two players: only the damaged player's graveyard).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const DAGGER = real('Whispersteel Dagger');
const BEARS = 'Grizzly Bears'; // {1}{G}
const ELVES = 'Llanowar Elves'; // {G}
const BOLT = 'Lightning Bolt';
const PIRATE = parsed('SYNTHETIC Dagger Bearer', 'Creature — Human Rogue', '', {
  manaCost: '{1}{U}',
  power: '2',
  toughness: '2',
  colors: ['U'],
});
const FILLER = Array.from({ length: 6 }, () => 'Plains');

describe('the card is valid', () => {
  test('validateCard', () => {
    expect(validateCard(DAGGER as CardDefinition)).toEqual([]);
  });
});

describe('the parsed ability', () => {
  test('a permission for the spells of the graveyard of the player damaged, with mana of any color, for one spell', () => {
    expect(DAGGER.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'attached' }, to: 'player' },
      effect: {
        kind: 'mayCastSpells',
        spells: { types: ['creature'] },
        duration: 'untilEndOfTurn',
        graveyardOf: { kind: 'triggerPlayer' },
        anyManaColor: true,
        once: true,
      },
    });
  });
});

describe('Whispersteel Dagger', () => {
  /** Seat 0 has the equipped bearer and two Mountains; seat 1 and seat 2 each have creature cards in their graveyards. The bearer hits seat 1; up to the trigger resolved. */
  const hit = () => {
    const g = scenario({ seats: 3 })
      .define(DAGGER)
      .define(PIRATE)
      .seat(0)
      .library(...FILLER)
      .battlefield(PIRATE.name)
      .battlefield(DAGGER.name, { attachedTo: PIRATE.name })
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .graveyard(BEARS, ELVES, BOLT)
      .seat(2)
      .library(...FILLER)
      .graveyard(ELVES)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({
      attack: [{ attacker: PIRATE.name, target: { player: 1 } }],
      until: 'combatDamage',
    });
    g.passAll();
    return g;
  };

  test('the equipped creature gets +2/+0 (CR 613.4c)', () => {
    const g = hit();
    g.expect.pt(PIRATE.name, 4, 2);
    expect(g.state.seats[1]?.life).toBe(36);
  });

  test('a creature card of the damaged player’s graveyard is cast with mana of any color: {1}{G} from two Mountains (CR 601.2, 609.4b)', () => {
    const g = hit();
    g.advanceTo('postcombatMain');
    g.act(0).cast({ name: BEARS, zone: 'graveyard', seat: 1 }, { pay: true });
    g.passAll();
    // The spell is the controller's: it enters under their control, owned by the player whose graveyard it came from (CR 108.3).
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    expect(g.state.seats[1]?.graveyard.length).toBe(2); // the Elves and the Bolt stay
    g.expect.invariants();
  });

  test('a card that is not a creature is not covered (CR 601.2)', () => {
    const g = hit();
    g.advanceTo('postcombatMain');
    g.expect.illegal(0, { cast: { name: BOLT, zone: 'graveyard', seat: 1 } });
  });

  test('the graveyard of another player is not covered, only the damaged player’s (CR 101.4)', () => {
    const g = hit();
    g.advanceTo('postcombatMain');
    g.expect.illegal(0, { cast: { name: ELVES, zone: 'graveyard', seat: 2 } });
  });

  test('it is one spell: casting a creature spell uses the permission up', () => {
    const g = hit();
    g.advanceTo('postcombatMain');
    g.act(0).cast({ name: BEARS, zone: 'graveyard', seat: 1 }, { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: { name: ELVES, zone: 'graveyard', seat: 1 } });
  });

  test('the permission is the controller’s: the damaged player cannot cast from their own graveyard with it', () => {
    const g = hit();
    g.advanceTo('postcombatMain');
    g.expect.illegal(1, { cast: { name: BEARS, zone: 'graveyard', seat: 1 } });
  });

  test('the permission ends with the turn (CR 611.2a)', () => {
    const g = hit();
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 2 });
    g.expect.illegal(0, { cast: { name: BEARS, zone: 'graveyard', seat: 1 } });
  });

  test('without the permission nothing from the graveyard of another player can be cast', () => {
    const g = scenario({ seats: 3 })
      .define(DAGGER)
      .define(PIRATE)
      .seat(0)
      .library(...FILLER)
      .battlefield(PIRATE.name)
      .battlefield('Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .graveyard(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.expect.illegal(0, { cast: { name: BEARS, zone: 'graveyard', seat: 1 } });
  });
});
