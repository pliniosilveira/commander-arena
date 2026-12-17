// The Merciless Rage deck (issue 203), group A+E: the REAL Oracle text of the deck's cards (the corpus's golden.jsonl) goes through the grammar as a card with no override, is
// defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs. Helper cards are real fixtures or
// SYNTHETIC with their own names.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 14 }, () => 'Plains');
const BEARS = 'Grizzly Bears';
const TIDY = 'SYNTHETIC Tidy Discard'; // {B} sorcery: discard a card

const boneMiser = real('Bone Miser');
const netherworld = real('Call to the Netherworld');
const sanctum = real('Sanctum of Eternity');
const phoenix = real('Skyfire Phoenix');
const greven = real('Greven, Predator Captain');
const trove = real("Hedonist's Trove");
const ISAMARU = 'Isamaru, Hound of Konda';
const YARGLE = 'Yargle, Glutton of Urborg';
const RATS = 'Typhoid Rats'; // a black creature card

describe('Bone Miser: "Whenever you discard a noncreature, nonland card, draw a card." (CR 701.9a, 205.2)', () => {
  test('the real card is valid', () => {
    expect(validateCard(boneMiser)).toEqual([]);
  });

  /** Seat 0 casts the Tidy spell and discards `card` with Bone Miser in play; the hand holds only that card (and the spell). */
  const discarding = (card: string): ScenarioGame => {
    const g = scenario()
      .define(boneMiser)
      .seat(0)
      .hand(TIDY, card)
      .battlefield(boneMiser.name, 'Swamp')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(TIDY, { pay: true });
    g.passAll();
    // With one card in the hand the discard is not a choice (CR 701.9a).
    if (g.state.pending?.kind === 'discard' || g.state.pending?.kind === 'chooseCards')
      g.act(0).chooseCards(card);
    g.passAll();
    return g;
  };

  test('an instant card and a noncreature artifact card draw a card', () => {
    const bolt = discarding('Lightning Bolt');
    bolt.expect.handSize(0, 1);
    bolt.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    const ring = discarding('Sol Ring');
    ring.expect.handSize(0, 1);
  });

  test('a creature card (the Zombie token trigger only) and a land card (the mana trigger only) draw nothing', () => {
    const creature = discarding(BEARS);
    creature.expect.handSize(0, 0);
    const land = discarding('Plains');
    land.expect.handSize(0, 0);
  });
});

describe('Call to the Netherworld: "Return target black creature card from your graveyard to your hand." (CR 105.1, 404.1)', () => {
  const start = () =>
    scenario()
      .define(netherworld)
      .seat(0)
      .hand(netherworld.name)
      .graveyard(RATS, BEARS)
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .graveyard('Typhoid Rats')
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the real card is valid', () => {
    expect(validateCard(netherworld)).toEqual([]);
  });

  test('a black creature card of my graveyard returns to my hand', () => {
    const g = start();
    g.act(0).cast(netherworld.name, {
      targets: [{ name: RATS, zone: 'graveyard', seat: 0 }],
      pay: true,
    });
    g.passAll();
    g.expect.zone(RATS, 'hand', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(RATS, 'graveyard', { seat: 1 });
  });

  test("a creature card that is not black, and a black card of the opponent's graveyard, are no targets: with no black creature card of mine there is no cast", () => {
    const g = scenario()
      .define(netherworld)
      .seat(0)
      .hand(netherworld.name)
      .graveyard(BEARS)
      .battlefield('Swamp')
      .library(...FILLER)
      .seat(1)
      .graveyard(RATS)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.expect.illegal(0, { cast: netherworld.name });
  });
});

describe('Sanctum of Eternity: "{2}, {T}: Return target commander you own from the battlefield to your hand. Activate only during your turn." (CR 108.3, 903.3, 903.9b)', () => {
  const start = (
    build: (b: ReturnType<typeof scenario>) => ReturnType<typeof scenario>,
    active = 0,
  ) =>
    build(
      scenario()
        .define(sanctum)
        .seat(0)
        .battlefield(sanctum.name, 'Plains', 'Plains')
        .library(...FILLER),
    )
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active, priority: active })
      .build();

  test('the real card is valid', () => {
    expect(validateCard(sanctum)).toEqual([]);
  });

  test('my commander returns to my hand when I decline the command zone', () => {
    const g = start((b) => b.battlefield(ISAMARU, { commander: true }));
    g.act(0).activate(sanctum.name, { targets: [{ name: ISAMARU }], pay: true });
    g.passAll();
    // CR 903.9b: the owner may put a commander into the command zone instead of the hand.
    g.expect.pending('commanderZone', 0);
    g.act(0).declineCommandZone();
    g.expect.zone(ISAMARU, 'hand', { seat: 0 });
    g.expect.tapped(sanctum.name, true);
  });

  test('or the owner puts it into the command zone instead', () => {
    const g = start((b) => b.battlefield(ISAMARU, { commander: true }));
    g.act(0).activate(sanctum.name, { targets: [{ name: ISAMARU }], pay: true });
    g.passAll();
    g.expect.pending('commanderZone', 0);
    g.act(0).sendToCommandZone();
    g.expect.zone(ISAMARU, 'command', { seat: 0 });
    g.expect.noObject(ISAMARU, { zone: 'hand' });
  });

  test('a commander I own that an opponent controls is a target and goes to my hand', () => {
    const g = start((b) => b.battlefield(ISAMARU, { commander: true, controller: 1 }));
    g.act(0).activate(sanctum.name, { targets: [{ name: ISAMARU }], pay: true });
    g.passAll();
    g.act(0).declineCommandZone();
    g.expect.zone(ISAMARU, 'hand', { seat: 0 });
  });

  test('a creature that is not a commander, and the commander of another player, are not targets', () => {
    const plain = start((b) => b.battlefield(BEARS));
    expect(plain.act(0).try.activate(sanctum.name).ok).toBe(false);
    // Seat 1 owns Yargle, a commander of its own: a target of "commander you own" only for seat 1.
    const theirs = start((b) =>
      b.battlefield(BEARS).seat(1).battlefield(YARGLE, { commander: true }),
    );
    expect(theirs.act(0).try.activate(sanctum.name).ok).toBe(false);
  });

  test('only during my turn, and only a commander on the battlefield', () => {
    const turn = start((b) => b.battlefield(ISAMARU, { commander: true }), 1);
    expect(turn.act(0).try.activate(sanctum.name).ok).toBe(false);
    const away = start((b) => b.command(ISAMARU, { commander: true }));
    expect(away.act(0).try.activate(sanctum.name).ok).toBe(false);
  });
});

describe('Skyfire Phoenix: "When you cast your commander, return this card from your graveyard to the battlefield." (CR 903.3, 601.2i, 603.2)', () => {
  const PHOENIX = phoenix.name;
  const start = (where: 'graveyard' | 'hand' | 'battlefield' = 'graveyard') => {
    let b = scenario({ seats: 3 }).define(phoenix).seat(0).commander(ISAMARU, { label: 'cmd' });
    b =
      where === 'graveyard'
        ? b.graveyard(PHOENIX)
        : where === 'hand'
          ? b.hand(PHOENIX)
          : b.battlefield(PHOENIX);
    return b
      .battlefield('Plains')
      .library(...FILLER)
      .seat(1)
      .commander(YARGLE, { label: 'theirs' })
      .battlefield('Swamp', { count: 4 })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('the real card is valid', () => {
    expect(validateCard(phoenix)).toEqual([]);
  });

  test('casting my commander from the command zone returns the Phoenix from the graveyard first; the commander spell is still on the stack', () => {
    const g = start();
    g.act(0).cast('cmd', { pay: true });
    g.expect.stack([`${PHOENIX} (ability)`, ISAMARU]);
    // One pass for each of the three seats resolves the top of the stack only: the Phoenix ability.
    g.pass().pass().pass();
    g.expect.zone(PHOENIX, 'battlefield', { seat: 0 });
    g.expect.stack([ISAMARU]);
    g.passAll();
    g.expect.zone(ISAMARU, 'battlefield', { seat: 0 });
  });

  test('it works from the graveyard only: in the hand or on the battlefield nothing triggers', () => {
    const hand = start('hand');
    hand.act(0).cast('cmd', { pay: true });
    hand.expect.stack([ISAMARU]);
    const field = start('battlefield');
    field.act(0).cast('cmd', { pay: true });
    field.expect.stack([ISAMARU]);
  });

  test('a commander of another player does not trigger it, at a table of three', () => {
    const g = start();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast('theirs', { pay: true });
    g.expect.stack([YARGLE]);
    g.expect.zone(PHOENIX, 'graveyard', { seat: 0 });
  });

  test('with two commanders (partners) casting either one triggers it', () => {
    const g = scenario({ seats: 3 })
      .define(phoenix)
      .seat(0)
      .commander(ISAMARU, { label: 'one' })
      .commander(BEARS, { label: 'two' })
      .graveyard(PHOENIX)
      .battlefield('Forest', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast('two', { pay: true });
    g.expect.stack([`${PHOENIX} (ability)`, BEARS]);
  });

  test('a spell that is not a commander does not trigger it', () => {
    const g = scenario({ seats: 3 })
      .define(phoenix)
      .seat(0)
      .graveyard(PHOENIX)
      .hand(BEARS)
      .battlefield('Forest', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.expect.stack([BEARS]);
  });
});

describe('Greven, Predator Captain: "Greven gets +X/+0, where X is the amount of life you\'ve lost this turn." (CR 119.3, 613.4c)', () => {
  const GREVEN = greven.name;
  const BOLT = 'Lightning Bolt';
  const MERCY = "Angel's Mercy";
  const start = () =>
    scenario({ seats: 3 })
      .define(greven)
      .seat(0)
      .battlefield(GREVEN)
      .hand(BOLT, MERCY)
      .battlefield('Mountain', 'Plains', 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('the real card is valid', () => {
    expect(validateCard(greven)).toEqual([]);
  });

  test('it is a 5/5 until I lose life; 3 damage to me makes it an 8/5', () => {
    const g = start();
    g.expect.pt(GREVEN, 5, 5);
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 37);
    g.expect.pt(GREVEN, 8, 5);
  });

  test('gaining life does not offset the life lost', () => {
    const g = start();
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.act(0).cast(MERCY, { pay: true });
    g.passAll();
    g.expect.life(0, 44);
    g.expect.pt(GREVEN, 8, 5);
  });

  test("another player's life lost counts for nothing, at a table of three", () => {
    const g = start();
    g.act(0).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.pt(GREVEN, 5, 5);
  });

  test('the count starts over with the next turn', () => {
    const g = start();
    g.act(0).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.pt(GREVEN, 8, 5);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.pt(GREVEN, 5, 5);
  });
});

describe("Hedonist's Trove: exile a graveyard, play lands and cast one spell a turn from among those cards (CR 607.2a, 305.1, 601.2a)", () => {
  const TROVE = trove.name;
  const BREAKER = 'SYNTHETIC Spoils Breaker'; // {R} instant: destroy target enchantment
  const SPIDER = 'Giant Spider';
  /** Seat 0 casts the Trove ({5}{B}{B}) and aims it at seat 1, whose graveyard holds a land and two creatures; seat 2's graveyard holds a creature. */
  const start = () => {
    const g = scenario({ seats: 3 })
      .define(trove)
      .seat(0)
      .hand(TROVE, 'Island')
      .battlefield('Swamp', { count: 7 })
      .battlefield('Forest', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .graveyard('Forest', BEARS, SPIDER)
      .hand(BREAKER)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(2)
      .graveyard('Llanowar Elves')
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(TROVE, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    return g;
  };
  const exiled = (name: string, seat: 0 | 1 | 2 = 1) => ({ name, zone: 'exile', seat }) as const;

  test('the real card is valid', () => {
    expect(validateCard(trove)).toEqual([]);
  });

  test("it exiles the target opponent's graveyard and no other", () => {
    const g = start();
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.zone(SPIDER, 'exile', { seat: 1 });
    g.expect.zone('Forest', 'exile', { seat: 1 });
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 2 });
  });

  test('a land among the cards is played as a land play, and a spell is cast besides: the land does not use the spell up', () => {
    const g = start();
    g.act(0).playLand(exiled('Forest'));
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.act(0).cast(exiled(BEARS), { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test("only one spell a turn: the second is not offered, but the land is still the turn's one land drop", () => {
    const g = start();
    g.act(0).cast(exiled(BEARS), { pay: true });
    g.passAll();
    g.expect.illegal(0, { cast: exiled(SPIDER) });
    // The land drop of the turn is used by the land of the hand: no second land from exile (CR 305.2).
    g.act(0).playLand('Island');
    g.expect.illegal(0, { playLand: exiled('Forest') });
  });

  test('a new turn of mine allows one more spell', () => {
    const g = start();
    g.act(0).cast(exiled(BEARS), { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0 });
    g.act(0).cast(exiled(SPIDER), { pay: true });
    g.passAll();
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
  });

  test("an opponent cannot play them: the permission is its controller's", () => {
    const g = start();
    g.expect.illegal(1, { cast: exiled(BEARS) });
  });

  test('when the Trove leaves the battlefield the cards stay exiled and cannot be played', () => {
    const g = start();
    g.pass();
    g.act(1).cast(BREAKER, { targets: [{ name: TROVE }], pay: true });
    g.passAll();
    g.expect.zone(TROVE, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'exile', { seat: 1 });
    g.expect.illegal(0, { cast: exiled(BEARS) });
  });
});
