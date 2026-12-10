// A player leaves a game of three or four seats in the middle of a turn, a step or an effect (CR 800.4, issue 753). Pins:
// - CR 800.4j: "If a player leaves the game during their turn, that turn continues to its completion without an active player": no one draws in its draw step
//   (CR 504.1, the draw is the active player's), the cleanup step goes on without priority (CR 514.3), and the view says there is no active player.
// - CR 802.4 (Attack multiple players option): each defending player declares blockers in APNAP order; one who leaves while declaring takes nothing with them,
//   the next defending player still declares (CR 509.1, 800.4a).
// - CR 800.4f: "If an object requires a player who has left the game to pay a cost or choose whether to pay a cost, that cost is not paid" ("unless that player
//   pays", CR 118.12a): the resolution goes on at once, with the cost not paid.
// - CR 800.4c: a control effect that ends when the player who controlled the object by default has left the game exiles the object.
// The cards are real fixtures, SYNTHETIC ones of `src/cards/fixtures/`, or SYNTHETIC ones defined here.
import { describe, expect, test } from 'vitest';
import { getView } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const BEARS = 'Grizzly Bears';
const BOLT = 'Lightning Bolt';
const STRICT = 'SYNTHETIC Strict Tax Collector'; // draw a card unless that player pays {1}
const BLOOD = 'SYNTHETIC Blood Tax Collector'; // draw a card unless that player pays 2 life
const BEAM = 'SYNTHETIC Borg Beam'; // assimilate target creature card from a graveyard
const BORROW = 'SYNTHETIC Borrow Creature'; // gain control of target creature until end of turn
const FILLER = Array.from({ length: 20 }, () => 'Island');

/** SYNTHETIC: "Whenever an opponent casts a spell, draw a card unless that player pays {1}. Then you gain 3 life." */
const TAX_THEN_GAIN = singleFaceCard({
  name: 'SYNTHETIC Strict Tax Then Gain',
  manaCost: ['2', 'U'],
  types: ['enchantment'],
  colors: ['U'],
  colorIdentity: ['U'],
  oracleText:
    'Whenever an opponent casts a spell, draw a card unless that player pays {1}. Then you gain 3 life.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'castSpell', filter: { stackKind: 'spell' }, by: 'opponent' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'unlessPays',
            player: { kind: 'controllerOf', of: { kind: 'triggerSubject' } },
            cost: [{ kind: 'mana', symbols: ['1'] }],
            effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
          },
          { kind: 'gainLife', player: { kind: 'you' }, amount: 3 },
        ],
      },
    },
  ],
});

const drawsOf = (g: ScenarioGame, seat: number, from: number) =>
  g.events
    .slice(from)
    .filter(
      (e) => (e.kind === 'cardDrawn' || e.kind === 'drewFromEmptyLibrary') && e.seat === seat,
    );

describe('a turn without an active player (CR 800.4j)', () => {
  const three = () =>
    scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER);

  test('the active player leaves in their upkeep: nobody draws in the draw step, and the turn goes on to its end', () => {
    const g = three().at('upkeep', { active: 0 }).build();
    g.act(0).concede();
    const mark = g.events.length;
    g.advanceTo('precombatMain');
    expect(drawsOf(g, 0, mark)).toEqual([]);
    expect(g.state.turn.activeSeat).toBe(0);
    expect(g.state.pending?.seat).toBe(1);
    g.advanceTo('upkeep');
    expect(g.state.turn.activeSeat).toBe(1);
    g.expect.invariants();
  });

  test('the view says the turn has no active player while it lasts, and not on the next turn', () => {
    const g = three().at('precombatMain', { active: 0 }).build();
    g.act(0).concede();
    const view = getView(g.state, 1);
    expect(view.activeSeat).toBe(0);
    expect(view.noActivePlayer).toBe(true);
    g.advanceTo('upkeep');
    expect(getView(g.state, 1).noActivePlayer).toBeUndefined();
  });

  test('the mirror: another player leaves on the turn of seat 0, who stays the active player', () => {
    const g = three().at('precombatMain', { active: 0 }).build();
    g.act(0).pass();
    g.act(1).concede();
    expect(getView(g.state, 2).noActivePlayer).toBeUndefined();
  });

  test('the active player leaves while discarding to their hand size: the cleanup step goes on with no priority (CR 514.3)', () => {
    const g = three()
      .seat(0)
      .hand(...Array.from({ length: 9 }, () => 'Island'))
      .at('end', { active: 0 })
      .build();
    g.advanceTo('cleanup');
    g.expect.pending('discard', 0);
    const mark = g.events.length;
    g.act(0).concede();
    expect(g.state.turn.activeSeat).toBe(1);
    expect(g.events.slice(mark).some((e) => e.kind === 'stepBegan' && e.step === 'upkeep')).toBe(
      true,
    );
    g.expect.invariants();
  });
});

describe('a defending player leaves while declaring blockers (CR 802.4, 509.1)', () => {
  test('the next defending player in APNAP order still declares their blockers', () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .battlefield(BEARS, BEARS)
      .library(...FILLER)
      .seat(1)
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(2)
      .battlefield(BEARS)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: `${BEARS}[0]`, target: { player: 1 } },
      { attacker: `${BEARS}[1]`, target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    g.expect.pending('declareBlockers', 1);
    g.act(1).concede();
    g.expect.pending('declareBlockers', 2);
    g.expect.invariants();
  });
});

describe('a player who has left does not pay a cost (CR 800.4f)', () => {
  /** Seat 1 is active and casts Lightning Bolt at seat 2; seat 0 controls the tax `watcher`. */
  const board = (watcher: string) => {
    const g = scenario({ seats: 3 })
      .define(TAX_THEN_GAIN)
      .seat(0)
      .life(40)
      .battlefield(watcher)
      .library(...FILLER)
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain', 'Mountain')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    return g;
  };

  test('the payer leaves at the "unless that player pays {1}" question: the card is drawn and the rest of the ability resolves at once, once', () => {
    const g = board(TAX_THEN_GAIN.name);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    g.expect.pending('confirmOptional', 1);
    g.act(1).concede();
    g.expect.handSize(0, 1);
    expect(g.state.seats[0]?.life).toBe(43);
    g.expect.stack([]);
    // The ability is not left on the stack to resolve again.
    g.advanceTo('beginningOfCombat');
    g.expect.handSize(0, 1);
    expect(g.state.seats[0]?.life).toBe(43);
    g.expect.invariants();
  });

  test('the mirror: the payer stays and pays, so no card is drawn and the life is gained', () => {
    const g = board(TAX_THEN_GAIN.name);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    g.act(1).accept();
    g.act(1).payAuto();
    g.expect.handSize(0, 0);
    expect(g.state.seats[0]?.life).toBe(43);
  });

  test('the payer has left before the ability resolves: nobody is asked to pay 2 life, and the card is drawn', () => {
    const g = board(BLOOD);
    g.act(1).concede();
    g.act(2).pass();
    g.act(0).pass();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('the mirror: the payer stays and is asked to pay 2 life', () => {
    const g = board(BLOOD);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    g.expect.pending('confirmOptional', 1);
  });

  test('the strict collector: the payer leaves at the question and the card is drawn before anyone gets priority', () => {
    const g = board(STRICT);
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    g.act(1).concede();
    g.expect.handSize(0, 1);
    g.expect.stack([]);
    // CR 800.4j: the active player has left; the next player in turn order gets priority.
    g.expect.pending('priority', 2);
  });
});

/** SYNTHETIC: a 2/2 with "Ward {2}". */
const WARD_BEAR = singleFaceCard({
  name: 'SYNTHETIC Leave Ward Bear',
  manaCost: ['1', 'G'],
  types: ['creature'],
  colors: ['G'],
  colorIdentity: ['G'],
  power: 2,
  toughness: 2,
  oracleText: 'Ward {2}',
  abilities: [
    { kind: 'keyword', keyword: { kind: 'ward', cost: [{ kind: 'mana', symbols: ['2'] }] } },
  ],
});

describe('a player leaves at the question of a ward cost (CR 800.4f, 702.21a)', () => {
  test('the ward ability finishes resolving at once: the spell left the game with its controller, and the active player gets priority', () => {
    const g = scenario({ seats: 3 })
      .define(WARD_BEAR)
      .seat(0)
      .battlefield(WARD_BEAR.name)
      .library(...FILLER)
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [{ name: WARD_BEAR.name }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).pass();
    g.expect.pending('confirmOptional', 1);
    g.act(1).concede();
    g.expect.stack([]);
    g.expect.zone(WARD_BEAR.name, 'battlefield', { seat: 0 });
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });
});

describe('a control effect ends after the default controller has left (CR 800.4c)', () => {
  /**
   * Seat 0 assimilates the Bears of seat 2's graveyard (they enter under seat 0's control: seat 0 controls them by default, seat 2 owns them); then seat 1
   * gains control of them until end of turn.
   */
  const stolen = () => {
    const g = scenario({ seats: 4 })
      .seat(0)
      .hand(BEAM)
      .battlefield('Swamp', 'Swamp')
      .library(...FILLER)
      .seat(1)
      .hand(BORROW)
      .battlefield('Mountain', 'Mountain')
      .library(...FILLER)
      .seat(2)
      .graveyard(BEARS)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(BEAM).targets([BEARS]).pay();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).pass();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.act(0).pass();
    g.act(1).cast(BORROW, { targets: [{ name: BEARS }], pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(3).pass();
    g.act(0).pass();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    return g;
  };

  test('seat 0 leaves: the Bears stay with seat 1 until the effect ends, then they are exiled', () => {
    const g = stolen();
    g.expect.pending('priority', 0);
    g.act(0).concede();
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.advanceTo('upkeep');
    expect(g.state.turn.activeSeat).toBe(1);
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    g.expect.invariants();
  });

  test('seat 0 leaves, then seat 1 leaves: as the effect of seat 1 ends with it, the Bears are exiled at once', () => {
    const g = stolen();
    g.act(0).concede();
    g.expect.pending('priority', 1);
    g.act(1).concede();
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    expect(g.state.result).toBeNull();
    g.expect.invariants();
  });

  test('the mirror: seat 0 stays, and the Bears go back to seat 0 as the effect ends', () => {
    const g = stolen();
    g.advanceTo('upkeep');
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });
});
