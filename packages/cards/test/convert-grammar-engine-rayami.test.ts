// Rayami, First of the Fallen (Faceless Menace deck, issue 202), run as written: "If a nontoken creature would die, exile that card with a blood counter on it instead. As long as an
// exiled creature card with a blood counter on it has flying, Rayami has flying. The same is true for first strike, ..." (CR 614.1a, 700.4, 122.1, 613.1f, 702.16). The real card is read
// through the grammar; the other creatures are SYNTHETIC (their names start with "SYNTHETIC"), written with the wording of real cards.
import { getView, type ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const RAYAMI_TEXT =
  'If a nontoken creature would die, exile that card with a blood counter on it instead.\nAs long as an exiled creature card with a blood counter on it has flying, Rayami has flying. The same is true for first strike, double strike, deathtouch, haste, hexproof, indestructible, lifelink, menace, protection, reach, trample, and vigilance.';
const RAYAMI_NAME = 'Rayami, First of the Fallen';

const RAYAMI = parsed(RAYAMI_NAME, 'Legendary Creature — Vampire', RAYAMI_TEXT, {
  manaCost: '{1}{B}{G}{U}',
  colors: ['B', 'G', 'U'],
  power: '5',
  toughness: '4',
});

const creature = (name: string, text: string) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Beast', text, {
    manaCost: '{1}{G}',
    colors: ['G'],
    power: '1',
    toughness: '1',
  });
const FLYER = creature('Skyfarer', 'Flying');
const RED_WARD = creature('Red Warden', 'Protection from red');
const BLUE_WARD = creature('Blue Warden', 'Protection from blue');
const MENACER = creature('Brute', 'Menace');
const HEXER = creature('Hexer', 'Hexproof');
const FEARSOME = creature('Dread Beast', 'Fear');
const GUARD = creature('Door Guard', 'Defender');
// "As long as you control a Forest, ~ has first strike": the card gives itself the keyword, so it has none printed (ruling 2019-08-23).
const BRAWLER = creature('Brawler', 'As long as you control a Forest, ~ has first strike.');
const RAISE = parsed(
  'SYNTHETIC Raise Beast',
  'Instant',
  'Create a 1/1 green Beast creature token with flying.',
  { manaCost: '{G}', colors: ['G'] },
);
const ALL = [FLYER, RED_WARD, BLUE_WARD, MENACER, HEXER, FEARSOME, GUARD, BRAWLER, RAISE];

const base = (seats: 2 | 3 | 4) => {
  let b = scenario({ seats }).define(RAYAMI);
  for (const card of ALL) b = b.define(card);
  return b;
};
type Game = ReturnType<ReturnType<typeof base>['build']>;

const keywordsOf = (g: Game, id: ObjectId, viewer = 0): string[] => {
  const o = getView(g.state, viewer).battlefield.find((p) => p.id === id);
  if (o === undefined) throw new Error(`${id} is not on the battlefield`);
  return [...o.keywords].sort();
};
const settle = (g: Game): void => {
  for (let i = 0; i < 40 && g.state.stack.length > 0; i += 1) g.pass();
};

/** Seat 0 has Rayami and a Murder (with Swamps) for each victim ([seat, name]), each of which is put on its owner's battlefield and killed. */
function afterDeaths(seats: 2 | 3 | 4, victims: readonly (readonly [number, string])[]): Game {
  let t = base(seats)
    .seat(0)
    .battlefield(RAYAMI_NAME, 'Forest')
    .battlefield('Swamp', { count: 3 * victims.length + 3 })
    .hand('Murder', { count: victims.length });
  for (const [seat, name] of victims) t = t.seat(seat).battlefield(name);
  const g = t.at('precombatMain', { active: 0, turn: 3 }).build();
  for (const [, name] of victims) {
    g.act(0).cast({ name: 'Murder', zone: 'hand', nth: 0 }, { targets: [name], pay: true });
    settle(g);
  }
  return g;
}
const rayamiId = (g: Game): ObjectId => g.id({ name: RAYAMI_NAME, zone: 'battlefield', seat: 0 });

describe('the grammar reads Rayami', () => {
  test('is fully supported through the grammar only', () => {
    const imported = parseOnly(
      syntheticCard({
        name: RAYAMI_NAME,
        typeLine: 'Legendary Creature — Vampire',
        oracleText: RAYAMI_TEXT,
        manaCost: '{1}{B}{G}{U}',
        power: '5',
        toughness: '4',
      }),
    );
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    const text = JSON.stringify(imported.definition.faces[0]?.abilities);
    expect(text).toContain('"kind":"wouldDie"');
    expect(text).toContain('"counter":"blood"');
    expect(text).toContain('"cards":"exiledWithCounter"');
  });

  test('the replacement is for a nontoken creature of any controller, and the list names the kinds in the order written', () => {
    const abilities = RAYAMI.faces[0]?.abilities ?? [];
    const die = abilities.find((a) => a.kind === 'replacement');
    expect(die).toMatchObject({
      replacement: {
        kind: 'wouldDie',
        what: { types: ['creature'], token: false },
        instead: 'exile',
        counter: 'blood',
      },
    });
    expect(JSON.stringify(die)).not.toContain('"controller"');
    const grant = abilities.find(
      (a) => a.kind === 'static' && a.static.kind === 'grantKeywordsOfCards',
    );
    if (grant?.kind !== 'static' || grant.static.kind !== 'grantKeywordsOfCards') {
      throw new Error('no grantKeywordsOfCards');
    }
    expect(grant.static.counter).toBe('blood');
    expect(grant.static.keywords).toEqual([
      'flying',
      'firstStrike',
      'doubleStrike',
      'deathtouch',
      'haste',
      'hexproof',
      'indestructible',
      'lifelink',
      'menace',
      'protection',
      'reach',
      'trample',
      'vigilance',
    ]);
  });

  test('another counter reads the same way; a different keyword in the two halves does not', () => {
    const void_ = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Void Reaper',
        typeLine: 'Creature — Vampire',
        oracleText:
          'As long as an exiled creature card with a void counter on it has flying, this creature has flying.',
        manaCost: '{1}{B}',
        power: '1',
        toughness: '1',
      }),
    );
    expect(void_.support.status).toBe('supported');
    expect(JSON.stringify(void_.definition.faces[0]?.abilities)).toContain('"counter":"void"');
    const mixed = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Mixed Reaper',
        typeLine: 'Creature — Vampire',
        oracleText:
          'As long as an exiled creature card with a blood counter on it has flying, this creature has reach. The same is true for fear.',
        manaCost: '{1}{B}',
        power: '1',
        toughness: '1',
      }),
    );
    expect(mixed.support.status).toBe('unsupported');
  });
});

describe('Rayami, First of the Fallen', () => {
  test('creatures of every seat are exiled with a blood counter instead of dying, and Rayami has their keywords (4 seats)', () => {
    const g = afterDeaths(4, [
      [1, FLYER.name],
      [2, MENACER.name],
      [3, RED_WARD.name],
      [1, BLUE_WARD.name],
    ]);
    for (const name of [FLYER.name, MENACER.name, RED_WARD.name, BLUE_WARD.name]) {
      const [card] = g.find({ name, zone: 'exile' });
      expect(card?.counters.blood, name).toBe(1);
      g.expect.noObject(name, { zone: 'graveyard' });
    }
    // Protection from red and from blue: the view lists the kind once (the engine test reads both variants).
    expect(keywordsOf(g, rayamiId(g))).toEqual(['flying', 'menace', 'protection']);
    expect(g.events.some((e) => e.kind === 'died')).toBe(false);
    g.expect.invariants();
  });

  test('only the listed keywords, only the keyword abilities a card prints', () => {
    const g = afterDeaths(3, [
      [1, FEARSOME.name],
      [1, GUARD.name],
      [2, BRAWLER.name],
      [0, HEXER.name],
    ]);
    // Fear and defender are not in the list, and the Brawler gives itself first strike only while a Forest is controlled: it prints no keyword.
    expect(keywordsOf(g, rayamiId(g))).toEqual(['hexproof']);
  });

  test('a card that leaves exile takes its keyword away, and every card exiled with the counter counts, whoever put it there', () => {
    const g = base(3)
      .seat(0)
      .battlefield(RAYAMI_NAME, 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Island')
      .hand('Murder', 'SYNTHETIC Exile Retriever')
      .seat(1)
      .battlefield(FLYER.name)
      .seat(2)
      .battlefield(MENACER.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast('Murder', { targets: [FLYER.name], pay: true });
    settle(g);
    expect(keywordsOf(g, rayamiId(g))).toEqual(['flying']);
    g.act(0).cast('SYNTHETIC Exile Retriever', {
      targets: [{ name: FLYER.name, zone: 'exile' }],
      pay: true,
    });
    settle(g);
    g.expect.zone(FLYER.name, 'hand', { seat: 1 });
    expect(keywordsOf(g, rayamiId(g))).toEqual([]);
  });

  test('a token that dies dies as usual: no counter, nothing in exile (CR 111.7)', () => {
    const g = base(2)
      .seat(0)
      .battlefield(RAYAMI_NAME, 'Swamp', 'Swamp', 'Swamp', 'Forest')
      .hand(RAISE.name, 'Murder')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(RAISE.name, { pay: true });
    settle(g);
    const token = g.find({ name: 'Beast', zone: 'battlefield' })[0];
    expect(token).toBeDefined();
    g.act(0).cast('Murder', { targets: [token?.id ?? ''], pay: true });
    settle(g);
    expect(g.find({ name: 'Beast' })).toHaveLength(0);
    expect(keywordsOf(g, rayamiId(g))).toEqual([]);
  });
});
