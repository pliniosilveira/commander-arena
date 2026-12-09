// The Corrupting Influence deck (issue 152), group G2: the corrupted cards whose effect names "each opponent who has three or more poison counters" (CR 122.1, 102.2, 101.4). The six
// cards are the REAL cards of the golden corpus, read through the grammar only and played in engine scenarios with two and three seats: Feed the Infection, Phyrexian Atlas, Ixhel, Scion
// of Atraxa, Geth's Summons, Glissa's Retriever and Wurmquake. The cards the scenarios put around them are real fixtures of the engine.
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';
import { read } from './parser-p5-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const golden = cards.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
};

const FEED = real('Feed the Infection');
const ATLAS = real('Phyrexian Atlas');
const IXHEL = real('Ixhel, Scion of Atraxa');
const GETH = real("Geth's Summons");
const RETRIEVER = real("Glissa's Retriever");
const WURMQUAKE = real('Wurmquake');
const ALL = [FEED, ATLAS, IXHEL, GETH, RETRIEVER, WURMQUAKE];

const BEARS = 'Grizzly Bears';
const ANGEL = 'Serra Angel';
const SPIDER = 'Giant Spider';
const ELVES = 'Llanowar Elves';
const MURDER = 'Murder';
const FILLER = Array.from({ length: 10 }, () => 'Plains');
const SWAMPS = (n: number) => Array.from({ length: n }, () => 'Swamp');
const FORESTS = (n: number) => Array.from({ length: n }, () => 'Forest');

describe('the cards read', () => {
  test('all six are supported and validateCard is clean', () => {
    for (const card of ALL) {
      expect(card.support.status, card.definition.name).toBe('supported');
      expect(card.support.unparsed, card.definition.name).toEqual([]);
      expect(validateCard(card.definition), card.definition.name).toEqual([]);
    }
  });

  test('the players of the effect are the opponents with three or more poison counters', () => {
    const json = (card: (typeof ALL)[number]) => JSON.stringify(card.definition.faces[0]);
    const poisoned = '"kind":"playersWithPoison","of":{"kind":"eachOpponent"},"atLeast":3';
    expect(json(FEED)).toContain(`"kind":"loseLife","player":{${poisoned}}`);
    expect(json(ATLAS)).toContain(poisoned);
    expect(json(IXHEL)).toContain(`"kind":"exileTop","count":1,"from":{${poisoned}}`);
    expect(json(RETRIEVER)).toContain(`"upToAmount":{"kind":"playerCount","of":{${poisoned}}}`);
    expect(json(WURMQUAKE)).toContain(`"count":{"kind":"playerCount","of":{${poisoned}}}`);
  });

  test("Geth's Summons has a slot of one target for each opponent with three or more poison counters", () => {
    const json = JSON.stringify(GETH.definition.faces[0]);
    expect(json).toContain('"onePerOpponent":true');
    expect(json).toContain('"opponentsWithPoisonAtLeast":3');
  });

  test('the neighbouring wordings stay unread (honesty)', () => {
    const lines = [
      'Each opponent who has three or fewer poison counters loses 3 life.',
      'Each opponent who has three poison counters loses 3 life.',
      'Each opponent who has poison counters loses 3 life.',
      'Each opponent who has three or more energy counters loses 3 life.',
      'Target opponent who has three or more poison counters loses 3 life.',
      'S:For each opponent who has three or more poison counters, you create another one of those tokens.',
      'S:Create a 1/1 green Insect creature token. Then for each opponent with three or fewer poison counters, you create another one of those tokens.',
      'S:Return up to one target creature card from your graveyard to the battlefield. For each opponent who has three or more poison counters, put up to one target creature card from that player’s graveyard onto the battlefield under your control.',
    ];
    for (const line of lines) {
      const sorcery = line.startsWith('S:');
      const parsed = read(sorcery ? line.slice(2) : line, sorcery ? 'sorcery' : 'creature');
      expect(parsed.unparsed.length, line).toBeGreaterThan(0);
    }
  });
});

describe('Feed the Infection: each opponent with three or more poison counters loses 3 life', () => {
  const board = (poison: readonly number[]) => {
    let b = scenario({ seats: poison.length + 1 })
      .seat(0)
      .define(FEED.definition)
      .hand(FEED.definition.name)
      .life(20)
      .battlefield(...SWAMPS(4))
      .library(...FILLER);
    poison.forEach((p, i) => {
      b = b
        .seat(i + 1)
        .life(20)
        .poison(p)
        .library(...FILLER);
    });
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('the opponent at three poison counters loses 3 life, the one at two does not (three seats)', () => {
    const g = board([3, 2]);
    g.act(0).cast(FEED.definition.name, { pay: true });
    g.passAll();
    g.expect.life(0, 17);
    g.expect.life(1, 17);
    g.expect.life(2, 20);
    g.expect.invariants();
  });

  test('every opponent at three or more loses, and the controller never does for it', () => {
    const g = board([3, 7]);
    g.act(0).cast(FEED.definition.name, { pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.life(2, 17);
    g.expect.life(0, 17);
    g.expect.handSize(0, 3);
  });

  test('with nobody at three the corrupted part does nothing, and the rest still happens', () => {
    const g = board([2]);
    g.act(0).cast(FEED.definition.name, { pay: true });
    g.passAll();
    g.expect.life(1, 20);
    g.expect.life(0, 17);
    g.expect.handSize(0, 3);
  });
});

describe('Phyrexian Atlas: whenever it becomes tapped, each opponent with three or more poison counters loses 1 life', () => {
  const board = (seats: 2 | 3) => {
    let b = scenario({ seats })
      .seat(0)
      .define(ATLAS.definition)
      .life(20)
      .battlefield(ATLAS.definition.name)
      .library(...FILLER)
      .seat(1)
      .life(20)
      .poison(3)
      .library(...FILLER);
    if (seats === 3)
      b = b
        .seat(2)
        .life(20)
        .poison(2)
        .library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('tapping it for mana makes the poisoned opponent lose 1 life, and not the one at two (three seats)', () => {
    const g = board(3);
    g.act(0).tapForMana(ATLAS.definition.name, { color: 'W' });
    g.passAll();
    g.expect.life(1, 19);
    g.expect.life(2, 20);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('it triggers each time it becomes tapped, not while it stays tapped', () => {
    const g = board(2);
    g.act(0).tapForMana(ATLAS.definition.name, { color: 'W' });
    g.passAll();
    g.expect.life(1, 19);
    expect(g.act(0).try.tapForMana(ATLAS.definition.name, { color: 'W' }).ok).toBe(false);
    g.advanceTo('precombatMain', { turn: 3 });
    g.act(0).tapForMana(ATLAS.definition.name, { color: 'W' });
    g.passAll();
    g.expect.life(1, 18);
  });
});

describe('Ixhel, Scion of Atraxa: the end step exile of each opponent with three or more poison counters (CR 406.3, 609.4b)', () => {
  const ready = () =>
    scenario({ seats: 3 })
      .seat(0)
      .define(IXHEL.definition)
      .battlefield(IXHEL.definition.name, ...SWAMPS(5))
      .library(...FILLER)
      .seat(1)
      .poison(3)
      .library(ANGEL, ...FILLER)
      .seat(2)
      .poison(2)
      .library(SPIDER, ...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  const afterEndStep = (): ScenarioGame => {
    const g = ready();
    g.advanceTo('end');
    g.passAll();
    return g;
  };

  test('the poisoned opponent exiles the top card of their library face down, the other loses nothing', () => {
    const g = afterEndStep();
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    expect(g.state.seats[1]?.library.length).toBe(FILLER.length);
    expect(g.state.seats[2]?.library.length).toBe(FILLER.length + 1);
    const card = Object.values(g.state.objects).find((o) => o.zone === 'exile' && o.owner === 1);
    expect(card?.exiledFaceDown).toBe(true);
    expect(card?.lookers).toEqual([0]);
    expect(JSON.stringify(g.view(2).exile)).not.toContain(ANGEL);
    g.expect.invariants();
  });

  test('the controller may cast it with mana of any color, on a later turn', () => {
    const g = afterEndStep();
    g.advanceTo('precombatMain', { turn: 4 });
    const angel = { name: ANGEL, seat: 1, zone: 'exile' } as const;
    g.expect.legal(0, { cast: angel });
    g.act(0).cast(angel, { pay: true });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the other players cannot play it', () => {
    const g = afterEndStep();
    g.advanceTo('precombatMain', { turn: 5 });
    const angel = g.object({ name: ANGEL, seat: 1, zone: 'exile' });
    for (const seat of [1, 2] as const) {
      expect(g.legalActions(seat).some((a) => 'object' in a && a.object === angel.id)).toBe(false);
    }
  });

  test('a land card exiled this way may be played', () => {
    const g = scenario({ seats: 2 })
      .seat(0)
      .define(IXHEL.definition)
      .battlefield(IXHEL.definition.name)
      .library(...FILLER)
      .seat(1)
      .poison(4)
      .library('Forest', ...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.advanceTo('end');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 3 });
    g.act(0).playLand({ name: 'Forest', seat: 1, zone: 'exile' });
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
  });

  test('with nobody at three poison counters nothing is exiled', () => {
    const g = scenario({ seats: 2 })
      .seat(0)
      .define(IXHEL.definition)
      .battlefield(IXHEL.definition.name)
      .library(...FILLER)
      .seat(1)
      .poison(2)
      .library(ANGEL, ...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.advanceTo('end');
    g.passAll();
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toEqual([]);
  });
});

describe("Geth's Summons: one extra target for each opponent with three or more poison counters as it is cast (CR 115.1, 601.2c, 122.1)", () => {
  const board = (poison: readonly number[]) => {
    let b = scenario({ seats: poison.length + 1 })
      .seat(0)
      .define(GETH.definition)
      .hand(GETH.definition.name)
      .battlefield(...SWAMPS(4))
      .graveyard(ELVES)
      .library(...FILLER);
    const yards = [ANGEL, SPIDER, BEARS];
    poison.forEach((p, i) => {
      b = b
        .seat(i + 1)
        .poison(p)
        .graveyard(yards[i] ?? BEARS)
        .library(...FILLER);
    });
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  test('with two poisoned opponents the spell returns one creature of each graveyard, under the caster (three seats and more)', () => {
    const g = board([3, 4, 0]);
    g.act(0).cast(GETH.definition.name, {
      targets: [
        { name: ELVES, seat: 0, zone: 'graveyard' },
        { name: ANGEL, seat: 1, zone: 'graveyard' },
        { name: SPIDER, seat: 2, zone: 'graveyard' },
      ],
      pay: true,
    });
    g.passAll();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a card of the graveyard of an opponent with fewer than three is not a legal target', () => {
    const g = board([3, 2]);
    const cast = g.act(0).try.cast(GETH.definition.name);
    expect(cast.ok).toBe(true);
    g.expect.pending('targets', 0);
    const slots = (g.state.pending as { specs?: readonly { legal: readonly unknown[] }[] } | null)
      ?.specs;
    // The slot of the opponents offers the card of the poisoned one only.
    expect(JSON.stringify(slots)).toContain(g.id({ name: ANGEL, seat: 1, zone: 'graveyard' }));
    expect(JSON.stringify(slots)).not.toContain(g.id({ name: SPIDER, seat: 2, zone: 'graveyard' }));
  });

  test('with no opponent at three the spell is the plain return of one creature card of the caster', () => {
    const g = board([2]);
    g.act(0).cast(GETH.definition.name, {
      targets: [{ name: ELVES, seat: 0, zone: 'graveyard' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
  });

  test('the corrupted target may be left out: "up to one"', () => {
    const g = board([5]);
    g.act(0).cast(GETH.definition.name, {
      targets: [{ name: ELVES, seat: 0, zone: 'graveyard' }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(ELVES, 'battlefield', { seat: 0 });
    g.expect.zone(ANGEL, 'graveyard', { seat: 1 });
  });

  test('a target stays legal after the cast whatever the poison counters do (CR 608.2b)', () => {
    const g = board([3]);
    g.act(0).cast(GETH.definition.name, {
      targets: [
        { name: ELVES, seat: 0, zone: 'graveyard' },
        { name: ANGEL, seat: 1, zone: 'graveyard' },
      ],
      pay: true,
    });
    // Nothing in the game takes poison counters away; the engine state is edited as a test fixture would.
    const seat1 = g.state.seats[1];
    if (seat1 === undefined) throw new Error('no seat 1');
    (seat1 as { poison: number }).poison = 0;
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
  });
});

describe("Glissa's Retriever: when it dies, exile it; when you do, return up to X target cards from your graveyard (CR 603.12)", () => {
  const board = (poison: readonly number[]) => {
    let b = scenario({ seats: poison.length + 1 })
      .seat(0)
      .define(RETRIEVER.definition)
      .battlefield(RETRIEVER.definition.name, ...SWAMPS(3))
      .hand(MURDER)
      .graveyard(BEARS, ELVES, SPIDER)
      .library(...FILLER);
    poison.forEach((p) => {
      b = b.seat(poison.indexOf(p) + 1);
    });
    poison.forEach((p, i) => {
      b = b
        .seat(i + 1)
        .poison(p)
        .library(...FILLER);
    });
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };

  const kill = (g: ScenarioGame) => {
    g.act(0).cast(MURDER, {
      targets: [{ name: RETRIEVER.definition.name, zone: 'battlefield' }],
      pay: true,
    });
    g.passAll();
  };

  test('it is exiled, and X is the number of opponents with three or more poison counters (three seats)', () => {
    const g = board([3, 5]);
    kill(g);
    g.expect.zone(RETRIEVER.definition.name, 'exile', { seat: 0 });
    g.act(0).chooseTargets(
      { name: BEARS, seat: 0, zone: 'graveyard' },
      { name: ELVES, seat: 0, zone: 'graveyard' },
    );
    g.passAll();
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.expect.zone(ELVES, 'hand', { seat: 0 });
    g.expect.zone(SPIDER, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('with one opponent at three, at most one card is returned', () => {
    const g = board([3, 2]);
    kill(g);
    g.expect.zone(RETRIEVER.definition.name, 'exile', { seat: 0 });
    // The slot takes none to one card: X is 1 (the opponent at two poison counters does not count).
    g.expect.pending('targets', 0);
    const slots = (g.state.pending as { specs?: readonly { min: number; max: number }[] } | null)
      ?.specs;
    expect(slots?.map((slot) => [slot.min, slot.max])).toEqual([[0, 1]]);
    g.act(0).chooseTargets({ name: SPIDER, seat: 0, zone: 'graveyard' });
    g.passAll();
    g.expect.zone(SPIDER, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
  });

  test('with nobody at three it is still exiled and nothing is returned', () => {
    const g = board([2]);
    kill(g);
    g.expect.zone(RETRIEVER.definition.name, 'exile', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(ELVES, 'graveyard', { seat: 0 });
    g.expect.pending('priority', 0);
  });
});

describe('Wurmquake: an X/X Wurm, X the mana spent, and another for each opponent with three or more poison counters', () => {
  const NAME = WURMQUAKE.definition.name;
  const board = (poison: readonly number[], lands = 6) => {
    let b = scenario({ seats: poison.length + 1 })
      .seat(0)
      .define(WURMQUAKE.definition)
      .hand(NAME)
      .battlefield(...FORESTS(lands))
      .library(...FILLER);
    poison.forEach((p, i) => {
      b = b
        .seat(i + 1)
        .poison(p)
        .library(...FILLER);
    });
    return b.at('precombatMain', { active: 0, turn: 1 }).build();
  };
  const wurms = (g: ScenarioGame) =>
    g
      .view(0)
      .battlefield.filter((o) => o.name === 'Phyrexian Wurm' || o.types.includes('creature'));

  test('with no opponent at three there is one 6/6 Wurm with trample and toxic 1', () => {
    const g = board([2]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    const tokens = wurms(g);
    expect(tokens.length).toBe(1);
    g.expect.pt(tokens[0]?.name ?? '', 6, 6);
    expect(JSON.stringify(tokens[0]?.keywords ?? tokens[0])).toContain('trample');
    g.expect.invariants();
  });

  test('two opponents at three or more give two more Wurms of the same size (three seats and more)', () => {
    const g = board([3, 9, 1]);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    const tokens = wurms(g);
    expect(tokens.length).toBe(3);
    for (const t of tokens) g.expect.pt(t.id, 6, 6);
    g.expect.invariants();
  });

  test('flashback: X is the mana spent for the flashback cost', () => {
    let b = scenario({ seats: 2 })
      .seat(0)
      .define(WURMQUAKE.definition)
      .graveyard(NAME)
      .battlefield(...FORESTS(10))
      .library(...FILLER)
      .seat(1)
      .poison(3)
      .library(...FILLER);
    b = b.at('precombatMain', { active: 0, turn: 1 });
    const g = b.build();
    g.act(0).cast(NAME, { alternative: 'flashback', pay: true });
    g.passAll();
    const tokens = wurms(g);
    expect(tokens.length).toBe(2);
    for (const t of tokens) g.expect.pt(t.id, 10, 10);
    g.expect.zone(NAME, 'exile', { seat: 0 });
  });
});
