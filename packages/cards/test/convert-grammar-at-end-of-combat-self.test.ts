import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, it, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// "When ~ attacks or blocks, sacrifice it at end of combat." (Mardu Blazebringer), "... remove a +1/+1 counter from it at end of combat." (Clockwork Beetle) and "... put a -1/-1
// counter on it at end of combat." (Wicker Warcrawler): a delayed triggered ability of the permanent itself at the end of combat step (CR 603.7, 603.7c, 511.1, 701.21, 122.1).
const creature = (name: string, text: string) =>
  parsed(name, 'Creature — Construct', text, { manaCost: '{3}', power: '3', toughness: '3' });

describe('reads the wordings', () => {
  it.each([
    ['sacrifice', 'When this creature attacks or blocks, sacrifice it at end of combat.'],
    ['sacrifice', 'When this creature attacks, sacrifice it at end of combat.'],
    ['sacrifice', 'When this creature blocks, sacrifice it at end of combat.'],
    [
      'removeCounters',
      'Whenever this creature attacks or blocks, remove a +1/+1 counter from it at end of combat.',
    ],
    [
      'addCounters',
      'Whenever this creature attacks or blocks, put a -1/-1 counter on it at end of combat.',
    ],
  ])('%s: %s', (kind, text) => {
    const json = JSON.stringify(creature('SYNTHETIC Echo', text));
    expect(json).toContain('"delayedTrigger"');
    expect(json).toContain('"combatEnd"');
    expect(json).toContain(`"${kind}"`);
  });
});

const BLAZE = creature(
  'SYNTHETIC Blazebringer',
  'When this creature attacks or blocks, sacrifice it at end of combat.',
);
const WARCRAWLER = creature(
  'SYNTHETIC Warcrawler',
  'Whenever this creature attacks or blocks, put a -1/-1 counter on it at end of combat.',
);
const BEETLE = creature(
  'SYNTHETIC Beetle',
  'Whenever this creature attacks or blocks, remove a +1/+1 counter from it at end of combat.',
);
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

const game = (card: string) =>
  scenario()
    .define(BLAZE)
    .define(WARCRAWLER)
    .define(BEETLE)
    .seat(0)
    .battlefield(card)
    .library(...FILLER)
    .seat(1)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

const attack = (card: string) => {
  const g = game(card);
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([{ attacker: card, target: { player: 1 } }]);
  g.advanceTo('declareBlockers');
  g.passAll();
  return g;
};

describe('what it does', () => {
  test('it is sacrificed at end of combat, not before', () => {
    const g = attack(BLAZE.name);
    g.expect.zone(BLAZE.name, 'battlefield', { seat: 0 });
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BLAZE.name, 'graveyard', { seat: 0 });
  });
  test('a creature that does not attack is left alone', () => {
    const g = game(BLAZE.name);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.zone(BLAZE.name, 'battlefield', { seat: 0 });
  });
  test('it gets a -1/-1 counter at end of combat', () => {
    const g = attack(WARCRAWLER.name);
    g.expect.pt(WARCRAWLER.name, 3, 3);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.pt(WARCRAWLER.name, 2, 2);
  });
  test('it loses a +1/+1 counter at end of combat', () => {
    const g = scenario()
      .define(BEETLE)
      .seat(0)
      .battlefield(BEETLE.name, { counters: { '+1/+1': 2 } })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: BEETLE.name, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.passAll();
    g.expect.pt(BEETLE.name, 5, 5);
    g.advanceTo('endOfCombat');
    g.passAll();
    g.expect.pt(BEETLE.name, 4, 4);
  });
});
