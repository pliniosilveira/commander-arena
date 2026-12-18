// "When this creature enters from your hand, if it's attacking, create a token that's a copy of another target attacking creature. The token enters tapped and attacking."
// (Thousand-Faced Shadow, the Yuriko deck, issue 1120): `entersBattlefield` with `fromYourHand`, the intervening `thisMatches` attacking, a copy token made tapped and `enterAttacking`.
// Pins: CR 603.6a and 400.7 (an enters trigger that names the zone the permanent came from), CR 603.4 (intervening "if"), CR 707.2 (copiable values), CR 508.4 (a creature put onto the
// battlefield attacking was never declared as an attacker; its controller chooses what it attacks, as the card's ruling of 2022-02-18 says), CR 702.49a and 702.49d (Ninjutsu).
// The cards are SYNTHETIC; the others are real fixtures.
import { describe, expect, test } from 'vitest';
import type { Ability } from '../src/ast/types';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const SHADOW = 'SYNTHETIC Copy Shadow';
const COMMANDER = 'SYNTHETIC Commander Shadow';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const SPIDER = 'Giant Spider';

const COPY_TRIGGER: Ability = {
  kind: 'triggered',
  trigger: { kind: 'entersBattlefield', what: { kind: 'this' }, fromYourHand: true },
  interveningIf: { kind: 'thisMatches', filter: { attacking: true } },
  targets: [
    {
      id: 't1',
      what: {
        kind: 'object',
        filter: { zone: 'battlefield', types: ['creature'], attacking: true, other: true },
      },
    },
  ],
  effect: {
    kind: 'sequence',
    effects: [
      {
        kind: 'createToken',
        token: { kind: 'copyOf', object: { kind: 'target', id: 't1' } },
        count: 1,
        tapped: true,
      },
      { kind: 'enterAttacking', objects: { kind: 'moved' } },
    ],
  },
};

function shadow(name: string, commander: boolean): CardDefinition {
  return singleFace({
    name,
    manaCost: ['U'],
    supertypes: commander ? ['legendary'] : [],
    types: ['creature'],
    subtypes: ['Human', 'Ninja'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: 'test',
    abilities: [
      {
        kind: 'keyword',
        keyword: {
          kind: 'ninjutsu',
          cost: [{ kind: 'mana', symbols: ['U'] }],
          ...(commander ? { commander: true as const } : {}),
        },
      },
      COPY_TRIGGER,
    ],
  });
}

function game(options: { commander?: boolean } = {}) {
  const b = scenario({ seats: 3 })
    .define(shadow(SHADOW, false))
    .define(shadow(COMMANDER, true))
    .seat(0);
  if (options.commander === true) b.commander(COMMANDER);
  return b
    .battlefield(BEARS, GOBLIN, SPIDER, 'Island', 'Island')
    .hand(SHADOW)
    .library('Island', { count: 5 })
    .seat(1)
    .library('Island', { count: 5 })
    .seat(2)
    .library('Island', { count: 5 })
    .at('precombatMain', { active: 0 })
    .build();
}

function attack(g: ReturnType<typeof game>) {
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([
    { attacker: BEARS, target: { player: 1 } },
    { attacker: GOBLIN, target: { player: 1 } },
    { attacker: SPIDER, target: { player: 2 } },
  ]);
  g.advanceTo('declareBlockers');
}

const tokens = (g: ReturnType<typeof game>) =>
  Object.values(g.state.objects).filter((o) => o.zone === 'battlefield' && o.card === null);

describe('the card', () => {
  test('is valid', () => {
    expect(validateCard(shadow(SHADOW, false))).toEqual([]);
  });

  test('a creature entering attacking is refused in an enters trigger without the intervening "if it’s attacking"', () => {
    const { interveningIf: _if, ...plain } = COPY_TRIGGER as Extract<
      Ability,
      { kind: 'triggered' }
    >;
    const card = singleFace({
      ...{ name: 'SYNTHETIC Odd Shadow', manaCost: ['U'], types: ['creature'] },
      colors: ['U'],
      colorIdentity: ['U'],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [plain],
    });
    expect(validateCard(card).map((i) => i.message)).toContain(
      'a creature enters attacking in a triggered ability of an attack',
    );
  });
});

describe('entering from the hand by ninjutsu (CR 603.6a, 603.4, 508.4)', () => {
  test('the copy enters tapped and attacking what its controller chooses', () => {
    const g = game();
    attack(g);
    g.act(0).activate(SHADOW, { pay: true });
    g.act(0).choosePermanents(GOBLIN);
    g.passAll();
    // The Shadow entered attacking player 1; its trigger targets another attacking creature.
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets(SPIDER);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
      throw new Error(`expected the choice of what to attack, got ${d?.kind}`);
    }
    expect([...d.options].sort()).toEqual(['player:1', 'player:2']);
    g.act(0).chooseOption('player:2');
    const [token] = tokens(g);
    expect(token?.tapped).toBe(true);
    expect(g.state.combat?.attackers.find((a) => a.object === token?.id)?.target).toEqual({
      kind: 'player',
      seat: 2,
    });
    g.advanceTo('endOfCombat');
    // Seat 1: the Bears and the Shadow; seat 2: the Spider and its copy.
    g.expect.life(1, 37);
    g.expect.life(2, 36);
    g.expect.invariants();
  });

  test('the Shadow itself is not "another" attacking creature', () => {
    const g = game();
    attack(g);
    g.act(0).activate(SHADOW, { pay: true });
    g.act(0).choosePermanents(GOBLIN);
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error(`expected targets, got ${d?.kind}`);
    expect(JSON.stringify(d)).not.toContain(g.id(SHADOW));
  });
});

describe('when it does not trigger', () => {
  test('cast from the hand in a main phase it is not attacking: no trigger', () => {
    const g = game();
    g.act(0).cast(SHADOW, { pay: true });
    g.passAll();
    g.expect.zone(SHADOW, 'battlefield', { seat: 0 });
    expect(g.state.stack).toEqual([]);
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(tokens(g)).toEqual([]);
  });

  test('from the command zone (commander ninjutsu) it did not enter from the hand: no trigger', () => {
    const g = game({ commander: true });
    attack(g);
    g.act(0).activate({ name: COMMANDER, zone: 'command' }, { pay: true });
    g.act(0).choosePermanents(GOBLIN);
    g.passAll();
    g.expect.zone(COMMANDER, 'battlefield', { seat: 0 });
    expect(g.state.pending?.kind).not.toBe('targets');
    expect(tokens(g)).toEqual([]);
  });
});
