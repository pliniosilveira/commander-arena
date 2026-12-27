// Ranks 2,500 to 3,000, group 1: the alternative costs that return a permanent. Real card text from the golden corpus, played through applyAction.
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table } from './convert-2500-g2-helpers';

const DAZE = real('Daze');
const SPIDER = real('Spider-Sense');
const BOLT = spell('Bolt', 'SYNTHETIC Bolt deals 3 damage to any target.', '{R}');
const SHOCK = spell('Shock', 'SYNTHETIC Shock deals 2 damage to any target.', '{R}', 'Sorcery');
const BEAR = creature('Bear', '', 2, 2, '{1}{G}');
const PINGER = creature('Pinger', 'When this creature enters, draw a card.', 1, 1, '{G}');
const ISLANDISH = made({
  name: 'SYNTHETIC Isle',
  typeLine: 'Land — Island',
  oracleText: '',
  manaCost: '',
});

describe('Daze', () => {
  const board = (lands: string[]) =>
    table([DAZE, BOLT, ISLANDISH], (s) =>
      s
        .seat(0)
        .hand(BOLT.name)
        .battlefield('Mountain')
        .seat(1)
        .hand(DAZE.name)
        .battlefield(...lands),
    );

  test('cast by returning an Island: nothing is paid and the Island goes to hand', () => {
    const g = board([ISLANDISH.name]);
    g.act(0).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(DAZE.name, { alternative: 'returnPermanents', targets: [BOLT.name], pay: true });
    g.expect.zone(ISLANDISH.name, 'hand');
    settle(g);
    // The controller of the spell cannot pay {1}: it is countered and no damage is dealt.
    expect(g.state.seats[1]?.life).toBe(40);
    g.expect.zone(BOLT.name, 'graveyard');
    g.expect.invariants();
  });

  test('a tapped Island can be returned (CR 601.2g then 601.2h)', () => {
    const g = table([DAZE, BOLT, ISLANDISH], (s) =>
      s
        .seat(0)
        .hand(BOLT.name)
        .battlefield('Mountain')
        .seat(1)
        .hand(DAZE.name)
        .battlefield(ISLANDISH.name, { tapped: true }),
    );
    g.act(0).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(DAZE.name, { alternative: 'returnPermanents', targets: [BOLT.name], pay: true });
    g.expect.zone(ISLANDISH.name, 'hand');
    g.expect.invariants();
  });

  test('with no Island the cost is not offered', () => {
    const g = board(['Forest', 'Forest']);
    g.act(0).cast(BOLT.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    expect(g.act(1).try.cast(DAZE.name, { alternative: 'returnPermanents' }).ok).toBe(false);
  });
});

describe('Spider-Sense', () => {
  test('web-slinging returns a tapped creature and counters a sorcery', () => {
    const g = table(
      [SPIDER, SHOCK, BEAR],
      (s) =>
        s
          .seat(0)
          .hand(SHOCK.name)
          .battlefield('Mountain')
          .seat(1)
          .hand(SPIDER.name)
          .battlefield('Island')
          .battlefield(BEAR.name, { tapped: true }),
      4,
    );
    g.act(0).cast(SHOCK.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast(SPIDER.name, { alternative: 'webSlinging', targets: [SHOCK.name], pay: true });
    g.expect.zone(BEAR.name, 'hand');
    settle(g);
    expect(g.state.seats[1]?.life).toBe(40);
    g.expect.zone(SHOCK.name, 'graveyard');
    g.expect.invariants();
  });

  test('with no tapped creature web-slinging is not offered', () => {
    const g = table([SPIDER, SHOCK, BEAR], (s) =>
      s
        .seat(0)
        .hand(SHOCK.name)
        .battlefield('Mountain')
        .seat(1)
        .hand(SPIDER.name)
        .battlefield('Island', BEAR.name),
    );
    g.act(0).cast(SHOCK.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    expect(g.act(1).try.cast(SPIDER.name, { alternative: 'webSlinging' }).ok).toBe(false);
  });

  test('a creature spell cannot be targeted; its triggered ability can', () => {
    const g = table([SPIDER, PINGER, BEAR], (s) =>
      s
        .seat(0)
        .hand(PINGER.name, BEAR.name)
        .battlefield('Forest', 'Forest', 'Forest')
        .seat(1)
        .hand(SPIDER.name)
        .battlefield('Island', 'Island'),
    );
    g.act(0).cast(PINGER.name, { pay: true });
    g.act(0).pass();
    expect(() => g.act(1).cast(SPIDER.name, { targets: [PINGER.name], pay: true })).toThrow();
  });

  test('counters a triggered ability', () => {
    const g = table([SPIDER, PINGER], (s) =>
      s
        .seat(0)
        .hand(PINGER.name)
        .battlefield('Forest')
        .seat(1)
        .hand(SPIDER.name)
        .battlefield('Island', 'Island'),
    );
    g.act(0).cast(PINGER.name, { pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    const ability = g.state.stack.at(-1);
    if (ability === undefined) throw new Error('the enter trigger is not on the stack');
    g.act(0).pass();
    g.act(1).cast(SPIDER.name, { targets: [ability], pay: true });
    settle(g);
    expect(g.state.seats[0]?.hand).toHaveLength(0);
    g.expect.invariants();
  });
});
