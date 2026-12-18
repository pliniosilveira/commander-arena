// Ninjutsu given to the cards of a hand and the trigger on activating a ninjutsu ability (Satoru Umezawa, the Yuriko deck, issue 1120): `grantKeywordToHandCards` with a `ninjutsu`
// keyword, and `activatesAbility` with `ninjutsu`. Pins: CR 702.49a (Ninjutsu), CR 702.49d (Commander ninjutsu), CR 613.1f (ability-adding effects), CR 602.2 and 603.2 (the trigger on
// activating an ability), CR 603.2h ("triggers only once each turn"). The rulings of Satoru Umezawa (2022-02-18): the trigger resolves before the ninjutsu ability, and the ninjutsu
// ability still resolves when Satoru has left. The cards are SYNTHETIC; the others are real fixtures.
import { describe, expect, test } from 'vitest';
import type { CardDefinition } from '../src/cards/definition';
import { singleFace } from '../src/cards/fixtures/helpers';
import { getLegalActions, validateCard } from '../src/index';
import { scenario } from '../src/testing/index';

const MASTER = 'SYNTHETIC Ninja Master';
const NINJA = 'SYNTHETIC Test Ninja';
const COMMANDER = 'SYNTHETIC Commander Ninja';
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const SPIDER = 'Giant Spider';

const MASTER_CARD = singleFace({
  name: MASTER,
  manaCost: ['1', 'U', 'B'],
  types: ['creature'],
  subtypes: ['Human', 'Ninja'],
  colors: ['U', 'B'],
  colorIdentity: ['U', 'B'],
  power: 2,
  toughness: 4,
  oracleText:
    'Whenever you activate a ninjutsu ability, draw a card. This ability triggers only once each turn. Each creature card in your hand has ninjutsu {2}{U}{B}.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'activatesAbility', who: 'you', ninjutsu: true },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
      oncePerTurn: true,
    },
    {
      kind: 'static',
      static: {
        kind: 'grantKeywordToHandCards',
        what: { types: ['creature'] },
        keyword: { kind: 'ninjutsu', cost: [{ kind: 'mana', symbols: ['2', 'U', 'B'] }] },
      },
    },
  ],
});

function ninja(name: string, commander: boolean): CardDefinition {
  return singleFace({
    name,
    manaCost: ['U'],
    supertypes: commander ? ['legendary'] : [],
    types: ['creature'],
    subtypes: ['Ninja'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 1,
    toughness: 1,
    oracleText: commander ? 'Commander ninjutsu {U}' : 'Ninjutsu {U}',
    abilities: [
      {
        kind: 'keyword',
        keyword: {
          kind: 'ninjutsu',
          cost: [{ kind: 'mana', symbols: ['U'] }],
          ...(commander ? { commander: true as const } : {}),
        },
      },
    ],
  });
}

/** Seat 0 active with the Master (or not), two attackers, `hand` and enough lands; three seats. */
function game(options: { master?: boolean; hand?: readonly string[]; commander?: boolean } = {}) {
  const b = scenario({ seats: 3 })
    .define(MASTER_CARD)
    .define(ninja(NINJA, false))
    .define(ninja(COMMANDER, true))
    .seat(0);
  if (options.commander === true) b.commander(COMMANDER);
  if (options.master !== false) b.battlefield(MASTER);
  b.battlefield(BEARS, GOBLIN, 'Island', 'Island', 'Island', 'Swamp', 'Swamp');
  if (options.hand !== undefined && options.hand.length > 0) b.hand(...options.hand);
  return b
    .library('Island', { count: 10 })
    .seat(1)
    .library('Island', { count: 10 })
    .seat(2)
    .library('Island', { count: 10 })
    .at('precombatMain', { active: 0 })
    .build();
}

function attackWithBoth(g: ReturnType<typeof game>) {
  g.advanceTo('declareAttackers');
  g.act(0).declareAttackers([
    { attacker: BEARS, target: { player: 1 } },
    { attacker: GOBLIN, target: { player: 2 } },
  ]);
  g.advanceTo('declareBlockers');
}

const topSource = (g: ReturnType<typeof game>) => {
  const top = g.state.stack[g.state.stack.length - 1];
  return top === undefined ? undefined : g.state.objects[top]?.stack?.source;
};

const activatable = (g: ReturnType<typeof game>, name: string) =>
  getLegalActions(g.state, 0).filter((a) => a.kind === 'activate' && a.object === g.id(name));

describe('the card', () => {
  test('is valid', () => {
    expect(validateCard(MASTER_CARD)).toEqual([]);
  });

  test('the commander variant cannot be given to the cards of a hand', () => {
    const card = singleFace({
      ...{ name: 'SYNTHETIC Odd Master', manaCost: ['U'], types: ['creature'] },
      colors: ['U'],
      colorIdentity: ['U'],
      power: 1,
      toughness: 1,
      oracleText: 'test',
      abilities: [
        {
          kind: 'static',
          static: {
            kind: 'grantKeywordToHandCards',
            what: { types: ['creature'] },
            keyword: {
              kind: 'ninjutsu',
              cost: [{ kind: 'mana', symbols: ['U'] }],
              commander: true,
            },
          },
        },
      ],
    });
    expect(validateCard(card).map((i) => i.message)).toContain(
      'only cycling or ninjutsu can be given to the cards in a hand',
    );
  });
});

describe('ninjutsu given to the creature cards of the hand (CR 702.49a, 613.1f)', () => {
  test('a creature card in hand can be put onto the battlefield with the granted ninjutsu', () => {
    const g = game({ hand: [SPIDER] });
    attackWithBoth(g);
    expect(activatable(g, SPIDER)).toHaveLength(1);
    g.act(0).activate(SPIDER, { pay: true });
    g.act(0).choosePermanents(GOBLIN);
    // The trigger is on top of the ninjutsu ability, so it resolves first (Satoru Umezawa's ruling).
    expect(g.state.stack).toHaveLength(2);
    expect(topSource(g)).toBe(g.id(MASTER));
    g.passAll();
    // The card drawn and the returned Goblin.
    g.expect.handSize(0, 2);
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    g.expect.combat({
      targets: [
        { attacker: BEARS, target: { player: 1 } },
        { attacker: SPIDER, target: { player: 2 } },
      ],
    });
    g.expect.invariants();
  });

  test('without the permanent the card in hand has no ninjutsu', () => {
    const g = game({ master: false, hand: [SPIDER] });
    attackWithBoth(g);
    expect(activatable(g, SPIDER)).toHaveLength(0);
  });
});

describe('the trigger on activating a ninjutsu ability (CR 602.2, 603.2h)', () => {
  test('a printed ninjutsu triggers it, and only once each turn', () => {
    const g = game({ hand: [NINJA, NINJA] });
    attackWithBoth(g);
    g.act(0).activate({ name: NINJA, zone: 'hand', nth: 0 }, { pay: true });
    g.act(0).choosePermanents(GOBLIN);
    expect(g.state.stack).toHaveLength(2);
    g.passAll();
    // Hand: the other Ninja, the Goblin and the card drawn.
    g.expect.handSize(0, 3);
    g.act(0).activate({ name: NINJA, zone: 'hand' }, { pay: true });
    g.act(0).choosePermanents(BEARS);
    // No trigger: the ninjutsu ability alone is on the stack.
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    // No second trigger: the hand holds the Goblin, the card drawn and the Bears.
    g.expect.handSize(0, 3);
    expect(g.state.stack).toEqual([]);
  });

  test('commander ninjutsu from the command zone is a ninjutsu ability too', () => {
    const g = game({ commander: true });
    attackWithBoth(g);
    g.act(0).activate({ name: COMMANDER, zone: 'command' }, { pay: true });
    g.act(0).choosePermanents(BEARS);
    expect(topSource(g)).toBe(g.id(MASTER));
    g.passAll();
    // The returned Bears and the card drawn.
    g.expect.handSize(0, 2);
    g.expect.zone(COMMANDER, 'battlefield', { seat: 0 });
  });
});

describe('"Ninjutsu abilities you activate cost {1} less to activate" (CR 702.49a, 601.2f, 118.7)', () => {
  const FUR = 'SYNTHETIC Fur Master';
  const PRICEY = 'SYNTHETIC Pricey Ninja';
  const FUR_CARD = singleFace({
    name: FUR,
    manaCost: ['U', 'B'],
    types: ['creature'],
    subtypes: ['Rat', 'Ninja'],
    colors: ['U', 'B'],
    colorIdentity: ['U', 'B'],
    power: 2,
    toughness: 2,
    oracleText: 'Ninjutsu abilities you activate cost {1} less to activate.',
    abilities: [
      {
        kind: 'static',
        static: { kind: 'abilityCostReduction', abilities: 'ninjutsu', amount: 1 },
      },
    ],
  });
  const PRICEY_CARD = singleFace({
    name: PRICEY,
    manaCost: ['1', 'U'],
    types: ['creature'],
    subtypes: ['Ninja'],
    colors: ['U'],
    colorIdentity: ['U'],
    power: 2,
    toughness: 2,
    oracleText: 'Ninjutsu {1}{U}',
    abilities: [
      {
        kind: 'keyword',
        keyword: { kind: 'ninjutsu', cost: [{ kind: 'mana', symbols: ['1', 'U'] }] },
      },
    ],
  });

  /** Seat 0 with the reduction (or not), two attackers, the Ninjas in hand and `lands`. */
  const board = (fur: boolean, lands: readonly string[]) => {
    const b = scenario({ seats: 3 })
      .define(FUR_CARD)
      .define(PRICEY_CARD)
      .define(ninja(NINJA, false))
      .seat(0);
    if (fur) b.battlefield(FUR);
    return b
      .battlefield(BEARS, GOBLIN, ...lands)
      .hand(PRICEY, NINJA)
      .library('Island', { count: 5 })
      .seat(1)
      .library('Island', { count: 5 })
      .seat(2)
      .library('Island', { count: 5 })
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('the card is valid', () => {
    expect(validateCard(FUR_CARD)).toEqual([]);
  });

  test('with one Island, Ninjutsu {1}{U} is affordable only with the reduction', () => {
    const without = board(false, ['Island']);
    attackWithBoth(without);
    expect(activatable(without, PRICEY)).toHaveLength(0);
    const g = board(true, ['Island']);
    attackWithBoth(g);
    expect(activatable(g, PRICEY)).toHaveLength(1);
    g.act(0).activate(PRICEY, { pay: true });
    g.act(0).choosePermanents(GOBLIN);
    g.passAll();
    g.expect.zone(PRICEY, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a cost with no generic mana is not reduced: Ninjutsu {U} still needs its {U}', () => {
    const g = board(true, ['Swamp']);
    attackWithBoth(g);
    expect(activatable(g, NINJA)).toHaveLength(0);
  });
});
