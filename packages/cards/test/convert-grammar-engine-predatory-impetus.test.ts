// Predatory Impetus (Arcane Maelstrom deck, group G4): "Enchanted creature gets +3/+3, must be blocked if able, and is goaded." The REAL Oracle text (the corpus's golden.jsonl)
// goes through the grammar as a card with no override, is defined in an engine scenario with three seats and is played through applyAction (CR 509.1c: a requirement on each
// defending player; CR 701.15b: the creature is goaded by the Aura's controller; CR 613.1c: +3/+3).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const IMPETUS = real('Predatory Impetus');
const LIBRARY = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

describe('Predatory Impetus: the enchanted creature must be blocked if able', () => {
  // Seat 0 controls the Aura; seat 1 owns the enchanted creature and attacks; seats 0 and 2 can defend (seat 0 only if the goad allows it).
  const start = (defenders: (b: ReturnType<typeof scenario>) => void = () => {}): ScenarioGame => {
    const b = scenario({ seats: 3 })
      .define(IMPETUS)
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'victim' })
      .battlefield('Grizzly Bears', { label: 'other attacker' })
      .battlefield(IMPETUS.name, { attachedTo: 'victim', controller: 0 })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'blocker' })
      .battlefield('Grizzly Bears', { label: 'second blocker' });
    defenders(b);
    return b.at('precombatMain', { active: 1 }).build();
  };

  test('the enchanted creature gets +3/+3', () => {
    const g = start();
    g.expect.pt('victim', 5, 5);
  });

  test('it is still goaded: it must attack a player other than the Aura controller', () => {
    const g = start();
    g.advanceTo('declareAttackers', { attack: false });
    g.expect.illegal(1, { declareAttackers: [] });
    g.expect.illegal(1, { declareAttackers: [{ attacker: 'victim', target: { player: 0 } }] });
    g.expect.legal(1, { declareAttackers: [{ attacker: 'victim', target: { player: 2 } }] });
  });

  test('the defending player must block it when a creature of theirs can; no block is not legal', () => {
    const g = start();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([
      { attacker: 'victim', target: { player: 2 } },
      { attacker: 'other attacker', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.expect.illegal(2, { declareBlockers: [] });
    // Blocking only the other attacker leaves the requirement unmet.
    g.expect.illegal(2, { declareBlockers: [{ blocker: 'blocker', attacker: 'other attacker' }] });
    g.expect.legal(2, { declareBlockers: [{ blocker: 'blocker', attacker: 'victim' }] });
    g.expect.legal(2, {
      declareBlockers: [
        { blocker: 'blocker', attacker: 'victim' },
        { blocker: 'second blocker', attacker: 'other attacker' },
      ],
    });
  });

  test('a defending player with no creature able to block it is not forced to do anything', () => {
    const g = scenario({ seats: 3 })
      .define(IMPETUS)
      .seat(0)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'victim' })
      .battlefield(IMPETUS.name, { attachedTo: 'victim', controller: 0 })
      .seat(2)
      .library(...LIBRARY)
      .battlefield('Grizzly Bears', { label: 'tapped blocker', tapped: true })
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: 'victim', target: { player: 2 } }]);
    // Seat 2's only creature is tapped, so there is no block to declare: combat goes on and the creature is unblocked.
    g.advanceTo('postcombatMain');
    g.expect.life(2, 35);
    g.expect.invariants();
  });
});

describe('the wording reads on its own and in other positions', () => {
  test('"Enchanted creature must be blocked if able." alone', () => {
    const card = parsed(
      'SYNTHETIC Parsed Lure Aura',
      'Enchantment — Aura',
      'Enchant creature\nEnchanted creature must be blocked if able.',
      { manaCost: '{1}{G}', colors: ['G'] },
    );
    expect(card.name).toBe('SYNTHETIC Parsed Lure Aura');
  });

  test('"gets +1/+1 and must be blocked if able" and "has trample, must be blocked if able, and is goaded"', () => {
    parsed(
      'SYNTHETIC Parsed Lure Aura Two',
      'Enchantment — Aura',
      'Enchant creature\nEnchanted creature gets +1/+1 and must be blocked if able.',
      { manaCost: '{1}{G}', colors: ['G'] },
    );
    parsed(
      'SYNTHETIC Parsed Lure Aura Three',
      'Enchantment — Aura',
      'Enchant creature\nEnchanted creature has trample, must be blocked if able, and is goaded.',
      { manaCost: '{1}{G}', colors: ['G'] },
    );
  });
});
