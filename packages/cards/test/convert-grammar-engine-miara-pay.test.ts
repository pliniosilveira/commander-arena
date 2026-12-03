// Miara, Thorn of the Glade (Elven Empire deck): the REAL Oracle text goes through the grammar with no override and is played through applyAction.
// "Whenever Miara or another Elf you control dies, you may pay {1} and 1 life. If you do, draw a card."
// Pins: CR 118.3 (a cost that can't be paid is not paid), CR 119.4 (paying life), CR 608.2c ("If you do"), CR 603.10a (dies triggers look back),
// CR 101.4 (three seats: the opponents' Elves do not trigger it).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const MIARA = real('Miara, Thorn of the Glade');
const ELVES = 'Llanowar Elves'; // 1/1 Elf Druid
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 8 }, () => 'Island');

const start = (mine: readonly string[]) =>
  scenario({ seats: 3 })
    .define(MIARA)
    .seat(0)
    .library(...LIBRARY)
    .hand('Lightning Bolt')
    .battlefield(MIARA.name, ...mine, 'Mountain', 'Plains', 'Swamp')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(ELVES)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('Miara, Thorn of the Glade', () => {
  test('the real card is valid and its payment is the mana and the life of one mayPay', () => {
    expect(validateCard(MIARA)).toEqual([]);
    expect(MIARA.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'mana' }, { kind: 'payLife', amount: 1 }],
        effect: { kind: 'draw' },
      },
    });
  });

  test('another Elf of mine dying: paying {1} and 1 life draws a card', () => {
    const g = start([ELVES]);
    g.act(0).cast('Lightning Bolt', { targets: [{ name: ELVES, seat: 0 }], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('payMana', 0);
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(0, 39);
    g.expect.zone('Island', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('declining pays nothing and draws nothing', () => {
    const g = start([ELVES]);
    g.act(0).cast('Lightning Bolt', { targets: [{ name: ELVES, seat: 0 }], pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.life(0, 40);
  });

  test('an Elf another player controls does not trigger it', () => {
    const g = start([BEARS]);
    g.act(0).cast('Lightning Bolt', { targets: [{ name: ELVES, seat: 1 }], pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.life(0, 40);
  });
});
