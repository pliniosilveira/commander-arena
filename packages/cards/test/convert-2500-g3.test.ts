// The last cards of the top 2,500, group 3: library search and reveal. Each card is the real text of the golden corpus, played through applyAction.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed } from './convert-grammar-helpers';

const creature = (name: string, manaCost: string) =>
  parsed(name, 'Creature — Bear', '', { power: '1', toughness: '1', manaCost });
const one = creature('SYNTHETIC One', '{G}');
const two = creature('SYNTHETIC Two', '{1}{G}');
const three = creature('SYNTHETIC Three', '{2}{G}');

const offeredName = (g: ReturnType<ReturnType<typeof scenario>['build']>, id: string): string => {
  const card = g.state.objects[id as `o${number}`]?.card;
  return card == null
    ? id
    : (g.state.definitions[g.state.cards[card]?.definition ?? -1]?.name ?? id);
};

const offered = (g: ReturnType<ReturnType<typeof scenario>['build']>): string[] => {
  const d = g.state.pending;
  expect(d?.kind).toBe('chooseCards');
  if (d?.kind !== 'chooseCards') return [];
  return (d.legal ?? []).map((id) => offeredName(g, id)).sort();
};

describe('Birthing Pod', () => {
  const POD = real('Birthing Pod');
  const board = () =>
    scenario({ seats: 3 })
      .define(POD)
      .define(one)
      .define(two)
      .define(three)
      .seat(0)
      .library(one.name, two.name, three.name)
      .battlefield(POD.name, one.name, 'Forest', 'Forest')
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();

  test('finds only a creature card with mana value exactly one more than the sacrificed creature', () => {
    const g = board();
    g.act(0).activate(POD.name).pay();
    g.passAll();
    expect(offered(g)).toEqual(['SYNTHETIC Two']);
    g.act(0).chooseCards(two.name);
    g.expect.zone(two.name, 'battlefield');
    g.expect.zone(one.name, 'graveyard');
    g.expect.invariants();
  });
});

describe('Neoform', () => {
  const NEOFORM = real('Neoform');
  test('the card found enters with an additional +1/+1 counter (CR 122.6)', () => {
    const g = scenario({ seats: 4 })
      .define(NEOFORM)
      .define(one)
      .define(two)
      .define(three)
      .seat(0)
      .library(one.name, two.name, three.name)
      .battlefield(two.name, 'Forest', 'Island')
      .hand(NEOFORM.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(NEOFORM.name, { pay: true });
    g.passAll();
    expect(offered(g)).toEqual(['SYNTHETIC Three']);
    g.act(0).chooseCards(three.name);
    g.expect.pt(three.name, 2, 2);
    g.expect.invariants();
  });
});

describe('Hermit Druid', () => {
  const DRUID = real('Hermit Druid');
  const board = (...library: string[]) =>
    scenario({ seats: 3 })
      .define(DRUID)
      .define(one)
      .seat(0)
      .library(...library)
      .battlefield(DRUID.name, 'Forest')
      .seat(1)
      .library('Island', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();

  test('the first basic land goes to the hand, every other card revealed to the graveyard (CR 701.20)', () => {
    const g = board(one.name, one.name, 'Swamp', one.name);
    g.act(0).activate(DRUID.name).pay();
    g.passAll();
    g.expect.zone('Swamp', 'hand');
    expect(g.state.seats[0]?.graveyard).toHaveLength(2);
    expect(g.state.seats[0]?.library).toHaveLength(1);
    g.expect.invariants();
  });

  test('a library with no basic land is revealed to its end and all of it goes to the graveyard', () => {
    const g = board(one.name, one.name);
    g.act(0).activate(DRUID.name).pay();
    g.passAll();
    expect(g.state.seats[0]?.graveyard).toHaveLength(2);
    expect(g.state.seats[0]?.library).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('Winds of Change', () => {
  const WINDS = real('Winds of Change');
  test('each player draws as many cards as they shuffled away (3 seats)', () => {
    const g = scenario({ seats: 3 })
      .define(WINDS)
      .define(one)
      .seat(0)
      .library('Swamp', { count: 9 })
      .battlefield('Mountain')
      .hand(WINDS.name, one.name, one.name)
      .seat(1)
      .library('Forest', { count: 9 })
      .hand('Forest', 'Forest', 'Forest', 'Forest')
      .seat(2)
      .library('Island', { count: 9 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(WINDS.name, { pay: true });
    g.passAll();
    expect(g.state.seats.map((s) => s.hand.length)).toEqual([2, 4, 0]);
    expect(g.state.seats.map((s) => s.library.length)).toEqual([9, 9, 9]);
    g.expect.invariants();
  });
});

describe('Turntimber Symbiosis', () => {
  const TURNTIMBER = real('Turntimber Symbiosis // Turntimber, Serpentine Wood');
  const big = creature('SYNTHETIC Big', '{4}{G}');
  const board = () =>
    scenario({ seats: 3 })
      .define(TURNTIMBER)
      .define(three)
      .define(big)
      .seat(0)
      .library(three.name, big.name, 'Forest', 'Forest')
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .hand(TURNTIMBER.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();

  test('a creature with mana value 3 or less enters with three +1/+1 counters (CR 202.3)', () => {
    const g = board();
    g.act(0).cast(TURNTIMBER.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(three.name);
    g.expect.pt(three.name, 4, 4);
    expect(g.state.seats[0]?.library).toHaveLength(3);
    g.expect.invariants();
  });

  test('a bigger creature enters with none', () => {
    const g = board();
    g.act(0).cast(TURNTIMBER.name, { pay: true });
    g.passAll();
    g.act(0).chooseCards(big.name);
    g.expect.pt(big.name, 1, 1);
    g.expect.invariants();
  });
});

const attackUntilDamage = (g: ReturnType<ReturnType<typeof scenario>['build']>, name: string) => {
  g.advanceTo('declareAttackers');
  g.act(0).attack(name, { player: 1 });
  for (let i = 0; i < 30 && g.state.pending?.kind !== 'chooseCards'; i += 1) {
    const d = g.state.pending;
    if (d?.kind === 'declareBlockers') g.act(d.seat).noBlocks();
    else if (d?.kind === 'priority') g.passAll();
    else break;
  }
};

describe("Gishath, Sun's Avatar", () => {
  const GISHATH = real("Gishath, Sun's Avatar");
  const dino = parsed('SYNTHETIC Dino', 'Creature — Dinosaur', '', { power: '2', toughness: '2' });
  test('reveals as many cards as the damage and puts any number of Dinosaurs onto the battlefield', () => {
    const g = scenario({ seats: 3 })
      .define(GISHATH)
      .define(dino)
      .define(one)
      .seat(0)
      .library(dino.name, one.name, dino.name, 'Forest', 'Forest', 'Forest', 'Forest', dino.name)
      .battlefield(GISHATH.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    attackUntilDamage(g, GISHATH.name);
    expect(offered(g)).toEqual(['SYNTHETIC Dino', 'SYNTHETIC Dino']);
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') g.act(0).chooseCards(...(d.legal ?? []));
    const dinos = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && offeredName(g, o.id) === 'SYNTHETIC Dino',
    );
    expect(dinos).toHaveLength(2);
    expect(g.state.seats[0]?.library).toHaveLength(6);
    g.expect.invariants();
  });
});

describe('Ojer Kaslem, Deepest Growth', () => {
  const OJER = real('Ojer Kaslem, Deepest Growth // Temple of Cultivation');
  test('puts at most one creature card and one land card (CR 608.2d)', () => {
    const g = scenario({ seats: 4 })
      .define(OJER)
      .define(one)
      .define(two)
      .seat(0)
      .library(one.name, two.name, 'Forest', 'Island', 'Forest', 'Forest', 'Forest')
      .battlefield(OJER.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    attackUntilDamage(g, OJER.name);
    expect(offered(g)).toEqual(['SYNTHETIC One', 'SYNTHETIC Two']);
    g.act(0).chooseCards(two.name);
    expect(offered(g)).toEqual(['Forest', 'Forest', 'Forest', 'Island']);
    g.act(0).chooseCards('Island');
    g.expect.zone(two.name, 'battlefield');
    g.expect.zone('Island', 'battlefield');
    g.expect.zone(one.name, 'library');
    g.expect.invariants();
  });
});

describe('Intuition', () => {
  const INTUITION = real('Intuition');
  const board = (...library: string[]) =>
    scenario({ seats: 3 })
      .define(INTUITION)
      .define(one)
      .define(two)
      .define(three)
      .seat(0)
      .library(...library)
      .battlefield('Island', 'Island', 'Island')
      .hand(INTUITION.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();

  test('three cards are found; the targeted opponent gives one to your hand, the rest go to the graveyard', () => {
    const g = board(one.name, two.name, three.name, 'Forest');
    g.act(0).cast(INTUITION.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' ? [d.min, d.max] : null).toEqual([3, 3]);
    g.act(0).chooseCards(one.name, two.name, three.name);
    expect(g.state.pending?.seat).toBe(2);
    const pick = g.state.pending;
    const found = pick?.kind === 'chooseCards' ? (pick.legal ?? []) : [];
    const chosen = found.find((id) => offeredName(g, id) === two.name);
    g.act(2).chooseCards(chosen ?? '');
    g.expect.zone(two.name, 'hand');
    g.expect.zone(one.name, 'graveyard');
    g.expect.zone(three.name, 'graveyard');
    g.expect.invariants();
  });

  test('a library with one card gives it to your hand with nobody asked', () => {
    const g = board(one.name);
    g.act(0).cast(INTUITION.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.act(0).chooseCards(one.name);
    g.expect.zone(one.name, 'hand');
    g.expect.invariants();
  });
});

describe('Overlord of the Balemurk', () => {
  const OVERLORD = real('Overlord of the Balemurk');
  const avatar = parsed('SYNTHETIC Avatar', 'Creature — Avatar', '', {
    power: '1',
    toughness: '1',
  });
  const walker = parsed('SYNTHETIC Walker', 'Legendary Planeswalker — Jace', '', { loyalty: '3' });
  test('mills four, then may return a non-Avatar creature or a planeswalker card, from any time', () => {
    const g = scenario({ seats: 3 })
      .define(OVERLORD)
      .define(avatar)
      .define(walker)
      .define(one)
      .seat(0)
      .library(avatar.name, walker.name, 'Forest', 'Forest', 'Forest')
      .graveyard(one.name)
      .battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp')
      .hand(OVERLORD.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(OVERLORD.name, { pay: true });
    for (let i = 0; i < 6 && g.state.pending?.kind !== 'chooseCards'; i += 1) g.passAll();
    expect(offered(g)).toEqual(['SYNTHETIC One', 'SYNTHETIC Walker']);
    g.act(0).chooseCards(walker.name);
    g.expect.zone(walker.name, 'hand');
    g.expect.invariants();
  });
});

describe('Starfall Invocation', () => {
  const STARFALL = real('Starfall Invocation');
  const board = (seats = 3) =>
    scenario({ seats })
      .define(STARFALL)
      .define(one)
      .define(two)
      .define(three)
      .seat(0)
      .library('Forest', { count: 4 })
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', one.name, two.name)
      .hand(STARFALL.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .battlefield(three.name)
      .seat(seats - 1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();

  test('with the gift promised, one of your own destroyed creatures comes back', () => {
    const g = board();
    g.act(0).cast(STARFALL.name, { gift: true, pay: true });
    g.passAll();
    expect(offered(g)).toEqual(['SYNTHETIC One', 'SYNTHETIC Two']);
    g.act(0).chooseCards(two.name);
    g.expect.zone(two.name, 'battlefield');
    g.expect.zone(one.name, 'graveyard');
    g.expect.zone(three.name, 'graveyard');
    g.expect.invariants();
  });

  test('without the gift, nothing comes back', () => {
    const g = board(2);
    g.act(0).cast(STARFALL.name, { gift: false, pay: true });
    g.passAll();
    g.expect.zone(two.name, 'graveyard');
    g.expect.zone(one.name, 'graveyard');
    g.expect.invariants();
  });
});

describe('Wild Magic Surge', () => {
  const SURGE = real('Wild Magic Surge');
  const relic = parsed('SYNTHETIC Relic', 'Artifact', '', {});
  test('the controller of the destroyed permanent reveals to one that shares a type, and the rest go to the bottom', () => {
    const g = scenario({ seats: 3 })
      .define(SURGE)
      .define(relic)
      .define(one)
      .define(two)
      .seat(0)
      .library('Forest', { count: 4 })
      .battlefield('Mountain', 'Mountain')
      .hand(SURGE.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Forest', relic.name, two.name, 'Forest')
      .battlefield(one.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SURGE.name, { targets: [one.name], pay: true });
    g.passAll();
    g.expect.zone(one.name, 'graveyard');
    g.expect.zone(two.name, 'battlefield');
    g.expect.zone(relic.name, 'library');
    g.expect.invariants();
  });
});

describe('Karn, the Great Creator', () => {
  const KARN = real('Karn, the Great Creator');
  const relic = parsed('SYNTHETIC Relic', 'Artifact', '', {});
  test('a card exiled face down is no candidate', () => {
    const g = scenario({ seats: 2 })
      .define(KARN)
      .define(relic)
      .seat(0)
      .library('Forest', { count: 4 })
      .exile(relic.name)
      .battlefield(KARN.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
    const id = g.state.exile[0];
    if (id === undefined) throw new Error('nothing in exile');
    // The builder has no face-down exile: set the engine's flag on the card (CR 406.3).
    Object.assign(g.state.objects[id] as object, { exiledFaceDown: true });
    g.act(0).activate(KARN.name, { ability: 2 });
    g.passAll();
    g.expect.zone(relic.name, 'exile');
    expect(g.state.pending?.kind).toBe('priority');
  });

  test('-2 puts a face-up artifact card you own in exile into your hand, not another card or another owner', () => {
    const g = scenario({ seats: 3 })
      .define(KARN)
      .define(relic)
      .define(one)
      .seat(0)
      .library('Forest', { count: 4 })
      .exile(relic.name, one.name)
      .battlefield(KARN.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .exile(relic.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(KARN.name, { ability: 2 });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind === 'chooseCards' ? d.legal.length : null).toBe(1);
    g.act(0).chooseCards(relic.name);
    g.expect.zone(relic.name, 'hand', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Eladamri, Korvecdal', () => {
  const ELADAMRI = real('Eladamri, Korvecdal');
  const spell = parsed('SYNTHETIC Spell', 'Sorcery', 'Draw a card.', { manaCost: '{U}' });
  const four = creature('SYNTHETIC Four', '{G}');
  const board = (top: string) =>
    scenario({ seats: 3 })
      .define(ELADAMRI)
      .define(four)
      .define(one)
      .define(two)
      .define(three)
      .define(spell)
      .seat(0)
      .library(top, 'Forest', 'Forest')
      .battlefield(ELADAMRI.name, one.name, two.name, 'Forest')
      .hand(three.name)
      .seat(1)
      .library('Forest', { count: 4 })
      .seat(2)
      .library('Forest', { count: 4 })
      .at('precombatMain', { active: 0 })
      .build();
  const run = (g: ReturnType<typeof board>, source: string) => {
    g.act(0).activate(ELADAMRI.name, { ability: 2, pay: true });
    g.passAll();
    g.act(0).chooseOption(source);
    g.expect.tapped(one.name);
    g.expect.tapped(two.name);
  };

  test('the top card revealed enters if it is a creature card', () => {
    const g = board(four.name);
    run(g, 'the top card of your library');
    g.expect.zone(four.name, 'battlefield', { seat: 0 });
    g.expect.zone(three.name, 'hand');
    g.expect.invariants();
  });

  test('a top card that is no creature card stays on top', () => {
    const g = board(spell.name);
    run(g, 'the top card of your library');
    g.expect.zone(spell.name, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('a creature card of the hand can be chosen instead', () => {
    const g = board(spell.name);
    run(g, 'a creature card from your hand');
    g.expect.zone(three.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});
