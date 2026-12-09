// Legends' Legacy deck (issue 165), group 2: Shanid, Sleepers' Scourge, Tenza, Godo's Maul, Heroes' Podium, Cadric, Soul Kindler and Dihada, Binder of Wills, read from their REAL Oracle text
// (fixtures/corpus/golden.jsonl) with no override and played through applyAction.
// Shanid: "Whenever you play a legendary land or cast a legendary spell, you draw a card and you lose 1 life." (CR 305.1, 601.2a, 205.4a, 603.2).
// Tenza: "As long as it's legendary, it gets an additional +2/+2. As long as it's red, it has trample." (CR 611.3a, 613.4c, 613.1f, 205.4a, 105.2).
// Heroes' Podium: "+1/+1 for each other legendary creature you control" (CR 613.4c) and the look at the top X cards (CR 701.20, 701.24).
import { readFileSync } from 'node:fs';
import { type CardDefinition, FIXTURE_CARDS, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const SHANID = real("Shanid, Sleepers' Scourge");
const TENZA = real("Tenza, Godo's Maul");
const PODIUM = real("Heroes' Podium");

const ISAMARU = 'Isamaru, Hound of Konda'; // legendary, white 2/2, {W}
const YARGLE = 'Yargle, Glutton of Urborg'; // legendary, black 9/3
const BEARS = 'Typhoid Rats'; // black 1/1 deathtouch, {B}
const KNIGHT = 'Youthful Knight'; // white 2/1 first strike, {1}{W}
const GOBLIN = 'Raging Goblin'; // red 1/1 with haste
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

/** A SYNTHETIC legendary copy of a fixture: the same card with the supertype legendary and a name of its own. */
function legendaryOf(fixture: string, name: string): CardDefinition {
  const base = FIXTURE_CARDS[fixture];
  const face = base?.faces[0];
  if (base === undefined || face === undefined) throw new Error(`no ${fixture} fixture`);
  return { ...base, name, faces: [{ ...face, name, supertypes: ['legendary'] }] };
}
const LEGENDARY_LAND = legendaryOf('Plains', 'SYNTHETIC Legendary Plains');
const THIRD = legendaryOf('Grizzly Bears', 'SYNTHETIC Third Legend');

describe("Shanid, Sleepers' Scourge (CR 305.1, 601.2a, 205.4a, 603.2)", () => {
  test('is valid', () => {
    expect(validateCard(SHANID)).toEqual([]);
  });

  const table = () =>
    scenario({ seats: 3 })
      .define(SHANID)
      .define(LEGENDARY_LAND)
      .seat(0)
      .library(...FILLER)
      .hand('SYNTHETIC Legendary Plains', 'Plains', ISAMARU, KNIGHT)
      .battlefield(SHANID.name)
      .battlefield('Plains', { count: 4 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('playing a legendary land draws a card and loses 1 life', () => {
    const g = table();
    g.act(0).playLand('SYNTHETIC Legendary Plains');
    g.passAll();
    g.expect.handSize(0, 4); // Plains, Isamaru and Knight stay; the card drawn comes
    g.expect.life(0, 39);
  });

  test('playing a land that is not legendary does nothing', () => {
    const g = table();
    g.act(0).playLand('Plains');
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.life(0, 40);
  });

  test('casting a legendary spell draws a card and loses 1 life; the spell is not played as a land', () => {
    const g = table();
    g.act(0).cast(ISAMARU, { pay: true });
    g.passAll();
    g.expect.zone(ISAMARU, 'battlefield', { seat: 0 });
    g.expect.handSize(0, 4);
    g.expect.life(0, 39);
  });

  test('casting a spell that is not legendary does nothing', () => {
    const g = table();
    g.act(0).cast(KNIGHT, { pay: true });
    g.passAll();
    g.expect.handSize(0, 3);
    g.expect.life(0, 40);
  });

  test('an opponent playing a legendary land does not trigger it (the trigger is the controller’s)', () => {
    const g = scenario({ seats: 3 })
      .define(SHANID)
      .define(LEGENDARY_LAND)
      .seat(0)
      .library(...FILLER)
      .battlefield(SHANID.name)
      .seat(1)
      .library(...FILLER)
      .hand('SYNTHETIC Legendary Plains')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).playLand('SYNTHETIC Legendary Plains');
    g.passAll();
    g.expect.life(0, 40);
    g.expect.handSize(0, 0);
  });
});

describe("Tenza, Godo's Maul (CR 611.3a, 613.4c, 613.1f, 205.4a, 105.2)", () => {
  test('is valid', () => {
    expect(validateCard(TENZA)).toEqual([]);
  });

  const table = (equipped: string) =>
    scenario({ seats: 3 })
      .define(TENZA)
      .seat(0)
      .library(...FILLER)
      .battlefield(TENZA.name, { attachedTo: 'host' })
      .battlefield(equipped, { label: 'host' })
      .battlefield(KNIGHT, { label: 'bare' })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a creature that is neither legendary nor red gets +1/+1 and nothing more', () => {
    const g = table(BEARS);
    g.expect.pt('host', 2, 2);
    g.expect.derived('host', { keywords: ['deathtouch'] });
  });

  test('a legendary creature gets an additional +2/+2 and does not gain trample unless it is red', () => {
    const g = table(ISAMARU);
    g.expect.pt('host', 5, 5);
    g.expect.derived('host', { keywords: [] });
  });

  test('a red creature that is not legendary has trample and gets +1/+1', () => {
    const g = table(GOBLIN);
    g.expect.pt('host', 2, 2);
    g.expect.derived('host', { keywords: ['haste', 'trample'] });
  });

  test('a creature without the Equipment is unchanged', () => {
    const g = table(ISAMARU);
    g.expect.pt('bare', 2, 1);
  });
});

describe("Heroes' Podium: the bonus (CR 613.4c)", () => {
  test('is valid', () => {
    expect(validateCard(PODIUM)).toEqual([]);
  });

  const table = (...creatures: string[]) => {
    const b = scenario({ seats: 3 })
      .define(PODIUM)
      .define(THIRD)
      .seat(0)
      .library(...FILLER)
      .battlefield(PODIUM.name);
    return creatures
      .reduce((acc, name, i) => acc.battlefield(name, { label: `c${i}` }), b)
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...FILLER)
      .battlefield(ISAMARU, { label: 'theirs' })
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };

  test('alone, a legendary creature gets nothing: it counts only the others', () => {
    const g = table(ISAMARU);
    g.expect.pt('c0', 2, 2);
  });

  test('with one other legendary creature each of the two gets +1/+1', () => {
    const g = table(ISAMARU, YARGLE);
    g.expect.pt('c0', 3, 3);
    g.expect.pt('c1', 10, 4);
  });

  test('a creature that is not legendary gets nothing, and an opponent’s legendary creature is not counted', () => {
    const g = table(ISAMARU, YARGLE);
    g.expect.pt('bears', 1, 1);
    g.expect.pt('theirs', 2, 2);
  });

  test('three legendary creatures: each gets +2/+2, counting the two others and not itself', () => {
    const g = table(ISAMARU, YARGLE, 'SYNTHETIC Third Legend');
    g.expect.pt('c0', 4, 4);
    g.expect.pt('c1', 11, 5);
    g.expect.pt('c2', 4, 4);
  });
});

describe("Heroes' Podium: {X}, {T}: look at the top X cards (CR 401.2, 701.20a, 107.3b)", () => {
  const table = (...top: string[]) =>
    scenario({ seats: 3 })
      .define(PODIUM)
      .seat(0)
      .library(...top, ...FILLER)
      .battlefield(PODIUM.name)
      .battlefield('Plains', { count: 3 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('X is 2: a legendary creature card among the top two may be revealed and put into the hand; the rest go to the bottom', () => {
    const g = table(KNIGHT, ISAMARU, YARGLE);
    g.act(0).activate(PODIUM.name, { x: 2, pay: true });
    g.passAll();
    g.act(0).chooseCards(ISAMARU);
    g.expect.zone(ISAMARU, 'hand', { seat: 0 });
    g.expect.zone(KNIGHT, 'library', { seat: 0 });
    // The card that was third is not looked at: it is now the top card of the library, and the Knight is at the bottom.
    expect(g.state.seats[0]?.library[0]).toBe(g.id(YARGLE));
    expect(g.state.seats[0]?.library.at(-1)).toBe(g.id(KNIGHT));
    g.expect.tapped(PODIUM.name);
  });

  test('a card that is not a legendary creature cannot be taken, and nothing is asked for when there is none', () => {
    const g = table(KNIGHT, 'Plains', YARGLE);
    g.act(0).activate(PODIUM.name, { x: 2, pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.handSize(0, 0);
  });

  test('X is 1: only the top card is looked at', () => {
    const g = table(KNIGHT, ISAMARU);
    g.act(0).activate(PODIUM.name, { x: 1, pay: true });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    g.expect.zone(ISAMARU, 'library', { seat: 0 });
  });

  test('declining leaves the card in the library', () => {
    const g = table(ISAMARU, YARGLE);
    g.act(0).activate(PODIUM.name, { x: 2, pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.handSize(0, 0);
  });
});

const CADRIC = real('Cadric, Soul Kindler');

describe('Cadric, Soul Kindler: the legend rule and the copy of a legendary permanent (CR 704.5j, 111.1, 603.7, 702.10)', () => {
  test('is valid', () => {
    expect(validateCard(CADRIC)).toEqual([]);
  });

  const table = (cadric: boolean) => {
    const b = scenario({ seats: 3 })
      .define(CADRIC)
      .seat(0)
      .library(...FILLER);
    return (cadric ? b.battlefield(CADRIC.name) : b)
      .hand(ISAMARU, KNIGHT)
      .battlefield('Plains', { count: 4 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  };
  const isamarus = (g: ReturnType<typeof table>) =>
    g.find({ name: ISAMARU, zone: 'battlefield' }).filter((o) => o.controller === 0);

  test('a legendary permanent you cast: pay {1} and a token copy with haste enters', () => {
    const g = table(true);
    g.act(0).cast(ISAMARU, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    const both = isamarus(g);
    expect(both).toHaveLength(2);
    // The legend rule does not apply to the token, so no choice is asked and both stay.
    expect(g.state.pending?.kind).toBe('priority');
    const token = both.find((o) => o.token !== null);
    expect(token).toBeDefined();
    g.expect.derived(token?.id ?? '', { keywords: ['haste'] });
  });

  test('the token is sacrificed at the beginning of the next end step; the original stays', () => {
    const g = table(true);
    g.act(0).cast(ISAMARU, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    const left = isamarus(g);
    expect(left).toHaveLength(1);
    expect(left[0]?.token).toBeNull();
  });

  test('declining the payment makes no token', () => {
    const g = table(true);
    g.act(0).cast(ISAMARU, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(isamarus(g)).toHaveLength(1);
  });

  test('a permanent that is not legendary gives no offer', () => {
    const g = table(true);
    g.act(0).cast(KNIGHT, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.find({ name: KNIGHT, zone: 'battlefield' })).toHaveLength(1);
  });

  test('without Cadric two legendary permanents of one name still make the controller choose (the baseline)', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .library(...FILLER)
      .battlefield(ISAMARU, { count: 2 })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.passAll();
    expect(g.state.pending?.kind).toBe('choosePermanent');
  });
});

const DIHADA = real('Dihada, Binder of Wills');

describe('Dihada, Binder of Wills (CR 606, 611.2a, 701.20a, 608.2c, 613.1b)', () => {
  test('is valid', () => {
    expect(validateCard(DIHADA)).toEqual([]);
  });

  const table = (...top: string[]) =>
    scenario({ seats: 3 })
      .define(DIHADA)
      .seat(0)
      .library(...top, ...FILLER)
      .battlefield(DIHADA.name, { counters: { loyalty: 12 } })
      .battlefield(ISAMARU)
      .battlefield(GOBLIN)
      .seat(1)
      .library(...FILLER)
      .battlefield(KNIGHT, { tapped: true })
      .battlefield('Plains', { tapped: true })
      .seat(2)
      .library(...FILLER)
      .battlefield(YARGLE)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const treasures = (g: ReturnType<typeof table>) =>
    g.view(0).battlefield.filter((o) => o.name === 'Treasure' && o.controller === 0).length;

  test('+2: a legendary creature gains vigilance, lifelink and indestructible until your next turn', () => {
    const g = table();
    g.act(0).activate(DIHADA.name, { ability: 0, targets: [ISAMARU] });
    g.passAll();
    g.expect.counters(DIHADA.name, { loyalty: 14 });
    g.expect.derived(ISAMARU, { keywords: ['vigilance', 'lifelink', 'indestructible'] });
    g.advanceTo('upkeep', { turn: 6 });
    g.expect.derived(ISAMARU, { keywords: [] });
  });

  test('-3: the legendary cards the player chooses go into the hand and a Treasure comes for each card put into the graveyard', () => {
    const g = table(ISAMARU, KNIGHT, YARGLE, BEARS);
    g.act(0).activate(DIHADA.name, { ability: 1 });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards(ISAMARU, YARGLE);
    g.expect.counters(DIHADA.name, { loyalty: 9 });
    g.expect.zone(ISAMARU, 'hand', { seat: 0 });
    g.expect.zone(YARGLE, 'hand', { seat: 0 });
    g.expect.zone(KNIGHT, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    // The two cards taken are not counted: only the two that went into the graveyard.
    expect(treasures(g)).toBe(2);
  });

  test('-3: a legendary card not chosen goes into the graveyard with the rest, and counts', () => {
    const g = table(ISAMARU, KNIGHT, YARGLE, BEARS);
    g.act(0).activate(DIHADA.name, { ability: 1 });
    g.passAll();
    g.act(0).chooseCards(ISAMARU);
    g.expect.zone(YARGLE, 'graveyard', { seat: 0 });
    expect(treasures(g)).toBe(3);
  });

  test('-3: choosing none puts all four cards into the graveyard', () => {
    const g = table(ISAMARU, KNIGHT, YARGLE, BEARS);
    g.act(0).activate(DIHADA.name, { ability: 1 });
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone(ISAMARU, 'graveyard', { seat: 0 });
    expect(treasures(g)).toBe(4);
  });

  test('-3: with no legendary card among the four nothing is asked and four Treasures are made', () => {
    const g = table(KNIGHT, BEARS, 'Plains', 'Plains');
    g.act(0).activate(DIHADA.name, { ability: 1 });
    g.passAll();
    expect(g.state.pending?.kind).not.toBe('chooseCards');
    expect(treasures(g)).toBe(4);
  });

  test('-11: every nonland permanent changes control until end of turn, untaps and has haste; lands stay', () => {
    const g = table();
    g.act(0).activate(DIHADA.name, { ability: 2 });
    g.passAll();
    g.expect.counters(DIHADA.name, { loyalty: 1 });
    const mine = (name: string) =>
      g.view(0).battlefield.filter((o) => o.name === name && o.controller === 0);
    expect(mine(KNIGHT)).toHaveLength(1);
    expect(mine(YARGLE)).toHaveLength(1);
    expect(mine('Plains')).toHaveLength(0);
    g.expect.tapped(KNIGHT, false);
    g.expect.derived(KNIGHT, { keywords: ['firstStrike', 'haste'] });
    g.expect.derived(YARGLE, { keywords: ['haste'] });
    // Until end of turn: at the next turn the permanents are back.
    g.advanceTo('upkeep', { turn: 4 });
    expect(
      g.view(1).battlefield.filter((o) => o.name === KNIGHT && o.controller === 1),
    ).toHaveLength(1);
    expect(
      g.view(2).battlefield.filter((o) => o.name === YARGLE && o.controller === 2),
    ).toHaveLength(1);
  });
});
