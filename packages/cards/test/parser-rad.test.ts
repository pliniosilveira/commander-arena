// Radiation wording (CR 728, 122.1i, 614.1): "each opponent gets a number of rad counters equal to its power", "you get X rad counters", "you get half X rad counters, rounded
// up", "Each creature gets twice -X/-X", "the number of rad counters you have", "if defending player has a rad counter", "if they have no rad counters" and "You gain life
// rather than lose life from radiation". The lines are the Oracle text of cards in the golden corpus; the grammar reads each, the lowering gives the engine's nodes, and the engine
// runs what the lowering produced (cards of the lowered text are SYNTHETIC shells that carry the abilities the lowering made).
import {
  applyAction,
  type CardDefinition,
  syntheticCard,
  validateCard,
} from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const DRINK = 'Draw X cards, then you get half X rad counters, rounded up.';
const GHOUL =
  'When this creature dies, each opponent gets a number of rad counters equal to its power.';
const FALLOUT =
  'Each creature gets twice -X/-X until end of turn. Each player gets X rad counters.';
const AMBUSHER = 'This creature can’t be blocked as long as defending player has a rad counter.';
const STRONG = 'You gain life rather than lose life from radiation.';

describe('the grammar reads the rad counter wording', () => {
  test('half X, rounded up, and X rad counters', () => {
    expect(readAll(DRINK, 'instant').spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'draw' },
        { kind: 'gainRad', player: { kind: 'you' }, amount: { kind: 'half' } },
      ],
    });
  });

  test('each opponent gets a number of rad counters equal to its power (Feral Ghoul)', () => {
    expect(readAll(GHOUL, 'creature', ['Zombie', 'Mutant']).abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: { kind: 'gainRad', player: { kind: 'eachOpponent' }, amount: { kind: 'powerOf' } },
    });
  });

  test('twice -X/-X to each creature and X rad counters to each player (Nuclear Fallout)', () => {
    expect(readAll(FALLOUT, 'sorcery').spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [{ kind: 'modifyPt' }, { kind: 'gainRad', player: { kind: 'eachPlayer' } }],
    });
  });

  test('can not be blocked as long as defending player has a rad counter (Nightkin Ambusher)', () => {
    expect(readAll(AMBUSHER, 'creature').abilities[0]).toMatchObject({
      kind: 'static',
      static: { kind: 'restriction', restriction: 'cantBeBlocked' },
      condition: { kind: 'playerHasRadCounters', player: { kind: 'defendingPlayer' } },
    });
  });

  test('you gain life rather than lose life from radiation (Strong)', () => {
    expect(readAll(STRONG, 'creature').abilities[0]).toMatchObject({
      kind: 'static',
      static: { kind: 'radiationGainsLife' },
    });
  });

  test('the number of rad counters you have is an amount (a cost reduction too)', () => {
    const text =
      '{5}, {T}: Draw a card. This ability costs {1} less to activate for each rad counter you have.';
    expect(readAll(text, 'land').abilities).toHaveLength(1);
  });

  test('that player gets two rad counters if they don\u2019t have any rad counters. Otherwise, proliferate (Vexing Radgull)', () => {
    const text =
      'Whenever this creature deals combat damage to a player, that player gets two rad counters if they don\u2019t have any rad counters. Otherwise, proliferate.';
    expect(readAll(text, 'creature').abilities[0]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'conditional',
        condition: { kind: 'triggerPlayerStat', stat: 'radCounters' },
        effect: { kind: 'gainRad', amount: 2 },
        else: { kind: 'proliferate' },
      },
    });
  });

  test('the Vault 12 chapters: X tokens from the total rad counters, counters on Zombies and Mutants', () => {
    const two = readAll(
      'Create X 2/2 black Zombie Mutant creature tokens, where X is the total number of rad counters among players.',
      'sorcery',
    );
    expect(two.spell?.effect).toMatchObject({
      kind: 'createToken',
      count: { kind: 'radCounters', players: { kind: 'eachPlayer' } },
    });
    const three = readAll(
      'Put two +1/+1 counters on each creature you control that\u2019s a Zombie or Mutant.',
      'sorcery',
    ).spell?.effect;
    expect(three).toMatchObject({ kind: 'addCounters', counter: '+1/+1', count: 2 });
  });

  test('near misses are not read', () => {
    for (const text of [
      'You get X rad counter.',
      'You get half X rad counters.',
      'You get a number of rad counters.',
      'You gain life rather than lose life from radiations.',
      'This creature can’t be blocked as long as defending player has a rad.',
    ]) {
      expect(dropped(text, 'creature').reason, text).toBeDefined();
    }
  });
});

function shell(base: string, patch: Partial<CardDefinition['faces'][number]>, name: string) {
  const card = syntheticCard(base);
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  return { ...card, name, faces: [{ ...face, name, ...patch }] };
}

describe('the engine runs what the lowering produced', () => {
  test('Nuclear Fallout shell is valid, and X rad counters go to every player at a table of four', () => {
    const spell = readAll(FALLOUT, 'sorcery').spell;
    const card = shell('SYNTHETIC Rad Dose', { manaCost: ['X', '1'], spell }, 'SYNTHETIC Fallout');
    expect(validateCard(card)).toEqual([]);
    const g = scenario({ seats: 4 })
      .seat(0)
      .define(card)
      .hand('SYNTHETIC Fallout')
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library('Island', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .seat(3)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('SYNTHETIC Fallout', { x: 2, pay: true });
    g.passAll();
    for (const seat of [0, 1, 2, 3] as const) expect(g.state.seats[seat]?.rad).toBe(2);
  });

  test('the Strong shell gains life from radiation instead of losing it', () => {
    const ability = readAll(STRONG, 'creature').abilities[0];
    if (ability === undefined) throw new Error('no ability');
    const card = shell(
      'SYNTHETIC Experienced Shaman',
      { abilities: [ability] },
      'SYNTHETIC Radiant',
    );
    expect(validateCard(card)).toEqual([]);
    const g = scenario()
      .seat(0)
      .define(card)
      .battlefield('SYNTHETIC Radiant')
      .rad(2)
      .library('Island', 'SYNTHETIC Rad Filler', 'SYNTHETIC Rad Filler', 'Plains', 'Plains')
      .life(20)
      .seat(1)
      .library('Island', { count: 6 })
      .at('upkeep', { active: 0, turn: 3 })
      .build();
    g.advanceTo('precombatMain');
    g.passAll();
    expect(g.state.seats[0]?.life).toBe(22);
    expect(g.state.seats[0]?.rad).toBe(0);
  });

  const ambush = () => {
    const ability = readAll(AMBUSHER, 'creature').abilities[0];
    if (ability === undefined) throw new Error('no ability');
    return shell('SYNTHETIC Experienced Shaman', { abilities: [ability] }, 'SYNTHETIC Ambusher');
  };

  // CR 509.1b: the condition names the player that creature attacks, not any opponent: at a table of three only seat 1's counters matter when seat 1 is attacked.
  test.each([
    ['the defending player has a rad counter', 1, false],
    ['only another opponent has a rad counter', 2, true],
  ] as const)('Nightkin shell: %s', (_label, radSeat, canBlock) => {
    const b = scenario({ seats: 3 })
      .seat(0)
      .define(ambush())
      .battlefield('SYNTHETIC Ambusher')
      .library('Island', { count: 4 })
      .seat(1)
      .battlefield('Grizzly Bears')
      .library('Island', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 });
    const g = b.seat(radSeat).rad(1).at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['SYNTHETIC Ambusher'], { player: 1 });
    g.advanceTo('declareBlockers');
    const accepted = applyAction(g.state, 1, {
      kind: 'declareBlockers',
      blocks: [{ blocker: g.id('Grizzly Bears'), attacker: g.id('SYNTHETIC Ambusher') }],
    }).ok;
    expect(accepted).toBe(canBlock);
  });

  test('Feral Ghoul shell: each opponent gets rad counters equal to its power when it dies (three seats)', () => {
    const ability = readAll(GHOUL, 'creature', ['Zombie', 'Mutant']).abilities[0];
    if (ability === undefined) throw new Error('no ability');
    const card = shell(
      'SYNTHETIC Experienced Shaman',
      { abilities: [ability], power: 3, toughness: 3 },
      'SYNTHETIC Ghoul',
    );
    expect(validateCard(card)).toEqual([]);
    const g = scenario({ seats: 3 })
      .seat(0)
      .define(card)
      .battlefield('SYNTHETIC Ghoul', 'Mountain')
      .hand('Lightning Bolt')
      .seat(1)
      .library('Island', { count: 4 })
      .seat(2)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Lightning Bolt', { targets: ['SYNTHETIC Ghoul'], pay: true });
    g.passAll();
    expect(g.state.seats[1]?.rad).toBe(3);
    expect(g.state.seats[2]?.rad).toBe(3);
    expect(g.state.seats[0]?.rad ?? 0).toBe(0);
  });
});
