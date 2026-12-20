// Tinybones deck (issue 1139), discard variants: the REAL Oracle text of Bloodhusk Ritualist, Entropic Battlecruiser and Creeping Dread from the corpus's golden.jsonl, and the
// enters line of Bandit's Talent (its draw-step line is another group's), go through the grammar with no override and are played through applyAction with three seats.
// Pins: CR 701.9 (discard: the player chooses), CR 101.4 (several players choose in turn order, the cards go at once), CR 609.3 (a player with fewer cards does as much as possible:
// "who can't" is one who discarded none), CR 702.33c/d (multikicker: "for each time it was kicked"), CR 205.2a (the card types compared, not supertypes or subtypes).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string) {
  const golden = GOLDEN.find((c) => c.name === name);
  if (golden === undefined) throw new Error(`${name} is not in the golden corpus`);
  return importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
}

const FILLER = Array.from({ length: 10 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const BOLT = 'Lightning Bolt';
const SOL_RING = 'Sol Ring';

type Builder = ReturnType<typeof scenario>;

describe('Bandit\'s Talent: "each opponent discards two cards unless they discard a nonland card"', () => {
  // SYNTHETIC: only the enters line of the real card (its draw-step line is built in another group, so the real card is not supported yet).
  const TALENT = parsed(
    'SYNTHETIC Talent Probe',
    'Enchantment',
    'When ~ enters, each opponent discards two cards unless they discard a nonland card.',
    { manaCost: '{1}{B}' },
  );

  test('the real card reads this line: only its draw-step line is left', () => {
    const imported = real("Bandit's Talent");
    expect(imported.support.unparsed.map((u) => u.text)).toEqual([
      'At the beginning of your draw step, draw an additional card for each opponent who has one or fewer cards in hand.',
    ]);
    expect(TALENT.faces[0]?.abilities?.[0]).toMatchObject({
      effect: {
        kind: 'discard',
        player: { kind: 'eachOpponent' },
        count: 2,
        unless: { notTypes: ['land'] },
      },
    });
    expect(validateCard(TALENT)).toEqual([]);
  });

  const build = (one: readonly string[], two: readonly string[]) => {
    let b: Builder = scenario({ seats: 3 })
      .define(TALENT)
      .seat(0)
      .library(...FILLER)
      .hand(TALENT.name)
      .battlefield('Swamp', { count: 2 })
      .seat(1)
      .library(...FILLER);
    for (const c of one) b = b.hand(c);
    b = b.seat(2).library(...FILLER);
    for (const c of two) b = b.hand(c);
    return b.at('precombatMain').build();
  };

  test('each opponent chooses in turn: one nonland card alone, or two cards of any kind', () => {
    const g = build([BEARS, 'Island', 'Forest'], ['Island', 'Mountain', GOBLIN]);
    g.act(0).cast(TALENT.name, { pay: true });
    g.passAll();
    g.passAll();
    const first = g.state.pending;
    if (first?.kind !== 'chooseCards') throw new Error('expected the first discard');
    expect(first.seat).toBe(1);
    expect(first.min).toBe(1);
    expect(first.max).toBe(2);
    expect(first.orSingle).toEqual([g.id(BEARS)]);
    // A land alone is no answer.
    expect(() => g.act(1).chooseCards('Island')).toThrow();
    g.act(1).chooseCards(BEARS);
    // The third seat chooses before anything is discarded (CR 101.4).
    g.expect.zone(BEARS, 'hand', { seat: 1 });
    g.act(2).chooseCards('Island', 'Mountain');
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    g.expect.handSize(1, 2);
    g.expect.handSize(2, 1);
    g.expect.zone(GOBLIN, 'hand', { seat: 2 });
    g.expect.invariants();
  });

  test('a hand of lands only discards two; a hand of one card discards it (ruling 2024-07-26, CR 609.3)', () => {
    const g = build(['Island', 'Forest', 'Mountain'], ['Island']);
    g.act(0).cast(TALENT.name, { pay: true });
    g.passAll();
    g.passAll();
    const first = g.state.pending;
    if (first?.kind !== 'chooseCards') throw new Error('expected the discard');
    expect(first.min).toBe(2);
    expect(first.orSingle).toBeUndefined();
    g.act(1).chooseCards('Island', 'Forest');
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 0);
    g.expect.invariants();
  });
});

describe('Bloodhusk Ritualist: "target opponent discards a card for each time it was kicked"', () => {
  const imported = real('Bloodhusk Ritualist');
  const RITUALIST: CardDefinition = imported.definition;

  test('it is supported and valid', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(RITUALIST)).toEqual([]);
    expect(RITUALIST.faces[0]?.abilities?.[1]).toMatchObject({
      effect: { kind: 'discard', count: { kind: 'timesKicked' } },
    });
  });

  const build = () =>
    scenario({ seats: 3 })
      .define(RITUALIST)
      .seat(0)
      .library(...FILLER)
      .hand(RITUALIST.name)
      .battlefield('Swamp', { count: 5 })
      .seat(1)
      .library(...FILLER)
      .hand(BEARS, GOBLIN, BOLT, 'Island')
      .seat(2)
      .library(...FILLER)
      .hand(SOL_RING, 'Forest')
      .at('precombatMain')
      .build();

  test('kicked twice: the target opponent discards two cards; the other keeps theirs', () => {
    const g = build();
    g.act(0).cast(RITUALIST.name, { pay: true, kicks: 2 });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the discard');
    expect(d.seat).toBe(1);
    expect(d.min).toBe(2);
    expect(d.max).toBe(2);
    g.act(1).chooseCards(BEARS, BOLT);
    g.expect.handSize(1, 2);
    g.expect.handSize(2, 2);
    g.expect.invariants();
  });

  test('not kicked: nobody discards', () => {
    const g = build();
    g.act(0).cast(RITUALIST.name, { pay: true, kicks: 0 });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.handSize(1, 4);
    g.expect.handSize(2, 2);
    g.expect.invariants();
  });
});

describe('Entropic Battlecruiser: "each opponent discards a card. Each opponent who can\'t loses 3 life."', () => {
  const imported = real('Entropic Battlecruiser');
  const CRUISER: CardDefinition = imported.definition;

  test('it is supported and valid; "who can\'t" names the players the discard found no card for', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons ?? []).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(CRUISER)).toEqual([]);
    expect(JSON.stringify(CRUISER)).toContain(
      '{"kind":"loseLife","player":{"kind":"couldntDiscardThisWay","of":{"kind":"eachOpponent"}},"amount":3}',
    );
  });

  const build = (one: readonly string[], two: readonly string[]) => {
    let b: Builder = scenario({ seats: 3 })
      .define(CRUISER)
      .seat(0)
      .library(...FILLER)
      .battlefield(CRUISER.name, { counters: { charge: 8 } })
      .seat(1)
      .life(20)
      .library(...FILLER);
    for (const c of one) b = b.hand(c);
    b = b
      .seat(2)
      .life(20)
      .library(...FILLER);
    for (const c of two) b = b.hand(c);
    return b.at('precombatMain').build();
  };

  test('the opponent with an empty hand loses 3 life; the one who discards loses 3 to the 1+ trigger only', () => {
    const g = build([BEARS], []);
    g.playCombat({
      attack: [{ attacker: CRUISER.name, target: { player: 1 } }],
      until: 'declareBlockers',
    });
    g.expect.handSize(1, 0);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
    // Seat 1 discarded (and lost 3 to "Whenever an opponent discards a card"); seat 2 could not.
    g.expect.life(1, 17);
    g.expect.life(2, 17);
    g.expect.invariants();
  });

  test('every opponent discards: nobody loses life to "who can\'t"', () => {
    const g = build(['Island'], ['Forest']);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(CRUISER.name, { player: 1 });
    g.passAll();
    // Both discards trigger "Whenever an opponent discards a card" at once: its controller orders them (CR 603.3b).
    g.expect.pending('orderTriggers', 0);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.handSize(1, 0);
    g.expect.handSize(2, 0);
    g.expect.life(1, 17);
    g.expect.life(2, 17);
  });

  test('nobody has a card: each opponent loses 3', () => {
    const g = build([], []);
    g.playCombat({
      attack: [{ attacker: CRUISER.name, target: { player: 1 } }],
      until: 'declareBlockers',
    });
    g.expect.life(1, 17);
    g.expect.life(2, 17);
    g.expect.life(0, 40);
  });
});

describe('Creeping Dread: "each player discards a card. Each opponent who discarded a card that shares a card type with the card you discarded loses 3 life."', () => {
  const imported = real('Creeping Dread');
  const DREAD: CardDefinition = imported.definition;

  test('it is supported and valid', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(DREAD)).toEqual([]);
  });

  const build = (mine: readonly string[], one: readonly string[], two: readonly string[]) => {
    let b: Builder = scenario({ seats: 3 })
      .define(DREAD)
      .seat(0)
      .library(...FILLER)
      .battlefield(DREAD.name);
    for (const c of mine) b = b.hand(c);
    b = b
      .seat(1)
      .life(20)
      .library(...FILLER);
    for (const c of one) b = b.hand(c);
    b = b
      .seat(2)
      .life(20)
      .library(...FILLER);
    for (const c of two) b = b.hand(c);
    return b.at('precombatMain', { active: 2, turn: 3 }).build();
  };

  const toMyUpkeep = (g: ReturnType<ReturnType<typeof scenario>['build']>) => {
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
  };

  test('the players choose in turn order, then the cards are discarded together; a shared card type costs 3 life', () => {
    const g = build([BEARS, 'Plains'], [GOBLIN, 'Island'], [BOLT, 'Forest']);
    toMyUpkeep(g);
    g.expect.step('upkeep', { active: 0 });
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(BEARS);
    // Nothing is discarded until the last player has chosen (ruling 2016-04-08).
    g.expect.zone(BEARS, 'hand', { seat: 0 });
    g.act(1).chooseCards(GOBLIN);
    g.act(2).chooseCards(BOLT);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(GOBLIN, 'graveyard', { seat: 1 });
    g.expect.zone(BOLT, 'graveyard', { seat: 2 });
    // A creature for a creature: seat 1 loses 3; an instant shares no type with a creature.
    g.expect.life(1, 17);
    g.expect.life(2, 20);
    g.expect.life(0, 40);
    g.expect.invariants();
  });

  test('a land for a land; an artifact shares nothing with a basic land (supertypes and subtypes do not count)', () => {
    const g = build(['Plains', BEARS], ['Island', GOBLIN], [SOL_RING, BOLT]);
    toMyUpkeep(g);
    g.act(0).chooseCards('Plains');
    g.act(1).chooseCards('Island');
    g.act(2).chooseCards(SOL_RING);
    g.expect.life(1, 17);
    g.expect.life(2, 20);
  });

  test('with no card in hand its controller discards nothing, so nobody loses life (ruling 2016-04-08)', () => {
    const g = build([], [GOBLIN], [BEARS]);
    toMyUpkeep(g);
    // Each opponent has one card: nothing to choose, it is discarded.
    g.expect.zone(GOBLIN, 'graveyard', { seat: 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 2 });
    g.expect.life(1, 20);
    g.expect.life(2, 20);
  });
});
