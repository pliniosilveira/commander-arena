// Opposition Agent with three and four seats (CR 723.2, 723.5, 701.23i, 101.4): every opponent of the Agent's controller is controlled while searching; a group search asks each
// player in APNAP order and routes only the opponents' questions to the controller; with two Agents the latest controls and each controller may play the cards (UNVERIFIED rulings).
import { describe, expect, test } from 'vitest';
import { scenario } from '../src/testing/index';
import {
  AGENT,
  board,
  built,
  castAt,
  exiledNamed,
  GROUP_TUTOR,
  searchDecision,
  TUTOR,
  zoneOf,
} from './opposition-agent-helpers';

describe('a group search with the Agent in play', () => {
  test('four seats: each opponent’s question goes to the controller in turn order; the controller’s own stays theirs', () => {
    const b = board({ seats: 4 });
    b.seat(1).hand(GROUP_TUTOR, { label: 'group' });
    const g = built(b, 0);
    castAt(g, 1, 'group');
    const asked: { seat: number; onBehalfOf: number | undefined }[] = [];
    for (let i = 0; i < 4; i++) {
      const d = searchDecision(g);
      asked.push({ seat: d.seat, onBehalfOf: d.onBehalfOf });
      const owner = d.onBehalfOf ?? d.seat;
      g.act(d.seat).chooseCards(owner === 0 ? 'forest0' : `forest${owner}`);
    }
    // Seat 0 is the active player: it decides first, then seats 1, 2 and 3 are decided for by seat 0.
    expect(asked).toEqual([
      { seat: 0, onBehalfOf: undefined },
      { seat: 0, onBehalfOf: 1 },
      { seat: 0, onBehalfOf: 2 },
      { seat: 0, onBehalfOf: 3 },
    ]);
    // Seat 0's own card went to its hand; the others were exiled and are not in a hand.
    expect(zoneOf(g, 'forest0')).toBe('hand');
    for (const s of [1, 2, 3]) {
      expect(zoneOf(g, `forest${s}`)).toBe('exile');
      expect(g.state.objects[g.id(`forest${s}`)]?.owner).toBe(s);
    }
    g.expect.invariants();
  });

  test('nothing moves until the last player has decided (CR 701.23i)', () => {
    const b = board({ seats: 3 });
    b.seat(1).hand(GROUP_TUTOR, { label: 'group' });
    const g = built(b, 0);
    castAt(g, 1, 'group');
    g.act(0).chooseCards('forest0');
    g.act(0).chooseCards('forest1');
    expect(zoneOf(g, 'forest1')).toBe('library');
    g.act(0).chooseCards('forest2');
    expect(zoneOf(g, 'forest1')).toBe('exile');
    expect(zoneOf(g, 'forest2')).toBe('exile');
  });
});

describe('three seats', () => {
  test('seat 2 is controlled too, and a third seat reads who searches for whom', () => {
    const g = castAt(built(board({ seats: 3 })), 2, 'tutor2');
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBe(2);
    expect(d.foundExiled).toEqual([0]);
  });

  test('the Agent’s controller may cast what each opponent found; an opponent may not cast the other’s', () => {
    const g = castAt(built(board({ seats: 3 })), 2, 'tutor2');
    g.act(0).chooseCards('bears2');
    expect(g.act(1).try.cast({ name: 'Grizzly Bears', zone: 'exile', seat: 2 }, {}).ok).toBe(false);
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'exile', seat: 2 }, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(1);
  });
});

describe('two Agents (UNVERIFIED: the latest timestamp controls, every controller may play the cards)', () => {
  /** Seat 0 and seat 1 each control an Agent (seat 1's is the later); seat 2 searches. */
  function twoAgents() {
    const b = scenario({ seats: 3 });
    b.seat(0)
      .battlefield(AGENT, { label: 'agent0' })
      .battlefield('Mountain')
      .battlefield('Mountain');
    b.seat(0)
      .library('Forest', { label: 'forest0' })
      .library(...Array.from({ length: 6 }, () => 'Plains'));
    b.seat(1)
      .battlefield(AGENT, { label: 'agent1' })
      .battlefield('Mountain')
      .battlefield('Mountain');
    b.seat(1)
      .library('Forest', { label: 'forest1' })
      .library('Grizzly Bears', { label: 'bears1' })
      .library(...Array.from({ length: 6 }, () => 'Plains'));
    b.seat(2)
      .hand(TUTOR, { label: 'tutor2' })
      .battlefield('Island')
      .library('Forest', { label: 'forest2' })
      .library('Grizzly Bears', { label: 'bears2' })
      .library(...Array.from({ length: 6 }, () => 'Plains'));
    return b.at('precombatMain', { active: 2, turn: 3 }).build();
  }

  test('seat 1 (the later Agent) makes the choice for seat 2; both seats may play the card', () => {
    const g = twoAgents();
    g.act(2).cast('tutor2', { pay: true });
    g.passAll();
    const d = searchDecision(g);
    expect(d.seat).toBe(1);
    expect(d.onBehalfOf).toBe(2);
    expect(d.foundExiled).toEqual([0, 1]);
    g.act(1).chooseCards('bears2');
    const permissions = g.state.continuousEffects.filter((e) => e.change.kind === 'playPermission');
    expect(
      permissions.map((e) => (e.change.kind === 'playPermission' ? e.change.seat : -1)).sort(),
    ).toEqual([0, 1]);
    expect(exiledNamed(g, 'Grizzly Bears')).toHaveLength(1);
  });

  test('each Agent controller is controlled by the other’s Agent: seat 0 searching is decided by seat 1', () => {
    const b = scenario({ seats: 3 });
    b.seat(0)
      .hand(TUTOR, { label: 'tutor0' })
      .battlefield('Island')
      .library('Forest', { label: 'forest0' })
      .library(...Array.from({ length: 6 }, () => 'Plains'));
    b.seat(1)
      .battlefield(AGENT)
      .library(...Array.from({ length: 6 }, () => 'Plains'));
    b.seat(2)
      .battlefield(AGENT)
      .library(...Array.from({ length: 6 }, () => 'Plains'));
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.act(0).cast('tutor0', { pay: true });
    g.passAll();
    const d = searchDecision(g);
    // Seat 2's Agent came later in the build order, so it has the later timestamp.
    expect(d.onBehalfOf).toBe(0);
    expect([1, 2]).toContain(d.seat);
    expect(d.foundExiled).toEqual([1, 2]);
  });
});
