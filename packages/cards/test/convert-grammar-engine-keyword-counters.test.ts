// Kathril, Aspect Warper (Symbiotic Swarm deck, issue 200), run as written: "When Kathril enters, put a flying counter on any creature you control if a creature card in your graveyard has
// flying. Repeat this process for first strike, double strike, deathtouch, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance. Then put a +1/+1 counter on Kathril for
// each counter put on a creature this way." (CR 122.1b, 122.6, 608.2c, 608.2d, 603.4). The real card is read through the grammar; the creature cards in the graveyards are SYNTHETIC (their
// names start with "SYNTHETIC"), written with the wording of real cards.
import { getView, type ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const NAME = 'Kathril, Aspect Warper';
const TEXT =
  'When Kathril enters, put a flying counter on any creature you control if a creature card in your graveyard has flying. Repeat this process for first strike, double strike, deathtouch, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance. Then put a +1/+1 counter on Kathril for each counter put on a creature this way.';
const TYPE_LINE = 'Legendary Creature — Nightmare Insect';

const KATHRIL = parsed(NAME, TYPE_LINE, TEXT.replaceAll('Kathril', '~'), {
  manaCost: '{2}{W}{B}{G}',
  colors: ['W', 'B', 'G'],
  power: '3',
  toughness: '3',
});

const creature = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Beast', text, {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '1',
    toughness: '1',
  });
const FLYER = creature('Skyfarer', 'Flying');
const SECOND_FLYER = creature('Cloud Drifter', 'Flying');
const TRAMPLER = creature('Bulldozer', 'Trample');
const STRIKER = creature('Duelist', 'First strike');
const GUARD = creature('Door Guard', 'Defender');
const SPRINTER = creature('Sprinter', 'Haste');
const SWAMPER = creature('Marsh Stalker', 'Swampwalk');
const BEAR = creature('Plain Bear', '');
const OTHER_BEAR = creature('Other Bear', '');
// One creature card for each keyword Kathril looks for.
const ALL = [
  ['flying', 'Flying'],
  ['first strike', 'First strike'],
  ['double strike', 'Double strike'],
  ['deathtouch', 'Deathtouch'],
  ['hexproof', 'Hexproof'],
  ['indestructible', 'Indestructible'],
  ['lifelink', 'Lifelink'],
  ['menace', 'Menace'],
  ['reach', 'Reach'],
  ['trample', 'Trample'],
  ['vigilance', 'Vigilance'],
].map(([word, text]) => ({
  word: word as string,
  card: creature(`Having ${word}`, text as string),
}));

const SEPARATE = [
  FLYER,
  SECOND_FLYER,
  TRAMPLER,
  STRIKER,
  GUARD,
  SPRINTER,
  SWAMPER,
  BEAR,
  OTHER_BEAR,
  ...ALL.map((a) => a.card),
];

const base = (seats: 2 | 3 | 4) => {
  let b = scenario({ seats }).define(KATHRIL);
  for (const card of SEPARATE) b = b.define(card);
  return b;
};

type Game = ReturnType<ReturnType<typeof base>['build']>;

const counters = (g: Game, name: string, seat = 0): Record<string, number> => {
  const id = g.id({ name, zone: 'battlefield', seat });
  const o = g.state.objects[id];
  return { ...(o?.counters ?? {}) };
};

const kathrilId = (g: Game): ObjectId => g.id({ name: NAME, zone: 'battlefield', seat: 0 });

/** Kathril in hand with the mana to cast her, the creature cards named in the graveyard and the battlefield. */
const table = (
  seats: 2 | 3 | 4,
  mine: { battlefield?: readonly string[]; graveyard?: readonly string[] },
  others: readonly { seat: number; battlefield?: string[]; graveyard?: string[] }[] = [],
) => {
  let b = base(seats)
    .seat(0)
    .hand(NAME)
    .pool('CCWBG')
    .battlefield(...(mine.battlefield ?? []))
    .graveyard(...(mine.graveyard ?? []));
  for (const o of others) {
    b = b
      .seat(o.seat)
      .battlefield(...(o.battlefield ?? []))
      .graveyard(...(o.graveyard ?? []));
  }
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
};

const cast = (g: Game) => {
  g.act(0).cast(NAME, { pay: true });
  // The spell resolves, Kathril enters and her ability goes on the stack and resolves.
  g.passAll();
};

describe('the grammar reads the real card', () => {
  test('Kathril is fully supported through the grammar only', () => {
    const imported = parseOnly(
      syntheticCard({
        name: NAME,
        typeLine: TYPE_LINE,
        oracleText: TEXT,
        manaCost: '{2}{W}{B}{G}',
        power: '3',
        toughness: '3',
      }),
    );
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    const text = JSON.stringify(imported.definition.faces[0]?.abilities);
    expect(text).toContain('"kind":"cardsInGraveyard"');
    expect(text).toContain('"kind":"chooseObjects"');
    expect(text).toContain('"what":"countersPut"');
  });

  test('a list that stops early, names the first word twice, or has a word that is no keyword counter is not read', () => {
    const variant = (oracleText: string) =>
      parseOnly(
        syntheticCard({
          name: 'SYNTHETIC Counter Warper',
          typeLine: 'Creature — Insect',
          oracleText,
          manaCost: '{2}{G}',
          power: '3',
          toughness: '3',
        }),
      ).support.status;
    const head =
      'When SYNTHETIC Counter Warper enters, put a flying counter on any creature you control if a creature card in your graveyard has flying.';
    const tail =
      'Then put a +1/+1 counter on SYNTHETIC Counter Warper for each counter put on a creature this way.';
    expect(variant(`${head} Repeat this process for reach and trample. ${tail}`)).toBe('supported');
    // The sentence about the first keyword names another one in its condition.
    expect(
      variant(
        `When SYNTHETIC Counter Warper enters, put a flying counter on any creature you control if a creature card in your graveyard has reach. Repeat this process for trample. ${tail}`,
      ),
    ).toBe('unsupported');
    // The first keyword again in the list.
    expect(variant(`${head} Repeat this process for flying and reach. ${tail}`)).toBe(
      'unsupported',
    );
    // A family that is no keyword counter (landwalk, fear, protection).
    expect(variant(`${head} Repeat this process for landwalk. ${tail}`)).toBe('unsupported');
    expect(variant(`${head} Repeat this process for fear. ${tail}`)).toBe('unsupported');
    // A target is not "any creature you control".
    expect(
      variant(
        `When SYNTHETIC Counter Warper enters, put a flying counter on target creature you control if a creature card in your graveyard has flying. Repeat this process for reach. ${tail}`,
      ),
    ).toBe('unsupported');
    // The counters of the sentence before are not "a counter put on a creature this way" of a plus counter put on another thing.
    expect(
      variant(
        `${head} Repeat this process for reach. Then put a +1/+1 counter on target creature for each counter put on a creature this way.`,
      ),
    ).toBe('unsupported');
  });
});

describe('Kathril, Aspect Warper', () => {
  test('her only creature gets every counter with no question, and she grows for each (CR 608.2d)', () => {
    const g = table(2, { graveyard: [FLYER.name, TRAMPLER.name, STRIKER.name, GUARD.name] });
    cast(g);
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    expect(counters(g, NAME)).toEqual({ flying: 1, 'first strike': 1, trample: 1, '+1/+1': 3 });
    g.expect.pt(NAME, 6, 6);
    g.expect.invariants();
  });

  test('two creatures cost the player a question for each keyword: the counters need not all go on the same creature', () => {
    const g = table(2, {
      battlefield: [BEAR.name],
      graveyard: [FLYER.name, TRAMPLER.name],
    });
    cast(g);
    // Flying first: Kathril and the Bear are the candidates (Kathril is on the battlefield: she is a creature the controller has, ruling 2020-04-17).
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 0 });
    g.act(0).choosePermanents(`${BEAR.name}[0]`);
    // The next keyword with a creature card is asked on its own.
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 0 });
    g.act(0).choosePermanents(NAME);
    expect(counters(g, BEAR.name)).toEqual({ flying: 1 });
    expect(counters(g, NAME)).toEqual({ trample: 1, '+1/+1': 2 });
    g.expect.pt(NAME, 5, 5);
    g.expect.pt(BEAR.name, 1, 1);
    g.expect.invariants();
  });

  test('the counters of every keyword may go on one creature, and a keyword with no card is not asked', () => {
    const g = table(2, {
      battlefield: [BEAR.name, OTHER_BEAR.name],
      graveyard: [STRIKER.name, SPRINTER.name],
    });
    cast(g);
    // Only first strike is among the cards (haste is not a keyword counter Kathril looks for).
    expect(g.state.pending).toMatchObject({ kind: 'choosePermanent', seat: 0 });
    g.act(0).choosePermanents(`${OTHER_BEAR.name}[0]`);
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    expect(counters(g, OTHER_BEAR.name)).toEqual({ 'first strike': 1 });
    expect(counters(g, BEAR.name)).toEqual({});
    expect(counters(g, NAME)).toEqual({ '+1/+1': 1 });
    g.expect.invariants();
  });

  test('two creature cards with the same keyword are one check: one counter (ruling 2020-04-17)', () => {
    const g = table(2, { graveyard: [FLYER.name, SECOND_FLYER.name] });
    cast(g);
    expect(counters(g, NAME)).toEqual({ flying: 1, '+1/+1': 1 });
    g.expect.pt(NAME, 4, 4);
  });

  test('every keyword of the list, once each: eleven counters and eleven +1/+1 counters', () => {
    const g = table(2, { graveyard: ALL.map((a) => a.card.name) });
    cast(g);
    const have = counters(g, NAME);
    for (const { word } of ALL) expect(have[word], word).toBe(1);
    expect(have['+1/+1']).toBe(11);
    g.expect.pt(NAME, 14, 14);
    g.expect.invariants();
  });

  test('a creature that already has the keyword still gets the counter and counts it', () => {
    const g = table(2, { battlefield: [FLYER.name], graveyard: [SECOND_FLYER.name] });
    cast(g);
    g.act(0).choosePermanents(`${FLYER.name}[0]`);
    expect(counters(g, FLYER.name)).toEqual({ flying: 1 });
    expect(counters(g, NAME)).toEqual({ '+1/+1': 1 });
  });

  test('no creature card with a keyword of the list in the graveyard: nothing is put, no +1/+1 counter, Kathril stays 3/3', () => {
    const g = table(2, {
      battlefield: [BEAR.name],
      graveyard: [GUARD.name, SPRINTER.name, SWAMPER.name, BEAR.name],
    });
    cast(g);
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    expect(counters(g, NAME)).toEqual({});
    expect(counters(g, BEAR.name)).toEqual({});
    g.expect.pt(NAME, 3, 3);
    g.expect.invariants();
  });

  test('only creature cards in your graveyard count: not a hand, the battlefield, an exile or another player (4 seats)', () => {
    const g = table(4, { battlefield: [FLYER.name], graveyard: [] }, [
      { seat: 1, graveyard: [TRAMPLER.name, STRIKER.name] },
      { seat: 2, graveyard: [SECOND_FLYER.name], battlefield: [BEAR.name] },
      { seat: 3, graveyard: [GUARD.name] },
    ]);
    cast(g);
    expect(g.state.pending).toMatchObject({ kind: 'priority' });
    expect(counters(g, NAME)).toEqual({});
    expect(counters(g, FLYER.name)).toEqual({});
    expect(counters(g, BEAR.name, 2)).toEqual({});
    g.expect.invariants();
  });

  test('the counters go only on creatures you control, never on another player’s (3 seats)', () => {
    const g = table(3, { battlefield: [BEAR.name], graveyard: [FLYER.name] }, [
      { seat: 1, battlefield: [OTHER_BEAR.name] },
      { seat: 2, battlefield: [OTHER_BEAR.name] },
    ]);
    cast(g);
    const d = g.state.pending;
    expect(d).toMatchObject({ kind: 'choosePermanent', seat: 0 });
    if (d?.kind !== 'choosePermanent') return;
    // Kathril and the one Bear of seat 0 only.
    const mine = [g.id({ name: BEAR.name, zone: 'battlefield', seat: 0 }), kathrilId(g)];
    expect([...d.legal].sort()).toEqual([...mine].sort());
    g.act(0).choosePermanents(`${BEAR.name}[0]`);
    expect(counters(g, OTHER_BEAR.name, 1)).toEqual({});
    expect(counters(g, OTHER_BEAR.name, 2)).toEqual({});
    g.expect.invariants();
  });

  test('the counters are keyword counters: the creature has the keyword (CR 122.1b)', () => {
    const g = table(2, { graveyard: [FLYER.name, TRAMPLER.name] });
    cast(g);
    const view = getView(g.state, 0).battlefield.find((p) => p.id === kathrilId(g));
    expect([...(view?.keywords ?? [])].sort()).toEqual(['flying', 'trample']);
  });

  test('the cards in the graveyard are looked at as each keyword comes up (CR 608.2c): a creature card put there by nothing in between does not change it', () => {
    // A control of the ruling "nobody acts in between": the answer to one question cannot change the graveyard, so the later keywords see the same cards.
    const g = table(2, {
      battlefield: [BEAR.name],
      graveyard: [FLYER.name, STRIKER.name, TRAMPLER.name],
    });
    cast(g);
    g.act(0).choosePermanents(`${BEAR.name}[0]`);
    g.act(0).choosePermanents(`${BEAR.name}[0]`);
    g.act(0).choosePermanents(`${BEAR.name}[0]`);
    expect(counters(g, BEAR.name)).toEqual({ flying: 1, 'first strike': 1, trample: 1 });
    expect(counters(g, NAME)).toEqual({ '+1/+1': 3 });
    g.expect.invariants();
  });
});
