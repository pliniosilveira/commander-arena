// The Creative Energy deck (issue 114), group G: attack and damage triggers that use energy. REAL cards of the golden corpus read through the grammar only (no override), defined
// in an engine scenario and played through applyAction on three and four seats. Blaster Hulk ("Whenever this creature attacks, you get {E}{E}, then you may pay eight {E}. When
// you do, this creature deals 8 damage divided as you choose among up to eight targets", CR 603.12, 603.3d, 601.2d, 608.2b, 107.14) and the trigger of Razorfield Ripper
// ("Whenever this creature or equipped creature attacks, you get {E}, then it gets +X/+X until end of turn, where X is the amount of {E} you have", CR 603.2c, 301.5c, 107.14,
// 122.1; its Reconfigure line is group F's, so the real card is read here up to that line and its trigger is played on a SYNTHETIC card with the same text), and Overclocked
// Electromancer ("Whenever this creature deals combat damage to a creature, if that creature was dealt excess damage this turn, you get X {E}, where X is that excess damage",
// CR 120.10, 603.4, 510.2) and Filigree Racer ("Whenever this Vehicle attacks, you may pay {E}{E}. When you do, target instant or sorcery card in your graveyard gains jump-start until
// end of turn", CR 702.133a, 611.2a, 603.12, 702.122a).
import { readFileSync } from 'node:fs';
import { type ChosenTarget, type SeatId, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const HULK = real('Blaster Hulk');
const RIPPER = real('Razorfield Ripper');
const MANCER = real('Overclocked Electromancer');
const RACER = real('Filigree Racer');
const RIPPER_TRIGGER = RIPPER.golden.faces[0]?.oracleText.split('\n')[0] ?? '';
const BEARS = 'Grizzly Bears'; // 2/2
const FILLER = ['Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;

describe('the cards read', () => {
  test.each([HULK, MANCER, RACER])(
    '$golden.name: supported, nothing left unparsed, validateCard is clean',
    ({ card }) => {
      expect(card.support.status).toBe('supported');
      expect(card.support.unparsed).toEqual([]);
      expect(validateCard(card.definition)).toEqual([]);
    },
  );

  test('Blaster Hulk: two energy, the offer of eight, and a reflexive ability that divides 8 among none to eight targets of any kind', () => {
    const attacks = HULK.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'attacks',
    );
    expect(attacks).toEqual({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'gainEnergy', player: { kind: 'you' }, amount: 2 },
          {
            kind: 'mayPay',
            cost: [{ kind: 'energy', count: 8 }],
            effect: {
              kind: 'reflexive',
              targets: [
                { id: 't1', what: { kind: 'anyTarget' }, min: 0, max: 8, divide: { total: 8 } },
              ],
              effect: { kind: 'dealDividedDamage', to: { kind: 'target', id: 't1' } },
              afterPayment: true,
            },
          },
        ],
      },
    });
  });
});

const share = (
  g: ScenarioGame,
  picks: readonly (readonly [string | SeatId, number])[],
): ChosenTarget[] =>
  picks.map(([who, n]) =>
    typeof who === 'string'
      ? { kind: 'object', id: g.id(who), specId: 't1', share: n }
      : { kind: 'player', seat: who, specId: 't1', share: n },
  );

describe('Overclocked Electromancer (CR 120.10, 603.4, 510.2)', () => {
  const NAME = MANCER.golden.name;

  test('the excess damage trigger: an intervening "if" of the creature damaged, and its excess as the energy', () => {
    const excess = MANCER.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'dealsCombatDamage',
    );
    expect(excess).toEqual({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'creature' },
      interveningIf: { kind: 'damagedDealtExcessThisTurn' },
      effect: {
        kind: 'gainEnergy',
        player: { kind: 'you' },
        amount: { kind: 'damagedExcessThisTurn' },
      },
    });
  });

  const table = (seats: 3 | 4, blocker: string) => {
    let b = scenario({ seats })
      .define(MANCER.card.definition)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME)
      .seat(1)
      .library(...FILLER)
      .battlefield(blocker)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    return b.at('precombatMain', { active: 0 }).build();
  };

  test.each([3, 4] as const)(
    '%i seats: its power doubles as it attacks, 4 damage to a 2/2 blocker is 2 excess: two energy, though it died too',
    (seats) => {
      const g = table(seats, BEARS);
      g.playCombat({
        attack: [{ attacker: NAME, target: { player: 1 } }],
        block: [{ blocker: BEARS, attacker: NAME }],
        until: 'postcombatMain',
      });
      g.expect.zone(BEARS, 'graveyard', { seat: 1 });
      g.expect.zone(NAME, 'graveyard', { seat: 0 });
      g.expect.energy(0, 2);
    },
  );

  test('exactly lethal damage to a 2/4 blocker is no excess: no energy', () => {
    const g = table(3, 'Giant Spider');
    g.playCombat({
      attack: [{ attacker: NAME, target: { player: 1 } }],
      block: [{ blocker: 'Giant Spider', attacker: NAME }],
      until: 'postcombatMain',
    });
    g.expect.zone('Giant Spider', 'graveyard', { seat: 1 });
    g.expect.energy(0, 0);
  });
});

describe('Filigree Racer (CR 702.133a, 611.2a, 603.12, 702.122a)', () => {
  const NAME = RACER.golden.name;
  const BOLT = 'Lightning Bolt';

  test('the attack trigger: two energy, then a reflexive ability that gives the target card jump-start for the turn', () => {
    const attacks = RACER.card.definition.faces[0]?.abilities.find(
      (a) => a.kind === 'triggered' && a.trigger.kind === 'attacks',
    );
    expect(attacks).toEqual({
      kind: 'triggered',
      trigger: { kind: 'attacks', what: { kind: 'this' } },
      effect: {
        kind: 'mayPay',
        cost: [{ kind: 'energy', count: 2 }],
        effect: {
          kind: 'reflexive',
          targets: [
            {
              id: 't1',
              what: {
                kind: 'object',
                filter: {
                  zone: 'graveyard',
                  controller: 'you',
                  anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }],
                },
              },
            },
          ],
          effect: {
            kind: 'gainJumpStart',
            objects: { kind: 'target', id: 't1' },
            duration: 'untilEndOfTurn',
          },
          afterPayment: true,
        },
      },
    });
  });

  test.each([3, 4] as const)(
    '%i seats: crewed, it attacks; two energy paid, the Bolt in the graveyard is cast with jump-start and exiled',
    (seats) => {
      let b = scenario({ seats })
        .define(RACER.card.definition)
        .seat(0)
        .energy(2)
        .library(...FILLER)
        .battlefield(NAME, BEARS, 'Mountain')
        .graveyard(BOLT)
        .hand('Island')
        .seat(1)
        .library(...FILLER)
        .seat(2)
        .library(...FILLER);
      if (seats === 4) b = b.seat(3).library(...FILLER);
      const g = b.at('precombatMain', { active: 0 }).build();
      g.act(0).activate(NAME);
      g.passAll();
      g.advanceTo('declareAttackers');
      g.act(0).attack(NAME, { player: 2 });
      g.passAll();
      g.act(0).accept();
      g.passAll();
      g.expect.energy(0, 0);
      g.act(0).cast(
        { name: BOLT, zone: 'graveyard', seat: 0 },
        { alternative: 'jumpStart', targets: [{ player: 1 }], pay: true },
      );
      // The only card of the hand is the one discarded for jump-start.
      g.expect.zone('Island', 'graveyard', { seat: 0 });
      g.passAll();
      g.expect.zone(BOLT, 'exile', { seat: 0 });
      g.expect.life(1, 37);
      g.advanceTo('end');
      g.expect.life(2, 35);
    },
  );
});

describe('Razorfield Ripper, the trigger (CR 603.2c, 301.5c, 107.14, 122.1)', () => {
  test('the real card: the trigger and the Reconfigure line (group F) are both read', () => {
    expect(RIPPER.card.support.status).toBe('supported');
    expect(RIPPER.card.support.unparsed).toEqual([]);
  });

  const NAME = 'SYNTHETIC Ripper Trigger';
  // SYNTHETIC: the real trigger line of Razorfield Ripper on a card of the same types, without the Reconfigure line.
  const definition = parsed(
    NAME,
    'Artifact Creature — Equipment Rhino',
    RIPPER_TRIGGER.replace('this creature', '~'),
    { manaCost: '{2}{W}', power: '3', toughness: '3', colors: ['W'] },
  );

  test('one ability for each subject, "it" the attacking creature, X the energy the controller has', () => {
    const body = {
      kind: 'sequence',
      effects: [
        { kind: 'gainEnergy', player: { kind: 'you' }, amount: 1 },
        {
          kind: 'modifyPt',
          objects: { kind: 'triggerSubject' },
          power: { kind: 'energyCounters' },
          toughness: { kind: 'energyCounters' },
          duration: 'untilEndOfTurn',
        },
      ],
    };
    expect(definition.faces[0]?.abilities).toEqual([
      { kind: 'triggered', trigger: { kind: 'attacks', what: { kind: 'this' } }, effect: body },
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'attached' } },
        effect: body,
      },
    ]);
    expect(validateCard(definition)).toEqual([]);
  });

  test.each([3, 4] as const)(
    '%i seats: it attacks an opponent, gets one energy, and +X/+X for the energy after it',
    (seats) => {
      let b = scenario({ seats })
        .define(definition)
        .seat(0)
        .energy(3)
        .library(...FILLER)
        .battlefield(NAME)
        .seat(1)
        .library(...FILLER)
        .seat(2)
        .library(...FILLER);
      if (seats === 4) b = b.seat(3).library(...FILLER);
      const g = b.at('precombatMain', { active: 0 }).build();
      g.advanceTo('declareAttackers');
      g.act(0).attack(NAME, { player: 1 });
      g.passAll();
      g.expect.energy(0, 4);
      g.expect.pt(NAME, 7, 7);
      g.advanceTo('end');
      g.expect.life(1, 33);
      for (const s of seats === 4 ? ([2, 3] as const) : ([2] as const)) g.expect.life(s, 40);
    },
  );
});

describe('Blaster Hulk (CR 603.12, 603.3d, 601.2d, 608.2b)', () => {
  const NAME = HULK.golden.name;
  const table = (seats: 3 | 4, energy: number) => {
    let b = scenario({ seats })
      .define(HULK.card.definition)
      .seat(0)
      .energy(energy)
      .library(...FILLER)
      .battlefield(NAME)
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS)
      .seat(2)
      .library(...FILLER);
    if (seats === 4) b = b.seat(3).library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME, { player: seats === 4 ? 3 : 2 });
    return g;
  };

  test.each([3, 4] as const)(
    '%i seats: it attacks one opponent, pays eight and divides the damage among a creature and each opponent',
    (seats) => {
      const g = table(seats, 6);
      g.passAll();
      g.act(0).accept();
      g.expect.energy(0, 0);
      // Bears 2; with three opponents 2 each, with two 3 each: 8 in all.
      const each = seats === 4 ? 2 : 3;
      const opponents: SeatId[] = seats === 4 ? [1, 2, 3] : [1, 2];
      const result = g.act(0).try.action({
        kind: 'chooseTargets',
        targets: share(g, [[BEARS, 2], ...opponents.map((s) => [s, each] as const)]),
      });
      expect(result.ok).toBe(true);
      g.passAll();
      g.expect.zone(BEARS, 'graveyard', { seat: 1 });
      for (const s of opponents) g.expect.life(s, 40 - each);
      g.expect.life(0, 40);
      g.expect.invariants();
    },
  );

  test('too little energy: the two energy are gained and nothing is offered', () => {
    const g = table(4, 0);
    g.passAll();
    g.expect.energy(0, 2);
    g.expect.stack([]);
  });

  test('declined: the energy is kept and no ability goes on the stack', () => {
    const g = table(3, 6);
    g.passAll();
    g.act(0).decline();
    g.expect.energy(0, 8);
    g.expect.stack([]);
  });
});
