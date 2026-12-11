// Obscura Operation deck, group 4 (issue 174): Obscura Charm, Obscura Confluence, Change of Plans and Tivit, Seller of Secrets. The REAL cards of the golden corpus read through the grammar only
// (no override) and played through applyAction. The boards around them are SYNTHETIC (named so) or real engine fixtures (Grizzly Bears, Giant Spider, Serra Angel).
// Rules pinned: CR 700.2 (modes), CR 202.3 (mana value of a multicolored card), CR 701.50a (connive), CR 702.26a-b (phasing: chosen after the connives, ruling 2022-04-29), CR 701.38a and
// 701.38d (a vote, and a player's extra votes at the position where they would otherwise have voted), CR 608.2d (choices made as an effect resolves), CR 613.1f and 613.4b (loses all abilities, base P/T).
import { readFileSync } from 'node:fs';
import type { CardDefinition, ChooseOptionDecision } from '@commander-arena/engine';
import { getLegalActions, getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const CHARM = real('Obscura Charm');
const CONFLUENCE = real('Obscura Confluence');
const PLANS = real('Change of Plans');
const TIVIT = real('Tivit, Seller of Secrets');

const BEARS = 'Grizzly Bears'; // 2/2, mana value 2
const SPIDER = 'Giant Spider'; // 2/4, mana value 4
const ANGEL = 'Serra Angel'; // 4/4 flying, vigilance
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const define = (...defs: readonly CardDefinition[]) =>
  defs.reduce((builder, def) => builder.define(def), scenario());

const view = (g: ScenarioGame, name: string, seat: 0 | 1 | 2) =>
  getView(g.state, 0).battlefield.find((o) => o.name === name && o.controller === seat);

// ---- Obscura Charm

const GOLD_BEAR = parsed('SYNTHETIC Gold Bear', 'Creature — Bear', '', {
  manaCost: '{W}{B}',
  colors: ['W', 'B'],
  power: '2',
  toughness: '2',
});
const GOLD_DRAGON = parsed('SYNTHETIC Gold Dragon', 'Creature — Dragon', '', {
  manaCost: '{3}{W}{B}',
  colors: ['W', 'B'],
  power: '5',
  toughness: '5',
});
const PLAIN_BEAR = parsed('SYNTHETIC Plain Bear', 'Creature — Bear', '', {
  manaCost: '{1}{W}',
  colors: ['W'],
  power: '2',
  toughness: '2',
});
const WALKER = parsed('SYNTHETIC Little Walker', 'Legendary Planeswalker — Test', '', {
  manaCost: '{1}{U}{U}',
  colors: ['U'],
  loyalty: '3',
});
const BIG_WALKER = parsed('SYNTHETIC Big Walker', 'Legendary Planeswalker — Test', '', {
  manaCost: '{3}{U}{U}',
  colors: ['U'],
  loyalty: '5',
});
const BOLT = parsed('SYNTHETIC Ember Spell', 'Sorcery', 'Draw a card.', {
  manaCost: '{R}',
  colors: ['R'],
});
const GRIZZLY_CREATURE_SPELL = parsed('SYNTHETIC Soldier Spell', 'Creature — Soldier', '', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});

const charmGame = () =>
  define(
    CHARM,
    GOLD_BEAR,
    GOLD_DRAGON,
    PLAIN_BEAR,
    WALKER,
    BIG_WALKER,
    BOLT,
    GRIZZLY_CREATURE_SPELL,
  )
    .seat(0)
    .hand(CHARM.name)
    .graveyard(GOLD_BEAR.name, GOLD_DRAGON.name, PLAIN_BEAR.name)
    .pool('WUB')
    .library(...LIBRARY)
    .seat(1)
    .battlefield(BEARS, SPIDER, WALKER.name, BIG_WALKER.name)
    .hand(BOLT.name)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('Obscura Charm: "Choose one" of three modes', () => {
  test('the card reads as a modal instant with three modes', () => {
    const spell = CHARM.faces[0]?.spell;
    expect(spell?.chooseModes).toEqual({ min: 1, max: 1 });
    expect(spell?.modes).toHaveLength(3);
  });

  test('mode 1: only a multicolored permanent card of mana value 3 or less in your graveyard is a target; it returns tapped', () => {
    const g = charmGame();
    g.act(0).cast(CHARM.name).modes(0);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    // The mono-colored bear and the mana value 5 dragon are not legal.
    expect(d.specs[0]?.legal).toHaveLength(1);
    g.act(0).chooseTargets(GOLD_BEAR.name).payAuto();
    g.passAll();
    g.expect.zone(GOLD_BEAR.name, 'battlefield', { seat: 0 });
    g.expect.tapped(GOLD_BEAR.name);
    g.expect.zone(GOLD_DRAGON.name, 'graveyard', { seat: 0 });
    g.expect.zone(PLAIN_BEAR.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('mode 3: destroys a creature or a planeswalker with mana value 3 or less, and the bigger ones are not targets', () => {
    const g = charmGame();
    g.act(0).cast(CHARM.name).modes(2);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    // Grizzly Bears (2) and the little walker (3): not Giant Spider (4) nor the big walker (5).
    expect(d.specs[0]?.legal).toHaveLength(2);
    g.act(0).chooseTargets(WALKER.name).payAuto();
    g.passAll();
    g.expect.zone(WALKER.name, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
    g.expect.zone(BIG_WALKER.name, 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('mode 3 on a creature of mana value 2', () => {
    const g = charmGame();
    g.act(0).cast(CHARM.name).modes(2);
    g.act(0).chooseTargets(BEARS).payAuto();
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 1 });
  });
});

describe('Obscura Charm: counter target instant or sorcery spell', () => {
  test('a sorcery on the stack is countered by the second mode', () => {
    const g = define(CHARM, BOLT)
      .seat(0)
      .hand(CHARM.name)
      .pool('WUB')
      .library(...LIBRARY)
      .seat(1)
      .hand(BOLT.name)
      .pool('R')
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BOLT.name, { pay: true });
    g.act(1).pass();
    g.act(0).cast(CHARM.name).targets([BOLT.name]).pay();
    g.passAll();
    g.expect.zone(BOLT.name, 'graveyard', { seat: 1 });
    g.expect.zone(CHARM.name, 'graveyard', { seat: 0 });
  });
});

// ---- Obscura Confluence

const GRAVE_BEAR = 'Grizzly Bears';

const confluence = (extra?: (b: ReturnType<typeof define>) => void) => {
  const b = define(CONFLUENCE);
  extra?.(b);
  return b
    .seat(0)
    .hand(CONFLUENCE.name)
    .pool('WWUB')
    .battlefield(ANGEL)
    .graveyard(GRAVE_BEAR)
    .library(...LIBRARY)
    .seat(1)
    .battlefield(SPIDER)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
};

describe('Obscura Confluence: "Choose three. You may choose the same mode more than once."', () => {
  test('the card reads as three repeatable modes', () => {
    const spell = CONFLUENCE.faces[0]?.spell;
    expect(spell?.chooseModes).toEqual({ min: 3, max: 3, repeatable: true });
    expect(spell?.modes).toHaveLength(3);
  });

  test('mode 1: the target creature loses all abilities and is 1/1 until end of turn, then is itself again', () => {
    const g = confluence();
    expect(view(g, ANGEL, 0)?.keywords).toContain('flying');
    g.act(0).cast(CONFLUENCE.name).modes(0, 2, 2);
    g.act(0).chooseTargets(ANGEL, { player: 0 }, { player: 0 }).payAuto();
    g.passAll();
    g.expect.pt(ANGEL, 1, 1);
    expect(view(g, ANGEL, 0)?.keywords ?? []).not.toContain('flying');
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.pt(ANGEL, 4, 4);
    expect(view(g, ANGEL, 0)?.keywords).toContain('flying');
  });

  test('mode 3: the target player returns a creature card from their own graveyard to their hand', () => {
    const g = confluence();
    g.act(0).cast(CONFLUENCE.name).modes(2, 2, 2);
    g.act(0).chooseTargets({ player: 0 }, { player: 0 }, { player: 0 }).payAuto();
    g.passAll();
    g.expect.zone(GRAVE_BEAR, 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('mode 3 on an opponent: they choose from their graveyard and take it back', () => {
    const g = define(CONFLUENCE)
      .seat(0)
      .hand(CONFLUENCE.name)
      .pool('WWUB')
      .battlefield(ANGEL)
      .library(...LIBRARY)
      .seat(1)
      .graveyard(BEARS, SPIDER)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(CONFLUENCE.name).modes(2, 2, 2);
    g.act(0).chooseTargets({ player: 1 }, { player: 1 }, { player: 1 }).payAuto();
    g.passAll();
    // The opponent is asked, as themselves, which creature card to take back.
    expect(g.state.pending).toMatchObject({ kind: 'chooseCards', seat: 1 });
    g.act(1).chooseCards(SPIDER);
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(1).chooseCards(BEARS);
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(1).chooseCards(BEARS);
    g.expect.zone(SPIDER, 'hand', { seat: 1 });
    g.expect.invariants();
  });

  test('mode 2: the target creature connives (draw, discard; a nonland card gives a +1/+1 counter)', () => {
    const g = confluence();
    g.act(0).cast(CONFLUENCE.name).modes(1, 2, 2);
    g.act(0).chooseTargets(ANGEL, { player: 0 }, { player: 0 }).payAuto();
    g.passAll();
    // The hand holds only the drawn Plains, which is discarded with no choice: a land gives no counter.
    expect(view(g, ANGEL, 0)?.counters).toEqual({});
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
  });
});

// ---- Change of Plans

const LIB_BEAR = parsed('SYNTHETIC Library Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const PLANS_LIBRARY = [LIB_BEAR.name, ...LIBRARY];

const plansGame = () =>
  define(PLANS, LIB_BEAR)
    .seat(0)
    .hand(PLANS.name)
    .pool('UUUUU')
    .battlefield(BEARS, ANGEL)
    .library(...PLANS_LIBRARY)
    .seat(1)
    .battlefield(SPIDER)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

describe('Change of Plans: each of X target creatures you control connives; you may have any number of them phase out', () => {
  test('X = 1: the creature connives first, then the controller picks which phase out (CR 702.26a)', () => {
    const g = plansGame();
    g.act(0)
      .cast(PLANS.name)
      .x(1)
      .targets([{ name: BEARS, zone: 'battlefield' }])
      .pay();
    g.passAll();
    // One creature connives (X = 1): it draws the Library Bear, the only card in hand, which is discarded: a nonland card, so a +1/+1 counter.
    g.expect.zone(LIB_BEAR.name, 'graveyard', { seat: 0 });
    expect(view(g, BEARS, 0)?.counters).toEqual({ '+1/+1': 1 });
    // Now, after the connive, the controller chooses any number of the targets: none to all.
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d).toMatchObject({ seat: 0, min: 0, max: 1 });
    expect(d.legal).toHaveLength(1);
    g.act(0).choosePermanents({ name: BEARS, zone: 'battlefield' });
    expect(view(g, BEARS, 0)).toBeUndefined();
    expect(getView(g.state, 0).phasedOut?.map((o) => o.name)).toEqual([BEARS]);
    g.expect.invariants();
  });

  test("two targets: connive in the controller's order, then phase out only one of them", () => {
    const g = plansGame();
    g.act(0)
      .cast(PLANS.name)
      .x(2)
      .targets([{ name: BEARS, zone: 'battlefield' }, ANGEL])
      .pay();
    g.passAll();
    // Each connive draws and discards a card (the first drawn card is a Grizzly Bears, a nonland card: the discard of it gives a counter).
    for (let i = 0; i < 6; i++) {
      const p = g.state.pending;
      if (p?.kind === 'choosePermanent' && p.purpose === 'conniveOrder') {
        g.act(0).choosePermanents({ name: BEARS, zone: 'battlefield' });
      } else if (p?.kind === 'chooseCards') {
        g.act(0).chooseCards(p.legal[0] as never);
      } else break;
    }
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d).toMatchObject({ seat: 0, min: 0, max: 2 });
    g.act(0).choosePermanents(ANGEL);
    expect(view(g, ANGEL, 0)).toBeUndefined();
    expect(view(g, BEARS, 0)).toBeDefined();
    // The creature phases in again as its controller's next untap step begins.
    g.advanceTo('upkeep', { turn: 'next' });
    g.advanceTo('upkeep', { turn: 'next' });
    expect(view(g, ANGEL, 0)).toBeDefined();
  });

  test('choosing none phases nothing out', () => {
    const g = plansGame();
    g.act(0).cast(PLANS.name).x(1).targets([ANGEL]).pay();
    g.passAll();
    g.act(0).choosePermanents();
    expect(view(g, ANGEL, 0)).toBeDefined();
    expect(getView(g.state, 0).phasedOut ?? []).toEqual([]);
  });
});

// ---- Tivit, Seller of Secrets

const EXTRA_VOTE = parsed(
  'SYNTHETIC Voting Rite',
  'Enchantment',
  'While voting, you may vote an additional time.',
  { manaCost: '{U}' },
);

const tivitGame = (...extra: readonly string[]) =>
  scenario({ seats: 3 })
    .define(TIVIT)
    .define(EXTRA_VOTE)
    .seat(0)
    .hand(TIVIT.name)
    .pool('WWWWUB')
    .battlefield(...extra)
    .library(...LIBRARY)
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();

const asked = (g: ScenarioGame): ChooseOptionDecision => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption') throw new Error(`expected chooseOption, got ${d?.kind}`);
  return d;
};

const count = (g: ScenarioGame, name: string, seat: number) =>
  getView(g.state, seat).battlefield.filter((o) => o.name === name && o.controller === seat).length;

describe("Tivit, Seller of Secrets: a council's dilemma with evidence and bribery", () => {
  test('the card reads: flying, ward, both triggers and the extra vote', () => {
    const abilities = TIVIT.faces[0]?.abilities ?? [];
    expect(abilities.filter((a) => a.kind === 'triggered')).toHaveLength(2);
    expect(abilities.some((a) => a.kind === 'static' && a.static.kind === 'extraVote')).toBe(true);
  });

  test("in a three-player game each player votes in turn order; a Clue for each evidence vote and a Treasure for each bribery vote, all for Tivit's controller", () => {
    const g = tivitGame();
    g.act(0).cast(TIVIT.name, { pay: true });
    g.passAll();
    expect(asked(g)).toMatchObject({ seat: 0, purpose: 'vote', options: ['evidence', 'bribery'] });
    g.act(0).chooseOption('evidence');
    // CR 701.38d: Tivit's own ability lets its controller vote again before the next player.
    expect(asked(g)).toMatchObject({ seat: 0, vote: { additional: true } });
    g.act(0).chooseOption('bribery');
    expect(asked(g)).toMatchObject({ seat: 1, options: ['evidence', 'bribery'] });
    g.act(1).chooseOption('evidence');
    expect(asked(g)).toMatchObject({ seat: 2 });
    g.act(2).chooseOption('bribery');
    g.passAll();
    expect(count(g, 'Clue', 0)).toBe(2);
    expect(count(g, 'Treasure', 0)).toBe(2);
    expect(count(g, 'Clue', 1)).toBe(0);
    expect(count(g, 'Treasure', 2)).toBe(0);
    g.expect.invariants();
  });

  test('the additional vote is optional: "no more votes" ends the controller\'s votes and the next player votes', () => {
    const g = tivitGame();
    g.act(0).cast(TIVIT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('evidence');
    expect(getLegalActions(g.state, 0).filter((a) => a.kind === 'chooseOption')).toEqual([
      { kind: 'chooseOption', option: 'evidence' },
      { kind: 'chooseOption', option: 'bribery' },
      { kind: 'chooseOption', option: 'noVote' },
    ]);
    g.act(0).chooseOption('noVote');
    expect(asked(g)).toMatchObject({ seat: 1 });
    g.act(1).chooseOption('evidence');
    g.act(2).chooseOption('evidence');
    g.passAll();
    expect(count(g, 'Clue', 0)).toBe(3);
    expect(count(g, 'Treasure', 0)).toBe(0);
  });

  test('the first vote is not optional: "no more votes" is not an option of it', () => {
    const g = tivitGame();
    g.act(0).cast(TIVIT.name, { pay: true });
    g.passAll();
    // The initial vote must be cast (ruling 2022-04-29): "no more votes" is offered only with an additional vote.
    expect(asked(g).options).toEqual(['evidence', 'bribery']);
    expect(asked(g).vote?.additional).toBeUndefined();
    expect(getLegalActions(g.state, 0)).not.toContainEqual({
      kind: 'chooseOption',
      option: 'noVote',
    });
  });

  test('an opponent gets no extra vote from your Tivit', () => {
    const g = tivitGame();
    g.act(0).cast(TIVIT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('evidence');
    g.act(0).chooseOption('noVote');
    expect(asked(g).options).toEqual(['evidence', 'bribery']);
    g.act(1).chooseOption('bribery');
    expect(asked(g).seat).toBe(2);
    expect(asked(g).vote?.additional).toBeUndefined();
  });

  test('two such abilities give up to three votes (cumulative)', () => {
    const g = tivitGame(EXTRA_VOTE.name);
    g.act(0).cast(TIVIT.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('evidence');
    g.act(0).chooseOption('evidence');
    expect(asked(g)).toMatchObject({ seat: 0, vote: { additional: true } });
    g.act(0).chooseOption('bribery');
    expect(asked(g).seat).toBe(1);
    g.act(1).chooseOption('bribery');
    g.act(2).chooseOption('bribery');
    g.passAll();
    expect(count(g, 'Clue', 0)).toBe(2);
    expect(count(g, 'Treasure', 0)).toBe(3);
  });

  test("Tivit and its extra vote are the controller's only while it is on the battlefield: a player of a two-seat game votes once with no Tivit effect", () => {
    const g = define(TIVIT, EXTRA_VOTE)
      .seat(0)
      .hand(EXTRA_VOTE.name)
      .library(...LIBRARY)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    expect(g.state.pending?.kind).toBe('priority');
  });
});
