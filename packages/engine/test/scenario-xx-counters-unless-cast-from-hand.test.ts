// "This creature enters with three +1/+1 counters on it if you didn't cast it from your hand." (Epochrasite; `entersWithCounters` with `unlessCastFromHand`).
// Pins: CR 614.1c (a replacement effect of the permanent as it enters), CR 601.2a (the zone a spell is cast from), ruling 2007-05-01 (the counters come when it is cast from
// another zone or put onto the battlefield by an effect). The card is SYNTHETIC (src/cards/fixtures/synthetic-eldrazi-counters.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { twoSeatGame } from './two-seat-helpers';

const GOLEM = 'SYNTHETIC Hand Shy Golem';
const REANIMATE = 'SYNTHETIC Reanimate Pay Life';

test('the card is valid', () => {
  expect(validateCard(syntheticCard(GOLEM))).toEqual([]);
});

describe('"enters with three +1/+1 counters on it if you didn\'t cast it from your hand"', () => {
  test('cast from the hand: no counters', () => {
    const g = twoSeatGame((b) => b.hand(GOLEM).battlefield('Mountain', { count: 2 }));
    g.act(0).cast(GOLEM, { pay: true });
    g.passAll();
    g.expect.zone(GOLEM, 'battlefield');
    g.expect.counters(GOLEM, {});
    g.expect.pt(GOLEM, 1, 1);
    g.expect.invariants();
  });

  test('put onto the battlefield by an effect: three counters', () => {
    const g = twoSeatGame((b) =>
      b.hand(REANIMATE).graveyard(GOLEM).battlefield('Swamp', { count: 2 }),
    );
    g.act(0).cast(REANIMATE, { pay: true, targets: [GOLEM] });
    g.passAll();
    g.expect.zone(GOLEM, 'battlefield');
    g.expect.counters(GOLEM, { '+1/+1': 3 });
    g.expect.pt(GOLEM, 4, 4);
    g.expect.invariants();
  });
});
