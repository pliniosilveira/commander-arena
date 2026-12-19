// The foretell lines of The Foretold Soldier and Cosmos Charger, read from their real Oracle wording under SYNTHETIC names and played by the engine:
//   "Whenever this creature deals damage, exile it face down. It becomes foretold." (CR 702.143d, 406.3, 400.7)
//   "Foretelling cards from your hand costs {1} less and can be done on any player's turn." (CR 702.143a, 116.2h, 118.7a)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const SOLDIER_TEXT = [
  'This creature must be blocked if able.',
  "This creature can't be blocked by more than one creature.",
  'Whenever this creature deals damage, exile it face down. It becomes foretold.',
  'Foretell {1}{G} (During your turn, you may pay {2} and exile this card from your hand face down. Cast it on a later turn for its foretell cost.)',
].join('\n');
const CHARGER_LINE =
  "Foretelling cards from your hand costs {1} less and can be done on any player's turn.";
const CHARGER_TEXT = [
  'Flash',
  'Flying',
  CHARGER_LINE,
  'Foretell {2}{U} (During your turn, you may pay {2} and exile this card from your hand face down. Cast it on a later turn for its foretell cost.)',
].join('\n');

const SOLDIER = parsed(
  'SYNTHETIC Parsed Soldier',
  'Creature — Alien Zombie Soldier',
  SOLDIER_TEXT,
  {
    manaCost: '{2}{G}{G}',
    power: '6',
    toughness: '6',
    colors: ['G'],
  },
);
const CHARGER = parsed('SYNTHETIC Parsed Charger', 'Creature — Horse Spirit', CHARGER_TEXT, {
  manaCost: '{3}{U}',
  power: '3',
  toughness: '3',
  colors: ['U'],
});

const BOLT = 'SYNTHETIC Foretell Bolt'; // {2}{R}, foretell {R}
const GIANT = 'SYNTHETIC Foretell Giant';
const ANGEL = 'Serra Angel'; // 4/4 flying
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;
const tappedCount = (g: { state: { battlefield: readonly string[]; objects: object } }) =>
  g.state.battlefield.filter(
    (id) => (g.state.objects as Record<string, { tapped?: boolean } | undefined>)[id]?.tapped,
  ).length;

describe('the grammar reads the lines', () => {
  test.each([SOLDIER, CHARGER])('$name is valid', (card) => {
    expect(validateCard(card)).toEqual([]);
  });

  test('the Soldier trigger exiles the creature itself, which then becomes foretold with no foretell cost given', () => {
    const trigger = SOLDIER.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger).toMatchObject({
      trigger: { kind: 'dealsDamage', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'exile', objects: { kind: 'this' } },
          { kind: 'becomeForetold', objects: { kind: 'moved' } },
        ],
      },
    });
  });

  test('the Charger line is one static ability', () => {
    expect(CHARGER.faces[0]?.abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'foretellActionBoost', amount: 1, anyTurn: true },
    });
  });

  test.each([
    ['face up', 'Whenever ~ deals damage, exile it. It becomes foretold.'],
    ['a target', 'Whenever ~ deals damage, exile target creature face down. It becomes foretold.'],
    [
      'a foretell cost given',
      'Whenever ~ deals damage, exile it face down. It becomes foretold. Its foretell cost is its mana cost.',
    ],
  ])('%s is not read', (_what, text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });

  test.each([
    'Foretelling cards from your hand costs {1} less.',
    "Foretelling cards from your hand can be done on any player's turn.",
    "Foretelling cards from your hand costs {R} less and can be done on any player's turn.",
    "Foretelling cards from your hand costs {1} more and can be done on any player's turn.",
    "Foretelling cards from your graveyard costs {1} less and can be done on any player's turn.",
    "Foretelling cards costs {1} less and can be done on any player's turn.",
  ])('"%s" is not read', (text) => {
    expect(dropped(text, 'creature')).toBeDefined();
  });
});

describe('the engine plays the Soldier', () => {
  const board = (opts: { blocker?: boolean; damage?: number } = {}) => {
    const b = scenario()
      .define(SOLDIER)
      .seat(0)
      .life(20)
      .battlefield(SOLDIER.name, opts.damage === undefined ? {} : { damage: opts.damage })
      .battlefield('Forest', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER);
    return (opts.blocker === true ? b.battlefield(ANGEL) : b)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('after it deals combat damage it is exiled foretold, and its owner casts it for its foretell cost on a later turn', () => {
    const g = board();
    g.playCombat({ attack: [SOLDIER.name], until: 'combatDamage' });
    g.expect.life(1, 14);
    g.pass();
    g.pass();
    const [card] = g.find({ name: SOLDIER.name, zone: 'exile' });
    expect(card?.foretoldTurn).toBe(3);
    // CR 702.143d: no foretell cost is given; the card's own foretell cost is the one it is cast for.
    expect(card?.foretellGrant).toBeUndefined();
    // Not by the special action (CR 702.143c).
    expect(g.state.turnLog.foretold).toBeUndefined();
    // CR 702.143d: only after the turn it became foretold has ended.
    g.advanceTo('postcombatMain');
    g.expect.illegal(0, { cast: SOLDIER.name, alternative: 'foretell' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.legal(0, { cast: SOLDIER.name, alternative: 'foretell' });
    g.act(0).cast(SOLDIER.name, { alternative: 'foretell', pay: true });
    g.pass();
    g.pass();
    g.expect.zone(SOLDIER.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a Soldier that died in the same damage is a new object in the graveyard and stays there (CR 400.7)', () => {
    const g = board({ blocker: true, damage: 2 });
    g.playCombat({
      attack: [SOLDIER.name],
      block: [{ blocker: ANGEL, attacker: SOLDIER.name }],
      until: 'combatDamage',
    });
    g.pass();
    g.pass();
    g.expect.zone(SOLDIER.name, 'graveyard', { seat: 0 });
    expect(g.find({ name: SOLDIER.name, zone: 'exile' })).toEqual([]);
    g.expect.invariants();
  });
});

describe('the engine plays the Charger', () => {
  const board = (opts: { chargers?: number; chargerSeat?: 0 | 1; active?: 0 | 1 } = {}) => {
    let b = scenario()
      .define(CHARGER)
      .seat(0)
      .life(20)
      .hand(BOLT, GIANT, CHARGER.name)
      .battlefield('Mountain', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER);
    const count = opts.chargers ?? 1;
    if (count > 0) b = b.seat(opts.chargerSeat ?? 0).battlefield(CHARGER.name, { count });
    return b.at('precombatMain', { active: opts.active ?? 0, turn: 3 }).build();
  };

  test("its controller foretells on an opponent's turn, for {1}", () => {
    const g = board({ active: 1 });
    // Seat 1 is active and passes; seat 0 gets priority on seat 1's turn.
    g.act(1).pass();
    g.expect.legal(0, { foretell: BOLT });
    g.act(0).foretell(BOLT, { pay: true });
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    expect(tappedCount(g)).toBe(1);
    g.expect.invariants();
  });

  test('on its controller turn too the action costs {1}; two Chargers make it {0}', () => {
    const one = board();
    one.act(0).foretell(BOLT, { pay: true });
    expect(tappedCount(one)).toBe(1);
    const two = board({ chargers: 2 });
    two.act(0).foretell(BOLT);
    expect(tappedCount(two)).toBe(0);
  });

  test("without a Charger, or with an opponent's, a player cannot foretell on another player's turn and pays {2}", () => {
    const none = board({ chargers: 0, active: 1 });
    none.act(1).pass();
    none.expect.illegal(0, { foretell: BOLT });
    const theirs = board({ chargerSeat: 1, active: 1 });
    theirs.act(1).pass();
    theirs.expect.illegal(0, { foretell: BOLT });
    const own = board({ chargerSeat: 1 });
    own.act(0).foretell(BOLT, { pay: true });
    expect(tappedCount(own)).toBe(2);
  });

  test('a Charger in the hand changes nothing: foretelling it costs {2}', () => {
    const g = board({ chargers: 0 });
    g.act(0).foretell(CHARGER.name, { pay: true });
    expect(tappedCount(g)).toBe(2);
  });
});
