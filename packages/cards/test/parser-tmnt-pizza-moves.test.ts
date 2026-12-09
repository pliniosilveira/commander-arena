// Everything Pizza, Special Move, Lita and Level Up (Teenage Mutant Ninja Turtles Commander deck): the grammar reads each line and the engine plays what it read through applyAction.
// "any other target" (CR 115.3), "Then sacrifice it" (CR 701.21a), "Each of your opponents" (CR 102.2), "choose one that hasn't been chosen this turn." (CR 700.2, 603.3c) and
// "Then if it has power 10 or greater" (CR 208.1, 608.2c). The cards are SYNTHETIC: the text is the real Oracle text (packages/cards/test/fixtures/corpus/golden.jsonl).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, readAll } from './parser-p5-helpers';

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

/** Answers every discard the engine asks for with the first cards that are legal (the players discard in turn order, CR 101.4). */
function answerDiscards(g: ScenarioGame): void {
  for (let guard = 0; guard < 4; guard += 1) {
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') return;
    g.choose(d.seat, { kind: 'chooseCards', objects: d.legal.slice(0, d.min) });
  }
}

describe('"any other target" and "Then sacrifice it" (Special Move)', () => {
  const FOOT_TOSS =
    'Target creature you control deals damage equal to its power to any other target. Then sacrifice it.';

  test('the bite names a second slot that differs from the first', () => {
    const { spell } = readAll(FOOT_TOSS, 'instant');
    expect(spell).toMatchObject({
      targets: [
        { id: 't1', what: { kind: 'object' } },
        { id: 't2', what: { kind: 'anyTarget' }, differentFrom: 't1' },
      ],
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'dealDamage',
            from: { kind: 'target', id: 't1' },
            to: { kind: 'target', id: 't2' },
          },
          { kind: 'sacrifice', objects: { kind: 'target', id: 't1' } },
        ],
      },
    });
  });

  test.each([
    ['a swapped word order', FOOT_TOSS.replace('any other target', 'any target other')],
    ['several targets', FOOT_TOSS.replace('any other target', 'any other targets')],
    ['a missing period', FOOT_TOSS.slice(0, -1)],
    ['a permanent that is not a spell', FOOT_TOSS],
  ])('%s is not read', (_what, text) => {
    expect(
      dropped(text, _what === 'a permanent that is not a spell' ? 'creature' : 'instant'),
    ).toBeDefined();
  });

  const move = parsed(
    'SYNTHETIC Parsed Special Move',
    'Instant',
    'Choose two —\n• Jump Kick — Destroy target artifact.\n• Dash Attack — Put two +1/+1 counters on target attacking or blocking creature you control.\n• Foot Toss — Target creature you control deals damage equal to its power to any other target. Then sacrifice it.',
    { manaCost: '{2}{R}', colors: ['R'] },
  );

  test('is valid', () => {
    expect(validateCard(move)).toEqual([]);
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(move)
      .seat(0)
      .library(...FILLER)
      .hand(move.name)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...FILLER)
      .battlefield('Sol Ring')
      .battlefield('Giant Spider', { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('Jump Kick and Foot Toss: the artifact is destroyed, the creature deals its power and is sacrificed', () => {
    const g = board();
    g.act(0).cast(move.name, { modes: [0, 2], targets: ['Sol Ring', 'mine', 'theirs'], pay: true });
    g.passAll();
    g.expect.zone('Sol Ring', 'graveyard', { seat: 1 });
    // Grizzly Bears has power 2: Giant Spider (2/4) is dealt 2.
    g.expect.damage('theirs', 2);
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('Foot Toss at a player: the damage is dealt to that player', () => {
    const g = board();
    g.act(0).cast(move.name, {
      modes: [0, 2],
      targets: ['Sol Ring', 'mine', { player: 2 }],
      pay: true,
    });
    g.passAll();
    g.expect.life(2, 38);
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });

  test('the second target of Foot Toss cannot be the creature that deals the damage ("other", CR 115.3)', () => {
    const g = board();
    expect(() =>
      g.act(0).cast(move.name, { modes: [0, 2], targets: ['Sol Ring', 'mine', 'mine'], pay: true }),
    ).toThrow();
  });
});

describe('"Each of your opponents discards a card" (Everything Pizza)', () => {
  const pizza = parsed(
    'SYNTHETIC Parsed Everything Pizza',
    'Artifact — Food',
    '{2}{W}{U}{B}{R}{G}, {T}, Sacrifice ~: Target player gains 3 life and draws a card. Each of your opponents discards a card. ~ deals 3 damage to any target. Put three +1/+1 counters on up to one target creature.',
    { manaCost: '{2}' },
  );

  test('is valid', () => {
    expect(validateCard(pizza)).toEqual([]);
  });

  test('"each of your opponents" is every opponent, at any number of seats', () => {
    const { spell } = readAll('Each of your opponents discards a card.', 'instant');
    expect(spell).toMatchObject({
      effect: { kind: 'discard', player: { kind: 'eachOpponent' } },
    });
  });

  test.each([
    ['one opponent', 'Each of your opponent discards a card.'],
    ['a controller', 'Each of its controller’s opponents discards a card.'],
    ['those opponents', 'Each of those opponents discards a card.'],
  ])('%s is not "each of your opponents"', (_what, text) => {
    expect(dropped(text, 'instant')).toBeDefined();
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(pizza)
      .seat(0)
      .library(...FILLER)
      .battlefield(pizza.name)
      .battlefield('Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Forest', 'Forest')
      .battlefield('Grizzly Bears', { label: 'mine' })
      .seat(1)
      .library(...FILLER)
      .hand('Island', 'Swamp')
      .seat(2)
      .library(...FILLER)
      .hand('Forest', 'Plains', 'Island')
      .at('precombatMain', { active: 0 })
      .build();

  test('the player gains and draws, each opponent discards, the damage and the counters land', () => {
    const g = board();
    g.act(0).activate(pizza.name, { targets: [{ player: 0 }, { player: 1 }, 'mine'], pay: true });
    g.passAll();
    answerDiscards(g);
    g.expect.life(0, 43);
    g.expect.life(1, 37);
    g.expect.handSize(0, 1);
    g.expect.counters('mine', { '+1/+1': 3 });
    g.expect.zone(pizza.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('every opponent discards, not only the one the damage went to', () => {
    const g = board();
    g.act(0).activate(pizza.name, { targets: [{ player: 0 }, { player: 1 }, 'mine'], pay: true });
    g.passAll();
    // Seat 1 had two cards in hand and seat 2 three: each discards one.
    answerDiscards(g);
    g.expect.handSize(1, 1);
    g.expect.handSize(2, 2);
  });
});

describe('"choose one that hasn\'t been chosen this turn." (Lita, Little Orphan Amphibian)', () => {
  const TEXT =
    "Alliance — Whenever another creature you control enters, choose one that hasn't been chosen this turn.\n• Put a +1/+1 counter on ~.\n• Create a Food token.\n• Scry 1.";

  test('the header with a period reads as the same choice as the one with a dash', () => {
    const [ability] = readAll(TEXT.replace('Alliance — ', ''), 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      chooseModes: { min: 1, max: 1, notRepeatedThisTurn: true },
    });
  });

  test.each([
    ['no period', TEXT.replace('this turn.\n', 'this turn\n')],
    ['two modes', TEXT.replace('choose one', 'choose two')],
    ['a game', TEXT.replace('this turn', 'this game')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });

  const lita = parsed('SYNTHETIC Parsed Lita', 'Legendary Creature — Mutant Ninja Turtle', TEXT, {
    manaCost: '{1}{W}',
    colors: ['W'],
    power: '2',
    toughness: '1',
  });

  test('is valid', () => {
    expect(validateCard(lita)).toEqual([]);
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(lita)
      .seat(0)
      .library(...FILLER)
      .hand('Llanowar Elves', 'Grizzly Bears', 'Giant Spider', 'Raging Goblin')
      .battlefield(lita.name)
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('each creature that enters this turn takes a different mode; the last one left is taken by itself, and a fourth finds none', () => {
    const g = board();
    const modes: number[] = [];
    for (const card of ['Llanowar Elves', 'Grizzly Bears']) {
      g.act(0).cast(card, { pay: true });
      g.passAll();
      const d = g.state.pending;
      expect(d?.kind).toBe('chooseModes');
      if (d?.kind !== 'chooseModes') return;
      const legal = d.modes.flatMap((m, index) => (m.legal ? [index] : []));
      // The modes already used this turn are not offered.
      for (const used of modes) expect(legal).not.toContain(used);
      const pick = legal[0];
      if (pick === undefined) return;
      g.act(0).chooseModes(pick);
      modes.push(pick);
      g.passAll();
    }
    // The third creature: one mode is left (Scry 1), so it is chosen without asking (CR 700.2) and the scry is asked.
    g.act(0).cast('Giant Spider', { pay: true });
    g.passAll();
    g.expect.pending('arrangeCards', 0);
    const scry = g.state.pending;
    if (scry?.kind !== 'arrangeCards') return;
    g.choose(0, { kind: 'arrangeCards', top: scry.cards, other: [] });
    expect(g.state.turnLog.modesChosen.map((m) => m.mode).sort()).toEqual([0, 1, 2]);
    g.expect.counters(lita.name, { '+1/+1': 1 });
    // A fourth creature: all three modes were chosen, so none can be chosen and the ability is removed from the stack (CR 700.2, 603.3c).
    g.act(0).cast('Raging Goblin', { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseModes');
    g.expect.counters(lita.name, { '+1/+1': 1 });
    expect(g.state.turnLog.modesChosen).toHaveLength(3);
    g.expect.invariants();
  });
});

describe('"Then if it has power 10 or greater" (Level Up)', () => {
  const COUNTER_LINE =
    'Whenever ~ attacks, double the number of +1/+1 counters on it. Then if it has power 10 or greater, draw a card.';

  test('the condition reads the permanent with the ability', () => {
    const [ability] = readAll(COUNTER_LINE, 'creature').abilities;
    expect(ability).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'doubleCounters' },
          {
            kind: 'conditional',
            condition: { kind: 'thisMatches', filter: { power: { cmp: 'atLeast', value: 10 } } },
          },
        ],
      },
    });
  });

  test.each([
    ['a word for the number', COUNTER_LINE.replace('power 10', 'power ten')],
    ['or more', COUNTER_LINE.replace('10 or greater', '10 or more')],
    ['toughness', COUNTER_LINE.replace('power 10', 'toughness 10')],
    ['the past tense', COUNTER_LINE.replace('has power', 'had power')],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });

  const levelUp = parsed(
    'SYNTHETIC Parsed Level Up',
    'Enchantment — Aura',
    'Enchant creature\nWhen this Aura enters, put a +1/+1 counter on enchanted creature.\nEnchanted creature has "Whenever this creature attacks, double the number of +1/+1 counters on it. Then if it has power 10 or greater, draw a card."',
    { manaCost: '{1}{G}', colors: ['G'] },
  );

  test('is valid', () => {
    expect(validateCard(levelUp)).toEqual([]);
  });

  const board = (counters: number) =>
    scenario({ seats: 3 })
      .define(levelUp)
      .seat(0)
      .library(...FILLER, ...FILLER)
      .hand(levelUp.name)
      .battlefield('Forest', 'Forest')
      .battlefield('Grizzly Bears', { label: 'mine', counters: { '+1/+1': counters } })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the Aura puts a counter on the enchanted creature as it enters', () => {
    const g = board(0);
    g.act(0).cast(levelUp.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 1 });
    g.expect.attached(levelUp.name, 'mine');
  });

  test('attacking doubles the counters, and a power of 10 or more draws a card', () => {
    const g = board(2);
    g.act(0).cast(levelUp.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.passAll();
    // 3 counters now (power 5).
    g.expect.counters('mine', { '+1/+1': 3 });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['mine'], { player: 1 });
    g.passAll();
    // Doubled to 6 counters: power 8, no card.
    g.expect.counters('mine', { '+1/+1': 6 });
    g.expect.handSize(0, 0);
  });

  test('with enough counters the attack draws a card', () => {
    const g = board(4);
    g.act(0).cast(levelUp.name, { targets: ['mine'], pay: true });
    g.passAll();
    g.passAll();
    // 5 counters (power 7): doubled to 10 counters, power 12.
    g.expect.counters('mine', { '+1/+1': 5 });
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['mine'], { player: 1 });
    g.passAll();
    g.expect.counters('mine', { '+1/+1': 10 });
    g.expect.handSize(0, 1);
  });
});
