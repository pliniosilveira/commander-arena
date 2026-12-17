// SYNTHETIC Auras carrying real Oracle lines (Regeneration, Dark Privilege): "{G}: Regenerate enchanted creature.", "Sacrifice a creature: Regenerate enchanted creature."
// Pins CR 701.19a (a regeneration shield for the permanent), 303.4 (an Aura is attached to a permanent), 614.8 (the shield replaces the destruction).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const MOSS = parsed(
  'Synthetic Mossy Veil',
  'Enchantment — Aura',
  'Enchant creature\n{G}: Regenerate enchanted creature.',
  { manaCost: '{1}{G}' },
);
const PACT = parsed(
  'Synthetic Dark Bargain',
  'Enchantment — Aura',
  'Enchant creature\nSacrifice a creature: Regenerate enchanted creature.',
  { manaCost: '{1}{B}' },
);
const LIBRARY = ['Island', 'Island', 'Island'] as const;

function board(aura: string) {
  return scenario()
    .define(MOSS)
    .define(PACT)
    .seat(0)
    .battlefield(aura, { attachedTo: 'Grizzly Bears' })
    .battlefield('Grizzly Bears', 'Forest', 'Forest')
    .library(...LIBRARY)
    .seat(1)
    .battlefield('Mountain', 'Mountain')
    .hand('Lightning Bolt', 'Lightning Bolt')
    .library(...LIBRARY)
    .build();
}

describe('"{G}: Regenerate enchanted creature."', () => {
  test('the line is read as a regeneration of the enchanted creature', () => {
    const ability = MOSS.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(JSON.stringify(ability)).toContain('regenerate');
    expect(JSON.stringify(ability)).toContain('attached');
  });

  test('lethal damage: the enchanted creature stays, tapped and healed', () => {
    const g = board(MOSS.name);
    g.act(0).activate(MOSS.name, { pay: true });
    g.pass();
    g.pass();
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt[0]', { targets: ['Grizzly Bears'], pay: true });
    g.pass();
    g.pass();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
    g.expect.noEvent({ kind: 'died' });
    g.expect.invariants();
  });

  test('without the activation, the same Bolt kills it', () => {
    const g = board(MOSS.name);
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt[0]', { targets: ['Grizzly Bears'], pay: true });
    g.pass();
    g.pass();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });
});

describe('the wording is read only where the engine can run it', () => {
  test('a cost other than mana reads the same way', () => {
    const ability = PACT.faces[0]?.abilities.find((a) => a.kind === 'activated');
    expect(JSON.stringify(ability)).toContain('regenerate');
  });

  test('on a creature that is not an Aura the line is not supported, not guessed', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'Synthetic Plain Wall',
        typeLine: 'Creature — Wall',
        oracleText: '{G}: Regenerate enchanted creature.',
        manaCost: '{1}',
        power: '0',
        toughness: '4',
      }),
    );
    expect(imported.support.status).not.toBe('supported');
  });

  test('a plural host is not read', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'Synthetic Plural Aura',
        typeLine: 'Enchantment — Aura',
        oracleText: 'Enchant creature\n{G}: Regenerate enchanted creatures.',
        manaCost: '{1}{G}',
      }),
    );
    expect(imported.support.status).not.toBe('supported');
  });
});
