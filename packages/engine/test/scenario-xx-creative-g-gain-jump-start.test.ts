// "Whenever ~ attacks, you may pay {E}{E}. When you do, target instant or sorcery card in your graveyard gains jump-start until end of turn." (Creative Energy deck, issue 114:
// Filigree Racer). The effect `gainJumpStart` gives the card the keyword jump-start (CR 702.133a) until the end of the turn (CR 611.2a), as a continuous effect that names the card
// (CR 611.2c, 400.7: a card that leaves the graveyard is a new object without it). The card is then cast from its owner's graveyard by discarding a card in addition to its other
// costs, at the timing of its type (the ruling), and exiled whenever it leaves the stack (the ruling). Cards are SYNTHETIC, written here.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import type { CardDefinition, Effect } from '../src/index';
import { getLegalActions, validateCard } from '../src/index';
import type { ScenarioGame } from '../src/testing/index';
import { scenario } from '../src/testing/index';

const RACER = 'SYNTHETIC Jump Racer';
const BOLT = 'Lightning Bolt'; // {R} instant: 3 damage to any target
const SORCERY = 'SYNTHETIC Calamity Gain Two'; // {1}{R} sorcery, no jump-start
const LIBRARY = ['Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain'] as const;

const grant: Effect = {
  kind: 'gainJumpStart',
  objects: { kind: 'target', id: 't1' },
  duration: 'untilEndOfTurn',
};

const RACER_CARD: CardDefinition = singleFace({
  name: RACER,
  manaCost: ['3', 'R'],
  types: ['artifact', 'creature'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 5,
  toughness: 5,
  oracleText: 'SYNTHETIC',
  abilities: [
    {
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
          effect: grant,
          afterPayment: true,
        },
      },
    },
  ],
});

describe('the card validates', () => {
  test('a target card of the graveyard gains jump-start until end of turn', () => {
    expect(validateCard(RACER_CARD)).toEqual([]);
  });

  test('the card is a target or a chosen card, for the turn', () => {
    const face = RACER_CARD.faces[0];
    const ability = face?.abilities[0];
    if (face === undefined || ability?.kind !== 'triggered') throw new Error('no trigger');
    const withGrant = (changed: unknown): CardDefinition =>
      JSON.parse(
        JSON.stringify(RACER_CARD).replace(JSON.stringify(grant), JSON.stringify(changed)),
      );
    expect(validateCard(withGrant({ ...grant, duration: 'permanent' })).length).toBeGreaterThan(0);
    expect(validateCard(withGrant({ ...grant, objects: { kind: 'this' } })).length).toBeGreaterThan(
      0,
    );
  });
});

const table = (seats: 3 | 4, energy: number, graveyard: readonly string[]) => {
  let b = scenario({ seats })
    .define(RACER_CARD)
    .seat(0)
    .energy(energy)
    .library(...LIBRARY)
    .battlefield(RACER, 'Mountain', 'Mountain', 'Mountain')
    .hand('Island', 'Forest');
  for (const card of graveyard) b = b.graveyard(card);
  b = b
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY);
  if (seats === 4) b = b.seat(3).library(...LIBRARY);
  const g = b.at('precombatMain', { active: 0 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack(RACER, { player: seats === 4 ? 3 : 1 });
  return g;
};

const jumpStartOption = (g: ScenarioGame, name: string) => {
  const card = g.find({ name, zone: 'graveyard', seat: 0 })[0];
  return getLegalActions(g.state, 0).filter(
    (a) => a.kind === 'castSpell' && a.object === card?.id && a.alternative === 'jumpStart',
  );
};

const payAndTarget = (g: ScenarioGame, name: string) => {
  g.passAll();
  g.act(0).accept();
  // The only card of the graveyard is the only legal target: it is chosen without a question (CR 603.3d).
  if (g.state.pending?.kind === 'targets')
    g.act(0).chooseTargets({ name, zone: 'graveyard', seat: 0 });
  g.passAll();
};

describe('"target instant or sorcery card in your graveyard gains jump-start until end of turn" (CR 702.133a, 611.2a)', () => {
  test.each([3, 4] as const)(
    '%i seats: paid, the instant is cast from the graveyard by discarding a card, and exiled afterwards',
    (seats) => {
      const g = table(seats, 2, [BOLT]);
      expect(jumpStartOption(g, BOLT)).toEqual([]);
      payAndTarget(g, BOLT);
      g.expect.energy(0, 0);
      expect(jumpStartOption(g, BOLT)).toHaveLength(1);
      g.act(0).cast(
        { name: BOLT, zone: 'graveyard', seat: 0 },
        { alternative: 'jumpStart', targets: [{ player: 2 }], pay: true },
      );
      g.act(0).chooseCards({ name: 'Island', zone: 'hand', seat: 0 });
      g.passAll();
      g.expect.life(2, 37);
      g.expect.zone(BOLT, 'exile', { seat: 0 });
      g.expect.handSize(0, 1);
    },
  );

  test('a sorcery keeps its timing: not in combat, but in the main phase after it (the ruling)', () => {
    const g = table(3, 2, [SORCERY]);
    payAndTarget(g, SORCERY);
    expect(jumpStartOption(g, SORCERY)).toEqual([]);
    g.advanceTo('postcombatMain');
    expect(jumpStartOption(g, SORCERY)).toHaveLength(1);
  });

  test('it lasts until end of turn only', () => {
    const g = table(3, 2, [BOLT]);
    payAndTarget(g, BOLT);
    expect(jumpStartOption(g, BOLT)).toHaveLength(1);
    g.advanceTo('upkeep', { turn: 'next' });
    expect(jumpStartOption(g, BOLT)).toEqual([]);
  });

  test('declined, or without energy: no jump-start', () => {
    const declined = table(3, 2, [BOLT]);
    declined.passAll();
    declined.act(0).decline();
    declined.expect.energy(0, 2);
    expect(jumpStartOption(declined, BOLT)).toEqual([]);
    const poor = table(3, 1, [BOLT]);
    poor.passAll();
    poor.expect.stack([]);
    expect(jumpStartOption(poor, BOLT)).toEqual([]);
  });
});
