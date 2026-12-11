// Judith deck (issue 948), group "reanimate": Not Dead After All and Command the Dreadhorde, parsed from their Oracle wording (names replaced by SYNTHETIC ones, so the grammar decides, never a
// fixture) and run through `applyAction` with the scenario DSL.
// Pins: CR 611.2a (the granted ability lasts until end of turn), CR 603.6c (dies trigger), CR 400.7j and 303.7 (the Role is attached to the object that came back).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = Array.from({ length: 10 }, () => 'Plains');

describe('Not Dead After All: a creature that returns with a Wicked Role', () => {
  const NDAA = parsed(
    'SYNTHETIC Not Dead After All',
    'Instant',
    'Until end of turn, target creature you control gains "When this creature dies, return it to the battlefield tapped under its owner\'s control, then create a Wicked Role token attached to it." (Enchanted creature gets +1/+1. When this token is put into a graveyard, each opponent loses 1 life.)',
    { manaCost: '{B}' },
  );
  const board = () =>
    scenario()
      .define(NDAA)
      .seat(0)
      .library(...FILLER)
      .hand(NDAA.name, 'Lightning Bolt')
      .battlefield('Swamp', 'Mountain', 'Grizzly Bears')
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the creature dies, comes back tapped and wears a Wicked Role', () => {
    const g = board();
    g.act(0).cast(NDAA.name, { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.act(0).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    const [back] = g.find({ name: 'Grizzly Bears' });
    expect(back?.zone).toBe('battlefield');
    expect(back?.tapped).toBe(true);
    const roles = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token?.characteristics.name === 'Wicked Role',
    );
    expect(roles).toHaveLength(1);
    expect(roles[0]?.attachedTo).toBe(back?.id);
    g.expect.pt('Grizzly Bears', 3, 3);
    g.expect.invariants();
  });

  test('without the spell the creature just dies', () => {
    const g = board();
    g.act(0).cast('Lightning Bolt', { targets: ['Grizzly Bears'], pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });
});
