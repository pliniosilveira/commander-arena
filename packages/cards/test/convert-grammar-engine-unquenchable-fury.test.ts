// Unquenchable Fury, run through the engine as written: a SYNTHETIC card with the wording of the real one.
// "Enchant creature / Enchanted creature has "Whenever this creature attacks, it deals X damage to defending player, where X is the number of cards in their hand." /
// When this Aura is put into your graveyard from the battlefield, return it to your hand."
// Pins: CR 603.2 (the granted trigger), CR 508.5 (the defending player), CR 402.1 (their hand), CR 700.4 (dies), CR 603.10a (leaves-the-battlefield trigger looks back),
// CR 108.3 and 404.1 (your graveyard is the owner's).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const LIBRARY = Array.from({ length: 20 }, () => 'Forest');

const fury = parsed(
  'SYNTHETIC Parsed Fury',
  'Enchantment — Aura',
  'Enchant creature\nEnchanted creature has "Whenever this creature attacks, it deals X damage to defending player, where X is the number of cards in their hand."\nWhen ~ is put into your graveyard from the battlefield, return it to your hand.',
  { manaCost: '{1}{R}' },
);
const kill = parsed('SYNTHETIC Kill Spell', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
});
const ogre = parsed('SYNTHETIC Parsed Ogre 3/3', 'Creature — Ogre', '', {
  manaCost: '{2}{R}',
  power: '3',
  toughness: '3',
  colors: ['R'],
});

describe('the lowering', () => {
  test('the granted trigger counts the hand of the defending player', () => {
    const text = JSON.stringify(fury.faces[0]?.abilities);
    expect(text).toContain('"defendingPlayer"');
    expect(text).toContain('"hand"');
  });

  test('the return of "it to your hand" is refused where the card may not be in your graveyard', () => {
    const card = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Parsed Fury Elsewhere',
        manaCost: '{1}{R}',
        typeLine: 'Enchantment — Aura',
        oracleText:
          'Enchant creature\nWhen SYNTHETIC Parsed Fury Elsewhere is put into a graveyard from the battlefield, return it to your hand.',
      }),
    );
    expect(card.support.status).toBe('unsupported');
  });
});

function table(handSizes: [number, number]) {
  const b = scenario({ seats: 3 })
    .define(fury)
    .define(ogre)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(ogre.name, { label: 'ogre' })
    .battlefield(fury.name, { label: 'fury', attachedTo: 'ogre' })
    .seat(1)
    .library(...LIBRARY)
    .hand(...Array.from({ length: handSizes[0] }, () => 'Forest'))
    .seat(2)
    .library(...LIBRARY)
    .hand(...Array.from({ length: handSizes[1] }, () => 'Forest'))
    .at('precombatMain', { active: 0 });
  return b.build();
}

describe('playing it with 3 seats', () => {
  test('attacking seat 1: only that player takes damage equal to their own hand', () => {
    const g = table([3, 5]);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'ogre', target: { player: 1 } }]);
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 40);
  });

  test('attacking seat 2: the damage is the size of that player’s hand', () => {
    const g = table([3, 5]);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'ogre', target: { player: 2 } }]);
    g.passAll();
    g.expect.life(2, 35);
    g.expect.life(1, 40);
  });

  test('an empty hand takes no damage', () => {
    const g = table([0, 0]);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'ogre', target: { player: 1 } }]);
    g.passAll();
    g.expect.life(1, 40);
  });
});

describe('returning to hand', () => {
  test('when the enchanted creature dies, the Aura goes to your graveyard and then to your hand', () => {
    const g = scenario({ seats: 2 })
      .define(fury)
      .define(ogre)
      .define(kill)
      .seat(0)
      .library(...LIBRARY)
      .hand(kill.name)
      .battlefield('Swamp')
      .battlefield(ogre.name, { label: 'ogre' })
      .battlefield(fury.name, { label: 'fury', attachedTo: 'ogre' })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(kill.name, { targets: ['ogre'], pay: true });
    g.passAll();
    g.expect.zone(ogre.name, 'graveyard');
    g.expect.zone(fury.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});
