// Kaito, Dancing Shadow (Yuriko deck): the real wording, imported through the grammar (never a fixture), defined in an engine scenario and played through applyAction. The card name starts
// with "SYNTHETIC"; the text is that of the real card, taken from the golden corpus.
// Rules pinned: CR 603.2c (one trigger for each player dealt damage), CR 606.3 (one loyalty activation a turn, twice with the permission), CR 608.2c ("if you do"), CR 611.2b (a restriction
// "until your next turn"), CR 508.1c and 509.1b (a creature that can't attack or block).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const KAITO = 'SYNTHETIC Parsed Kaito';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const SPIDER = 'Giant Spider';
const SERRA = 'Serra Angel';
const FILLER = Array.from({ length: 10 }, () => 'Island');

const KAITO_CARD = parsed(
  KAITO,
  'Legendary Planeswalker — Kaito',
  'Whenever one or more creatures you control deal combat damage to a player, you may return one of them to its owner\'s hand. If you do, you may activate loyalty abilities of ~ twice this turn rather than only once.\n+1: Up to one target creature can\'t attack or block until your next turn.\n0: Draw a card.\n−2: Create a 2/2 colorless Drone artifact creature token with deathtouch and "When this token leaves the battlefield, each opponent loses 2 life and you gain 2 life."',
  { manaCost: '{2}{U}{B}', colors: ['U', 'B'], loyalty: '3' },
);

const table = () =>
  scenario({ seats: 3 })
    .define(KAITO_CARD)
    .seat(0)
    .library(...FILLER)
    .battlefield(KAITO, BEARS, GOBLIN, SERRA)
    .seat(1)
    .library(...FILLER)
    .battlefield(SPIDER)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active: 0 })
    .build();

describe('Kaito, Dancing Shadow: the grammar reads the trigger and the +1', () => {
  test('the trigger: may return one of the creatures that dealt the damage; if you do, loyalty abilities twice', () => {
    const trigger = KAITO_CARD.faces[0]?.abilities[0];
    expect(trigger).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'combatDamageBatch', to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'may',
            effect: {
              kind: 'moveToZone',
              objects: { kind: 'choose', filter: { controller: 'you' }, fromTriggerSources: true },
              to: 'hand',
            },
          },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: { kind: 'loyaltyTimesThisTurn', times: 2 },
          },
        ],
      },
    });
  });

  test('three seats: a creature returned, then the +1 and the 0 in one turn; the target stays restricted until your next turn', () => {
    const g = table();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: BEARS, target: { player: 1 } },
      { attacker: GOBLIN, target: { player: 2 } },
    ]);
    g.advanceTo('combatDamage');
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(1);
    g.advanceTo('postcombatMain');
    // +1 on the Spider, then the 0: the second activation this turn (CR 606.3).
    g.act(0).activate(KAITO, { ability: 1, targets: [SPIDER] });
    g.passAll();
    g.act(0).activate(KAITO, { ability: 2 });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(2);
    g.expect.counters(KAITO, { loyalty: 4 });
    g.expect.illegal(0, { activate: KAITO, ability: 3 });
    // Seat 1's turn: the Spider can't attack.
    g.advanceTo('declareAttackers', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(1);
    g.expect.illegal(1, { declareAttackers: [{ attacker: SPIDER, target: { player: 0 } }] });
    // Seat 2's turn: still before seat 0's next turn, the Spider can't block.
    g.advanceTo('precombatMain', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(2);
    // Seat 0's next turn: the restriction is over, the Spider blocks.
    g.advanceTo('declareAttackers', { turn: 'next' });
    expect(g.state.turn.activeSeat).toBe(0);
    g.act(0).declareAttackers([{ attacker: SERRA, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: SPIDER, attacker: SERRA }]);
    g.expect.combat({ blocked: [SERRA] });
  });

  test('the Spider can not block while the restriction lasts', () => {
    const g = table();
    g.act(0).activate(KAITO, { ability: 1, targets: [SPIDER] });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: GOBLIN, target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.expect.illegal(1, { declareBlockers: [{ blocker: SPIDER, attacker: GOBLIN }] });
  });
});
