// The last cards of the top 2,000, group 3: library search, graveyard, exile and bounce. Each card is the real text of the golden corpus, played through applyAction.
import { type GameState, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

// Patriarch's Bidding: "Each player chooses a creature type. Each player returns all creature cards of a type chosen this way from their graveyard to the battlefield."
// Pins: CR 101.4 (choices in turn order, the returns at the same time), CR 205.3m (creature types), CR 110.2a (each under its owner's control).
describe("Patriarch's Bidding", () => {
  const BIDDING = real("Patriarch's Bidding");
  const elf = parsed('SYNTHETIC Elf', 'Creature — Elf', '', { power: '1', toughness: '1' });
  const goblin = parsed('SYNTHETIC Goblin', 'Creature — Goblin', '', {
    power: '1',
    toughness: '1',
  });
  const bear = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '1', toughness: '1' });
  const board = () =>
    scenario({ seats: 3 })
      .define(BIDDING)
      .define(elf)
      .define(goblin)
      .define(bear)
      .seat(0)
      .library('Swamp', { count: 4 })
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .graveyard(elf.name, goblin.name, bear.name)
      .hand(BIDDING.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .graveyard(elf.name, goblin.name)
      .seat(2)
      .library('Island', { count: 4 })
      .graveyard(bear.name)
      .at('precombatMain', { active: 0 })
      .build();

  test('every chosen type comes back for every player, under its owner, and no other (3 seats)', () => {
    const g = board();
    g.act(0).cast(BIDDING.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Elf');
    g.act(1).chooseOption('Goblin');
    g.act(2).chooseOption('Elf');
    g.passAll();
    const on = getView(g.state, 0).battlefield.filter((o) => o.name.startsWith('SYNTHETIC'));
    const list = on.map((o) => `${o.owner}:${o.controller}:${o.name}`).sort();
    expect(list).toEqual([
      '0:0:SYNTHETIC Elf',
      '0:0:SYNTHETIC Goblin',
      '1:1:SYNTHETIC Elf',
      '1:1:SYNTHETIC Goblin',
    ]);
    g.expect.invariants();
  });
});

// Desynchronization: "Return each nonland permanent that's not historic to its owner's hand. (Artifacts, legendaries, and Sagas are historic.)"
// Pins: CR 700.6 (historic), CR 400.3 (to its owner's hand).
describe('Desynchronization', () => {
  const DESYNC = real('Desynchronization');
  const legend = parsed('SYNTHETIC Legend', 'Legendary Creature — Bear', '', {
    power: '1',
    toughness: '1',
  });
  const trinket = parsed('SYNTHETIC Trinket', 'Artifact', '');
  const aura = parsed('SYNTHETIC Shrine', 'Enchantment', '');
  test('a Saga is historic too: the filter leaves out all three kinds (CR 700.6)', () => {
    const text = JSON.stringify(DESYNC.faces[0]?.spell);
    expect(text).toContain('"notSubtypes":["Saga"]');
    expect(text).toContain('"notSupertypes":["legendary"]');
    expect(text).toContain('"notTypes":["land","artifact"]');
  });

  test('only the nonland permanents that are not historic return, each to its owner (CR 700.6)', () => {
    const g = scenario()
      .define(DESYNC)
      .define(legend)
      .define(trinket)
      .define(aura)
      .seat(0)
      .library('Island', { count: 4 })
      .battlefield('Island', 'Island', 'Island', 'Island', legend.name, aura.name)
      .hand(DESYNC.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield('Forest', trinket.name, 'Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(DESYNC.name, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 1 });
    g.expect.zone(aura.name, 'hand', { seat: 0 });
    g.expect.zone(legend.name, 'battlefield', { seat: 0 });
    g.expect.zone(trinket.name, 'battlefield', { seat: 1 });
    g.expect.zone('Forest', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });
});

/** The name of the card on top of the seat's library. */
const topCard = (g: { state: GameState }, seat: number): string => {
  const id = g.state.seats[seat]?.library[0];
  const card = id === undefined ? null : g.state.objects[id]?.card;
  if (card === null || card === undefined) return '';
  const at = g.state.cards[card]?.definition;
  return at === undefined ? '' : (g.state.definitions[at]?.name ?? '');
};

// Scheming Symmetry: "Choose two target players. Each of them searches their library for a card, then shuffles and puts that card on top."
// Pins: CR 115.3 (two different targets), CR 701.23, 701.24b (the card found is left out of the shuffle and put on top), CR 101.4 (in turn order).
describe('Scheming Symmetry', () => {
  const SYMMETRY = real('Scheming Symmetry');
  test('two targeted players each find a card and put it on top of their library (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(SYMMETRY)
      .seat(0)
      .library('Swamp', 'Swamp', 'Swamp', 'Grizzly Bears')
      .battlefield('Swamp')
      .hand(SYMMETRY.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Island', 'Island', 'Island', 'Llanowar Elves')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SYMMETRY.name, { targets: [{ player: 0 }, { player: 2 }], pay: true });
    g.passAll();
    g.act(0).chooseCards('Grizzly Bears');
    g.act(2).chooseCards('Llanowar Elves');
    g.passAll();
    expect(topCard(g, 0)).toBe('Grizzly Bears');
    expect(topCard(g, 2)).toBe('Llanowar Elves');
    expect(topCard(g, 1)).toBe('Forest');
    g.expect.invariants();
  });
});

// Varragoth, Bloodsky Sire: "Boast — {1}{B}: Target player searches their library for a card, then shuffles and puts that card on top."
// Pins: CR 702.142a (Boast: only after attacking, once a turn), CR 701.23, 701.24b.
describe('Varragoth, Bloodsky Sire', () => {
  const VARRAGOTH = real('Varragoth, Bloodsky Sire');
  test('after it attacks, the targeted player puts a card of their library on top; only once', () => {
    const g = scenario()
      .define(VARRAGOTH)
      .seat(0)
      .library('Swamp', 'Swamp', 'Grizzly Bears')
      .battlefield(VARRAGOTH.name, 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    const activate = () => g.act(0).try.activate(VARRAGOTH.name);
    expect(activate().ok).toBe(false);
    g.advanceTo('declareAttackers');
    g.act(0).attack(VARRAGOTH.name);
    g.act(0).activate(VARRAGOTH.name, { pay: true, targets: [{ player: 0 }] });
    g.passAll();
    g.act(0).chooseCards('Grizzly Bears');
    g.passAll();
    expect(topCard(g, 0)).toBe('Grizzly Bears');
    expect(activate().ok).toBe(false);
    g.expect.invariants();
  });
});

// Demonic Counsel: "Search your library for a Demon card, reveal it, put it into your hand, then shuffle. Delirium — If there are four or more card types among cards in your
// graveyard, instead search your library for any card, put it into your hand, then shuffle."
// Pins: CR 608.2c (the condition is read as the spell resolves), CR 701.23b (a quality may be failed), CR 701.23d (any card must be found), CR 207.2c (delirium is an ability word).
describe('Demonic Counsel', () => {
  const COUNSEL = real('Demonic Counsel');
  const demon = parsed('SYNTHETIC Demon', 'Creature — Demon', '', { power: '1', toughness: '1' });
  const bolt = parsed('SYNTHETIC Jolt', 'Instant', 'You gain 1 life.');
  const hex = parsed('SYNTHETIC Rite', 'Sorcery', 'You gain 1 life.');
  const board = (graveyard: string[]) =>
    scenario()
      .define(COUNSEL)
      .define(demon)
      .define(bolt)
      .define(hex)
      .seat(0)
      .library('Swamp', 'Grizzly Bears', demon.name)
      .graveyard(...graveyard)
      .battlefield('Swamp', 'Swamp')
      .hand(COUNSEL.name)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();

  test('with fewer than four card types only a Demon card can be found', () => {
    const g = board(['Forest', 'Grizzly Bears', bolt.name]);
    g.act(0).cast(COUNSEL.name, { pay: true });
    g.passAll();
    expect(() => g.act(0).chooseCards('Grizzly Bears')).toThrow();
    g.act(0).chooseCards(demon.name);
    g.passAll();
    g.expect.zone(demon.name, 'hand', { seat: 0 });
  });

  test('with four card types any card can be found, and one must be', () => {
    const g = board(['Forest', 'Grizzly Bears', bolt.name, hex.name]);
    g.act(0).cast(COUNSEL.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    expect(() => g.act(0).chooseCards()).toThrow();
    g.act(0).chooseCards('Swamp');
    g.passAll();
    g.expect.zone('Swamp', 'hand', { seat: 0 });
    g.expect.invariants();
  });
});

// Cultivator Colossus: "When this creature enters, you may put a land card from your hand onto the battlefield tapped. If you do, draw a card and repeat this process."
// Pins: CR 608.2c (the process again while the offer is taken), CR 608.2d (the offer and the card chosen as it resolves), CR 305.4 (putting a land is not playing it),
// CR 604.3 (power and toughness count the lands).
describe('Cultivator Colossus', () => {
  const COLOSSUS = real('Cultivator Colossus');
  const board = (hand: string[]) =>
    scenario()
      .define(COLOSSUS)
      .seat(0)
      .library('Forest', 'Grizzly Bears', 'Grizzly Bears')
      .battlefield(...Array.from({ length: 7 }, () => 'Forest'))
      .hand(COLOSSUS.name, ...hand)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
  const lands = (g: ReturnType<typeof board>) =>
    getView(g.state, 0).battlefield.filter((o) => o.types.includes('land'));
  const enter = (g: ReturnType<typeof board>) => {
    g.act(0).cast(COLOSSUS.name, { pay: true });
    g.passAll();
  };

  test('each land put draws a card, and a drawn land can be put next', () => {
    const g = board(['Island']);
    enter(g);
    g.act(0).accept();
    g.act(0).accept();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).decline();
    g.passAll();
    expect(lands(g)).toHaveLength(9);
    expect(lands(g).filter((o) => o.tapped).length).toBeGreaterThanOrEqual(2);
    expect((getView(g.state, 0).seats[0]?.hand ?? []).map((o) => o.name)).toEqual([
      'Grizzly Bears',
    ]);
    g.expect.invariants();
  });

  test('declining ends the process with no card drawn', () => {
    const g = board(['Island']);
    enter(g);
    g.act(0).decline();
    g.passAll();
    expect(lands(g)).toHaveLength(7);
    expect((getView(g.state, 0).seats[0]?.hand ?? []).map((o) => o.name)).toEqual(['Island']);
  });

  test('with no land card in hand nothing is put and nothing drawn', () => {
    const g = board([]);
    enter(g);
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.passAll();
    expect(lands(g)).toHaveLength(7);
    expect(getView(g.state, 0).seats[0]?.hand ?? []).toHaveLength(0);
    g.expect.invariants();
  });
});

// Monster Manual // Zoological Study: "{1}{G}, {T}: You may put a creature card from your hand onto the battlefield." // "Mill five cards, then return a creature card milled this
// way to your hand. (Then exile this card. You may cast the artifact later from exile.)"
// Pins: CR 701.17a, 608.2c (the creature card is one of the five milled), CR 715.3d (the card is exiled on an adventure).
describe('Monster Manual // Zoological Study', () => {
  const MANUAL = real('Monster Manual // Zoological Study');
  const board = (library: string[]) =>
    scenario()
      .define(MANUAL)
      .seat(0)
      .library(...library)
      .graveyard('Grizzly Bears')
      .battlefield('Forest', 'Forest', 'Forest')
      .hand(MANUAL.name)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();

  test('a creature card among the five milled returns to hand, and not one that was there before', () => {
    const g = board(['Forest', 'Llanowar Elves', 'Forest', 'Forest', 'Forest']);
    g.act(0).cast(MANUAL.name, { face: 1, pay: true });
    g.passAll();
    const hand = (getView(g.state, 0).seats[0]?.hand ?? []).map((o) => o.name);
    expect(hand).toEqual(['Llanowar Elves']);
    g.expect.zone(MANUAL.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('with no creature card milled nothing returns, and the spell still finishes', () => {
    const g = board(['Forest', 'Forest', 'Forest', 'Forest', 'Forest']);
    g.act(0).cast(MANUAL.name, { face: 1, pay: true });
    g.passAll();
    expect(getView(g.state, 0).seats[0]?.hand ?? []).toHaveLength(0);
    g.expect.zone(MANUAL.name, 'exile', { seat: 0 });
  });
});

// Teferi's Puzzle Box: "At the beginning of each player's draw step, that player puts the cards in their hand on the bottom of their library in any order, then draws that many cards."
// Pins: CR 504.1, 504.2 (the draw comes first, then the trigger), CR 401.4 (the owner orders the cards), CR 121.1.
describe("Teferi's Puzzle Box", () => {
  const BOX = real("Teferi's Puzzle Box");
  const board = () =>
    scenario({ seats: 3 })
      .define(BOX)
      .seat(0)
      .battlefield(BOX.name)
      .library('Plains', { count: 4 })
      .seat(1)
      .hand('Grizzly Bears', 'Forest')
      .library('Island', 'Mountain', 'Mountain', 'Mountain', 'Swamp')
      .seat(2)
      .library('Island', { count: 4 })
      .at('upkeep', { active: 1 })
      .build();
  const names = (g: ReturnType<typeof board>) =>
    (getView(g.state, 1).seats[1]?.hand ?? []).map((o) => o.name).sort();

  test('the player whose draw step it is bottoms their whole hand in their order and draws as many', () => {
    const g = board();
    g.passAll();
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).chooseCards('Grizzly Bears', 'Forest', 'Island');
    g.passAll();
    expect(names(g)).toEqual(['Mountain', 'Mountain', 'Mountain']);
    expect(topCard(g, 1)).toBe('Swamp');
    g.expect.invariants();
  });
});

// Smuggler's Surprise: spree. "{2} — Mill four cards. You may put up to two creature and/or land cards from among the milled cards into your hand. {4}{G} — You may put up to two
// creature cards from your hand onto the battlefield. {1} — Creatures you control with power 4 or greater gain hexproof and indestructible until end of turn."
// Pins: CR 702.172 (Spree), CR 701.17a (Mill), CR 608.2c (the modes in printed order).
describe("Smuggler's Surprise", () => {
  const SURPRISE = real("Smuggler's Surprise");
  const giant = parsed('SYNTHETIC Giant', 'Creature — Giant', '', { power: '4', toughness: '4' });
  const bolt = parsed('SYNTHETIC Jolt', 'Instant', 'You gain 1 life.');

  test('all three modes: the milled creature and land are taken, a creature card is put down and the big one is protected', () => {
    const g = scenario()
      .define(SURPRISE)
      .define(giant)
      .define(bolt)
      .seat(0)
      .library(giant.name, bolt.name, 'Island', 'Grizzly Bears', 'Forest')
      .battlefield(...Array.from({ length: 9 }, () => 'Forest'))
      .hand(SURPRISE.name)
      .seat(1)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SURPRISE.name, { modes: [0, 1, 2], pay: true });
    g.passAll();
    g.act(0).chooseCards(giant.name, 'Island');
    g.act(0).chooseCards(giant.name);
    g.passAll();
    const big = getView(g.state, 0).battlefield.find((o) => o.name === giant.name);
    expect(big?.keywords).toEqual(expect.arrayContaining(['hexproof', 'indestructible']));
    const hand = (getView(g.state, 0).seats[0]?.hand ?? []).map((o) => o.name);
    expect(hand).toEqual(['Island']);
    g.expect.zone(bolt.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });
});

// Winds of Abandon: "Exile target creature you don't control. For each creature exiled this way, its controller searches their library for a basic land card. Those players put those
// cards onto the battlefield tapped, then shuffle. Overload {4}{W}{W}". Pins: CR 702.96 (Overload), CR 701.23 (Search), CR 101.4.
describe('Winds of Abandon', () => {
  const WINDS = real('Winds of Abandon');
  const board = (lands: number) =>
    scenario({ seats: 3 })
      .define(WINDS)
      .seat(0)
      .battlefield(...Array.from({ length: lands }, () => 'Plains'), 'Grizzly Bears')
      .hand(WINDS.name)
      .seat(1)
      .battlefield('Grizzly Bears', 'Grizzly Bears')
      .library('Island', 'Forest', 'Swamp', 'Mountain')
      .seat(2)
      .battlefield('Grizzly Bears')
      .library('Island', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
  const permanents = (g: ReturnType<typeof board>, seat: number) =>
    getView(g.state, 0)
      .battlefield.filter((o) => o.controller === seat)
      .map((o) => o.name)
      .sort();

  test('overloaded: each player gets a tapped basic land for each creature of theirs exiled, and you none', () => {
    const g = board(6);
    g.act(0).cast(WINDS.name, { alternative: 'overload', pay: true });
    g.passAll();
    g.act(1).chooseCards('Island', 'Forest');
    g.act(2).chooseCards('Forest');
    g.passAll();
    expect(permanents(g, 1)).toEqual(['Forest', 'Island']);
    expect(permanents(g, 2)).toEqual(['Forest']);
    expect(permanents(g, 0)).toContain('Grizzly Bears');
    expect(getView(g.state, 0).battlefield.filter((o) => o.controller !== 0 && !o.tapped)).toEqual(
      [],
    );
    g.expect.invariants();
  });

  test('cast normally: only the controller of the one exiled creature searches', () => {
    const g = board(2);
    g.act(0).cast(WINDS.name, { pay: true, targets: [{ name: 'Grizzly Bears', seat: 2 }] });
    g.passAll();
    g.act(2).chooseCards('Island');
    g.passAll();
    expect(permanents(g, 2)).toEqual(['Island']);
    expect(permanents(g, 1)).toEqual(['Grizzly Bears', 'Grizzly Bears']);
    g.expect.invariants();
  });
});

// Parting Gust: "Gift a tapped Fish. Exile target nontoken creature. If the gift wasn't promised, return that card to the battlefield under its
// owner's control with a +1/+1 counter on it at the beginning of the next end step." Pins: CR 702.174 (Gift), CR 603.7 (delayed triggers), CR 122.6.
describe('Parting Gust', () => {
  const GUST = real('Parting Gust');
  const board = () =>
    scenario()
      .define(GUST)
      .seat(0)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .hand(GUST.name)
      .seat(1)
      .battlefield('Grizzly Bears')
      .at('precombatMain', { active: 0 })
      .build();
  const bears = (g: ReturnType<typeof board>) =>
    getView(g.state, 0).battlefield.filter((o) => o.name === 'Grizzly Bears');

  test('without the gift the creature returns at the next end step with a counter', () => {
    const g = board();
    g.act(0).cast(GUST.name, { gift: false, pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    expect(bears(g)).toEqual([]);
    g.advanceTo('end');
    g.passAll();
    expect(bears(g).map((o) => [o.controller, o.power, o.toughness])).toEqual([[1, 3, 3]]);
    g.expect.invariants();
  });

  test('with the gift promised the opponent gets a tapped Fish and the creature stays exiled', () => {
    const g = board();
    g.act(0).cast(GUST.name, { gift: true, pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    const fish = getView(g.state, 0).battlefield.filter((o) => o.controller === 1);
    expect(fish.map((o) => [o.name, o.tapped, o.power])).toEqual([['Fish', true, 1]]);
    g.advanceTo('end');
    g.passAll();
    expect(bears(g)).toEqual([]);
    g.expect.invariants();
  });
});

// Praetor's Grasp: "Search target opponent's library for a card and exile it face down. Then that player shuffles. You may play that card for as long as it remains exiled."
// Pins: CR 701.23a, 406.3 (face down, only the searcher may look), CR 601.2 (it is cast with its cost, from exile).
describe("Praetor's Grasp", () => {
  const GRASP = real("Praetor's Grasp");
  const board = () =>
    scenario({ seats: 3 })
      .define(GRASP)
      .seat(0)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Forest', 'Forest', 'Forest')
      .hand(GRASP.name)
      .seat(2)
      .library('Island', 'Grizzly Bears', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
  const exiled = (g: ReturnType<typeof board>, viewer: number) =>
    getView(g.state, viewer).exile.map((o) => [o.name, o.owner]);

  test('the card is found in the chosen library, hidden from the others, and can be cast later', () => {
    const g = board();
    g.act(0).cast(GRASP.name, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.act(0).chooseCards({ name: 'Grizzly Bears', seat: 2 });
    expect(exiled(g, 0)).toEqual([['Grizzly Bears', 2]]);
    expect(exiled(g, 1).map(([n]) => n)).not.toContain('Grizzly Bears');
    expect(exiled(g, 2).map(([n]) => n)).not.toContain('Grizzly Bears');
    g.act(0).cast({ name: 'Grizzly Bears', seat: 2 }, { pay: true });
    g.passAll();
    const bears = getView(g.state, 0).battlefield.find((o) => o.name === 'Grizzly Bears');
    expect(bears?.controller).toBe(0);
    g.expect.invariants();
  });
});

// Hoarding Broodlord: "Convoke. Flying. When this creature enters, search your library for a card, exile it face down, then shuffle. For as long as that card remains exiled, you may
// play it. Spells you cast from exile have convoke." Pins: CR 406.3, CR 702.51a (Convoke), CR 613.1f.
describe('Hoarding Broodlord', () => {
  const LORD = real('Hoarding Broodlord');
  const bears = { name: 'Grizzly Bears' };

  test('the card found is exiled face down, played from exile, and paid for with convoke', () => {
    const g = scenario({ seats: 3 })
      .define(LORD)
      .seat(0)
      .battlefield(...Array.from({ length: 8 }, () => 'Swamp'), 'Forest', 'Llanowar Elves')
      .hand(LORD.name)
      .library('Island', bears.name, 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(LORD.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(bears.name);
    expect(getView(g.state, 0).exile.map((o) => o.name)).toEqual([bears.name]);
    expect(getView(g.state, 1).exile.map((o) => o.name)).not.toContain(bears.name);
    g.act(0).cast({ name: bears.name, zone: 'exile' });
    expect(g.state.pending?.kind).toBe('choosePayOptions');
    g.act(0).choose({
      kind: 'choosePayOptions',
      objects: [g.id({ name: LORD.name, zone: 'battlefield', seat: 0 })],
    });
    if (g.state.pending?.kind === 'payMana') g.act(0).payAuto();
    g.passAll();
    const onField = getView(g.state, 0).battlefield.filter((o) => o.controller === 0);
    expect(onField.map((o) => o.name)).toContain(bears.name);
    expect(onField.find((o) => o.name === LORD.name)?.tapped).toBe(true);
    g.expect.invariants();
  });

  test('a spell cast from the hand has no convoke', () => {
    const g = scenario()
      .define(LORD)
      .seat(0)
      .battlefield(LORD.name, 'Forest', 'Forest')
      .hand(bears.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(bears.name);
    expect(g.state.pending?.kind).not.toBe('choosePayOptions');
  });
});
