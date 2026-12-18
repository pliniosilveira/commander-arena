// "Until end of combat" control (CR 500.5a, 611.2a) and a permanent that starts attacking a player or planeswalker the attacking player attacks (`enterAttacking.amongAttacked`, CR 508.4, 506.4),
// the engine half of Tahngarth, First Mate: the permanent with the ability is given to the attacking opponent, who attacks with it. The card is SYNTHETIC, defined here with the
// abilities the real card lowers to. Pins: CR 500.5a (the effect expires at the end of the combat phase, not as the end of combat step begins), 506.4 (a creature whose controller changes
// leaves combat; one whose planeswalker or attackers left names nothing), 508.4 (the controller of the effect chooses what it attacks; it was never declared as an attacker, so no attack
// trigger sees it), 302.6 (it is tapped and stays so), 506.3 (a player, a planeswalker; never a battle), 903.10a (commander damage is the commander's, whoever controls it).
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { type Ability, type CardDefinition, validateCard } from '../src/index';
import { controllerOf } from '../src/rules/control';
import { type ScenarioGame, scenario } from '../src/testing/index';

const LENT = 'SYNTHETIC Lent Minotaur';
const BEARS = 'Grizzly Bears';
const WALKER = 'SYNTHETIC Vanilla Planeswalker'; // loyalty 4
const BATTLE = 'SYNTHETIC Vanilla Battle';
const WATCHER = 'SYNTHETIC Attack Watcher';
const BOLT = 'Lightning Bolt';
const MENACING = 'SYNTHETIC Menacing Minotaur';
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const handOver = (extra: Partial<Ability> = {}): Ability =>
  ({
    kind: 'triggered',
    trigger: { kind: 'attackBatch', who: 'opponent', atLeast: 1 },
    effect: {
      kind: 'sequence',
      effects: [
        {
          kind: 'may',
          effect: {
            kind: 'gainControl',
            objects: { kind: 'this' },
            player: { kind: 'triggerPlayer' },
            duration: 'untilEndOfCombat',
          },
        },
        {
          kind: 'conditional',
          condition: { kind: 'didPrevious' },
          effect: { kind: 'enterAttacking', objects: { kind: 'this' }, amongAttacked: true },
        },
      ],
    },
    interveningIf: { kind: 'thisMatches', filter: { tapped: true } },
    ...extra,
  }) as Ability;

const minotaur = (name = LENT, abilities: readonly Ability[] = [handOver()]): CardDefinition =>
  singleFace({
    name,
    manaCost: ['2', 'R', 'G'],
    types: ['creature'],
    supertypes: ['legendary'],
    subtypes: ['Minotaur'],
    colors: ['R', 'G'],
    colorIdentity: ['R', 'G'],
    power: 3,
    toughness: 4,
    oracleText: 'SYNTHETIC. Test only.',
    abilities,
  });

// A creature whose "whenever a creature attacks" ability would show if the permanent were declared (CR 508.4).
const watcher = (): CardDefinition =>
  singleFace({
    name: WATCHER,
    manaCost: ['1'],
    types: ['artifact'],
    colors: [],
    colorIdentity: [],
    oracleText: 'SYNTHETIC. Whenever a creature attacks, you gain 1 life.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { types: ['creature'] } },
        effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 },
      } as Ability,
    ],
  });

/**
 * Four seats. Seat 0 owns the tapped Minotaur. Seat 1 is the active player and attacks with `attacks`; seats 2 and 3 hold a planeswalker each. The Minotaur is seat 0's.
 */
function board(
  options: {
    readonly tapped?: boolean;
    readonly seats?: 3 | 4;
    readonly define?: CardDefinition;
    readonly withBolt?: boolean;
  } = {},
): ScenarioGame {
  const seats = options.seats ?? 4;
  const b = scenario({ seats }).define(options.define ?? minotaur());
  b.define(watcher());
  for (let s = 0; s < seats; s += 1) b.seat(s).library(...FILLER);
  b.seat(0).battlefield(LENT, { label: 'lent', tapped: options.tapped ?? true });
  b.seat(1).battlefield(WATCHER);
  b.seat(1).battlefield(BEARS, { label: 'b1' }).battlefield(BEARS, { label: 'b2' });
  if (options.withBolt === true) b.seat(1).hand(BOLT).battlefield('Mountain');
  b.seat(2).battlefield(WALKER, { label: 'w2' }).battlefield(BATTLE, { label: 'battle' });
  b.seat(2).battlefield(BEARS, { label: 'b3' });
  if (seats === 4) b.seat(3).battlefield(WALKER, { label: 'w3' });
  return b.at('precombatMain', { active: 1, turn: 3 }).build();
}

const declare = (g: ScenarioGame, attacks: readonly { attacker: string; target: unknown }[]) => {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(1).declareAttackers(attacks as never);
};

const controller = (g: ScenarioGame, label: string): number =>
  controllerOf(g.state, g.object(label));

/** The attack options a `chooseOption` decision of purpose 'attackTarget' lists. */
const options = (g: ScenarioGame): readonly string[] => {
  const d = g.state.pending;
  if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
    throw new Error(`expected the choice of what to attack, got ${d?.kind}`);
  }
  return d.options;
};

describe('the card is valid and its features are supported', () => {
  test('validateCard finds nothing', () => {
    expect(validateCard(minotaur())).toEqual([]);
  });

  test('"until end of combat" is only the duration of an ability of an attack (CR 500.5a)', () => {
    const elsewhere = minotaur('SYNTHETIC Lent Anywhere', [
      {
        kind: 'triggered',
        trigger: { kind: 'step', step: 'upkeep', whose: 'you' },
        effect: {
          kind: 'gainControl',
          objects: { kind: 'this' },
          duration: 'untilEndOfCombat',
        },
      } as Ability,
    ]);
    expect(validateCard(elsewhere).map((i) => i.message)).toContain(
      '"until end of combat" is the effect of a triggered ability of an attack',
    );
  });

  test('amongAttacked needs the permanent with the ability', () => {
    const wrong = minotaur('SYNTHETIC Lent Moved', [
      {
        kind: 'triggered',
        trigger: { kind: 'attackBatch', who: 'opponent', atLeast: 1 },
        effect: { kind: 'enterAttacking', objects: { kind: 'moved' }, amongAttacked: true },
      } as Ability,
    ]);
    expect(
      validateCard(wrong)
        .map((i) => i.message)
        .join('\n'),
    ).toContain("'this'");
  });
});

describe('the permanent goes to the attacking player and attacks what that player attacks (CR 508.4)', () => {
  test('one candidate: it attacks that player and nothing is asked', () => {
    const g = board();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll(); // the trigger resolves; seat 0 answers the "may"
    g.act(0).accept();
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    expect(controller(g, 'lent')).toBe(1);
    g.expect.combat({
      attackers: ['b1', 'lent'],
      targets: [
        { attacker: 'b1', target: { player: 2 } },
        { attacker: 'lent', target: { player: 2 } },
      ],
    });
    g.expect.tapped('lent', true);
    g.expect.invariants();
  });

  test('several candidates: the controller of the ability chooses, among players and planeswalkers (never a battle)', () => {
    const g = board();
    declare(g, [
      { attacker: 'b1', target: { player: 2 } },
      { attacker: 'b2', target: { player: 3 } },
    ]);
    g.passAll();
    g.act(0).accept();
    const offered = options(g);
    expect(offered.slice().sort()).toEqual(['player:2', 'player:3']);
    expect(g.state.pending).toMatchObject({ seat: 0 });
    g.act(0).chooseOption('player:3');
    g.expect.combat({
      targets: [
        { attacker: 'b1', target: { player: 2 } },
        { attacker: 'b2', target: { player: 3 } },
        { attacker: 'lent', target: { player: 3 } },
      ],
    });
    g.expect.invariants();
  });

  test('a planeswalker that is attacked is a candidate, and a player whose planeswalker alone is attacked is not (ruling)', () => {
    const g = board();
    declare(g, [
      { attacker: 'b1', target: 'w2' },
      { attacker: 'b2', target: { player: 3 } },
    ]);
    g.passAll();
    g.act(0).accept();
    const offered = options(g);
    expect(offered).toHaveLength(2);
    expect(offered).toContain('player:3');
    expect(offered).toContain(`permanent:${g.object('w2').id}`);
    expect(offered).not.toContain('player:2');
    g.act(0).chooseOption(`permanent:${g.object('w2').id}`);
    g.expect.combat({
      targets: [
        { attacker: 'b1', target: 'w2' },
        { attacker: 'lent', target: 'w2' },
      ],
    });
    g.expect.invariants();
  });

  test('only the planeswalker attacked: that one candidate, nothing is asked', () => {
    const g = board();
    declare(g, [{ attacker: 'b1', target: 'w3' }]);
    g.passAll();
    g.act(0).accept();
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    g.expect.combat({ targets: [{ attacker: 'lent', target: 'w3' }] });
  });

  test('a battle that is attacked is not a candidate', () => {
    const g = board();
    declare(g, [
      { attacker: 'b1', target: 'battle' },
      { attacker: 'b2', target: { player: 3 } },
    ]);
    g.passAll();
    g.act(0).accept();
    // Only seat 3 is attacked as a player or a planeswalker: no choice to make.
    g.expect.combat({ targets: [{ attacker: 'lent', target: { player: 3 } }] });
  });

  test('declining leaves the permanent where it was', () => {
    const g = board();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).decline();
    expect(controller(g, 'lent')).toBe(0);
    g.expect.combat({ attackers: ['b1'] });
  });

  test('untapped, the intervening if fails and nothing triggers', () => {
    const g = board({ tapped: false });
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.expect.stack([`${WATCHER} (ability)`]); // only the Watcher's trigger: the Minotaur's has no intervening if to meet
    expect(controller(g, 'lent')).toBe(0);
  });

  test('every creature that attacked a player has left combat as the ability resolves: that player is not offered (ruling)', () => {
    const g = board({ withBolt: true });
    declare(g, [
      { attacker: 'b1', target: { player: 2 } },
      { attacker: 'b2', target: { player: 3 } },
    ]);
    // The Bears that attack seat 2 die before the trigger resolves.
    g.act(1).cast(BOLT, { targets: ['b1'], pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'graveyard', { seat: 1, count: 1 });
    g.act(0).accept();
    g.expect.combat({ targets: [{ attacker: 'lent', target: { player: 3 } }] });
  });

  test('with nobody attacked it changes hands and does not attack (ruling)', () => {
    const g = board({ withBolt: true });
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.act(1).cast(BOLT, { targets: ['b1'], pay: true });
    g.passAll();
    g.act(0).accept();
    expect(controller(g, 'lent')).toBe(1);
    expect(g.state.combat?.attackers.some((a) => a.object === g.object('lent').id)).toBe(false);
  });

  test('it was never declared as an attacker: "whenever a creature attacks" does not see it (CR 508.4)', () => {
    const g = board();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    // The Watcher of seat 1 saw the one declared attacker (+1 life), not the permanent that started attacking afterwards.
    g.expect.life(1, 41);
  });

  test('at three seats the owner can be attacked', () => {
    const g = board({ seats: 3 });
    declare(g, [{ attacker: 'b1', target: { player: 0 } }]);
    g.passAll();
    g.act(0).accept();
    g.expect.combat({ targets: [{ attacker: 'lent', target: { player: 0 } }] });
    g.expect.invariants();
  });
});

describe('it goes back as the combat phase ends, still tapped (CR 500.5a, 611.2a)', () => {
  test('control returns after combat damage and the end of combat step, and it stays tapped', () => {
    const g = board();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).accept();
    g.advanceTo('combatDamage');
    expect(controller(g, 'lent')).toBe(1);
    g.advanceTo('endOfCombat');
    // The end of combat step has begun, the combat phase has not ended: still seat 1's (CR 500.5a).
    expect(controller(g, 'lent')).toBe(1);
    g.advanceTo('postcombatMain');
    expect(controller(g, 'lent')).toBe(0);
    g.expect.tapped('lent', true);
    g.expect.combat(null);
    g.expect.invariants();
  });

  test('its damage is dealt (3 to the player attacked)', () => {
    const g = board();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).accept();
    g.advanceTo('combatDamage');
    g.expect.life(2, 40 - 2 - 3);
  });

  test("it is still tapped on the next opponent's turn and goes to that player too (ruling)", () => {
    const g = board();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).accept();
    g.advanceTo('postcombatMain');
    g.expect.tapped('lent', true);
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    g.act(2).declareAttackers([{ attacker: 'b3', target: { player: 3 } }]);
    g.passAll();
    g.act(0).accept();
    expect(controller(g, 'lent')).toBe(2);
    g.expect.combat({ targets: [{ attacker: 'lent', target: { player: 3 } }] });
    g.expect.invariants();
  });
});

describe('with menace it can not be blocked at all (CR 702.110, 509.1b)', () => {
  const menacing = minotaur(MENACING, [
    handOver(),
    { kind: 'keyword', keyword: { kind: 'menace' } } as Ability,
    {
      kind: 'static',
      static: {
        kind: 'restriction',
        subject: { kind: 'this' },
        restriction: 'cantBeBlockedByMoreThanOne',
      },
    } as Ability,
  ]);

  test('neither one creature (menace) nor two (its own restriction) may block it', () => {
    const b = scenario({ seats: 3 }).define(menacing);
    for (let s = 0; s < 3; s += 1) b.seat(s).library(...FILLER);
    b.seat(0).battlefield(MENACING, { label: 'lent', tapped: true });
    b.seat(1).battlefield(BEARS, { label: 'b1' });
    b.seat(2).battlefield(BEARS, { label: 'c1' }).battlefield(BEARS, { label: 'c2' });
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).accept();
    g.passAll(); // to the declare blockers decision of seat 2
    g.expect.legal(2, { declareBlockers: [{ blocker: 'c1', attacker: 'b1' }] });
    g.expect.illegal(2, { declareBlockers: [{ blocker: 'c1', attacker: 'lent' }] });
    g.expect.illegal(2, {
      declareBlockers: [
        { blocker: 'c1', attacker: 'lent' },
        { blocker: 'c2', attacker: 'lent' },
      ],
    });
  });
});

describe("commander damage is the commander's, whoever controls it (CR 903.10a)", () => {
  test('damage dealt while seat 1 controls it is dealt by the commander of seat 0', () => {
    const b = scenario({ seats: 3 }).define(minotaur());
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(LENT, { label: 'lent', tapped: true, commander: true });
    b.seat(1).battlefield(BEARS, { label: 'b1' });
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    declare(g, [{ attacker: 'b1', target: { player: 2 } }]);
    g.passAll();
    g.act(0).accept();
    g.advanceTo('combatDamage');
    g.expect.commanderDamage(2, LENT, 3);
    g.expect.commanderDamage(1, LENT, 0);
  });
});
