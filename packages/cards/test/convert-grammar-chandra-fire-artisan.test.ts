// Chandra, Fire Artisan (Commodore Guff deck, issue 1209): "Whenever one or more loyalty counters are removed from Chandra, she deals that much damage to target opponent or
// planeswalker." plus a [+1] and a [-7] that exile the top cards of her controller's library, which may be played this turn. The REAL Oracle text (the corpus's golden.jsonl) goes
// through the grammar as a card with no override and is played through applyAction with three seats. Pins: CR 606.4 and 602.2b (the [-7] cost removes the counters, so she triggers),
// CR 603.10a and 113.7a (with no counters left she is gone and still deals the damage), CR 510.2 and 120.3c (combat damage from several creatures removes the counters at once: one
// trigger, the total), CR 115.1 (an opponent, here the third seat, or a planeswalker).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const CHANDRA = real('Chandra, Fire Artisan');
const NAME = 'Chandra, Fire Artisan';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const FILLER = Array.from({ length: 12 }, () => 'Mountain');

const table = (active: 0 | 1, loyalty: number) =>
  scenario({ seats: 3 })
    .define(CHANDRA)
    .seat(0)
    .library(...FILLER)
    .battlefield(NAME, { counters: { loyalty } })
    .seat(1)
    .library(...FILLER)
    .battlefield(BEARS, GOBLIN)
    .seat(2)
    .library(...FILLER)
    .at('precombatMain', { active })
    .build();

describe('the real card, whole', () => {
  test('it is valid', () => {
    expect(validateCard(CHANDRA)).toEqual([]);
  });

  test('a countersRemoved trigger dealing triggerDamage to an opponent or a planeswalker, and two loyalty abilities', () => {
    expect(CHANDRA.faces[0]?.abilities).toMatchObject([
      {
        kind: 'triggered',
        trigger: { kind: 'countersRemoved', what: { kind: 'this' }, counter: 'loyalty' },
        targets: [
          {
            what: {
              kind: 'playerOrObject',
              player: 'opponent',
              filter: { types: ['planeswalker'] },
            },
          },
        ],
        effect: { kind: 'dealDamage', amount: { kind: 'triggerDamage' } },
      },
      { kind: 'activated', cost: [{ kind: 'loyalty', change: 1 }] },
      { kind: 'activated', cost: [{ kind: 'loyalty', change: -7 }] },
    ]);
  });
});

describe('played', () => {
  test('[+1]: no counter removed, no trigger; the exiled card may be played this turn', () => {
    const g = table(0, 4);
    g.act(0).activate(NAME, { ability: 1 });
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    g.expect.counters(NAME, { loyalty: 5 });
    g.act(0).playLand({ name: 'Mountain', zone: 'exile' });
    g.expect.zone('Mountain', 'battlefield', { seat: 0 });
  });

  test('[-7] with 7 counters: she is gone, the seven cards are exiled, and she deals 7 to the opponent chosen, the third seat', () => {
    const g = table(0, 7);
    g.act(0).activate(NAME, { ability: 2 });
    g.expect.zone(NAME, 'graveyard');
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.life(2, 33);
    g.expect.life(1, 40);
    g.expect.zone('Mountain', 'exile', { seat: 0, count: 7 });
  });

  test('two creatures deal combat damage to her at once: one trigger, for the total', () => {
    const g = table(1, 6);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: BEARS, target: NAME },
      { attacker: GOBLIN, target: NAME },
    ]);
    g.advanceTo('combatDamage');
    g.expect.counters(NAME, { loyalty: 3 });
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.life(2, 40);
  });

  test('combat damage over her loyalty: only the counters she had, and she still deals it', () => {
    const g = table(1, 2);
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: BEARS, target: NAME },
      { attacker: GOBLIN, target: NAME },
    ]);
    g.advanceTo('combatDamage');
    g.expect.zone(NAME, 'graveyard');
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 38);
  });
});
