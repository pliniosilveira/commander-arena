// "Whenever ~ deals combat damage to a creature, if that creature was dealt excess damage this turn, you get X {E}, where X is that excess damage." (Creative Energy deck,
// issue 114: Overclocked Electromancer). Excess damage (CR 120.10) is what the sources together dealt a creature beyond lethal damage, damage already marked on it counted (the
// ruling); the engine keeps, for each permanent, the excess it was dealt this turn (`TurnLog.excessDamage`), so two blockers that together deal more than lethal damage count, and
// so does damage marked earlier in the turn. The condition is an intervening "if" (CR 603.4), read as the ability triggers and as it resolves, of the creature the combat damage
// was dealt to (the object the trigger's event is about, read by the id it had even once it died, CR 400.7, 603.10a). Cards are SYNTHETIC, written here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { Ability, CardDefinition } from '../src/index';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MANCER = 'SYNTHETIC Excess Electromancer';
const BEARS = 'Grizzly Bears'; // 2/2
const SPIDER = 'Giant Spider'; // 2/4 reach
const V55 = 'SYNTHETIC Vanilla 5/5';
const BOLT = 'Lightning Bolt';
const LIBRARY = ['Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;

const EXCESS_ENERGY: Ability = {
  kind: 'triggered',
  trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'creature' },
  interveningIf: { kind: 'damagedDealtExcessThisTurn' },
  effect: {
    kind: 'gainEnergy',
    player: { kind: 'you' },
    amount: { kind: 'damagedExcessThisTurn' },
  },
};

const MANCER_CARD: CardDefinition = singleFace({
  name: MANCER,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Lizard', 'Wizard'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 4,
  toughness: 4,
  oracleText: 'SYNTHETIC',
  abilities: [EXCESS_ENERGY],
});

const withAbility = (ability: unknown): CardDefinition =>
  ({ ...MANCER_CARD, faces: [{ ...MANCER_CARD.faces[0], abilities: [ability] }] }) as never;

describe('the card validates', () => {
  test('the excess damage of the creature a combat damage trigger is about', () => {
    expect(validateCard(MANCER_CARD)).toEqual([]);
  });

  test('only a trigger about combat damage to a creature has "that creature" (CR 603.4)', () => {
    const toPlayer = { ...EXCESS_ENERGY, trigger: { ...EXCESS_ENERGY.trigger, to: 'player' } };
    expect(validateCard(withAbility(toPlayer)).length).toBeGreaterThan(0);
    const attacks = { ...EXCESS_ENERGY, trigger: { kind: 'attacks', what: { kind: 'this' } } };
    expect(validateCard(withAbility(attacks)).length).toBeGreaterThan(0);
    const { interveningIf: _if, ...noIf } = EXCESS_ENERGY;
    const amountAlone = { ...noIf, trigger: { kind: 'attacks', what: { kind: 'this' } } };
    expect(validateCard(withAbility(amountAlone)).length).toBeGreaterThan(0);
  });
});

const table = (seats: 3 | 4, mine: readonly string[], theirs: readonly string[]) => {
  let b = scenario({ seats })
    .define(MANCER_CARD)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(...mine)
    .seat(1)
    .library(...LIBRARY)
    .battlefield(...theirs)
    .seat(2)
    .library(...LIBRARY);
  if (seats === 4) b = b.seat(3).library(...LIBRARY);
  return b;
};

describe('"if that creature was dealt excess damage this turn, you get X {E}" (CR 120.10, 603.4)', () => {
  test.each([3, 4] as const)(
    '%i seats: 4 damage to a 2/2 blocker is 2 excess: two energy',
    (seats) => {
      const g = table(seats, [MANCER], [BEARS]).at('precombatMain', { active: 0 }).build();
      g.playCombat({
        attack: [{ attacker: MANCER, target: { player: 1 } }],
        block: [{ blocker: BEARS, attacker: MANCER }],
        until: 'postcombatMain',
      });
      g.expect.zone(BEARS, 'graveyard', { seat: 1 });
      g.expect.energy(0, 2);
      g.expect.energy(1, 0);
    },
  );

  test('exactly lethal damage is no excess: nothing triggers', () => {
    const g = table(3, [MANCER], [SPIDER]).at('precombatMain', { active: 0 }).build();
    g.playCombat({
      attack: [{ attacker: MANCER, target: { player: 1 } }],
      block: [{ blocker: SPIDER, attacker: MANCER }],
      until: 'postcombatMain',
    });
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.energy(0, 0);
    g.expect.stack([]);
  });

  test('damage marked earlier this turn counts: Bolt then 4 combat damage to a 5/5 is 2 excess', () => {
    const g = table(4, [MANCER, 'Mountain'], [V55])
      .seat(0)
      .hand(BOLT)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BOLT, { targets: [V55], pay: true });
    g.passAll();
    g.expect.damage(V55, 3);
    g.playCombat({
      attack: [{ attacker: MANCER, target: { player: 1 } }],
      block: [{ blocker: V55, attacker: MANCER }],
      until: 'postcombatMain',
    });
    g.expect.energy(0, 2);
  });

  test('two blockers together: the excess of the whole damage, not of the Electromancer’s share', () => {
    // Seat 1's 5/5 attacks seat 0; the Electromancer (4) and the Bears (2) block it: 6 damage, 1 excess, whichever damage is counted first.
    const g = table(3, [MANCER, BEARS], [V55]).at('precombatMain', { active: 1 }).build();
    g.playCombat({
      attack: [{ attacker: V55, target: { player: 0 } }],
      block: [
        { blocker: MANCER, attacker: V55 },
        { blocker: BEARS, attacker: V55 },
      ],
      damage: [
        { from: V55, to: BEARS, amount: 2 },
        { from: V55, to: MANCER, amount: 3 },
      ],
      until: 'postcombatMain',
    });
    g.expect.zone(V55, 'graveyard', { seat: 1 });
    g.expect.energy(0, 1);
  });

  test('a creature dealt no combat damage by it gives nothing (damage to a player)', () => {
    const g = table(3, [MANCER], []).at('precombatMain', { active: 0 }).build();
    g.playCombat({
      attack: [{ attacker: MANCER, target: { player: 2 } }],
      until: 'postcombatMain',
    });
    g.expect.life(2, 36);
    g.expect.energy(0, 0);
  });
});
