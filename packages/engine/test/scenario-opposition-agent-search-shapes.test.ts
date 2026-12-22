// What becomes of the other shapes of search while an opponent searches with the Agent on the battlefield (CR 723.2, 723.5, 701.23, 609.4b): "may search" (the searcher answers it), a
// card cast or put on top as the search says (exiled instead), a follow-up that refers to the card found, a search of several zones, a search of another player's library by its
// controller, a commander found, and who concedes. Cards are SYNTHETIC (`synthetic-opposition-agent.ts`, `synthetic-search-cast.ts`, `synthetic-danitha-g5.ts`,
// `synthetic-references.ts`) or defined here. UNVERIFIED rulings are noted where a test pins a conservative reading.
import { describe, expect, test } from 'vitest';
import type { Effect } from '../src/ast/types';
import { singleFaceCard } from './dsl-helpers';
import {
  board,
  built,
  castAt,
  exiledNamed,
  searchDecision,
  zoneOf,
} from './opposition-agent-helpers';
import { confirmOptionalDecision } from './pending-helpers';

describe('"you may search": the searcher answers the question, the controller then chooses the card', () => {
  test('the confirmation is the searcher’s; the card choice goes to seat 0', () => {
    const b = board();
    b.seat(1)
      .hand('SYNTHETIC Optional Land Fetch', { label: 'optional' })
      .battlefield('Forest', { label: 'forestland' })
      .battlefield('Island');
    const g = built(b, 1);
    g.act(1).cast('optional', { pay: true });
    g.passAll();
    const ask = confirmOptionalDecision(g);
    expect(ask.seat).toBe(1);
    expect(ask.onBehalfOf).toBeUndefined();
    g.act(1).accept();
    // The question asked after the "yes" is the controller's.
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBe(1);
    expect(d.control).toBe('search');
  });

  test('declining does no search at all: the controller is asked nothing', () => {
    const b = board();
    b.seat(1)
      .hand('SYNTHETIC Optional Land Fetch', { label: 'optional' })
      .battlefield('Forest')
      .battlefield('Island');
    const g = built(b, 1);
    g.act(1).cast('optional', { pay: true });
    g.passAll();
    g.act(1).decline();
    expect(g.state.pending?.kind).toBe('priority');
  });
});

describe('the cards found are exiled whatever the search says', () => {
  test('"cast it without paying its mana cost" (Sunforger): exiled, not cast, and the question does not say a card will be cast', () => {
    const b = board();
    b.seat(1)
      .hand('SYNTHETIC Free Tutor', { label: 'freetutor' })
      .battlefield('Mountain')
      .battlefield('Plains')
      .library('Lightning Bolt', { label: 'bolt' });
    const g = built(b, 1);
    g.act(1).cast('freetutor', { pay: true });
    g.passAll();
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.castFound).toBeUndefined();
    expect(d.foundExiled).toEqual([0]);
    g.act(0).chooseCards('bolt');
    expect(exiledNamed(g, 'Lightning Bolt')).toHaveLength(1);
    g.expect.stack([]);
    g.expect.invariants();
  });

  test('"put that card third from the top": exiled, so it is not left in the library', () => {
    const b = board();
    b.seat(1).hand('SYNTHETIC Buried Tutor', { label: 'buried' }).battlefield('Island');
    const g = built(b, 1);
    g.act(1).cast('buried', { pay: true });
    g.passAll();
    g.act(0).chooseCards('bears1');
    expect(exiledNamed(g, 'Grizzly Bears')).toHaveLength(1);
    expect(g.state.seats[1]?.library.length).toBe(8);
    g.expect.invariants();
  });

  test('a follow-up about the card found finds nothing (CR 608.2c, 400.7): "put it into your graveyard. Return it to your hand"', () => {
    const search: Effect = {
      kind: 'search',
      player: { kind: 'you' },
      filter: { types: ['creature'] },
      max: 1,
      destinations: [{ zone: 'graveyard', count: 1 }],
      reveal: false,
      shuffle: true,
    };
    const hasty = singleFaceCard({
      name: 'SYNTHETIC Round Trip Tutor',
      manaCost: ['1'],
      types: ['instant'],
      colors: [],
      colorIdentity: [],
      oracleText:
        'Search your library for a creature card, put it into your graveyard, then shuffle. Return that card to your hand.',
      spell: {
        effect: {
          kind: 'sequence',
          effects: [search, { kind: 'moveToZone', objects: { kind: 'moved' }, to: 'hand' }],
        },
      },
    });
    const b = board();
    b.define(hasty);
    b.seat(1).hand('SYNTHETIC Round Trip Tutor', { label: 'trip' }).battlefield('Island');
    const g = built(b, 1);
    g.act(1).cast('trip', { pay: true });
    g.passAll();
    g.act(0).chooseCards('bears1');
    // The Bears were exiled, and the card "that moved" is none: they are not returned to the hand.
    expect(exiledNamed(g, 'Grizzly Bears')).toHaveLength(1);
    expect(g.find({ name: 'Grizzly Bears', zone: 'hand' })).toHaveLength(0);
    g.expect.invariants();
  });

  test('a search of the graveyard and the library: the card found in the graveyard is exiled too (UNVERIFIED reading of "each card they find")', () => {
    const multi = singleFaceCard({
      name: 'SYNTHETIC Wide Tutor',
      manaCost: ['1'],
      types: ['instant'],
      colors: [],
      colorIdentity: [],
      oracleText:
        'Search your graveyard and/or library for a card named Giant Spider, put it into your hand.',
      spell: {
        effect: {
          kind: 'search',
          player: { kind: 'you' },
          filter: { named: 'Giant Spider' },
          max: 1,
          zones: ['graveyard', 'library'],
          destinations: [{ zone: 'hand', count: 1 }],
          reveal: false,
          shuffle: false,
        },
      },
    });
    const b = board();
    b.define(multi);
    b.seat(1)
      .hand('SYNTHETIC Wide Tutor', { label: 'wide' })
      .battlefield('Island')
      .graveyard('Giant Spider', { label: 'gspider' });
    const g = built(b, 1);
    g.act(1).cast('wide', { pay: true });
    g.passAll();
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.legal).toContain(g.id('gspider'));
    g.act(0).chooseCards('gspider');
    expect(zoneOf(g, 'gspider')).toBe('exile');
  });
});

describe('what is not "an opponent searching their library"', () => {
  test('the Agent’s controller searching the library of an opponent with an effect of their own: no control, no exile', () => {
    const steal = singleFaceCard({
      name: 'SYNTHETIC Library Thief',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText:
        'Search target opponent’s library for a creature card and put it onto the battlefield under your control, then that player shuffles.',
      spell: {
        effect: {
          kind: 'search',
          player: { kind: 'eachOpponent' },
          filter: { types: ['creature'] },
          max: 1,
          byController: true,
          destinations: [{ zone: 'battlefield', count: 1 }],
          reveal: false,
          shuffle: true,
        },
      },
    });
    const b = board();
    b.define(steal);
    b.seat(0).hand('SYNTHETIC Library Thief', { label: 'thief' }).battlefield('Island');
    const g = built(b, 0);
    g.act(0).cast('thief', { pay: true });
    g.passAll();
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBeUndefined();
    expect(d.foundExiled).toBeUndefined();
    g.act(0).chooseCards('bears1');
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield' })).toHaveLength(1);
  });

  test('an opponent of the Agent’s controller searching another player’s library with an effect of their own: not their library, so no control', () => {
    const steal = singleFaceCard({
      name: 'SYNTHETIC Library Thief Two',
      manaCost: ['1'],
      types: ['sorcery'],
      colors: [],
      colorIdentity: [],
      oracleText:
        'Search target opponent’s library for a creature card and put it onto the battlefield under your control, then that player shuffles.',
      spell: {
        effect: {
          kind: 'search',
          player: { kind: 'eachOpponent' },
          filter: { types: ['creature'] },
          max: 1,
          byController: true,
          destinations: [{ zone: 'battlefield', count: 1 }],
          reveal: false,
          shuffle: true,
        },
      },
    });
    const b = board({ seats: 3 });
    b.define(steal);
    b.seat(1).hand('SYNTHETIC Library Thief Two', { label: 'thief' }).battlefield('Island');
    const g = built(b, 1);
    g.act(1).cast('thief', { pay: true });
    g.passAll();
    // Seat 1 searches the libraries of seat 0 (the Agent's controller) and seat 2: each question is theirs, with no exile.
    for (let n = 0; n < 2; n += 1) {
      const d = searchDecision(g);
      expect(d.seat).toBe(1);
      expect(d.onBehalfOf).toBeUndefined();
      expect(d.foundExiled).toBeUndefined();
      const first = d.legal[0];
      if (first === undefined) throw new Error('nothing to find');
      g.act(1).chooseCards(first);
    }
    expect(g.find({ name: 'Grizzly Bears', zone: 'battlefield', seat: 1 }).length).toBeGreaterThan(
      0,
    );
  });

  test('"its controller may search": the controller of the exiled creature is the searcher and is controlled', () => {
    const b = board();
    b.seat(0).hand('SYNTHETIC Banish Seek Land', { label: 'banish' }).battlefield('Plains');
    b.seat(1).battlefield('Grizzly Bears', { label: 'bear' });
    const g = built(b, 0);
    g.act(0).cast('banish', { targets: ['bear'], pay: true });
    g.passAll();
    g.act(1).accept();
    const d = searchDecision(g);
    expect(d.seat).toBe(0);
    expect(d.onBehalfOf).toBe(1);
  });
});

describe('who concedes (CR 104.3a, 723.6: the controlled player may concede; only the controller can in this engine)', () => {
  test('the controller concedes while choosing: the Agent leaves with them and the searcher is asked as usual', () => {
    const g = castAt(built(board({ seats: 3 })), 1, 'tutor1');
    expect(searchDecision(g).seat).toBe(0);
    g.act(0).concede();
    g.expect.hasLost(0);
    const d = searchDecision(g);
    expect(d.seat).toBe(1);
    expect(d.onBehalfOf).toBeUndefined();
    expect(d.foundExiled).toBeUndefined();
    g.act(1).chooseCards('bears1');
    expect(zoneOf(g, 'bears1')).toBe('hand');
    g.expect.invariants();
  });
});

describe('a commander found is exiled through the ordinary move (CR 903.9a)', () => {
  test('its owner is asked about the command zone; moved there, no card may be played from exile', () => {
    const b = board();
    b.seat(1).library('Giant Spider', { label: 'commander1', commander: true });
    const g = built(b, 1);
    castAt(g, 1, 'tutor1');
    g.act(0).chooseCards('commander1');
    g.expect.pending('commanderZone', 1);
    g.act(1).sendToCommandZone();
    expect(g.find({ name: 'Giant Spider', zone: 'command' })).toHaveLength(1);
    expect(exiledNamed(g, 'Giant Spider')).toHaveLength(0);
    g.expect.invariants();
  });

  test('declined, the commander stays in exile and the Agent’s controller may cast it', () => {
    const b = board();
    b.seat(1).library('Giant Spider', { label: 'commander1', commander: true });
    b.seat(0).battlefield('Mountain').battlefield('Mountain');
    const g = built(b, 0);
    castAt(g, 1, 'tutor1');
    g.act(0).chooseCards('commander1');
    g.act(1).declineCommandZone();
    expect(exiledNamed(g, 'Giant Spider')).toHaveLength(1);
    g.act(0).cast({ name: 'Giant Spider', zone: 'exile', seat: 1 }, { pay: true });
    g.passAll();
    expect(g.find({ name: 'Giant Spider', zone: 'battlefield' })).toHaveLength(1);
  });
});
