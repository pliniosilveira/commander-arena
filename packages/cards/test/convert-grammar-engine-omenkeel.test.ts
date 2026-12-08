// The Omenkeel (the back face of Cosima, God of the Voyage // The Omenkeel): "Whenever a Vehicle you control deals combat damage to a player, that player exiles that many cards from the top
// of their library. You may play lands from among those cards for as long as they remain exiled." The text is read through the grammar only (SYNTHETIC card around the real Oracle text, the
// Vehicle is also a creature so it attacks without crewing) and played through applyAction in games of three players.
// Pins: CR 701.13 (Exile), CR 401.1 (Library), CR 406.3 (exile), CR 305.1 (playing a land), CR 611.2b (for as long as it remains exiled), CR 400.7 (a card that changes zone is a new object).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const KEEL: CardDefinition = parsed(
  'SYNTHETIC Omenkeel',
  'Legendary Artifact Creature — Vehicle',
  'Whenever a Vehicle you control deals combat damage to a player, that player exiles that many cards from the top of their library. You may play lands from among those cards for as long as they remain exiled.',
  { manaCost: '{1}{U}', power: '3', toughness: '3', colors: ['U'] },
);
const FILLER = Array.from({ length: 12 }, () => 'Forest');
const exiledOf = (name: string, seat: 0 | 1 | 2) => ({ name, zone: 'exile' as const, seat });

describe('the parsed ability', () => {
  test('the card is valid and reads the damage, the damaged player and the lands only', () => {
    expect(validateCard(KEEL)).toEqual([]);
    expect(KEEL.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'exileTop',
            count: { kind: 'triggerDamage' },
            from: { kind: 'triggerPlayer' },
          },
          {
            kind: 'mayPlay',
            objects: { kind: 'moved' },
            lasts: 'whileExiled',
            cards: { types: ['land'] },
          },
        ],
      },
    });
  });
});

describe('The Omenkeel in a game of three players (CR 701.13, 305.1, 611.2b)', () => {
  const hit = (target: 1 | 2) => {
    const g = scenario({ seats: 3 })
      .define(KEEL)
      .seat(0)
      .battlefield(KEEL.name)
      .library(...FILLER)
      .seat(1)
      .library('Island', 'Grizzly Bears', 'Plains', ...FILLER)
      .seat(2)
      .library('Mountain', 'Swamp', 'Grizzly Bears', ...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.playCombat({
      attack: [{ attacker: KEEL.name, target: { player: target } }],
      until: 'combatDamage',
    });
    g.passAll();
    return g;
  };

  test('the damaged player exiles as many cards as the damage dealt from the top of their own library', () => {
    const g = hit(1);
    g.expect.zone('Island', 'exile', { seat: 1 });
    g.expect.zone('Grizzly Bears', 'exile', { seat: 1 });
    g.expect.zone('Plains', 'exile', { seat: 1 });
    expect(g.state.seats[1]?.library).toHaveLength(FILLER.length);
    // The other opponent is untouched.
    expect(g.state.seats[2]?.library).toHaveLength(FILLER.length + 3);
    g.expect.invariants();
  });

  test('with another opponent as the target, that opponent’s library is the one exiled', () => {
    const g = hit(2);
    g.expect.zone('Mountain', 'exile', { seat: 2 });
    g.expect.zone('Swamp', 'exile', { seat: 2 });
    expect(g.state.seats[1]?.library).toHaveLength(FILLER.length + 3);
  });

  test('the controller plays a land of the exiled cards, which is another player’s card', () => {
    const g = hit(1);
    g.advanceTo('postcombatMain');
    g.act(0).playLand(exiledOf('Island', 1));
    g.expect.zone('Island', 'battlefield', { seat: 0 });
  });

  test('a card that is not a land gets no permission, and the opponents may play none of them', () => {
    const g = hit(1);
    g.advanceTo('postcombatMain');
    g.expect.illegal(0, { cast: exiledOf('Grizzly Bears', 1) });
    g.expect.illegal(1, { playLand: exiledOf('Plains', 1) });
    g.expect.illegal(2, { playLand: exiledOf('Plains', 1) });
  });

  test('the permission lasts as long as the land stays exiled: a later turn of the controller', () => {
    const g = hit(1);
    g.advanceTo('precombatMain', { turn: g.state.turn.number + 3 });
    g.expect.zone('Plains', 'exile', { seat: 1 });
    g.act(0).playLand(exiledOf('Plains', 1));
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
  });
});
