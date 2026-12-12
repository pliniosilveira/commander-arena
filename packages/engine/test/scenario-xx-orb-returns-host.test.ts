// Resurrection Orb: "Whenever equipped creature dies, return that card to the battlefield under its owner's control at the beginning of the next end step."
// Pins: CR 603.10a (the creature is read as it was), CR 603.7 and 603.7c (a delayed trigger, at the next end step), CR 110.2a (under its owner's control). The Equipment is SYNTHETIC.
import { describe, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const ORB = singleFace({
  name: 'SYNTHETIC Resurrection Orb',
  manaCost: ['2'],
  types: ['artifact'],
  subtypes: ['Equipment'],
  colors: [],
  colorIdentity: [],
  oracleText: 'SYNTHETIC: whenever equipped creature dies, return that card at the next end step.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'attached' } },
      effect: {
        kind: 'delayedTrigger',
        at: { step: 'endStep', whose: 'each' },
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'triggerCard' },
          to: 'battlefield',
          controller: 'owner',
        },
      },
    },
  ],
});

const V22 = 'SYNTHETIC Vanilla 2/2';

function game() {
  return scenario()
    .define(ORB)
    .seat(0)
    .battlefield(V22)
    .battlefield(ORB.name, { attachedTo: V22 })
    .seat(1)
    .hand('Murder')
    .pool('BBBU')
    .at('precombatMain', { active: 1 })
    .build();
}

describe('the Orb returns the creature it was on at the next end step', () => {
  test('a creature of the Orb controller returns under their control', () => {
    const g = game();
    g.act(1).cast('Murder', { targets: [V22], pay: true });
    g.passAll();
    g.expect.zone(V22, 'graveyard', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(V22, 'battlefield', { seat: 0 });
  });

  test('before the end step the card is still in the graveyard', () => {
    const g = game();
    g.act(1).cast('Murder', { targets: [V22], pay: true });
    g.passAll();
    g.expect.zone(V22, 'graveyard', { seat: 0 });
  });
});
