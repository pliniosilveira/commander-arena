// The Creative Energy deck (issue 114), group G: attack and damage triggers that use energy. REAL cards of the golden corpus read through the grammar only (no override), defined
// in an engine scenario and played through applyAction on three and four seats. Blaster Hulk ("Whenever this creature attacks, you get {E}{E}, then you may pay eight {E}. When
// you do, this creature deals 8 damage divided as you choose among up to eight targets", CR 603.12, 603.3d, 601.2d, 608.2b, 107.14).
import { readFileSync } from 'node:fs';
import { type ChosenTarget, type SeatId, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return { golden, card: importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES) };
};

const HULK = real('Blaster Hulk');
const BEARS = 'Grizzly Bears'; // 2/2
const FILLER = ['Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;

describe('the cards read', () => {
  test.each([HULK])(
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
