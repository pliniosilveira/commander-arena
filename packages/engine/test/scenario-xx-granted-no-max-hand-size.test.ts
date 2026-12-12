// "Enchanted creature has \"You have no maximum hand size\" and \"Whenever this creature attacks, if you have ten or more cards in hand, it gets +10/+10 until end of turn.\"" (Nerd Rage).
// Pins: CR 402.2 (maximum hand size), CR 514.1 (the cleanup discard), CR 604.1 and 613.1f (an Aura gives the creature a static ability in layer 6, so its controller has none while it is
// enchanted), CR 109.5 ("you" in a granted ability is the controller of the creature), CR 603.4 (the intervening "if" is checked as the creature attacks and again as the ability resolves),
// CR 613.7 (the grant ends with the Aura). Cards are SYNTHETIC (src/cards/fixtures/synthetic-bard-misc.ts) or real fixtures.
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const AURA = 'SYNTHETIC Rage Aura';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 10 }, () => 'Island');

describe('the card is valid', () => {
  test(AURA, () => {
    expect(validateCard(syntheticCard(AURA))).toEqual([]);
  });

  test('the granted no-maximum-hand-size ability goes to the attached permanent only', () => {
    const base = syntheticCard(AURA);
    const face = base.faces[0];
    if (face === undefined) throw new Error('no face');
    const abilities = face.abilities.map((a) =>
      a.kind === 'static' && a.static.kind === 'grantAbility' && a.static.ability.kind === 'static'
        ? { ...a, static: { ...a.static, subject: { kind: 'this' } } }
        : a,
    );
    expect(validateCard({ ...base, faces: [{ ...face, abilities }] } as never)).not.toEqual([]);
  });
});

/** The end step of seat 0's turn with `hand` cards in hand and the Aura (or not) on seat `host`'s Bears. */
const endStep = (hand: number, host: 0 | 1 | null) => {
  const b = scenario({ seats: 3 })
    .seat(0)
    .library(...LIBRARY)
    .hand('Forest', { count: hand })
    .battlefield(host === 0 ? BEARS : 'Plains')
    .seat(1)
    .library(...LIBRARY)
    .battlefield(host === 1 ? BEARS : 'Plains')
    .seat(2)
    .library(...LIBRARY);
  if (host !== null) b.seat(host).battlefield(AURA, { attachedTo: BEARS });
  return b.at('end', { active: 0, turn: 3 }).build();
};

describe('"no maximum hand size" through the Aura (CR 402.2, 514.1)', () => {
  test('without the Aura, nine cards in hand mean a discard (the baseline)', () => {
    const g = endStep(9, null);
    g.passAll();
    g.expect.pending('discard', 0);
  });

  test('the controller of the enchanted creature keeps all of their cards', () => {
    const g = endStep(12, 0);
    g.passAll();
    g.expect.handSize(0, 12);
    g.expect.noEvent({ kind: 'discarded' });
    // The turn went on to the next player without a discard decision.
    g.expect.step('upkeep', { active: 1, turn: 4 });
  });

  test('the Aura of another player on my creature is mine: I am the one with no maximum', () => {
    const b = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand('Forest', { count: 9 })
      .battlefield(BEARS, { label: 'host' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(AURA, { attachedTo: 'host' })
      .seat(2)
      .library(...LIBRARY);
    const g = b.at('end', { active: 0, turn: 3 }).build();
    g.passAll();
    g.expect.handSize(0, 9);
    g.expect.noEvent({ kind: 'discarded' });
    g.expect.step('upkeep', { active: 1, turn: 4 });
  });

  test('on an opponent’s creature it does nothing for the Aura’s controller', () => {
    const b = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand('Forest', { count: 9 })
      .battlefield(AURA, { attachedTo: 'host' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'host' })
      .seat(2)
      .library(...LIBRARY);
    const g = b.at('end', { active: 0, turn: 3 }).build();
    g.passAll();
    g.expect.pending('discard', 0);
  });
});

describe('"Whenever this creature attacks, if you have ten or more cards in hand, it gets +10/+10 until end of turn."', () => {
  const attack = (hand: number) => {
    const b = scenario({ seats: 3 })
      .seat(0)
      .library(...LIBRARY)
      .hand('Forest', { count: hand })
      .battlefield(BEARS, { label: 'host' })
      .battlefield(AURA, { attachedTo: 'host' })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEARS, target: { player: 1 } }]);
    g.passAll();
    return g;
  };

  test('with ten cards in hand the attacker gets +10/+10', () => {
    const g = attack(10);
    g.expect.pt(BEARS, 12, 12);
  });

  test('with nine cards in hand nothing happens', () => {
    const g = attack(9);
    g.expect.pt(BEARS, 2, 2);
  });
});
