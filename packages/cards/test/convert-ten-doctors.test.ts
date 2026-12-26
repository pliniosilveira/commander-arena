// The Doctor and historic cards of the ten-doctors group. The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are played at
// tables of three seats. Pins: CR 509.1b (restrictions), CR 603.12 (reflexive triggers), CR 613.4c (counts), CR 111.1 (tokens), CR 700.6 (historic).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { getView, validateCard } from '@commander-arena/engine';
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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const ACE = real('Ace, Fearless Rebel');
const BESSIE = real("Bessie, the Doctor's Roadster");
const THIRD = real('The Third Doctor');
const BANISH = real('Banish to Another Universe');
const COUNCIL = real('Gallifrey Council Chamber');
const FIVE = real('The Five Doctors');
const VRESTIN = real('Vrestin, Menoptra Leader');
const TWICE = real('Twice Upon a Time // Unlikely Meeting');
const JO = real('Jo Grant');
const FIFTH = real('The Fifth Doctor');
const SIXTH = real('The Sixth Doctor');
const BAT = real("Ace's Baseball Bat");
const NYSSA = real('Nyssa of Traken');
const DINOS = real('Displaced Dinosaurs');
const EIGHTH = real('The Eighth Doctor');
const FOURTH = real('The Fourth Doctor');
const SEVENTH = real('The Seventh Doctor');
const SECOND = real('The Second Doctor');

const synthetic = (name: string, typeLine: string, oracleText = ''): CardDefinition =>
  importCard(
    fromGoldenCard({
      oracleId: `synthetic-${name}`,
      name,
      layout: 'normal',
      colorIdentity: [],
      edhrecRank: null,
      source: 'SYNTHETIC',
      faces: [
        {
          name,
          manaCost: '{1}',
          typeLine,
          oracleText,
          power: '2',
          toughness: '2',
          loyalty: null,
          defense: null,
          colors: [],
        },
      ],
    }),
    undefined,
    NO_OVERRIDES,
  ).definition;

/** A nonlegendary Time Lord Doctor, so that two can be on the battlefield. */
const SPARE = synthetic('SYNTHETIC Spare Doctor', 'Creature — Time Lord Doctor');

const BEARS = 'Grizzly Bears';
const LIB = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains'];

const table = (...cards: CardDefinition[]) => {
  let s = scenario({ seats: 3 });
  for (const card of cards) s = s.define(card);
  for (let seat = 0; seat < 3; seat += 1) s.seat(seat as 0).library(...LIB);
  return s;
};

type G = ReturnType<ReturnType<typeof scenario>['build']>;
const names = (g: G) => getView(g.state, 0).battlefield.map((o) => o.name);

describe('Ace, Fearless Rebel', () => {
  test('sacrificing an artifact puts a counter on her and she fights the defending player’s creature', () => {
    const s = table(ACE);
    s.seat(0).battlefield('Ace, Fearless Rebel', 'Sol Ring');
    s.seat(1).battlefield(BEARS);
    s.seat(2).battlefield('Giant Spider');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Ace, Fearless Rebel', { player: 1 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    expect(names(g)).not.toContain(BEARS);
    expect(names(g)).toContain('Giant Spider');
    g.expect.counters('Ace, Fearless Rebel', { '+1/+1': 1 });
  });
});

describe("Bessie, the Doctor's Roadster", () => {
  test('another legendary creature can’t be blocked this turn', () => {
    const s = table(BESSIE, THIRD);
    s.seat(0).battlefield(
      "Bessie, the Doctor's Roadster",
      'The Third Doctor',
      BEARS,
      'Giant Spider',
    );
    s.seat(1).battlefield('Llanowar Elves');
    const g = s.at('precombatMain').build();
    g.act(0).activate("Bessie, the Doctor's Roadster");
    g.act(0).choosePermanents(BEARS, 'Giant Spider');
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(["Bessie, the Doctor's Roadster", 'The Third Doctor'], { player: 1 });
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    expect(() =>
      g.act(1).declareBlockers([{ blocker: 'Llanowar Elves', attacker: 'The Third Doctor' }]),
    ).toThrow();
    g.act(1).declareBlockers([
      { blocker: 'Llanowar Elves', attacker: "Bessie, the Doctor's Roadster" },
    ]);
  });
});

describe('The Third Doctor', () => {
  test('counts the noncreature tokens you control', () => {
    const s = table(THIRD);
    s.seat(0)
      .hand('The Third Doctor')
      .battlefield('Forest', 'Forest', 'Island', 'Island', 'Plains');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Third Doctor', { pay: true });
    g.passAll();
    g.act(0).chooseOption(
      g.state.pending?.kind === 'chooseOption' ? (g.state.pending.options[2] ?? '') : '',
    );
    g.passAll();
    expect(names(g)).toContain('Treasure');
    g.expect.pt('The Third Doctor', 3, 3);
  });
});

describe('Banish to Another Universe', () => {
  test('costs {1} less for each historic permanent you control and returns the card when it leaves', () => {
    const s = table(BANISH, THIRD);
    s.seat(0)
      .hand('Banish to Another Universe')
      .battlefield('Sol Ring', 'The Third Doctor', 'Plains', 'Plains', 'Plains');
    s.seat(2).battlefield(BEARS);
    const g = s.at('precombatMain').build();
    g.act(0).cast('Banish to Another Universe', { pay: true });
    g.passAll();
    expect(names(g)).not.toContain(BEARS);
    expect(names(g)).toContain('Banish to Another Universe');
  });

  test('a permanent that is not historic does not reduce the cost', () => {
    const s = table(BANISH);
    s.seat(0).hand('Banish to Another Universe').battlefield(BEARS, 'Plains', 'Plains', 'Plains');
    const g = s.at('precombatMain').build();
    expect(() => g.act(0).cast('Banish to Another Universe', { pay: true })).toThrow();
  });
});

describe('Gallifrey Council Chamber', () => {
  test('its colored mana pays for a Time Lord spell and no other', () => {
    const s = table(COUNCIL, THIRD);
    s.seat(0).hand('The Third Doctor', BEARS).battlefield('Gallifrey Council Chamber', 'Island');
    const g = s.at('precombatMain').build();
    // The {G} can only come from the Chamber, whose colored mana is for Time Lords and Aliens.
    expect(() => g.act(0).cast(BEARS, { pay: true })).toThrow();

    const lord = table(COUNCIL, THIRD);
    lord
      .seat(0)
      .hand('The Third Doctor')
      .battlefield('Gallifrey Council Chamber', 'Island', 'Island', 'Island');
    const g2 = lord.at('precombatMain').build();
    g2.act(0).cast('The Third Doctor', { pay: true });
    g2.passAll();
    expect(names(g2)).toContain('The Third Doctor');
  });
});

describe('The Five Doctors', () => {
  const doctors = () => table(FIVE, THIRD);
  const setup = (kicked: boolean) => {
    const s = doctors();
    s.seat(0)
      .hand('The Five Doctors')
      .graveyard('The Third Doctor')
      .library('The Third Doctor', 'Plains', 'Plains')
      .battlefield(...Array.from({ length: kicked ? 11 : 6 }, () => 'Forest'));
    const g = s.at('precombatMain').build();
    if (kicked) g.act(0).cast('The Five Doctors').kicker(true).pay();
    else g.act(0).cast('The Five Doctors', { pay: true });
    g.passAll();
    return g;
  };
  const doctorIds = (g: G, zone: 'hand' | 'battlefield') =>
    (zone === 'hand' ? (g.state.seats[0]?.hand ?? []) : g.state.battlefield).filter(
      (id) => getView(g.state, 0) && g.state.objects[id]?.card !== null,
    );

  test('finds Doctors in the library and the graveyard into the hand', () => {
    const g = setup(false);
    expect(g.state.pending?.kind).toBe('chooseCards');
    const legal = g.state.pending?.kind === 'chooseCards' ? g.state.pending.legal : [];
    expect(legal).toHaveLength(2);
    g.act(0).chooseCards(...legal);
    g.passAll();
    expect(doctorIds(g, 'hand')).toHaveLength(2);
  });

  test('kicked, they go onto the battlefield', () => {
    const g = setup(true);
    const legal = g.state.pending?.kind === 'chooseCards' ? g.state.pending.legal : [];
    g.act(0).chooseCards(...legal);
    g.passAll();
    expect(names(g).filter((n) => n === 'The Third Doctor')).not.toHaveLength(0);
    expect(g.state.seats[0]?.hand).toHaveLength(0);
  });
});

describe('Vrestin, Menoptra Leader', () => {
  test('puts a counter on each Insect that attacked, and on no other attacker', () => {
    const s = table(VRESTIN);
    s.seat(0)
      .battlefield('Vrestin, Menoptra Leader', { counters: { '+1/+1': 2 } })
      .battlefield(BEARS);
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['Vrestin, Menoptra Leader', BEARS], { player: 1 });
    g.passAll();
    g.expect.counters('Vrestin, Menoptra Leader', { '+1/+1': 3 });
    g.expect.counters(BEARS, {});
  });
});

describe('Twice Upon a Time', () => {
  const lands = Array.from({ length: 6 }, () => 'Island');
  test('can be cast only with two or more Doctors, and takes an extra turn', () => {
    const one = table(TWICE, THIRD);
    one
      .seat(0)
      .hand('Twice Upon a Time // Unlikely Meeting')
      .battlefield('The Third Doctor', ...lands);
    const g1 = one.at('precombatMain').build();
    expect(() => g1.act(0).cast('Twice Upon a Time // Unlikely Meeting', { pay: true })).toThrow();

    const two = table(TWICE, THIRD, SPARE);
    two
      .seat(0)
      .hand('Twice Upon a Time // Unlikely Meeting')
      .battlefield('The Third Doctor', 'SYNTHETIC Spare Doctor', ...lands);
    const g2 = two.at('precombatMain').build();
    g2.act(0).cast('Twice Upon a Time // Unlikely Meeting', { pay: true });
    g2.passAll();
    expect(g2.state.extraTurns).toEqual([0]);
    // "Exile Twice Upon a Time."
    expect(g2.state.exile).toHaveLength(1);
  });
});

describe('Jo Grant', () => {
  test('historic cards in hand can be cycled, other cards cannot, and cycling puts a counter on her', () => {
    const s = table(JO, THIRD);
    s.seat(0).hand('The Third Doctor', BEARS).battlefield('Jo Grant', 'Plains', 'Plains', 'Plains');
    const g = s.at('precombatMain').build();
    expect(() => g.act(0).activate(BEARS)).toThrow();
    g.act(0).activate('The Third Doctor', { pay: true });
    g.passAll();
    g.expect.counters('Jo Grant', { '+1/+1': 1 });
    expect(g.state.seats[0]?.graveyard).toHaveLength(1);
    expect(g.state.seats[0]?.hand).toHaveLength(2);
  });
});

describe('The Fifth Doctor', () => {
  test('counts and untaps only the creatures that neither attacked nor entered this turn', () => {
    const s = table(FIFTH);
    s.seat(0)
      .hand(BEARS)
      .battlefield('The Fifth Doctor', { tapped: true })
      .battlefield(BEARS, 'Forest', 'Forest');
    s.seat(1).battlefield('Llanowar Elves');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.advanceTo('postcombatMain');
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    const counted = g.state.battlefield.filter(
      (id) => (g.state.objects[id]?.counters?.['+1/+1'] ?? 0) > 0,
    );
    // Only the Doctor, who did not attack and was not cast this turn.
    expect(
      counted.map((id) => getView(g.state, 0).battlefield.find((o) => o.id === id)?.name),
    ).toEqual(['The Fifth Doctor']);
    g.expect.tapped('The Fifth Doctor', false);
  });
});

describe('The Sixth Doctor', () => {
  test('a legendary permanent spell is copied as a nonlegendary token, once each turn', () => {
    const s = table(SIXTH, THIRD);
    s.seat(0)
      .hand('The Third Doctor')
      .battlefield('The Sixth Doctor', 'Island', 'Island', 'Forest', 'Forest', 'Forest');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Third Doctor', { pay: true });
    g.passAll();
    g.act(0).chooseOption('create a Food token');
    g.passAll();
    g.act(0).chooseOption('create a Food token');
    g.passAll();
    const thirds = g.state.battlefield.filter(
      (id) => getView(g.state, 0).battlefield.find((o) => o.id === id)?.name === 'The Third Doctor',
    );
    // Both stay: the legend rule leaves them alone, the copy is not legendary.
    expect(thirds).toHaveLength(2);
  });
});

describe("Ace's Baseball Bat", () => {
  const dalek = synthetic('SYNTHETIC Dalek', 'Artifact Creature — Dalek', 'Vigilance');

  test('attacking: first strike, +3/+0 and a Dalek must block when one can', () => {
    const s = table(BAT, dalek);
    s.seat(0)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield("Ace's Baseball Bat", { attachedTo: 'bears' });
    s.seat(1).battlefield('SYNTHETIC Dalek', 'Llanowar Elves');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    expect(() => g.act(1).declareBlockers([])).toThrow();
    expect(() =>
      g.act(1).declareBlockers([{ blocker: 'Llanowar Elves', attacker: BEARS }]),
    ).toThrow();
    g.act(1).declareBlockers([{ blocker: 'SYNTHETIC Dalek', attacker: BEARS }]);
  });

  test('with no Dalek nothing is required', () => {
    const s = table(BAT);
    s.seat(0)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield("Ace's Baseball Bat", { attachedTo: 'bears' });
    s.seat(1).battlefield('Llanowar Elves');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(BEARS, { player: 1 });
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([]);
  });
});

describe('Nyssa of Traken', () => {
  const relic = synthetic('SYNTHETIC Relic', 'Artifact', '');
  const start = () => {
    const s = table(NYSSA, relic);
    s.seat(0).battlefield('Nyssa of Traken', 'SYNTHETIC Relic', 'SYNTHETIC Relic');
    s.seat(1).battlefield(BEARS);
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Nyssa of Traken', { player: 2 });
    return g;
  };

  test('draws for each artifact sacrificed, and may tap fewer creatures than that', () => {
    const g = start();
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    g.act(0).choosePermanents('SYNTHETIC Relic[0]', 'SYNTHETIC Relic[1]');
    g.act(0).chooseTargets(BEARS);
    g.passAll();
    g.expect.tapped(BEARS, true);
    expect(g.state.seats[0]?.hand.length).toBe(before + 2);
  });

  test('sacrificing nothing makes no reflexive ability', () => {
    const g = start();
    const before = g.state.seats[0]?.hand.length ?? 0;
    g.passAll();
    g.act(0).choosePermanents();
    g.passAll();
    g.expect.tapped(BEARS, false);
    expect(g.state.seats[0]?.hand.length).toBe(before);
  });
});

describe('Displaced Dinosaurs', () => {
  const relic = synthetic('SYNTHETIC Relic', 'Artifact', '');

  test('a historic permanent you control enters as a 7/7 Dinosaur creature, others do not', () => {
    const s = table(DINOS, relic);
    s.seat(0)
      .hand('SYNTHETIC Relic', BEARS)
      .battlefield('Displaced Dinosaurs', 'Forest', 'Forest', 'Forest');
    const g = s.at('precombatMain').build();
    g.act(0).cast('SYNTHETIC Relic', { pay: true });
    g.passAll();
    g.expect.pt('SYNTHETIC Relic', 7, 7);
    const view = getView(g.state, 0).battlefield.find((o) => o.name === 'SYNTHETIC Relic');
    expect(view?.types).toEqual(expect.arrayContaining(['artifact', 'creature']));
    expect(view?.subtypes).toContain('Dinosaur');
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.pt(BEARS, 2, 2);
  });

  test('a legendary creature and its Treasure token are 7/7 Dinosaurs', () => {
    const s = table(DINOS, THIRD);
    s.seat(0)
      .hand('The Third Doctor')
      .battlefield('Displaced Dinosaurs', 'Island', 'Island', 'Forest', 'Forest');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Third Doctor', { pay: true });
    g.passAll();
    g.act(0).chooseOption('create a Treasure token');
    g.passAll();
    g.expect.pt('Treasure', 7, 7);
    // Its bonus counts noncreature tokens, and the Treasure is a creature now.
    g.expect.pt('The Third Doctor', 7, 7);
  });
});

describe('The Eighth Doctor', () => {
  const hero = synthetic('SYNTHETIC Hero', 'Legendary Creature — Human', '');
  const ruins = synthetic('SYNTHETIC Ruins', 'Legendary Land', '');
  const kill = synthetic('SYNTHETIC Kill', 'Instant', 'Destroy target creature.');

  const start = () => {
    const s = table(EIGHTH, hero, ruins, kill);
    s.seat(0)
      .hand('SYNTHETIC Kill')
      .battlefield('The Eighth Doctor', 'Plains', 'Plains')
      .graveyard('SYNTHETIC Hero', 'SYNTHETIC Ruins', BEARS);
    return s.at('precombatMain').build();
  };

  test('once a turn: a historic permanent spell, which is exiled if it would leave', () => {
    const g = start();
    expect(() => g.act(0).cast(BEARS, { pay: true })).toThrow();
    g.act(0).cast('SYNTHETIC Hero', { pay: true });
    g.passAll();
    expect(() => g.act(0).playLand('SYNTHETIC Ruins')).toThrow();
    g.act(0).cast('SYNTHETIC Kill').targets(['SYNTHETIC Hero']).pay();
    g.passAll();
    expect(g.state.exile).toHaveLength(1);
  });

  test('or a historic land', () => {
    const g = start();
    g.act(0).playLand('SYNTHETIC Ruins');
    expect(() => g.act(0).cast('SYNTHETIC Hero', { pay: true })).toThrow();
  });
});

describe('The Fourth Doctor', () => {
  const hero = synthetic('SYNTHETIC Hero', 'Legendary Creature — Human', '');
  const ruins = synthetic('SYNTHETIC Ruins', 'Legendary Land', '');

  const start = (...library: string[]) => {
    const s = scenario({ seats: 3 }).define(FOURTH).define(hero).define(ruins);
    for (let seat = 1; seat < 3; seat += 1) s.seat(seat as 0).library(...LIB);
    s.seat(0)
      .battlefield('The Fourth Doctor', 'Plains', 'Plains')
      .library(...library);
    return s.at('precombatMain').build();
  };

  test('a historic spell from the top, once a turn, makes a Food', () => {
    const g = start('SYNTHETIC Hero', 'SYNTHETIC Ruins', BEARS);
    g.act(0).cast('SYNTHETIC Hero', { pay: true });
    g.passAll();
    expect(names(g)).toContain('Food');
    expect(() => g.act(0).playLand('SYNTHETIC Ruins')).toThrow();
  });

  test('a historic land from the top makes a Food; a plain card is not playable', () => {
    const g = start('SYNTHETIC Ruins', 'SYNTHETIC Hero');
    g.act(0).playLand('SYNTHETIC Ruins');
    g.passAll();
    expect(names(g)).toContain('Food');
    expect(() => g.act(0).cast('SYNTHETIC Hero', { pay: true })).toThrow();
    const h = start(BEARS);
    expect(() => h.act(0).cast(BEARS, { pay: true })).toThrow();
  });
});

describe('The Second Doctor', () => {
  test('only the opponents who drew cannot attack the controller during their next turn', () => {
    const s = table(SECOND);
    s.seat(0).battlefield('The Second Doctor');
    s.seat(1).battlefield(BEARS, { label: 'one' });
    s.seat(2).battlefield(BEARS, { label: 'two' });
    const g = s.at('precombatMain').build();
    const hand = (seat: 0 | 1 | 2) => g.state.seats[seat]?.hand.length ?? 0;
    g.advanceTo('end');
    g.passAll();
    for (const yes of [true, true, false]) {
      const asked = g.state.pending;
      if (asked?.kind !== 'confirmOptional') throw new Error(`asked ${asked?.kind}`);
      if (yes) g.act(asked.seat as 0).accept();
      else g.act(asked.seat as 0).decline();
    }
    expect([hand(0), hand(1), hand(2)]).toEqual([1, 1, 0]);
    g.advanceTo('declareAttackers', { block: false });
    expect(g.state.turn.activeSeat).toBe(1);
    expect(() => g.act(1).attack('one', { player: 0 })).toThrow();
  });
});

describe('The Seventh Doctor', () => {
  const attack = () => {
    const s = table(SEVENTH);
    s.seat(0).battlefield('The Seventh Doctor').hand(BEARS);
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers', { block: false });
    g.act(0).attack('The Seventh Doctor', { player: 1 });
    g.passAll();
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards(BEARS);
    return g;
  };
  const clues = (g: G) => names(g).filter((n) => n === 'Clue').length;

  test('a wrong guess lets the card be cast free, and no Clue is made', () => {
    const g = attack();
    expect(g.state.pending?.seat).toBe(1);
    g.act(1).chooseOption('Not greater');
    g.act(0).chooseCards(BEARS);
    g.passAll();
    expect(names(g)).toContain(BEARS);
    expect(clues(g)).toBe(0);
  });

  test('declining the free cast, or a right guess, investigates', () => {
    const declined = attack();
    declined.act(1).chooseOption('Not greater');
    declined.act(0).chooseCards();
    declined.passAll();
    expect(clues(declined)).toBe(1);
    const right = attack();
    right.act(1).chooseOption('Greater than your artifacts');
    right.passAll();
    expect(clues(right)).toBe(1);
    expect(names(right)).not.toContain(BEARS);
  });
});
