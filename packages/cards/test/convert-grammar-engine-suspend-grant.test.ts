// Kang Prime and Doom's Time Platform (Doom Prevails deck): "exile ... with two time counters on it. If it doesn't have suspend, it gains suspend." The REAL Oracle text (the golden corpus) goes
// through the grammar with no override and is played through applyAction. The other cards (what is exiled, the attackers) are SYNTHETIC.
// Pins: CR 701.13 (exile until a card is found, the cards before it stay exiled), CR 122.1 (counters on a card in exile), CR 702.62a and 702.62b (a card with suspend in exile with a time
// counter is suspended: the upkeep ability and the free cast; a creature cast this way has haste), CR 613.1f and 400.7 (the suspend an effect gives belongs to the card in exile, and not to
// the object it becomes after it leaves), CR 508.1 and 603.2 ("whenever you attack" triggers once however many players are attacked).
import { readFileSync } from 'node:fs';
import { type CardDefinition, getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The REAL card of the golden corpus, imported through the grammar only, and required to be supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const KANG = real('Kang Prime');
const PLATFORM = real("Doom's Time Platform");
const BEAST = parsed('SYNTHETIC Parsed Beast', 'Creature — Beast', '', {
  manaCost: '{2}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const SPELL = parsed('SYNTHETIC Parsed Gain', 'Sorcery', 'You gain 3 life.', {
  manaCost: '{1}{G}',
  colors: ['G'],
});
const SUSPENDER = parsed('SYNTHETIC Parsed Suspender', 'Creature — Beast', 'Suspend 4—{G}', {
  manaCost: '{2}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const ATTACKER = parsed('SYNTHETIC Parsed Attacker', 'Creature — Beast', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const ATTACKER_TWO = parsed('SYNTHETIC Parsed Attacker Two', 'Creature — Beast', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'] as const;

type Builder = ReturnType<typeof scenario>;
const kangGame = (library: readonly string[]) =>
  scenario()
    .define(KANG)
    .define(BEAST)
    .define(SPELL)
    .define(SUSPENDER)
    .seat(0)
    .life(20)
    .battlefield(KANG.name)
    .library(...library)
    .seat(1)
    .life(20)
    .library(...FILLER)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

const exiledNamed = (g: ReturnType<typeof kangGame>, name: string) => {
  const found = g.find({ name, zone: 'exile' });
  if (found.length !== 1) throw new Error(`expected one ${name} in exile, found ${found.length}`);
  return found[0] as NonNullable<(typeof found)[number]>;
};

/** Seat 0's attack with Kang Prime: its attack ability triggers and resolves. */
const kangAttacks = (g: ReturnType<typeof kangGame>) => {
  g.advanceTo('declareAttackers');
  g.act(0).attack([KANG.name]);
  g.passAll();
};

const toMyUpkeep = (g: ReturnType<typeof kangGame>): void => {
  g.advanceTo('upkeep', { turn: 'next' });
  g.advanceTo('upkeep', { turn: 'next' });
};

describe('Kang Prime', () => {
  test('exiles from the top until a nonland card, puts two time counters on that card only', () => {
    const g = kangGame(['Plains', 'Plains', BEAST.name, 'Island', ...FILLER]);
    kangAttacks(g);
    g.expect.invariants();
    expect(g.find({ name: 'Plains', zone: 'exile' })).toHaveLength(2);
    for (const land of g.find({ name: 'Plains', zone: 'exile' })) {
      expect(land.counters.time).toBeUndefined();
    }
    expect(exiledNamed(g, BEAST.name).counters.time).toBe(2);
    // The card under the nonland card is not touched.
    expect(g.find({ name: 'Island', zone: 'library' })).toHaveLength(1);
  });

  test('a library with no nonland card is exiled to its end, with no counters and no error', () => {
    const g = kangGame(['Plains', 'Plains', 'Plains']);
    kangAttacks(g);
    g.expect.invariants();
    expect(g.find({ name: 'Plains', zone: 'exile' })).toHaveLength(3);
    expect(g.state.seats[0]?.library).toHaveLength(0);
  });

  test('it triggers when it enters as well', () => {
    const g = scenario()
      .define(KANG)
      .define(BEAST)
      .seat(0)
      .life(20)
      .hand(KANG.name)
      .battlefield('Island', { count: 3 })
      .battlefield('Swamp', { count: 2 })
      .library(BEAST.name, ...FILLER)
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(KANG.name, { pay: true });
    g.passAll();
    g.expect.invariants();
    expect(exiledNamed(g, BEAST.name).counters.time).toBe(2);
  });

  test('the card has the suspend that was given to it: the upkeep ability ticks it down and the last one casts it, with haste', () => {
    const g = kangGame([BEAST.name, ...FILLER]);
    kangAttacks(g);
    const beast = exiledNamed(g, BEAST.name);
    expect(getView(g.state, 0).exile.find((o) => o.id === beast.id)?.counters).toEqual({
      time: 2,
    });
    toMyUpkeep(g);
    g.expect.stack([`${BEAST.name} (ability)`]);
    g.pass();
    g.pass();
    expect(exiledNamed(g, BEAST.name).counters.time).toBe(1);
    toMyUpkeep(g);
    g.pass();
    g.pass();
    // The last counter came off: its owner may cast it without paying its mana cost.
    g.pass();
    g.pass();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.pass();
    g.pass();
    g.expect.invariants();
    g.expect.zone(BEAST.name, 'battlefield', { seat: 0 });
    expect(getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name)?.keywords).toContain(
      'haste',
    );
  });

  test('a noncreature card is cast the same way and has no haste to gain', () => {
    const g = kangGame([SPELL.name, ...FILLER]);
    kangAttacks(g);
    expect(exiledNamed(g, SPELL.name).counters.time).toBe(2);
    for (let i = 0; i < 2; i += 1) {
      toMyUpkeep(g);
      g.pass();
      g.pass();
    }
    g.pass();
    g.pass();
    g.act(0).accept();
    g.pass();
    g.pass();
    g.expect.zone(SPELL.name, 'graveyard', { seat: 0 });
    g.expect.life(0, 23);
  });

  test('a card that already has suspend gets the counters and does not tick twice', () => {
    const g = kangGame([SUSPENDER.name, ...FILLER]);
    kangAttacks(g);
    expect(exiledNamed(g, SUSPENDER.name).counters.time).toBe(2);
    toMyUpkeep(g);
    g.expect.stack([`${SUSPENDER.name} (ability)`]);
    g.pass();
    g.pass();
    expect(exiledNamed(g, SUSPENDER.name).counters.time).toBe(1);
  });

  test('a card in exile that was not given suspend does not tick: the other cards Kang Prime exiled stay put', () => {
    const g = kangGame(['Plains', BEAST.name, ...FILLER]);
    kangAttacks(g);
    toMyUpkeep(g);
    // One ability on the stack, for the card with the counters: the land has none.
    expect(g.state.stack).toHaveLength(1);
  });

  test('the suspend belongs to the card in exile: the permanent it becomes has none (CR 400.7)', () => {
    const g = kangGame([BEAST.name, ...FILLER]);
    kangAttacks(g);
    const inExile = getView(g.state, 0).exile.find((o) => o.name === BEAST.name);
    expect(inExile?.keywords).toContain('suspend');
    for (let i = 0; i < 2; i += 1) {
      toMyUpkeep(g);
      g.pass();
      g.pass();
    }
    g.pass();
    g.pass();
    g.act(0).accept();
    g.pass();
    g.pass();
    const permanent = getView(g.state, 0).battlefield.find((o) => o.name === BEAST.name);
    expect(permanent?.keywords).not.toContain('suspend');
    expect(g.state.continuousEffects.some((e) => e.objects.includes(permanent?.id as never))).toBe(
      false,
    );
  });
});

describe("Doom's Time Platform", () => {
  const platformGame = (graveyard: readonly string[], seats: 2 | 3 | 4 = 2) => {
    let b: Builder = scenario({ seats })
      .define(PLATFORM)
      .define(BEAST)
      .define(SPELL)
      .define(SUSPENDER)
      .define(ATTACKER)
      .define(ATTACKER_TWO)
      .seat(0)
      .life(20)
      .battlefield(PLATFORM.name)
      .battlefield(ATTACKER.name)
      .battlefield(ATTACKER_TWO.name)
      .graveyard(...graveyard)
      .library(...FILLER);
    for (let seat = 1; seat < seats; seat += 1) {
      b = b
        .seat(seat as 1 | 2 | 3)
        .life(20)
        .library(...FILLER);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('exiles the target nonland card from your graveyard with two time counters and it is suspended', () => {
    const g = platformGame([BEAST.name, 'Plains']);
    g.advanceTo('declareAttackers');
    g.act(0).attack([ATTACKER.name]);
    g.passAll();
    g.expect.invariants();
    expect(exiledNamed(g, BEAST.name).counters.time).toBe(2);
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
    toMyUpkeep(g);
    g.expect.stack([`${BEAST.name} (ability)`]);
  });

  test('a land card is not a legal target: with only lands in the graveyard nothing is exiled', () => {
    const g = platformGame(['Plains']);
    g.advanceTo('declareAttackers');
    g.act(0).attack([ATTACKER.name]);
    g.passAll();
    g.expect.invariants();
    g.expect.zone('Plains', 'graveyard', { seat: 0 });
    expect(g.state.exile).toHaveLength(0);
  });

  test.each([3, 4] as const)(
    'with %i seats: attacking two players triggers it once and exiles one card',
    (seats) => {
      const g = platformGame([BEAST.name, SPELL.name], seats);
      g.advanceTo('declareAttackers');
      g.act(0).declareAttackers([
        { attacker: ATTACKER.name, target: { player: 1 } },
        { attacker: ATTACKER_TWO.name, target: { player: 2 } },
      ]);
      // Two nonland cards in the graveyard: one trigger, one target chosen (a second trigger would ask again).
      g.act(0).chooseTargets({ name: BEAST.name });
      g.passAll();
      g.expect.invariants();
      expect(g.state.stack).toHaveLength(0);
      expect(g.state.exile).toHaveLength(1);
      expect(exiledNamed(g, BEAST.name).counters.time).toBe(2);
    },
  );
});
