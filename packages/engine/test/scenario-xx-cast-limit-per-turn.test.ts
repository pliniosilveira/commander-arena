// "Each player can't cast more than one noncreature spell each turn." (Deafening Silence, CR 101.2, 601.2, 604.1): the static ability `castLimitPerTurn` of a permanent, whoever
// controls it, counts the spells each player has cast this turn of the kind it describes, from the start of the turn (a spell cast before the permanent entered counts, and so does
// one that was countered). The cards are SYNTHETIC (src/cards/fixtures/synthetic-cast-limit.ts); Lightning Bolt, Giant Growth and Grizzly Bears are the fixtures of real cards.
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';

const IDOL = 'SYNTHETIC Quiet Idol'; // each player: at most one noncreature spell each turn
const SORCERY_IDOL = 'SYNTHETIC Quiet Idol of Sorcery'; // each player: at most two instant or sorcery spells each turn

const ISLANDS = { count: 6 } as const;

describe('each player can cast one noncreature spell each turn', () => {
  test('the first is cast, the second is not (CR 101.2: "can\'t" beats "can")', () => {
    const g = scenario()
      .seat(0)
      .battlefield(IDOL, 'Mountain', 'Mountain')
      .hand('Lightning Bolt', 'Lightning Bolt')
      .library('Island', ISLANDS)
      .seat(1)
      .library('Island', ISLANDS)
      .build();
    g.expect.legal(0, { cast: 'Lightning Bolt[0]' });
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.expect.illegal(0, { cast: 'Lightning Bolt[0]' });
  });

  test('a creature spell is not limited, before or after the noncreature spell', () => {
    const g = scenario()
      .seat(0)
      .battlefield(IDOL, 'Mountain', 'Forest', 'Forest', 'Forest', 'Mountain')
      .hand('Lightning Bolt', 'Grizzly Bears', 'Grizzly Bears')
      .library('Island', ISLANDS)
      .seat(1)
      .library('Island', ISLANDS)
      .build();
    g.act(0).cast('Grizzly Bears[0]', { pay: true });
    g.passAll();
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.legal(0, { cast: 'Grizzly Bears[0]' });
  });

  test('every player has a count of their own: the other seats may cast theirs (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .battlefield(IDOL, 'Mountain', 'Mountain')
      .hand('Lightning Bolt', 'Lightning Bolt')
      .library('Island', ISLANDS)
      .seat(1)
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .library('Island', ISLANDS)
      .seat(2)
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .library('Island', ISLANDS)
      .build();
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.expect.illegal(0, { cast: 'Lightning Bolt[0]' });
    // The other seats get priority in turn, each with a count of their own.
    g.pass(0);
    g.expect.legal(1, { cast: 'Lightning Bolt' });
    g.pass(1);
    g.expect.legal(2, { cast: 'Lightning Bolt' });
  });

  test('the count is of the whole turn: a spell cast before the permanent entered counts', () => {
    const g = scenario()
      .seat(0)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .hand('Lightning Bolt', 'Lightning Bolt', IDOL)
      .library('Island', ISLANDS)
      .seat(1)
      .library('Island', ISLANDS)
      .build();
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast(IDOL, { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: 'Lightning Bolt[0]' });
  });

  test('a spell that was countered still counts', () => {
    const g = scenario()
      .seat(0)
      .battlefield(IDOL, 'Mountain', 'Mountain')
      .hand('Lightning Bolt', 'Lightning Bolt')
      .library('Island', ISLANDS)
      .seat(1)
      .battlefield('Island', 'Island')
      .hand('Counterspell')
      .library('Island', ISLANDS)
      .build();
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).cast('Counterspell', {
      targets: [{ name: 'Lightning Bolt', zone: 'stack' }],
      pay: true,
    });
    g.passAll();
    g.expect.illegal(0, { cast: 'Lightning Bolt[0]' });
  });

  test('the next turn starts the count again', () => {
    const g = scenario()
      .seat(0)
      .battlefield(IDOL, 'Mountain', 'Mountain')
      .hand('Lightning Bolt', 'Lightning Bolt')
      .library('Island', ISLANDS)
      .seat(1)
      .library('Island', ISLANDS)
      .build();
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: 'Lightning Bolt[0]' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.legal(0, { cast: 'Lightning Bolt[0]' });
  });
});

describe('the kind and the number come from the ability', () => {
  test('two instant or sorcery spells, a third is not cast; a creature spell is not of the kind', () => {
    const g = scenario()
      .seat(0)
      .battlefield(SORCERY_IDOL, 'Mountain', 'Mountain', 'Mountain', 'Forest', 'Forest')
      .hand('Lightning Bolt', 'Lightning Bolt', 'Lightning Bolt', 'Grizzly Bears')
      .library('Island', ISLANDS)
      .seat(1)
      .library('Island', ISLANDS)
      .build();
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).cast('Lightning Bolt[0]', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: 'Lightning Bolt' });
    g.expect.legal(0, { cast: 'Grizzly Bears' });
  });
});

describe('a card that can not be cast can not be suspended (CR 101.2, 702.62a)', () => {
  const SUSPEND_BOLT = 'SYNTHETIC Suspend Bolt'; // {1}{R} instant, suspend 1-{R}

  test('with a noncreature spell cast already, the limit stops the suspend action too', () => {
    const g = scenario()
      .seat(0)
      .battlefield(IDOL, 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .hand(SUSPEND_BOLT, 'Lightning Bolt')
      .library('Island', ISLANDS)
      .seat(1)
      .library('Island', ISLANDS)
      .build();
    const suspendable = () =>
      g.legalActions(0).filter((a) => a.kind === 'suspend' && a.object === g.id(SUSPEND_BOLT));
    expect(suspendable()).toHaveLength(1);
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(suspendable()).toEqual([]);
  });
});
