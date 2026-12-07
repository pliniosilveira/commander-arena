// "Whenever a nontoken creature you control enters, if it doesn't have the same name as another creature you control or a creature card in your graveyard, draw a card"
// (Guardian Project): the condition `subjectSharesNameWith`, the intervening "if" of an enters trigger.
// Pins: CR 201.2 (names), CR 603.4 (intervening "if": checked as the ability triggers and again as it resolves), CR 603.10a, CR 400.7 (a card that
// moved is a new object: the creature that entered is not the card of the graveyard it came from). The card is SYNTHETIC.
import { describe, expect, test } from 'vitest';
import { singleFace } from '../src/cards/fixtures/helpers';
import { scenario } from '../src/testing/index';

const GUARDIAN = singleFace({
  name: 'SYNTHETIC Name Guardian',
  manaCost: ['3', 'G'],
  types: ['enchantment'],
  colors: [],
  colorIdentity: [],
  oracleText:
    "Whenever a nontoken creature you control enters, if it doesn't have the same name as another creature you control or a creature card in your graveyard, draw a card.",
  abilities: [
    {
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { types: ['creature'], token: false, controller: 'you' },
      },
      interveningIf: {
        kind: 'not',
        term: {
          kind: 'subjectSharesNameWith',
          among: [
            { zone: 'battlefield', types: ['creature'], controller: 'you' },
            { zone: 'graveyard', types: ['creature'], controller: 'you' },
          ],
        },
      },
      effect: { kind: 'draw', player: { kind: 'you' }, count: 1 },
    },
  ],
});

const FILLER = ['Forest', 'Forest', 'Forest', 'Forest'];
const BEARS = 'Grizzly Bears'; // {1}{G}

/** Seat 0 casts Grizzly Bears with the guardian out and `setup` already in place; the hand it ends with. */
function castBears(setup: (b: ReturnType<typeof base>) => unknown, seats = 2) {
  const b = base(seats);
  setup(b);
  const g = b.build();
  g.act(0).cast(BEARS, { pay: true });
  g.passAll();
  return g;
}

function base(seats = 2) {
  return scenario({ seats })
    .define(GUARDIAN)
    .seat(0)
    .battlefield(GUARDIAN.name)
    .battlefield('Forest', { count: 2 })
    .hand(BEARS)
    .library(...FILLER);
}

describe('the creature that entered has a name no other creature of yours has', () => {
  test('alone: a card is drawn', () => {
    const g = base().seat(1).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.librarySize(0, FILLER.length - 1);
  });

  test('another creature you control with another name does not stop it', () => {
    const g = base().battlefield('Giant Spider').seat(1).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test("a creature with the same name under an opponent's control does not stop it", () => {
    const g = base().seat(1).battlefield(BEARS).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });

  test("a creature card with the same name in an opponent's graveyard does not stop it", () => {
    const g = base().seat(1).graveyard(BEARS).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });
});

describe('the creature that entered has the name of another creature of yours', () => {
  test('on the battlefield under your control: no card', () => {
    const g = base().battlefield(BEARS).seat(1).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
    expect(g.find({ name: BEARS, zone: 'battlefield' })).toHaveLength(2);
  });

  test('as a creature card in your graveyard: no card', () => {
    const g = base().graveyard(BEARS).seat(1).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.handSize(0, 0);
  });

  test('a noncreature card with that name in the graveyard is not a creature card: the filter is the graveyard of creature cards', () => {
    const g = base().graveyard('Giant Spider').seat(1).build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.handSize(0, 1);
  });
});

describe('three seats', () => {
  test('the graveyard of another player, not of an opponent seat 2 either, is not yours', () => {
    const g = castBears((b) => b.seat(1).seat(2).graveyard(BEARS), 3);
    g.expect.handSize(0, 1);
  });

  test('your own graveyard counts with three opponents around', () => {
    const g = castBears((b) => b.graveyard(BEARS).seat(1).seat(2).seat(3), 4);
    g.expect.handSize(0, 0);
  });
});
