// From Cute to Brute deck, group C (library looks, searches and reveals). The cards are SYNTHETIC: their names are made up and the abilities carry the wording the deck support issue gave
// for the real cards (the real cards are not in the golden corpus yet, so their Oracle text is not copied from here). Each goes through the grammar with no override, is defined in an
// engine scenario and is played through applyAction, so the nodes the parser writes for the wording are what the engine runs. Pins: CR 701.20 (reveal, look), CR 401.4 (the rest on the
// bottom), CR 205.3d and 205.4 (non-Human, legendary), CR 608.2g (cast during resolution), CR 701.23 (search), CR 303.4f (an Aura found enters attached), CR 105.2 (colors among),
// CR 701.27 (transform), CR 701.26a (tap).
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

function golden(
  name: string,
  typeLine: string,
  oracleText: string,
  stats: { power: string; toughness: string } | null,
  colors: readonly string[] = [],
  manaCost = '{1}',
): GoldenCard {
  return {
    oracleId: null,
    name,
    layout: 'normal',
    colorIdentity: [...colors],
    edhrecRank: null,
    faces: [
      {
        name,
        manaCost,
        typeLine,
        oracleText,
        power: stats?.power ?? null,
        toughness: stats?.toughness ?? null,
        loyalty: null,
        defense: null,
        colors: [...colors],
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
}

function imported(card: GoldenCard): CardDefinition {
  const result = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(result.support.unparsed, card.name).toEqual([]);
  expect(result.support.status, card.name).toBe('supported');
  return result.definition;
}

const STATS = { power: '2', toughness: '2' };
const LEGEND_TYPES = 'Legendary Creature — Elf';

/** A SYNTHETIC creature of the library, with the types and mana cost the test needs. */
function body(name: string, typeLine: string, manaCost: string, colors: readonly string[] = ['G']) {
  return imported(golden(name, typeLine, '', { power: '1', toughness: '1' }, colors, manaCost));
}

describe('look at the top cards, take a legendary creature card into your hand', () => {
  const SEEKER = 'SYNTHETIC Kinship Seeker';
  const LEGEND = 'SYNTHETIC Library Legend';
  const COMMON = 'SYNTHETIC Library Common';
  const seeker = imported(
    golden(
      SEEKER,
      'Legendary Creature — God',
      '{1}{G}, {T}: Look at the top six cards of your library. You may reveal a legendary creature card from among them and put it into your hand. Put the rest on the bottom of your library in a random order.',
      STATS,
      ['G'],
      '{2}{G}',
    ),
  );

  test('the nodes are valid, and the filter says the supertype', () => {
    expect(validateCard(seeker)).toEqual([]);
    expect(JSON.stringify(seeker.faces[0]?.abilities)).toContain('"supertypes":["legendary"]');
  });

  test('only the legendary creature card may be taken, and it is revealed', () => {
    const g = scenario()
      .define(seeker)
      .define(body(LEGEND, LEGEND_TYPES, '{G}'))
      .define(body(COMMON, 'Creature — Elf', '{G}'))
      .seat(0)
      .library(COMMON, LEGEND, 'Plains', 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield('Forest', 'Forest', SEEKER)
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(SEEKER, { pay: true });
    g.passAll();
    const offered = g.state.pending;
    if (offered?.kind !== 'chooseCards')
      throw new Error(`expected chooseCards, got ${offered?.kind}`);
    expect(offered.legal).toEqual([g.id(LEGEND)]);
    g.act(0).chooseCards(g.id(LEGEND));
    g.expect.zone(LEGEND, 'hand', { seat: 0 });
    g.expect.zone(COMMON, 'library', { seat: 0 });
    g.expect.invariants();
  });
});

describe('look at the top cards, put a non-Human creature card onto the battlefield', () => {
  const SEEKER = 'SYNTHETIC Prodigy Seeker';
  const seeker = imported(
    golden(
      SEEKER,
      'Legendary Creature — Merfolk Human',
      '{5}{G}{U}: Look at the top five cards of your library. You may put a non-Human creature card from among them onto the battlefield. Put the rest on the bottom of your library in a random order.',
      STATS,
      ['G'],
      '{2}{G}',
    ),
  );

  test('the nodes are valid, and the filter names the subtype the card must not have', () => {
    expect(validateCard(seeker)).toEqual([]);
    const text = JSON.stringify(seeker.faces[0]?.abilities);
    expect(text).toContain('"notSubtypes":["Human"]');
    expect(text).toContain('"to":"battlefield"');
  });

  test('played: a non-Human creature card is put onto the battlefield, a Human one may not be', () => {
    const human = 'SYNTHETIC Prodigy Human';
    const elf = 'SYNTHETIC Prodigy Elf';
    const g = scenario()
      .define(seeker)
      .define(body(human, 'Creature — Human Soldier', '{G}'))
      .define(body(elf, 'Creature — Elf', '{G}'))
      .seat(0)
      .library(human, elf, 'Plains', 'Plains', 'Plains', 'Plains')
      .battlefield('Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Island', 'Island', SEEKER)
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(SEEKER, { pay: true });
    g.passAll();
    const offered = g.state.pending;
    if (offered?.kind !== 'chooseCards')
      throw new Error(`expected chooseCards, got ${offered?.kind}`);
    expect(offered.legal).toEqual([g.id(elf)]);
    g.act(0).chooseCards(g.id(elf));
    g.expect.zone(elf, 'battlefield', { seat: 0 });
    g.expect.zone(human, 'library', { seat: 0 });
    g.expect.invariants();
  });
});

describe('reveal until a nonlegendary, nonland card with mana value 3 or less, then may cast it free', () => {
  const SEEKER = 'SYNTHETIC Chaos Dean';
  const SMALL = 'SYNTHETIC Dean Small Bear';
  const BIG = 'SYNTHETIC Dean Big Bear';
  const LEGEND = 'SYNTHETIC Dean Legend';
  const dean = imported(
    golden(
      SEEKER,
      'Legendary Creature — Human Shaman',
      '{4}{R}, {T}: Reveal cards from the top of your library until you reveal a nonlegendary, nonland card with mana value 3 or less. You may cast that card without paying its mana cost. Put all revealed cards not cast this way on the bottom of your library in a random order.',
      STATS,
      ['R'],
      '{3}{R}',
    ),
  );

  test('the nodes are valid: a reveal that moves nothing, then the free cast of the card found', () => {
    expect(validateCard(dean)).toEqual([]);
    const effect = dean.faces[0]?.abilities[0];
    expect(effect?.kind).toBe('activated');
    const text = JSON.stringify(effect);
    expect(text).toContain('"kind":"revealUntil"');
    expect(text).toContain('"put":"none"');
    expect(text).toContain('"kind":"castFree"');
    expect(text).toContain('"notSupertypes":["legendary"]');
    expect(text).toContain('"notTypes":["land"]');
    expect(text).toContain('"manaValue":{"cmp":"atMost","value":3}');
  });

  test('played: the legendary card and the card with a greater mana value are passed over, the card found is cast free', () => {
    const g = scenario()
      .define(dean)
      .define(body(SMALL, 'Creature — Bear', '{1}{G}'))
      .define(body(BIG, 'Creature — Bear', '{4}{G}'))
      .define(body(LEGEND, 'Legendary Creature — Bear', '{G}'))
      .seat(0)
      .library(LEGEND, BIG, SMALL, 'Plains', 'Plains')
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', SEEKER)
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(SEEKER, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: SMALL, zone: 'library', seat: 0 });
    g.passAll();
    g.expect.zone(SMALL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('played: the cards revealed that were not cast go to the bottom, the card cast does not', () => {
    const g = scenario()
      .define(dean)
      .define(body(SMALL, 'Creature — Bear', '{1}{G}'))
      .define(body(BIG, 'Creature — Bear', '{4}{G}'))
      .define(body(LEGEND, 'Legendary Creature — Bear', '{G}'))
      .seat(0)
      .library(LEGEND, BIG, SMALL, 'Forest', 'Swamp')
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', SEEKER)
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(SEEKER, { pay: true });
    g.passAll();
    g.act(0).chooseCards({ name: SMALL, zone: 'library', seat: 0 });
    g.passAll();
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(4);
    expect(library.slice(0, 2)).toEqual([g.id('Forest'), g.id('Swamp')]);
    g.expect.eventLog([{ kind: 'cardsBottomed', count: 2 }]);
    g.expect.zone(LEGEND, 'library', { seat: 0 });
    g.expect.zone(BIG, 'library', { seat: 0 });
    g.expect.invariants();
  });

  test('played: a card found and not cast goes to the bottom with the rest, not back on top', () => {
    const g = scenario()
      .define(dean)
      .define(body(SMALL, 'Creature — Bear', '{1}{G}'))
      .define(body(BIG, 'Creature — Bear', '{4}{G}'))
      .seat(0)
      .library(BIG, SMALL, 'Forest', 'Swamp')
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', SEEKER)
      .seat(1)
      .library('Island', 'Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(SEEKER, { pay: true });
    g.passAll();
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(SMALL, 'library', { seat: 0 });
    g.expect.zone(BIG, 'library', { seat: 0 });
    const library = g.state.seats[0]?.library ?? [];
    expect(library).toHaveLength(4);
    expect(library.slice(0, 2)).toEqual([g.id('Forest'), g.id('Swamp')]);
    g.expect.eventLog([{ kind: 'cardsBottomed', count: 2 }]);
    g.expect.invariants();
  });
});

describe('untap each creature you control, then tap any number of creatures you control', () => {
  const DEAN = 'SYNTHETIC Order Dean';
  const dean = imported(
    golden(
      DEAN,
      'Legendary Creature — Human Cleric',
      'Whenever you attack, untap each creature you control, then tap any number of creatures you control.',
      STATS,
      ['W'],
      '{3}{W}',
    ),
  );

  test('the nodes are valid, and "any number" is a choice among the creatures you control', () => {
    expect(validateCard(dean)).toEqual([]);
    const text = JSON.stringify(dean.faces[0]?.abilities);
    expect(text).toContain('"kind":"untap"');
    expect(text).toContain('"kind":"tap"');
    expect(text).toContain('"anyNumber":true');
  });
});

describe('colors among other legendary permanents you control, and a search for a legendary permanent card with a lesser mana value than the power', () => {
  const CAPTAIN = 'SYNTHETIC Weather Captain C';
  const OTHER = 'SYNTHETIC Colorful Legend';
  const captain = imported(
    golden(
      CAPTAIN,
      'Legendary Creature — Human Soldier',
      "SYNTHETIC Weather Captain C gets +1/+1 for each color among other legendary permanents you control.\n{W}{U}{B}{R}{G}: Search your library for a legendary permanent card with mana value less than SYNTHETIC Weather Captain C's power, put that card onto the battlefield, then shuffle.",
      { power: '2', toughness: '2' },
      ['W'],
      '{1}{W}',
    ),
  );

  test('the nodes are valid, and the filter leaves the permanent itself out', () => {
    expect(validateCard(captain)).toEqual([]);
    const text = JSON.stringify(captain.faces[0]?.abilities);
    expect(text).toContain('"colorsAmong"');
    expect(text).toContain('"other":true');
    expect(text).toContain('"manaValueBelow"');
  });

  test('played: the creature grows by one for each color among the other legendary permanents', () => {
    const legend = (name: string, colors: readonly string[], cost: string) =>
      imported(golden(name, LEGEND_TYPES, '', { power: '1', toughness: '1' }, colors, cost));
    const second = 'SYNTHETIC Colorful Legend Two';
    const g = scenario()
      .define(captain)
      .define(legend(OTHER, ['R', 'G'], '{R}{G}'))
      .define(legend(second, ['G'], '{G}'))
      .seat(0)
      .library('Plains', 'Plains')
      .battlefield(CAPTAIN, OTHER, second, 'Grizzly Bears')
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    // Red and green among the other legendary permanents: two colors, not three (the permanent itself and a creature that is not legendary are left out).
    g.expect.pt(CAPTAIN, 4, 4);
    g.expect.invariants();
  });

  test('played: a legendary card of a lesser mana value than its power is found and put onto the battlefield', () => {
    const cheap = 'SYNTHETIC Cheap Legend';
    const equal = 'SYNTHETIC Equal Legend';
    const legend = (name: string, cost: string) =>
      imported(golden(name, LEGEND_TYPES, '', { power: '1', toughness: '1' }, ['G'], cost));
    const g = scenario()
      .define(captain)
      .define(legend(cheap, '{G}'))
      .define(legend(equal, '{1}{G}'))
      .seat(0)
      .library(equal, cheap, 'Plains')
      .battlefield(CAPTAIN, 'Plains', 'Island', 'Swamp', 'Mountain', 'Forest')
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(CAPTAIN, { ability: 1, pay: true });
    g.passAll();
    g.act(0).chooseCards(g.id(cheap));
    g.expect.zone(cheap, 'battlefield', { seat: 0 });
    g.expect.zone(equal, 'library', { seat: 0 });
    g.expect.invariants();
  });
});

describe('surveil 1, then if seven or more cards are in your graveyard, you may transform it', () => {
  const FRONT = 'SYNTHETIC Sunken Search';
  const BACK = 'SYNTHETIC Sunken Ruin';
  const card: GoldenCard = {
    oracleId: null,
    name: `${FRONT} // ${BACK}`,
    layout: 'transform',
    colorIdentity: ['U'],
    edhrecRank: null,
    faces: [
      {
        name: FRONT,
        manaCost: '{2}{U}',
        typeLine: 'Enchantment',
        oracleText: `At the beginning of your upkeep, surveil 1. Then if you have seven or more cards in your graveyard, you may transform ${FRONT}.`,
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: ['U'],
      },
      {
        name: BACK,
        manaCost: '',
        typeLine: 'Land',
        oracleText: '{T}: Add {U}.',
        power: null,
        toughness: null,
        loyalty: null,
        defense: null,
        colors: [],
      },
    ],
    source: 'engine-fixture',
  } as GoldenCard;
  const search = imported(card);

  test('the nodes are valid: a surveil, then the transform offered only with seven cards in the graveyard', () => {
    expect(validateCard(search)).toEqual([]);
    const text = JSON.stringify(search.faces[0]?.abilities);
    expect(text).toContain('"kind":"surveil"');
    expect(text).toContain('"kind":"may"');
    expect(text).toContain('"kind":"transform"');
    expect(text).not.toContain('"optional":true');
  });

  const upkeep = (graveyard: number) => {
    const g = scenario()
      .define(search)
      .seat(0)
      .library('Plains', { label: 'top' })
      .library('Plains', { count: 5 })
      .battlefield(search.name, { label: 'search' })
      .graveyard(...Array.from({ length: graveyard }, () => 'Plains'))
      .seat(1)
      .library('Plains', { count: 6 })
      .at('end', { active: 1 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    return g;
  };

  test('with seven cards in the graveyard after the surveil the player may turn it over', () => {
    const g = upkeep(6);
    // Surveil 1 puts the card in the graveyard (the seventh), then the transform is offered.
    g.act(0).arrange({ top: [], other: ['top'] });
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    expect(g.object('search').face).toBe(1);
  });

  test('declining leaves it as it is', () => {
    const g = upkeep(6);
    g.act(0).arrange({ top: [], other: ['top'] });
    g.act(0).decline();
    expect(g.object('search').face).toBe(0);
  });

  test('with fewer cards in the graveyard it is not offered', () => {
    const g = upkeep(2);
    g.act(0).arrange({ top: [], other: ['top'] });
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    expect(g.object('search').face).toBe(0);
  });
});

describe('put any number of cards from your hand on the bottom of your library, then draw that many cards plus one', () => {
  const SPELL = 'SYNTHETIC Awakening Wheel';
  const spell = imported(
    golden(
      SPELL,
      'Sorcery',
      'Put any number of cards from your hand on the bottom of your library, then draw that many cards plus one.',
      null,
      ['R'],
      '{R}',
    ),
  );

  test('the nodes are valid: a put of any number from the hand, then a draw of the cards put plus one', () => {
    expect(validateCard(spell)).toEqual([]);
    const text = JSON.stringify(spell.faces[0]);
    expect(text).toContain('"kind":"putFromHandOnBottom"');
    expect(text).toContain('"anyNumber":true');
    expect(text).toContain('"kind":"movedCount"');
  });

  test('played: two cards put on the bottom, three drawn', () => {
    const g = scenario()
      .define(spell)
      .seat(0)
      .hand(SPELL, 'Plains', 'Forest')
      .battlefield('Mountain')
      .library('Island', 'Swamp', 'Mountain', 'Plains')
      .seat(1)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SPELL, { pay: true });
    g.passAll();
    g.act(0).chooseCards(
      { name: 'Plains', seat: 0, zone: 'hand' },
      { name: 'Forest', seat: 0, zone: 'hand' },
    );
    g.expect.zone('Island', 'hand', { seat: 0 });
    g.expect.zone('Swamp', 'hand', { seat: 0 });
    g.expect.zone('Mountain', 'hand', { seat: 0 });
    g.expect.invariants();
  });
});
