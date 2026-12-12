// "Return an instant or sorcery card at random from your graveyard to your hand." (Exalted Flamer of Tzeentch, The Ruinous Powers deck: the upkeep trigger's instruction): read by
// `effect.return-random-graveyard-card-to-hand` and run through applyAction with three seats. Pins: CR 701.13 (random: the game's seeded generator, nobody chooses), CR 205.2a (an
// "instant or sorcery card" has either type), CR 400.3 (the card goes to its owner's hand) and CR 400.7. The spell is SYNTHETIC (named so) with the real Oracle sentence.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const TEXT = 'Return an instant or sorcery card at random from your graveyard to your hand.';
const SPELL = parsed('SYNTHETIC Random Recall', 'Sorcery', TEXT, { manaCost: '{U}' });
const BOLT = 'Lightning Bolt'; // instant
const DIVINATION = 'Divination'; // sorcery
const BEARS = 'Grizzly Bears';

describe('the lowering', () => {
  test('picks one card of either type from your graveyard at random and moves it to your hand', () => {
    expect(SPELL.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'chooseRandomFromGraveyard',
          count: 1,
          filter: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
        },
        { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' },
      ],
    });
  });
});

describe('Exalted Flamer style recursion (CR 701.13, 205.2a, 400.3)', () => {
  test('returns an instant or sorcery card and never a creature card or another player’s card', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .pool('U')
      .graveyard(BEARS, BOLT)
      .seat(1)
      .graveyard(DIVINATION)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.expect.zone(BOLT, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(DIVINATION, 'graveyard', { seat: 1 });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('picks exactly one of two eligible cards, and either type is eligible', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .pool('U')
      .graveyard(BOLT, DIVINATION)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    const zones = [BOLT, DIVINATION].map((name) => g.find({ name })[0]?.zone);
    expect(zones.filter((z) => z === 'hand')).toHaveLength(1);
    expect(zones.filter((z) => z === 'graveyard')).toHaveLength(1);
  });

  test('with no instant or sorcery card in the graveyard nothing happens', () => {
    const g = scenario({ seats: 3 })
      .define(SPELL)
      .seat(0)
      .hand(SPELL.name)
      .pool('U')
      .graveyard(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL.name, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });
});
