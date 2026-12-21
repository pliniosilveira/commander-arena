// "You control your opponents while they're searching their libraries." and "While an opponent is searching their library, they exile each card they find. You may play those cards for
// as long as they remain exiled, and you may spend mana as though it were mana of any color to cast them." (Opposition Agent; `controlOpponentsSearching`, `opponentSearchExiles`).
// Pins: CR 723.2, 723.5 (the controller of the Agent makes the choices of the searching player: the card choice of the search is asked of them, `onBehalfOf` names the searcher),
// CR 723.3 (only control of the player changes), CR 701.23 (the search, the shuffle), CR 701.23b and 701.23d (what may be found), CR 609.4b (mana of any color), CR 400.7 (a card that
// leaves exile is a new object: the permission ends), CR 604.1.
// UNVERIFIED rulings (Scryfall rulings could not be read): the searcher keeps the "may search" question; the latest of two Agents controls; every Agent's controller may play the cards.
// The cards are SYNTHETIC (`src/cards/fixtures/synthetic-opposition-agent.ts`); the AST is what the parser makes of the real text.
import { describe, expect, test } from 'vitest';
import { SYNTHETIC_OPPOSITION_AGENT_LIST } from '../src/cards/fixtures/synthetic-opposition-agent';
import { getView, validateCard } from '../src/index';
import {
  AGENT,
  board,
  built,
  CONTROL_AGENT,
  castAt,
  EXILE_AGENT,
  exiledNamed,
  searchDecision,
  TUTOR,
  zoneOf,
} from './opposition-agent-helpers';

describe('the synthetic cards are valid', () => {
  test('validateCard finds nothing wrong', () => {
    expect(SYNTHETIC_OPPOSITION_AGENT_LIST.length).toBeGreaterThan(0);
    for (const card of SYNTHETIC_OPPOSITION_AGENT_LIST) expect(validateCard(card)).toEqual([]);
  });
});

describe('the choice of the search is the Agent controller’s (CR 723.2, 723.5)', () => {
  test('the question is asked of seat 0 on behalf of the searcher, and only seat 0 may answer', () => {
    const g = castAt(built(board()), 1, 'tutor1');
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBe(1);
    expect(d.control).toBe('search');
    expect(d.foundExiled).toEqual([0]);
    // The cards offered are the searcher's library, sorted by name: the order of the library is not given away.
    expect(d.legal).toContain(g.id('forest1'));
    expect(d.legal).not.toContain(g.id('forest0'));
    expect(d.prompt).toContain('exiled');
    expect(g.legalActions(1)).toEqual([]);
    expect(g.legalActions(0).length).toBeGreaterThan(0);
    expect(g.act(1).try.action({ kind: 'chooseCards', objects: [g.id('forest1')] }).ok).toBe(false);
    g.expect.invariants();
  });

  test('"a card" must be found (CR 701.23d): the controller cannot find nothing', () => {
    const g = castAt(built(board()), 1, 'tutor1');
    expect(searchDecision(g).min).toBe(1);
    expect(g.act(0).try.action({ kind: 'chooseCards', objects: [] }).ok).toBe(false);
  });

  test('a stated quality may find nothing (CR 701.23b); the library is still shuffled and nothing is exiled', () => {
    const g = castAt(built(board()), 1, 'creature1');
    expect(searchDecision(g).min).toBe(0);
    const mark = g.mark();
    g.act(0).chooseCards();
    g.expect.noEvent({ kind: 'zoneChanged', toZone: 'exile' }, { since: mark });
    g.expect.eventLog(
      [
        { kind: 'librarySearched', seat: 1, found: 0 },
        { kind: 'libraryShuffled', seat: 1 },
      ],
      { since: mark },
    );
  });

  test('the card found is exiled, not put into the hand; the library is shuffled; the searcher is named in the log', () => {
    const g = castAt(built(board()), 1, 'tutor1');
    const mark = g.mark();
    g.act(0).chooseCards('bears1');
    const exiled = exiledNamed(g, 'Grizzly Bears');
    expect(exiled).toHaveLength(1);
    expect(exiled[0]?.owner).toBe(1);
    g.expect.handSize(1, 1);
    g.expect.eventLog(
      [
        { kind: 'librarySearched', seat: 1, found: 1 },
        { kind: 'zoneChanged' },
        { kind: 'libraryShuffled', seat: 1 },
      ],
      { since: mark },
    );
    g.expect.invariants();
  });

  test('a land fetched is exiled instead of entering the battlefield, and its controller may play it', () => {
    const g = built(board());
    g.act(0).pass();
    g.act(1).activate('fetch1');
    g.passAll();
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBe(1);
    g.act(0).chooseCards('forest1');
    expect(exiledNamed(g, 'Forest')).toHaveLength(1);
    expect(g.find({ name: 'Forest', zone: 'battlefield' })).toHaveLength(0);
    g.expect.librarySize(1, 8);
    g.expect.invariants();
  });
});

describe('the cards may be played by the Agent’s controller, for as long as they stay exiled (CR 609.4b, 400.7)', () => {
  test('seat 0 casts the exiled creature paying with Mountains; seat 1 may not', () => {
    const g = castAt(built(board()), 1, 'tutor1');
    g.act(0).chooseCards('bears1');
    // The searcher has no permission to cast it.
    expect(g.act(1).try.cast({ name: 'Grizzly Bears', zone: 'exile', seat: 1 }, {}).ok).toBe(false);
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'exile', seat: 1 }, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(1);
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })[0]?.owner).toBe(1);
    g.expect.invariants();
  });

  test('seat 0 plays the exiled land as its land drop', () => {
    const g = built(board());
    g.act(0).pass();
    g.act(1).activate('fetch1');
    g.passAll();
    g.act(0).chooseCards('forest1');
    g.act(0).playLand({ name: 'Forest', zone: 'exile', seat: 1 });
    const forest = g.find({ name: 'Forest', zone: 'battlefield' });
    expect(forest).toHaveLength(1);
    expect(forest[0]?.controller).toBe(0);
    expect(forest[0]?.owner).toBe(1);
  });

  test('the permission stays after the Agent leaves the battlefield (UNVERIFIED ruling)', () => {
    const b = board();
    b.seat(1).hand('Lightning Bolt', { label: 'bolt' }).battlefield('Mountain');
    const g = castAt(built(b), 1, 'tutor1');
    g.act(0).chooseCards('bears1');
    g.act(0).pass();
    g.act(1).cast('bolt', { targets: ['agent'], pay: true });
    g.passAll();
    expect(g.find({ name: AGENT, zone: 'battlefield' })).toHaveLength(0);
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'exile', seat: 1 }, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(1);
  });

  test('a card that leaves exile is a new object: the permission does not follow it (CR 400.7)', () => {
    const g = castAt(built(board()), 1, 'tutor1');
    g.act(0).chooseCards('bears1');
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'exile', seat: 1 }, { pay: true });
    g.passAll();
    const bears = g.find({ name: 'Grizzly Bears', zone: 'battlefield' })[0];
    if (bears === undefined) throw new Error('the Bears did not resolve');
    const named = g.state.continuousEffects.filter(
      (e) => e.change.kind === 'playPermission' && e.objects.includes(bears.id),
    );
    expect(named).toEqual([]);
  });
});

describe('who it applies to', () => {
  test('the controller of the Agent searches normally; nothing is exiled', () => {
    const b = board();
    b.seat(0).hand(TUTOR, { label: 'tutor0' }).battlefield('Island', { label: 'island0' });
    const g = built(b);
    g.act(0).cast('tutor0', { pay: true });
    g.passAll();
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBeUndefined();
    expect(d.control).toBeUndefined();
    expect(d.foundExiled).toBeUndefined();
    g.act(0).chooseCards('forest0');
    expect(zoneOf(g, 'forest0')).toBe('hand');
  });

  test('without the abilities the search is the searcher’s own', () => {
    const b = board({ agents: ['Grizzly Bears'] });
    const g = built(b);
    castAt(g, 1, 'tutor1');
    const d = searchDecision(g);
    expect(d.seat).toBe(1);
    expect(d.onBehalfOf).toBeUndefined();
    g.act(1).chooseCards('forest1');
    expect(zoneOf(g, 'forest1')).toBe('hand');
  });

  test('the two abilities are separate: control only, the card goes to the searcher’s hand', () => {
    const g = castAt(built(board({ agents: [CONTROL_AGENT] })), 1, 'tutor1');
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBe(1);
    expect(d.foundExiled).toBeUndefined();
    g.act(0).chooseCards('bears1');
    expect(zoneOf(g, 'bears1')).toBe('hand');
    expect(g.object('bears1').owner).toBe(1);
  });

  test('the two abilities are separate: exile only, the searcher chooses and the card is exiled for the Agent’s controller', () => {
    const g = castAt(built(board({ agents: [EXILE_AGENT] })), 1, 'tutor1');
    const d = searchDecision(g);
    expect(d.seat).toBe(1);
    expect(d.onBehalfOf).toBeUndefined();
    expect(d.foundExiled).toEqual([0]);
    g.act(1).chooseCards('bears1');
    expect(exiledNamed(g, 'Grizzly Bears')).toHaveLength(1);
    g.act(0).cast({ name: 'Grizzly Bears', zone: 'exile', seat: 1 }, { pay: true });
  });
});

describe('the view', () => {
  test('the controller sees the cards offered; the searcher reads who searches for them, and sees the cards too (CR 723.4)', () => {
    const g = castAt(built(board()), 1, 'tutor1');
    expect(getView(g.state, 0).pendingCards?.length).toBeGreaterThan(0);
    expect(getView(g.state, 0).decidingSeat).toBe(0);
    const theirs = getView(g.state, 1);
    expect(theirs.waitingOn?.seat).toBe(0);
    expect(theirs.waitingOn?.onBehalfOf).toBe(1);
    expect(theirs.pendingCards?.length).toBeGreaterThan(0);
  });

  test('a third seat is told who searches for whom, and sees no cards', () => {
    const g = castAt(built(board({ seats: 3 })), 1, 'tutor1');
    const third = getView(g.state, 2);
    expect(third.waitingOn?.seat).toBe(0);
    expect(third.waitingOn?.onBehalfOf).toBe(1);
    expect(third.pendingCards).toBeUndefined();
  });
});
