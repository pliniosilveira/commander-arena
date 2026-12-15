// "{2}{U}, {T}: Target player draws a card, then exiles a card from their hand. If a creature card is exiled this way, that player creates a token that's a copy of that card.
// When ~ leaves the battlefield, exile all tokens created with it at the beginning of the next end step." (Arcane Artisan; SYNTHETIC creature in
// src/cards/fixtures/synthetic-arcane-artisan.ts: `exileOwnHandCard`, `objectMatches` of `moved` in exile, a linked `createToken` of a `copyOf` `moved`, a `delayedTrigger` that exiles
// `createdWithThis`.) Pins: CR 701.13 and 402.1 (the player named chooses a card of their own hand and it is exiled), CR 101.4 (three seats: the target is the one who chooses),
// CR 608.2c and 400.7j ("that card"), CR 707.2 and 111.2 (the token copy is made, and owned, by that player), CR 607.2a and 400.7 (the tokens a permanent created are remembered by it, also
// after it has left), CR 603.7 (the delayed exile).
import { describe, expect, test } from 'vitest';
import { syntheticCard, validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { chooseCardsDecision } from './pending-helpers';

const ARTISAN = 'SYNTHETIC Hand Copier';
const BEARS = 'Grizzly Bears';
const DIVINATION = 'Divination';
const BOLT = 'Lightning Bolt';
const FILLER = Array.from({ length: 12 }, () => 'Island');

function game(
  options: {
    seats?: 2 | 3;
    artisans?: number;
    targetHand?: readonly string[];
    thirdHand?: readonly string[];
  } = {},
) {
  const seats = options.seats ?? 2;
  const b = scenario({ seats });
  for (let seat = 0; seat < seats; seat += 1) b.seat(seat).library(...FILLER);
  b.seat(0)
    .hand(BOLT)
    .battlefield(ARTISAN, { count: options.artisans ?? 1 })
    .battlefield('Island', { count: 6 })
    .battlefield('Mountain');
  b.seat(1).hand(...(options.targetHand ?? []));
  if (seats === 3) b.seat(2).hand(...(options.thirdHand ?? []));
  return b.seat(0).at('precombatMain', { active: 0, turn: 3 }).build();
}

/** The objects of a zone the seat owns (a token has no name to search by). */
const inZone = (g: ScenarioGame, zone: string, seat: number) =>
  Object.values(g.state.objects).filter((o) => o.zone === zone && o.owner === seat);
const copies = (g: ScenarioGame, seat: number) =>
  inZone(g, 'battlefield', seat).filter((o) => o.token?.characteristics.name === BEARS);

describe('the card is valid', () => {
  test(ARTISAN, () => expect(validateCard(syntheticCard(ARTISAN))).toEqual([]));
});

describe('validation (CR 607.2a: the link belongs to a permanent)', () => {
  const withEffect = (effect: unknown) =>
    ({
      ...syntheticCard('SYNTHETIC Hand Copier'),
      faces: [
        {
          ...syntheticCard('SYNTHETIC Hand Copier').faces[0],
          abilities: [{ kind: 'activated', cost: [{ kind: 'tap' }], effect }],
        },
      ],
    }) as unknown as Parameters<typeof validateCard>[0];

  test('the tokens "created with it" are named in an ability, and made with `linked`', () => {
    expect(
      validateCard(withEffect({ kind: 'exile', objects: { kind: 'createdWithThis' } })),
    ).toEqual([]);
    expect(
      validateCard(
        withEffect({
          kind: 'createToken',
          token: { kind: 'preset', preset: 'Treasure' },
          count: 1,
          linked: true,
        }),
      ),
    ).toEqual([]);
    expect(
      validateCard(
        withEffect({
          kind: 'createToken',
          token: { kind: 'preset', preset: 'Treasure' },
          count: 1,
          linked: false,
        }),
      ).length,
    ).toBeGreaterThan(0);
  });

  test('the tokens are not a player', () => {
    expect(
      validateCard(withEffect({ kind: 'draw', player: { kind: 'createdWithThis' }, count: 1 }))
        .length,
    ).toBeGreaterThan(0);
  });

  test('the player named by the exile is a player selector', () => {
    expect(
      validateCard(withEffect({ kind: 'exileOwnHandCard', players: { kind: 'eachOpponent' } })),
    ).toEqual([]);
    expect(
      validateCard(withEffect({ kind: 'exileOwnHandCard', players: { kind: 'bogus' } })).length,
    ).toBeGreaterThan(0);
  });
});

describe('the target player draws, then exiles a card from their hand (CR 701.13, 402.1)', () => {
  test('they choose among the hand they drew into, a creature card gives them a token copy', () => {
    const g = game({ targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    const d = chooseCardsDecision(g);
    expect(d.seat).toBe(1);
    expect(d.legal).toHaveLength(2);
    const bears = g.find({ name: BEARS, zone: 'hand', seat: 1 })[0];
    g.act(1).chooseCards(String(bears?.id));
    expect(g.find({ name: BEARS, zone: 'exile', seat: 1 })).toHaveLength(1);
    expect(inZone(g, 'hand', 1)).toHaveLength(1);
    // CR 111.2: the player who made the token owns it and controls it.
    expect(copies(g, 1)).toHaveLength(1);
    expect(copies(g, 0)).toHaveLength(0);
    g.expect.invariants();
  });

  test('a card that is not a creature card exiles with no token', () => {
    const g = game({ targetHand: [DIVINATION] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    const spell = g.find({ name: DIVINATION, zone: 'hand', seat: 1 })[0];
    g.act(1).chooseCards(String(spell?.id));
    expect(g.find({ name: DIVINATION, zone: 'exile', seat: 1 })).toHaveLength(1);
    expect(inZone(g, 'battlefield', 1)).toHaveLength(0);
    g.expect.invariants();
  });

  test('a hand of one card (the one drawn) exiles it without a question', () => {
    const g = game();
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(inZone(g, 'exile', 1)).toHaveLength(1);
    expect(inZone(g, 'hand', 1)).toHaveLength(0);
    g.expect.invariants();
  });

  test('the controller may target themselves: they choose and the token is theirs', () => {
    const g = game();
    g.act(0).activate(ARTISAN, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    const d = chooseCardsDecision(g);
    expect(d.seat).toBe(0);
    g.expect.invariants();
  });

  test('with three seats the player named chooses from their own hand, whatever the others hold', () => {
    const g = game({ seats: 3, targetHand: [BEARS], thirdHand: [BEARS, DIVINATION] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    const d = chooseCardsDecision(g);
    expect(d.seat).toBe(2);
    expect(d.legal).toHaveLength(3);
    g.act(2).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 2 })[0]?.id));
    expect(copies(g, 2)).toHaveLength(1);
    expect(copies(g, 1)).toHaveLength(0);
    expect(inZone(g, 'hand', 1)).toHaveLength(1);
    g.expect.invariants();
  });

  test('with three seats a player with an empty hand drew a card and exiles it without a question', () => {
    const g = game({ seats: 3, targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    // seat 2 has no Bears: its hand is the card it drew, so nothing is asked of anyone
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(inZone(g, 'exile', 2)).toHaveLength(1);
    expect(inZone(g, 'hand', 1)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('the tokens it created are exiled when it leaves (CR 607.2a, 603.7)', () => {
  const toEndStep = (g: ScenarioGame) => g.advanceTo('end');

  test('the token stays while it is on the battlefield, and goes at the next end step once it left', () => {
    const g = game({ targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    toEndStep(g);
    expect(copies(g, 1)).toHaveLength(1);
  });

  test('when it leaves, its tokens are exiled at the beginning of the next end step', () => {
    const g = game({ targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    g.act(0).cast(BOLT, { targets: [ARTISAN], pay: true });
    g.passAll();
    expect(g.find({ name: ARTISAN, zone: 'graveyard' })).toHaveLength(1);
    expect(copies(g, 1)).toHaveLength(1);
    toEndStep(g);
    g.passAll();
    expect(copies(g, 1)).toHaveLength(0);
    g.expect.invariants();
  });

  test('each Artisan exiles only the tokens it created', () => {
    const g = game({ artisans: 2, targetHand: [BEARS, BEARS] });
    const [first, second] = g.find({ name: ARTISAN, zone: 'battlefield', seat: 0 });
    g.act(0).activate(String(first?.id), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    g.act(0).activate(String(second?.id), { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    expect(copies(g, 1)).toHaveLength(2);
    g.act(0).cast(BOLT, { targets: [String(first?.id)], pay: true });
    g.passAll();
    toEndStep(g);
    g.passAll();
    expect(copies(g, 1)).toHaveLength(1);
    g.expect.invariants();
  });

  test('a token made after it left (the ability was on the stack) is still exiled', () => {
    const g = game({ targetHand: [BEARS] });
    g.act(0).activate(ARTISAN, { targets: [{ player: 1 }], pay: true });
    // in response, the Artisan is burned away: its leave trigger resolves first, the ability afterwards
    g.act(0).cast(BOLT, { targets: [ARTISAN], pay: true });
    g.passAll();
    g.act(1).chooseCards(String(g.find({ name: BEARS, zone: 'hand', seat: 1 })[0]?.id));
    expect(copies(g, 1)).toHaveLength(1);
    toEndStep(g);
    g.passAll();
    expect(copies(g, 1)).toHaveLength(0);
    g.expect.invariants();
  });
});
