// The villainous choice and Cyberman cards of the Masters of Evil group (CR 701.55, 708). The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with
// no override and are played at tables of three seats.
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId } from '@commander-arena/engine';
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
  return imported.definition;
}

const NAMES = [
  'The Dalek Emperor',
  'Davros, Dalek Creator',
  'Sycorax Commander',
  "Great Intelligence's Plan",
  'Genesis of the Daleks',
  'Ensnared by the Mara',
  'Midnight Crusader Shuttle',
  'This Is How It Ends',
  'Hunted by The Family',
  "The Master, Gallifrey's End",
  'The Valeyard',
  'Cyber Conversion',
  'Cybership',
  'Death in Heaven',
  'The Cyber-Controller',
] as const;

const CARDS = new Map([...NAMES, 'Solemn Simulacrum'].map((name) => [name, real(name)]));

const LIBRARY = ['Grizzly Bears', 'Plains', 'Lightning Bolt', 'Plains', 'Plains', 'Plains'];
const BEARS = 'Grizzly Bears';
const LANDS = [
  'Island',
  'Island',
  'Island',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Mountain',
  'Mountain',
];

const table = (seats = 3) => {
  let s = scenario({ seats });
  for (const card of CARDS.values()) s = s.define(card);
  for (let seat = 0; seat < seats; seat += 1) s.seat(seat as 0).library(...LIBRARY);
  return s;
};

type G = ReturnType<ReturnType<typeof scenario>['build']>;
const nameOf = (g: G, id: ObjectId) =>
  getView(g.state, 0).battlefield.find((o) => o.id === id)?.name;
const tokens = (g: G) => g.state.battlefield.filter((id) => g.state.objects[id]?.token !== null);
const faceDown = (g: G) =>
  g.state.battlefield.filter((id) => g.state.objects[id]?.faceDown !== undefined);
const life = (g: G, seat: number) => g.state.seats[seat]?.life;
const handSize = (g: G, seat: number) => g.state.seats[seat]?.hand.length;
const asked = (g: G) => (g.state.pending?.kind === 'chooseOption' ? g.state.pending : undefined);
/** Answers the choice on top with the option whose words start with `start`, for the seat asked. */
const answer = (g: G, seat: number, start: string) => {
  const pending = asked(g);
  expect(pending?.seat).toBe(seat);
  const option = pending?.options.find((o) => o.startsWith(start));
  g.act(seat as 0).chooseOption(option ?? start);
};

test('the cards are valid', () => {
  for (const card of CARDS.values()) expect(validateCard(card), card.name).toEqual([]);
});

/** Seat 0 has the card in hand and lands to pay for it. */
const inHand = (name: string, seats = 3) => {
  const s = table(seats);
  s.seat(0)
    .hand(name)
    .battlefield(...LANDS);
  return s;
};

const cast = (g: G, name: string, extra: Record<string, unknown> = {}) => {
  g.act(0).cast(name, { pay: true, ...extra });
  g.passAll();
};

describe('The Dalek Emperor and Davros', () => {
  test('the Emperor asks each opponent at the beginning of combat', () => {
    const s = table();
    s.seat(0).battlefield('The Dalek Emperor');
    s.seat(1).battlefield(BEARS);
    const g = s.at('precombatMain').build();
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    g.passAll();
    answer(g, 1, 'That player sacrifices');
    answer(g, 2, 'You create');
    expect(tokens(g)).toHaveLength(1);
    expect(g.state.battlefield.map((id) => nameOf(g, id))).not.toContain(BEARS);
  });

  test('Davros asks only the opponents who lost 3 life', () => {
    const s = table();
    s.seat(0).hand('Lightning Bolt').battlefield('Davros, Dalek Creator', 'Mountain');
    s.seat(1).hand(BEARS);
    const g = s.at('precombatMain').build();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    answer(g, 1, 'That player discards');
    g.passAll();
    expect(handSize(g, 1)).toBe(0);
    expect(tokens(g)).toHaveLength(1);
  });
});

describe('Sycorax Commander', () => {
  test('one opponent wheels, the other is dealt the size of their hand, each counting their own', () => {
    const s = inHand('Sycorax Commander');
    s.seat(1).hand(BEARS, BEARS, BEARS);
    s.seat(2).hand(BEARS, BEARS);
    const g = s.at('precombatMain').build();
    cast(g, 'Sycorax Commander');
    answer(g, 1, 'That opponent discards');
    answer(g, 2, 'Sycorax Commander deals');
    g.passAll();
    expect(handSize(g, 1)).toBe(2);
    expect(life(g, 2)).toBe(38);
  });

  test('the second wheel does not count the cards the first one discarded', () => {
    const s = inHand('Sycorax Commander');
    s.seat(1).hand(BEARS, BEARS, BEARS);
    s.seat(2).hand(BEARS, BEARS);
    const g = s.at('precombatMain').build();
    cast(g, 'Sycorax Commander');
    answer(g, 1, 'That opponent discards');
    answer(g, 2, 'That opponent discards');
    g.passAll();
    expect(handSize(g, 1)).toBe(2);
    expect(handSize(g, 2)).toBe(1);
  });
});

describe("Great Intelligence's Plan and The Valeyard", () => {
  test('the target opponent discards three, after three draws', () => {
    const s = inHand("Great Intelligence's Plan");
    s.seat(1).hand(BEARS, BEARS, BEARS);
    const g = s.at('precombatMain').build();
    cast(g, "Great Intelligence's Plan", { targets: [{ player: 1 }] });
    answer(g, 1, 'They discard');
    g.passAll();
    expect(handSize(g, 0)).toBe(3);
    expect(handSize(g, 1)).toBe(0);
  });

  test('with The Valeyard the opponent faces the choice twice', () => {
    const s = inHand("Great Intelligence's Plan");
    s.seat(0).battlefield('The Valeyard');
    const g = s.at('precombatMain').build();
    cast(g, "Great Intelligence's Plan", { targets: [{ player: 1 }] });
    answer(g, 1, 'They discard');
    answer(g, 1, 'They discard');
    expect(g.state.pending?.kind).not.toBe('chooseOption');
  });
});

describe('This Is How It Ends', () => {
  const game = () => {
    const s = inHand('This Is How It Ends');
    s.seat(1).battlefield(BEARS, 'Giant Spider');
    const g = s.at('precombatMain').build();
    cast(g, 'This Is How It Ends', { targets: [{ name: BEARS, zone: 'battlefield' }] });
    return g;
  };

  test('the owner may lose 5 life', () => {
    const g = game();
    answer(g, 1, 'They lose');
    expect(life(g, 1)).toBe(35);
  });

  test('or shuffles another creature they own away', () => {
    const g = game();
    answer(g, 1, 'They shuffle');
    g.act(1).choosePermanents('Giant Spider');
    g.passAll();
    expect(g.state.battlefield.map((id) => nameOf(g, id))).not.toContain('Giant Spider');
    expect(life(g, 1)).toBe(40);
  });
});

describe('Hunted by The Family', () => {
  test('each creature is faced by its controller: one shrinks, one is copied', () => {
    const s = inHand('Hunted by The Family');
    s.seat(1).battlefield('Giant Spider');
    s.seat(2).battlefield('Serra Angel');
    const g = s.at('precombatMain').build();
    cast(g, 'Hunted by The Family', { targets: ['Giant Spider', 'Serra Angel'] });
    answer(g, 1, 'That creature becomes');
    answer(g, 2, 'You create');
    g.passAll();
    g.expect.pt('Giant Spider', 1, 1);
    expect(tokens(g)).toHaveLength(1);
    expect(g.state.objects[tokens(g)[0] as ObjectId]?.controller).toBe(0);
  });
});

describe("The Master, Gallifrey's End", () => {
  test('the opponent with the most life faces the choice over the exiled artifact creature', () => {
    const s = table();
    s.seat(0)
      .hand('Lightning Bolt')
      .battlefield("The Master, Gallifrey's End", 'Solemn Simulacrum', 'Mountain');
    s.seat(2).life(45);
    const g = s.at('precombatMain').build();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: ['Solemn Simulacrum'] });
    g.passAll();
    if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
    g.passAll();
    while (g.state.pending?.kind === 'confirmOptional') {
      g.act(0).accept();
      g.passAll();
    }
    answer(g, 2, 'You create');
    g.passAll();
    expect(tokens(g)).toHaveLength(1);
    g.expect.zone('Solemn Simulacrum', 'exile');
  });
});

describe('Ensnared by the Mara', () => {
  test('one option casts the card found, the other deals the mana value of four cards', () => {
    const s = inHand('Ensnared by the Mara');
    const g = s.at('precombatMain').build();
    cast(g, 'Ensnared by the Mara');
    answer(g, 1, 'They exile');
    g.act(0).chooseCards({ name: BEARS, zone: 'exile', seat: 1 });
    g.passAll();
    answer(g, 2, 'That player exiles');
    g.passAll();
    // Grizzly Bears (2) and Lightning Bolt (1) among the top four cards of seat 2.
    expect(life(g, 2)).toBe(37);
    expect(g.state.battlefield.some((id) => nameOf(g, id) === BEARS)).toBe(true);
  });
});

describe('Midnight Crusader Shuttle', () => {
  const game = () => {
    const s = table();
    s.seat(0).battlefield('Midnight Crusader Shuttle', 'Giant Spider');
    s.seat(1).battlefield(BEARS, 'Serra Angel');
    const g = s.at('precombatMain').build();
    g.act(0).activate('Midnight Crusader Shuttle');
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Midnight Crusader Shuttle', { player: 1 });
    g.passAll();
    return g;
  };

  test('the defending player lets a creature be taken: it is tapped and attacking them', () => {
    const g = game();
    answer(g, 1, 'You gain control');
    g.act(0).choosePermanents({ name: 'Serra Angel', seat: 1 });
    g.passAll();
    const angel = g.state.battlefield.find((id) => nameOf(g, id) === 'Serra Angel') as ObjectId;
    expect(g.state.objects[angel]?.tapped).toBe(true);
    expect(g.state.combat?.attackers.map((a) => a.object)).toContain(angel);
  });
});

describe('Genesis of the Daleks', () => {
  const chapterFour = () => {
    const s = table();
    s.seat(0).battlefield('Genesis of the Daleks', { counters: { lore: 3 } });
    s.seat(0).battlefield('Giant Spider');
    s.seat(1).battlefield(BEARS);
    return s;
  };

  test('destroying the Daleks drains each opponent by the power of the Daleks that died', () => {
    const g = chapterFour().at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    answer(g, 1, 'Destroy all Dalek');
    g.passAll();
    // No Dalek is on the battlefield at chapter IV (the chapters I-III were not run), so nothing is lost.
    expect(life(g, 1)).toBe(40);
    expect(life(g, 2)).toBe(40);
  });

  test('a Dalek destroyed by the choice counts its power', () => {
    const s = chapterFour();
    s.seat(2).battlefield('The Dalek Emperor');
    const g = s.at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    answer(g, 1, 'Destroy all Dalek');
    g.passAll();
    // The Emperor is a 6/6 Dalek.
    expect(life(g, 1)).toBe(34);
    expect(life(g, 2)).toBe(34);
  });

  test('destroying the non-Dalek creatures', () => {
    const g = chapterFour().at('upkeep', { active: 0, turn: 3 }).build();
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    answer(g, 1, 'Destroy all non-Dalek');
    g.passAll();
    expect(g.state.battlefield.map((id) => nameOf(g, id))).not.toContain(BEARS);
  });
});

describe('Cyber cards', () => {
  test('Cyber Conversion turns a creature into a 2/2 artifact', () => {
    const s = inHand('Cyber Conversion');
    s.seat(1).battlefield('Serra Angel');
    const g = s.at('precombatMain').build();
    cast(g, 'Cyber Conversion', { targets: ['Serra Angel'] });
    expect(faceDown(g)).toHaveLength(1);
  });

  test('The Cyber-Controller takes the creature cards each opponent mills', () => {
    const s = inHand('The Cyber-Controller');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Cyber-Controller', { x: 3, pay: true });
    g.passAll();
    expect(faceDown(g)).toHaveLength(2);
    for (const id of faceDown(g)) expect(g.state.objects[id]?.controller).toBe(0);
  });

  test('Cybership puts the top two cards of the player it hits onto the battlefield', () => {
    const s = table();
    s.seat(0).battlefield('Cybership', 'Giant Spider', 'Serra Angel');
    const g = s.at('precombatMain').build();
    g.act(0).activate('Cybership');
    g.act(0).choosePermanents('Giant Spider', 'Serra Angel');
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Cybership', { player: 2 });
    g.advanceTo('postcombatMain');
    expect(faceDown(g)).toHaveLength(2);
    for (const id of faceDown(g)) expect(g.state.objects[id]?.owner).toBe(2);
  });

  test('Death in Heaven returns the creature cards it exiled', () => {
    const s = table();
    s.seat(0)
      .hand('Death in Heaven')
      .battlefield(...LANDS);
    const g = s.at('precombatMain').build();
    g.act(0).cast('Death in Heaven', { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    for (const turn of [2, 3]) {
      g.advanceTo('precombatMain', { turn: 'next' });
      while (g.state.turn.activeSeat !== 0) g.advanceTo('precombatMain', { turn: 'next' });
      g.passAll();
      if (turn === 2) {
        g.act(0).chooseTargets({ player: 1 });
        g.passAll();
      }
    }
    expect(faceDown(g)).toHaveLength(1);
    expect(g.state.objects[faceDown(g)[0] as ObjectId]?.owner).toBe(1);
  });
});
