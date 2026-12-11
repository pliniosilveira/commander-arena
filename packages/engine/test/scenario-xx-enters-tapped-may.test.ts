// "You may have ~ enter tapped. If you do, you get two rad counters." (Mariposa Military Base)
// Pins: CR 614.1d ("You may have [this permanent] enter tapped" is a replacement effect of the permanent itself), CR 614.12 (it is applied as the permanent enters: the question is
// asked before it is on the battlefield), CR 122.1i (rad counters are counters a player gets), CR 305.1 (playing a land uses no stack), CR 608.3 (a permanent spell becomes a
// permanent as it resolves). The answer is the other way round from a shock land's: accepting enters it tapped and gives the counters, declining enters it untapped.
// Works at a table of three and four players. Cards are SYNTHETIC (src/cards/fixtures/synthetic-rad.ts).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getView, syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { confirmOptionalDecision } from './pending-helpers';

const LAND = 'SYNTHETIC Rad Land';
const ROCK = 'SYNTHETIC Rad Rock';
const SHOCK = 'SYNTHETIC Shock Land';

const rad = (g: ScenarioGame, seat: 0 | 1 | 2 | 3): number | undefined =>
  getView(g.state, seat).seats[seat]?.rad;

describe('the cards are valid', () => {
  test.each([LAND, ROCK])('%s', (name) => {
    expect(validateCard(syntheticCard(name))).toEqual([]);
  });
  test('a rad count below one is refused', () => {
    const bad = syntheticCard(LAND);
    const face = bad.faces[0];
    if (face === undefined) throw new Error('no face');
    const broken = {
      ...bad,
      faces: [
        {
          ...face,
          abilities: [
            { kind: 'replacement', replacement: { kind: 'entersTappedMayGainRad', rad: 0 } },
          ],
        },
      ],
    } as typeof bad;
    expect(validateCard(broken).length).toBeGreaterThan(0);
  });
});

describe('a land played from the hand (CR 614.1c, 614.12)', () => {
  test('the question comes before the land enters, and names the counters', () => {
    const g = scenario().seat(0).hand(LAND).seat(1).build();
    const inHand = g.id(LAND);
    g.act(0).playLand(LAND);
    const d = confirmOptionalDecision(g);
    expect(d.seat).toBe(0);
    expect(d.source).toBe(inHand);
    expect(d.sourceName).toBe(LAND);
    expect(d.mayTapForRad).toEqual({ rad: 2 });
    expect(d.cost).toBeUndefined();
    g.expect.zone(LAND, 'hand', { seat: 0 });
    g.expect.noObject(LAND, { zone: 'battlefield' });
    expect(g.state.seats[0]?.landsPlayedThisTurn).toBe(0);
    expect(rad(g, 0)).toBeUndefined();
    g.expect.invariants();
  });

  test('accepting: it enters tapped and its controller gets two rad counters', () => {
    const g = scenario().seat(0).hand(LAND).seat(1).build();
    g.act(0).playLand(LAND);
    const before = g.mark();
    g.act(0).accept();
    g.expect.zone(LAND, 'battlefield', { seat: 0 });
    g.expect.tapped(LAND, true);
    expect(rad(g, 0)).toBe(2);
    expect(g.state.seats[0]?.landsPlayedThisTurn).toBe(1);
    g.expect.pending('priority', 0);
    g.expect.eventLog(
      [
        { kind: 'optionalAnswered', seat: 0, accepted: true },
        { kind: 'radChanged', seat: 0, from: 0, to: 2 },
        { kind: 'zoneChanged', fromZone: 'hand', toZone: 'battlefield' },
        { kind: 'landPlayed', seat: 0 },
      ],
      { since: before },
    );
  });

  test('declining: it enters untapped and nobody gets counters', () => {
    const g = scenario().seat(0).hand(LAND).seat(1).build();
    g.act(0).playLand(LAND);
    g.act(0).decline();
    g.expect.zone(LAND, 'battlefield', { seat: 0 });
    g.expect.tapped(LAND, false);
    expect(rad(g, 0)).toBeUndefined();
    g.expect.noEvent({ kind: 'radChanged' });
    g.expect.pending('priority', 0);
    g.act(0).tapForMana(LAND);
    g.expect.pool(0, 'C');
  });

  test('a player who already has rad counters gets two more', () => {
    const g = scenario().seat(0).rad(3).hand(LAND).seat(1).build();
    g.act(0).playLand(LAND);
    g.act(0).accept();
    expect(rad(g, 0)).toBe(5);
  });

  test('it is deterministic: the same answers give the same game', () => {
    const run = () => {
      const g = scenario().seat(0).hand(LAND).seat(1).build();
      g.act(0).playLand(LAND);
      g.act(0).accept();
      return g.hash();
    };
    expect(run()).toBe(run());
  });
});

describe('at a table of three and four players', () => {
  test.each([3, 4] as const)(
    'only the controller is asked and gets the counters (%i seats)',
    (n) => {
      let b = scenario({ seats: n });
      for (let seat = 0; seat < n; seat += 1) b = b.seat(seat);
      const g = b.seat(0).hand(LAND).build();
      g.act(0).playLand(LAND);
      const d = confirmOptionalDecision(g);
      expect(d.seat).toBe(0);
      g.act(0).accept();
      expect(rad(g, 0)).toBe(2);
      for (let seat = 1; seat < n; seat += 1) {
        expect(rad(g, seat as 1 | 2 | 3)).toBeUndefined();
      }
    },
  );
});

describe('a permanent spell with the replacement: asked as it resolves (CR 608.3, 614.12)', () => {
  const resolving = () => {
    const g = scenario().seat(0).hand(ROCK).pool('C').seat(1).build();
    g.act(0).cast(ROCK, { pay: true });
    g.pass();
    g.pass();
    return g;
  };

  test('the spell waits on the stack while the controller is asked', () => {
    const g = resolving();
    const d = confirmOptionalDecision(g);
    expect(d.sourceName).toBe(ROCK);
    expect(d.mayTapForRad).toEqual({ rad: 1 });
    g.expect.stack([ROCK]);
    g.expect.noObject(ROCK, { zone: 'battlefield' });
  });

  test('accepting: it enters tapped, one rad counter, the spell resolved', () => {
    const g = resolving();
    g.act(0).accept();
    g.expect.zone(ROCK, 'battlefield', { seat: 0 });
    g.expect.tapped(ROCK, true);
    expect(rad(g, 0)).toBe(1);
    g.expect.stack([]);
    g.expect.pending('priority', 0);
  });

  test('declining: it enters untapped without counters', () => {
    const g = resolving();
    g.act(0).decline();
    g.expect.tapped(ROCK, false);
    expect(rad(g, 0)).toBeUndefined();
    g.expect.stack([]);
  });
});

describe('what overrides the choice', () => {
  test('a land put onto the battlefield tapped by an effect is not asked and gets no counters', () => {
    // A land that a spell puts onto the battlefield tapped enters tapped whatever its controller would choose (`request.tapped`): nothing to choose, nothing to gain.
    const tappedRecall = singleFace({
      name: 'SYNTHETIC Tapped Recall',
      manaCost: ['0'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText:
        'SYNTHETIC Return target land card from your graveyard to the battlefield tapped.',
      spell: {
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'graveyard', types: ['land'], controller: 'you' },
            },
          },
        ],
        effect: {
          kind: 'moveToZone',
          objects: { kind: 'target', id: 't1' },
          to: 'battlefield',
          tapped: true,
          controller: 'you',
        },
      },
    });
    const g = scenario()
      .define(tappedRecall)
      .seat(0)
      .hand('SYNTHETIC Tapped Recall')
      .graveyard(LAND)
      .seat(1)
      .build();
    g.act(0).cast('SYNTHETIC Tapped Recall', { targets: [LAND], pay: true });
    g.passAll();
    g.expect.pending('priority', 0);
    g.expect.tapped(LAND, true);
    expect(rad(g, 0)).toBeUndefined();
  });

  test('a shock land beside it still asks its own question', () => {
    const g = scenario().seat(0).hand(SHOCK).seat(1).build();
    g.act(0).playLand(SHOCK);
    const d = confirmOptionalDecision(g);
    expect(d.mayTapForRad).toBeUndefined();
    expect(d.cost).toEqual([{ kind: 'payLife', amount: 2 }]);
  });
});
