// "Whenever you cast an instant or sorcery spell with a single target, you may copy it. If you do, those spells gain wither.
// You may choose new targets for the copy." (Spinerock Tyrant shape; CR 707.10, 707.10c, 613.1f, 115.9a, 702.80a).
// Pins: the trigger reads only a spell put on the stack with exactly one target, the spell and its copy both have wither
// (so they put -1/-1 counters on a creature, CR 120.3d), a spell that can't be copied gains nothing, and a copy that is
// declined gives nothing either. Cards are SYNTHETIC (src/cards/fixtures/synthetic-copies.ts).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';

const ECHO = 'SYNTHETIC Wither Echo';
const BOLT = 'SYNTHETIC Copy Bolt'; // {R} instant: 2 damage to any target
const SPLIT = 'SYNTHETIC Split Bolt'; // {1}{R} sorcery: two targets
const UNCOPYABLE = 'SYNTHETIC Uncopyable Bolt'; // {R} instant: 2 damage to any target, can't be copied
const SPIDER = 'Giant Spider'; // 2/4
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const game = (hand: readonly string[]) =>
  scenario()
    .seat(0)
    .life(20)
    .hand(...hand)
    .battlefield(ECHO, 'Mountain', 'Mountain', 'Mountain')
    .library(...FILLER)
    .seat(1)
    .life(20)
    .battlefield(SPIDER)
    .library(...FILLER)
    .build();

const resolveTop = (g: ScenarioGame): void => {
  g.pass();
  g.pass();
};
const witherCounters = (g: ScenarioGame): number =>
  g.object({ name: SPIDER, zone: 'battlefield' }).counters['-1/-1'] ?? 0;

describe('the spell and its copy gain wither (CR 707.10, 613.1f, 702.80a)', () => {
  test('the card passes the engine validation', () => {
    expect(validateCard(syntheticCard(ECHO))).toEqual([]);
  });

  test('a spell with a single target is copied, and both put -1/-1 counters instead of damage', () => {
    const g = game([BOLT]);
    g.act(0).cast(BOLT, { targets: [{ name: SPIDER }], pay: true });
    g.pass(); // the trigger goes on the stack and resolves
    g.pass();
    g.act(0).accept();
    // The copy's controller may choose new targets: keep the Spider.
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ name: SPIDER });
    resolveTop(g); // the copy
    expect(witherCounters(g)).toBe(2);
    resolveTop(g); // the original
    // 4 counters on a 2/4: toughness 0, it dies as a state-based action.
    g.expect.zone(SPIDER, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('declining the copy gives the spell no wither', () => {
    const g = game([BOLT]);
    g.act(0).cast(BOLT, { targets: [{ name: SPIDER }], pay: true });
    g.pass();
    g.pass();
    g.act(0).decline();
    resolveTop(g);
    expect(witherCounters(g)).toBe(0);
    g.expect.stack([]);
  });

  test('a spell with two targets does not trigger it', () => {
    const g = game([SPLIT]);
    g.act(0).cast(SPLIT, { targets: [{ name: SPIDER }, { player: 1 }], pay: true });
    g.expect.stack([SPLIT]);
  });

  test("a spell that can't be copied is not copied and gains nothing", () => {
    const g = game([UNCOPYABLE]);
    g.act(0).cast(UNCOPYABLE, { targets: [{ name: SPIDER }], pay: true });
    g.pass();
    g.pass();
    g.act(0).accept();
    expect(Object.values(g.state.objects).filter((o) => o.copyOf !== undefined)).toHaveLength(0);
    resolveTop(g);
    expect(witherCounters(g)).toBe(0);
  });
});
