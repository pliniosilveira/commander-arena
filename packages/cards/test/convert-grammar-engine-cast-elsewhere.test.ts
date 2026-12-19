// The cards of the "cast" group of the Kellan, the Kid deck (issue 1148), read from the golden corpus and played. Surge of Brilliance: "Paradox — Draw a card for each spell you've
// cast this turn from anywhere other than your hand." with foretell; CR 601.2a (a spell is cast from the zone its card was in), CR 702.143a (Foretell), and the card's ruling: cast
// from exile, it counts itself. River Song's Diary: a spell cast from a hand is exiled with the artifact as it resolves (CR 607.2a, 614.1a), and at four or more cards exiled with it
// (CR 603.4, intervening "if") one of them is picked at random and may be cast without paying its mana cost as the ability resolves (CR 608.2d, 608.2g). Kellan, the Kid: after a spell
// cast from elsewhere than the hand, a permanent spell (CR 110.4b) of the hand with mana value at most that spell's (CR 202.3) may be cast free; if none is, a land card of the hand may
// be put onto the battlefield, which is not playing a land (CR 305.4, the card's ruling). The Key to the Vault: on combat damage to a player, look at that many cards, exile up to one
// nonland card, the rest to the bottom in a random order (CR 401.4), and cast the exiled card as the ability resolves without paying its mana cost (CR 608.2g, the card's ruling).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const SURGE = real('Surge of Brilliance');
const DIARY = real("River Song's Diary");
const PEEK = parsed('SYNTHETIC Peek', 'Instant', 'Draw a card.', { manaCost: '{U}' });
const KELLAN = real('Kellan, the Kid');
const KEY = real('The Key to the Vault');
const RECALL = parsed('SYNTHETIC Recall', 'Sorcery', 'Draw a card.\nFlashback {1}{U}', {
  manaCost: '{1}{U}',
});
const LIB = Array.from({ length: 8 }, () => 'Island');

describe('Surge of Brilliance', () => {
  test('lowers the paradox count to the spells cast this turn not from the hand', () => {
    expect(SURGE.faces[0]?.spell?.effect).toMatchObject({
      kind: 'draw',
      count: { kind: 'spellsCastThisTurn', notFromHand: true },
    });
  });

  function table() {
    return scenario()
      .define(SURGE)
      .seat(0)
      .library(...LIB)
      .hand(SURGE.name)
      .battlefield('Island', { count: 4 })
      .seat(1)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  }

  test('cast from the hand on its own it draws nothing', () => {
    const g = table();
    g.act(0).cast(SURGE.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });

  test('foretold and cast from exile on a later turn, it counts itself and draws one', () => {
    const g = table();
    g.act(0).foretell(SURGE.name, { pay: true });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.act(0).cast(SURGE.name, { alternative: 'foretell', pay: true });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(before + 1);
  });
});

describe("River Song's Diary", () => {
  test('lowers to an exile on resolution linked to it and a free cast of one of the linked cards at random', () => {
    expect(DIARY.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: { castFromHand: true, anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] },
        by: 'any',
      },
      effect: { kind: 'exileOnResolve', spell: { kind: 'triggerSubject' }, linked: true },
    });
    expect(DIARY.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      interveningIf: { kind: 'amountIs', compare: { cmp: 'atLeast', value: 4 } },
      effect: { kind: 'castFree', objects: { kind: 'linkedExile' }, atRandom: true },
    });
  });

  /** Seat 0 controls the Diary and holds `count` Peeks and Surge of Brilliance, with mana to cast them; seat 1 holds a Peek and an Island. */
  function board(count: number): ScenarioGame {
    const b = scenario().define(DIARY).define(PEEK).define(SURGE);
    b.seat(0)
      .library(...LIB, ...LIB)
      .battlefield(DIARY.name)
      .battlefield('Island', { count: 7 });
    for (let i = 0; i < count; i += 1) b.hand(PEEK.name);
    b.hand(SURGE.name);
    b.seat(1)
      .library(...LIB, ...LIB)
      .hand(PEEK.name)
      .battlefield('Island');
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  const castPeeks = (g: ScenarioGame, count: number) => {
    for (let i = 0; i < count; i += 1) {
      g.act(0).cast({ name: PEEK.name, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
      g.passAll();
    }
  };
  const inExile = (g: ScenarioGame) => g.find({ name: PEEK.name, zone: 'exile' }).length;

  test("an instant cast from its caster's hand, by any player, is exiled as it resolves", () => {
    const g = board(2);
    castPeeks(g, 1);
    expect(inExile(g)).toBe(1);
    // The opponent answers a Peek of seat 0 with one of their own, cast from their hand.
    g.act(0).cast({ name: PEEK.name, seat: 0, zone: 'hand', nth: 0 }, { pay: true });
    g.act(0).pass();
    g.act(1).cast({ name: PEEK.name, seat: 1, zone: 'hand', nth: 0 }, { pay: true });
    g.passAll();
    expect(inExile(g)).toBe(3);
    expect(g.find({ name: PEEK.name, zone: 'exile', seat: 1 })).toHaveLength(1);
  });

  test('a spell cast from exile is not (foretold Surge of Brilliance goes to the graveyard)', () => {
    const g = board(0);
    g.act(0).foretell(SURGE.name, { pay: true });
    g.advanceTo('precombatMain', { turn: 5 });
    g.act(0).cast(SURGE.name, { alternative: 'foretell', pay: true });
    g.passAll();
    g.expect.zone(SURGE.name, 'graveyard');
  });

  test('at four cards exiled with it, one is picked at random and may be cast for free at the upkeep', () => {
    const g = board(4);
    castPeeks(g, 4);
    expect(inExile(g)).toBe(4);
    g.advanceTo('upkeep', { turn: 5 });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    // CR 608.2d: nobody chooses which card: the question is about the one picked.
    expect(d.legal).toHaveLength(1);
    const before = g.state.seats[0]?.hand.length ?? 0;
    const nth = g.find({ name: PEEK.name, zone: 'exile' }).findIndex((o) => o.id === d.legal[0]);
    g.act(0).chooseCards({ name: PEEK.name, zone: 'exile', nth });
    g.passAll();
    expect(g.state.seats[0]?.hand).toHaveLength(before + 1);
    // Cast from exile, not from a hand: it is not exiled again, and goes to the graveyard.
    expect(inExile(g)).toBe(3);
    g.expect.zone(PEEK.name, 'graveyard');
    g.expect.invariants();
  });

  test('with three cards exiled with it the upkeep ability does not trigger (CR 603.4)', () => {
    const g = board(3);
    castPeeks(g, 3);
    g.advanceTo('upkeep', { turn: 5 });
    expect(g.state.stack).toHaveLength(0);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });
});

describe('Kellan, the Kid', () => {
  test('lowers to a free cast of a permanent spell of the hand at most the mana value of the spell cast, then the land offer when none was cast', () => {
    expect(KELLAN.faces[0]?.abilities[2]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'castSpell', filter: { notCastFromHand: true }, by: 'you' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'castFree',
            objects: {
              kind: 'choose',
              filter: {
                zone: 'hand',
                notTypes: ['instant', 'sorcery', 'land'],
                manaValueAtMost: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
              },
            },
          },
          {
            kind: 'conditional',
            condition: { kind: 'not', term: { kind: 'didPrevious' } },
            effect: {
              kind: 'moveToZone',
              objects: {
                kind: 'choose',
                filter: { zone: 'hand', types: ['land'] },
                optional: true,
              },
              to: 'battlefield',
            },
          },
        ],
      },
    });
  });

  /** Seat 0 controls Kellan and four Islands, with Recall (mana value 2, flashback) in the graveyard and in hand Grizzly Bears (2), Serra Angel (5), Peek (an instant, 1), a Forest, a Plains and another Recall. */
  function board(): ScenarioGame {
    const b = scenario().define(KELLAN).define(RECALL).define(PEEK);
    b.seat(0)
      .library(...LIB)
      .battlefield(KELLAN.name)
      .battlefield('Island', { count: 4 })
      .graveyard(RECALL.name)
      .hand('Grizzly Bears', 'Serra Angel', PEEK.name, 'Forest', 'Plains', RECALL.name);
    b.seat(1).library(...LIB);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  /** Casts Recall from the graveyard with flashback; Kellan's ability resolves first. */
  function flashback(g: ScenarioGame) {
    g.act(0).cast(
      { name: RECALL.name, zone: 'graveyard', seat: 0 },
      { alternative: 'flashback', pay: true },
    );
    g.passAll();
  }

  const inHand = (g: ScenarioGame, name: string) =>
    g.find({ name, zone: 'hand', seat: 0 }).map((o) => o.id);
  const offered = (g: ScenarioGame) => {
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return [];
    return d.legal;
  };

  test('only a permanent spell of equal or lesser mana value is offered; cast free, the land is not offered', () => {
    const g = board();
    flashback(g);
    expect(offered(g)).toEqual(inHand(g, 'Grizzly Bears'));
    g.act(0).chooseCards('Grizzly Bears');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield');
    // A spell was cast: the land offer does not come, and the lands stay in hand.
    g.expect.zone('Forest', 'hand');
    g.expect.zone('Plains', 'hand');
    g.expect.invariants();
  });

  test("declining the cast, a land card of the hand is offered and put onto the battlefield, even after the turn's land play (not a land play)", () => {
    const g = board();
    g.act(0).playLand('Plains');
    flashback(g);
    g.act(0).chooseCards();
    expect(offered(g)).toEqual(inHand(g, 'Forest'));
    g.act(0).chooseCards('Forest');
    g.passAll();
    g.expect.zone('Forest', 'battlefield');
    expect(g.state.seats[0]?.landsPlayedThisTurn).toBe(1);
  });

  test('a spell cast from the hand does not trigger it', () => {
    const g = board();
    g.act(0).cast({ name: RECALL.name, zone: 'hand', seat: 0 }, { pay: true });
    expect(g.state.stack).toHaveLength(1);
  });
});

describe('The Key to the Vault', () => {
  test('lowers to a look at that many cards, an offer of a nonland card exiled, the rest on the bottom at random and a free cast of it', () => {
    expect(KEY.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'lookAtTop',
            count: { kind: 'triggerDamage' },
            take: { filter: { notTypes: ['land'] }, max: 1, to: 'exile' },
            rest: 'bottomRandom',
          },
          { kind: 'castFree', objects: { kind: 'moved' } },
        ],
      },
    });
  });

  /** Seat 0 controls Grizzly Bears (2 power) equipped with the Key; the top of its library is a Forest, then Recall (a sorcery), then Islands. */
  function board(): ScenarioGame {
    const b = scenario().define(KEY).define(RECALL);
    b.seat(0)
      .library('Forest', RECALL.name, ...LIB)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield(KEY.name, { attachedTo: 'bears' });
    b.seat(1)
      .life(20)
      .library(...LIB);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  }

  function hit(g: ScenarioGame) {
    g.playCombat({ attack: [{ attacker: 'bears', target: { player: 1 } }], until: 'combatDamage' });
    g.passAll();
  }

  test('two damage: of the top two cards only the nonland one is offered; it is exiled and cast for free as the ability resolves, in combat though a sorcery', () => {
    const g = board();
    hit(g);
    g.expect.life(1, 18);
    const look = g.state.pending;
    expect(look?.kind).toBe('chooseCards');
    if (look?.kind !== 'chooseCards') return;
    expect(look.legal).toEqual(g.find({ name: RECALL.name, zone: 'library' }).map((o) => o.id));
    g.act(0).chooseCards(RECALL.name);
    g.expect.zone(RECALL.name, 'exile');
    // The Forest went to the bottom of the library.
    expect(g.state.seats[0]?.library.at(-1)).toBe(g.find({ name: 'Forest' })[0]?.id);
    const cast = g.state.pending;
    expect(cast?.kind).toBe('chooseCards');
    g.act(0).chooseCards(RECALL.name);
    g.passAll();
    g.expect.zone(RECALL.name, 'graveyard');
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('declining the exile casts nothing; both cards go to the bottom', () => {
    const g = board();
    hit(g);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(RECALL.name, 'library');
    g.expect.handSize(0, 0);
    expect(g.state.pending?.kind).not.toBe('chooseCards');
  });
});
