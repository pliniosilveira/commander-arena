// Lazav, Dimir Mastermind through the grammar as a card with no override and played through applyAction with three seats, so the nodes the parser writes are what the engine runs. The name and
// the lines are the real ones; the mana cost is the printed one. The board is the engine's own fixtures (Grizzly Bears, Giant Spider). Rulings of Lazav were not fetched: none is pinned.
// Pins: CR 603.2 and 404.1 (a creature card put into an opponent's graveyard from anywhere triggers it, whoever the opponent is), CR 707.2 and 707.9 (the permanent gets the copiable values
// of the card, except for the name, the supertype and the keyword and ability it keeps), CR 613.2a (a layer 1 effect that has no end), CR 205.4a (legendary in addition to its other types).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // a 2/2 Bear
const SPIDER = 'Giant Spider'; // a 2/4 with reach
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const LAZAV = parsed(
  'Lazav, Dimir Mastermind',
  'Legendary Creature — Shapeshifter',
  "Hexproof\nWhenever a creature card is put into an opponent's graveyard from anywhere, you may have ~ become a copy of that card, except its name is Lazav, Dimir Mastermind, it's legendary in addition to its other types, and it has hexproof and this ability.",
  { manaCost: '{U}{U}{B}{B}', colors: ['U', 'B'], power: '3', toughness: '3' },
);

/** Seat 0 has Lazav; seat 1 attacks seat 2 with Bears, and seat 2 blocks with the Spider (which survives) or with its own Bears. */
const attack = (blocker: string) => {
  const g = scenario({ seats: 3 })
    .define(LAZAV)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(LAZAV.name)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(BEARS)
    .seat(2)
    .library(...LIBRARY)
    .battlefield(blocker)
    .at('precombatMain', { active: 1 })
    .build();
  g.advanceTo('declareAttackers');
  g.act(1).declareAttackers([{ attacker: { name: BEARS, seat: 1 }, target: { player: 2 } }]);
  g.advanceTo('declareBlockers');
  g.act(2).declareBlockers([
    { blocker: { name: blocker, seat: 2 }, attacker: { name: BEARS, seat: 1 } },
  ]);
  return g;
};

describe('Lazav, Dimir Mastermind (CR 603.2, 404.1, 707.2, 707.9, 613.2a, 205.4a)', () => {
  test('parses: an offered permanent copy of the triggering card that keeps the name, is legendary, has hexproof and this ability', () => {
    const trigger = LAZAV.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'putIntoGraveyard', who: 'opponent', from: 'anywhere' },
      effect: {
        kind: 'may',
        effect: {
          kind: 'becomeCopy',
          objects: { kind: 'this' },
          of: { kind: 'triggerSubject' },
          duration: 'permanent',
          keepName: true,
          addSupertypes: ['legendary'],
          withThisAbility: true,
          abilities: [{ kind: 'keyword', keyword: { kind: 'hexproof' } }],
        },
      },
    });
  });

  test("an opponent's creature dies: accepting makes Lazav a legendary copy of it that keeps its name and has hexproof", () => {
    const g = attack(SPIDER);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).accept();
    g.advanceTo('endOfCombat');
    // The card stays in the graveyard: Lazav copies it, it does not take it.
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.pt(LAZAV.name, 2, 2);
    g.expect.derived(LAZAV.name, {
      types: ['creature'],
      subtypes: ['Bear'],
      supertypes: ['legendary'],
      keywords: ['hexproof'],
    });
    g.expect.invariants();
  });

  test('declining leaves Lazav as it is', () => {
    const g = attack(SPIDER);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).decline();
    g.advanceTo('endOfCombat');
    g.expect.pt(LAZAV.name, 3, 3);
    g.expect.derived(LAZAV.name, { subtypes: ['Shapeshifter'] });
  });

  test('the copy has the ability (CR 707.9b): on a later turn another opponent creature that dies is copied in turn', () => {
    const g = scenario({ seats: 3 })
      .define(LAZAV)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(LAZAV.name)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield('Llanowar Elves')
      .seat(2)
      .library(...LIBRARY)
      .battlefield(SPIDER)
      .at('precombatMain', { active: 1 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([{ attacker: { name: BEARS, seat: 1 }, target: { player: 2 } }]);
    g.advanceTo('declareBlockers');
    g.act(2).declareBlockers([
      { blocker: { name: SPIDER, seat: 2 }, attacker: { name: BEARS, seat: 1 } },
    ]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).accept();
    g.expect.derived(LAZAV.name, { subtypes: ['Bear'], keywords: ['hexproof'] });
    // Seat 2's turn: the Spider attacks seat 1, whose Elves block it and die.
    g.advanceTo('declareAttackers', { turn: 'next' });
    g.act(2).declareAttackers([{ attacker: { name: SPIDER, seat: 2 }, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([
      { blocker: { name: 'Llanowar Elves', seat: 1 }, attacker: { name: SPIDER, seat: 2 } },
    ]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).accept();
    g.expect.derived(LAZAV.name, {
      subtypes: ['Elf', 'Druid'],
      supertypes: ['legendary'],
      keywords: ['hexproof'],
    });
    g.expect.invariants();
  });
});
