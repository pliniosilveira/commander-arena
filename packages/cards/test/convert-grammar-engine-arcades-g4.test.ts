// Issue 1126 (Arcades deck), group 4: Corrupted Shapeshifter, read from its real Oracle text and run by the engine.
// "Devoid (This card has no color.) As this creature enters, it becomes your choice of a 3/3 creature with flying, a 2/5 creature with vigilance, or a 0/12 creature with
// defender."
// Pins: CR 614.12a (the choice is made before it enters), CR 613.2a and 707.2 (the chosen form is a copiable effect of layer 1a), CR 613.7 (a permanent that enters as a copy
// of it has both forms, its own choice last), CR 208.2b (0/0 in every other zone), CR 702.114a (Devoid).
// The rulings of Scryfall are in the comments of the tests they decide.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const SHAPESHIFTER = real('Corrupted Shapeshifter'); // {3}{U}, */*
const IMPERSONATOR = real('Clever Impersonator'); // {2}{U}{U}, enters as a copy of any nonland permanent
const SHIFT = 'SYNTHETIC Doppel Shift'; // {1}{U}: target creature becomes a copy of another target creature until end of turn
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const FLYING = '3/3 creature with flying';
const VIGILANCE = '2/5 creature with vigilance';
const DEFENDER = '0/12 creature with defender';
const ISLANDS = ['Island', 'Island', 'Island', 'Island'] as const;

const table = (
  build: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
  seats = 2,
) => {
  let b = build(
    scenario({ seats })
      .define(SHAPESHIFTER)
      .define(IMPERSONATOR)
      .seat(0)
      .library('Island', { count: 6 }),
  );
  for (let s = 1; s < seats; s += 1) b = b.seat(s).library('Island', { count: 6 });
  return b.build();
};

describe('Corrupted Shapeshifter', () => {
  test('the controller chooses among the three forms before it enters (CR 614.12a)', () => {
    const g = table((b) => b.hand(SHAPESHIFTER.name).battlefield(...ISLANDS));
    g.act(0).cast(SHAPESHIFTER.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    expect(d.options).toEqual([FLYING, VIGILANCE, DEFENDER]);
  });

  test.each([
    [FLYING, 3, 3, 'flying'],
    [VIGILANCE, 2, 5, 'vigilance'],
    [DEFENDER, 0, 12, 'defender'],
  ] as const)(
    'it becomes a %s, and stays colorless (devoid)',
    (option, power, toughness, keyword) => {
      const g = table((b) => b.hand(SHAPESHIFTER.name).battlefield(...ISLANDS));
      g.act(0).cast(SHAPESHIFTER.name, { pay: true });
      g.passAll();
      g.act(0).chooseOption(option);
      g.expect.zone(SHAPESHIFTER.name, 'battlefield', { seat: 0 });
      g.expect.pt(SHAPESHIFTER.name, power, toughness);
      g.expect.derived(SHAPESHIFTER.name, {
        types: ['creature'],
        subtypes: ['Eldrazi', 'Shapeshifter'],
        colors: [],
        keywords: ['devoid', keyword],
      });
      g.expect.invariants();
    },
  );

  test('a 2/5 with vigilance attacks and stays untapped', () => {
    const g = table((b) =>
      b
        .battlefield(SHAPESHIFTER.name, { chosen: { option: VIGILANCE } })
        .at('precombatMain', { active: 0 }),
    );
    g.advanceTo('declareAttackers');
    g.act(0).attack([SHAPESHIFTER.name], { player: 1 });
    g.expect.tapped(SHAPESHIFTER.name, false);
  });

  test('ruling 2024-06-07: off the battlefield it is a 0/0 with no flying, vigilance or defender (CR 208.2b)', () => {
    const g = table((b) =>
      b
        .hand(SHAPESHIFTER.name, BOLT)
        .battlefield(SHAPESHIFTER.name, { chosen: { option: FLYING } })
        .battlefield('Mountain'),
    );
    const inHand = { name: SHAPESHIFTER.name, zone: 'hand' } as const;
    const inPlay = { name: SHAPESHIFTER.name, zone: 'battlefield' } as const;
    g.expect.pt(inHand, 0, 0);
    g.expect.derived(inHand, { keywords: ['devoid'] });
    g.act(0).cast(BOLT, { targets: [inPlay], pay: true });
    g.passAll();
    const dead = { name: SHAPESHIFTER.name, zone: 'graveyard' } as const;
    g.expect.pt(dead, 0, 0);
    g.expect.derived(dead, { keywords: ['devoid'] });
  });

  test('ruling 2024-06-07: a permanent that becomes a copy of it copies the chosen values (CR 707.2)', () => {
    const g = table((b) =>
      b
        .battlefield(SHAPESHIFTER.name, { chosen: { option: DEFENDER } })
        .battlefield(BEARS, 'Island', 'Island')
        .hand(SHIFT),
    );
    g.act(0).cast(SHIFT, {
      targets: [
        { name: BEARS, seat: 0 },
        { name: SHAPESHIFTER.name, seat: 0 },
      ],
      pay: true,
    });
    g.passAll();
    g.expect.pt(`${SHAPESHIFTER.name}[1]`, 0, 12);
    g.expect.derived(`${SHAPESHIFTER.name}[1]`, { keywords: ['devoid', 'defender'] });
    g.expect.invariants();
  });

  // Ruling 2024-06-07: "if a creature entering the battlefield is copying an 0/12 Corrupted Shapeshifter with defender, you could make it a 3/3 or an 0/12, either way with flying
  // and defender" (the second form is the one with defender: the copy keeps the keywords of both, and its own choice, the later effect, decides power and toughness).
  test.each([
    [FLYING, 3, 3, ['devoid', 'defender', 'flying']],
    [DEFENDER, 0, 12, ['devoid', 'defender']],
  ] as const)(
    'ruling 2024-06-07: Clever Impersonator entering as a copy of a 0/12 defender, choosing a %s',
    (option, power, toughness, keywords) => {
      const g = table((b) =>
        b
          .battlefield(SHAPESHIFTER.name, { chosen: { option: DEFENDER } })
          .hand(IMPERSONATOR.name)
          .battlefield(...ISLANDS),
      );
      g.act(0).cast(IMPERSONATOR.name, { pay: true });
      g.passAll();
      g.act(0).choosePermanents(SHAPESHIFTER.name);
      g.expect.pending('chooseOption', 0);
      g.act(0).chooseOption(option);
      g.expect.pt(`${SHAPESHIFTER.name}[1]`, power, toughness);
      g.expect.derived(`${SHAPESHIFTER.name}[1]`, { keywords: [...keywords] });
      g.expect.pt(`${SHAPESHIFTER.name}[0]`, 0, 12);
      g.expect.invariants();
    },
  );

  test('three seats: an opponent of the active player casts it, the choice is theirs and changes only their permanent', () => {
    const g = table(
      (b) =>
        b
          .at('precombatMain', { active: 1 })
          .seat(1)
          .hand(SHAPESHIFTER.name)
          .battlefield(...ISLANDS)
          .seat(2)
          .battlefield(SHAPESHIFTER.name, { chosen: { option: VIGILANCE } }),
      3,
    );
    g.act(1).cast(SHAPESHIFTER.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 1);
    g.act(1).chooseOption(FLYING);
    g.expect.pt({ name: SHAPESHIFTER.name, seat: 1 }, 3, 3);
    g.expect.pt({ name: SHAPESHIFTER.name, seat: 2 }, 2, 5);
    g.expect.invariants();
  });
});
