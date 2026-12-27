// The Avengers Assemble deck, group "counters": Shang-Chi and the Ten Rings, Captain Marvel (Apex Avenger), She-Hulk (Wallbreaker), Captain America (Team Leader), Hercules (Olympian Hero) and
// Falcon and Redwing, played through applyAction from the REAL Oracle text of the golden corpus (no override). Pins: CR 122.6 and 603.2 (triggers about counters put on a permanent, the tenth
// counter), CR 603.4 (the intervening "if" is read as the ability triggers and as it resolves), CR 603.3d ("the same number and kind of counters" is written into the ability as it goes on the
// stack), CR 509.1h and 509.3c (a creature becomes blocked once, however many creatures block it; the blockers are counted as the instruction runs), CR 120.3 (damage, "for the first time each
// turn"), CR 510.2 and 603.2 (combat damage to a player), CR 111.1 (Bird tokens), CR 205.3m (creature types).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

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
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BEARS = 'Grizzly Bears'; // 2/2, {1}{G}
const ELVES = 'Llanowar Elves'; // 1/1, {G}
const SPIDER = 'Giant Spider'; // 2/4, {3}{G}
const WALL = 'Wall of Stone'; // 0/8
const BOLT = 'Lightning Bolt';
const DIVINATION = 'Divination'; // {2}{U}: draw two cards
const BOON = 'SYNTHETIC Counter Boon'; // {G} instant: two +1/+1 counters on target creature
const LIBRARY = Array.from({ length: 20 }, () => 'Plains');

const hero = (name: string) =>
  parsed(name, 'Creature — Human Hero', '', { manaCost: '{1}{W}', power: '2', toughness: '2' });

describe('Shang-Chi and the Ten Rings', () => {
  const shangChi = real('Shang-Chi and the Ten Rings');
  const SHANG = shangChi.name;

  const start = (counters: number) =>
    scenario()
      .define(shangChi)
      .seat(0)
      .library(...LIBRARY)
      .hand(DIVINATION)
      .battlefield('Island', { count: 3 })
      .battlefield(SHANG, counters === 0 ? {} : { counters: { '+1/+1': counters } })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is the engine shape: a draw trigger, and a trigger on the tenth +1/+1 counter', () => {
    expect(shangChi.faces[0]?.abilities.slice(1)).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'drawn', who: 'you' },
        effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
      },
      {
        kind: 'triggered',
        trigger: {
          kind: 'countersAdded',
          what: { kind: 'this' },
          counter: '+1/+1',
          by: 'any',
          reaches: 10,
        },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'draw', player: { kind: 'you' }, count: 5 },
            { kind: 'gainLife', player: { kind: 'you' }, amount: 5 },
          ],
        },
      },
    ]);
  });

  test('each card drawn puts a +1/+1 counter on Shang-Chi (the name is short in its own text)', () => {
    const g = start(0);
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.counters(SHANG, { '+1/+1': 2 });
    g.expect.pt(SHANG, 4, 4);
  });

  test('the ninth counter is no trigger: no cards and no life', () => {
    const g = start(7);
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    g.expect.counters(SHANG, { '+1/+1': 9 });
    g.expect.life(0, 40);
    // Divination left the hand empty and drew two cards.
    g.expect.handSize(0, 2);
  });

  test('the tenth counter: draw five cards (each a counter) and gain 5 life, once', () => {
    const g = start(8);
    g.act(0).cast(DIVINATION, { pay: true });
    g.passAll();
    // 8 + 2 draws = 10 counters (the tenth triggers), then 5 more draws put 5 more counters on.
    g.passAll();
    g.expect.life(0, 45);
    g.expect.counters(SHANG, { '+1/+1': 15 });
    g.expect.handSize(0, 7);
  });

  test('a counter put on it by a spell reaches ten too, whoever put it', () => {
    const g = scenario()
      .define(shangChi)
      .seat(0)
      .library(...LIBRARY)
      .battlefield('Forest')
      .battlefield(SHANG, { counters: { '+1/+1': 9 } })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOON)
      .battlefield('Forest')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast(BOON, { targets: [SHANG], pay: true });
    g.passAll();
    // The opponent put two counters (9 to 11): the tenth was reached, Shang-Chi's controller draws and gains.
    g.expect.life(0, 45);
  });
});

describe('Captain Marvel, Apex Avenger', () => {
  const marvel = real('Captain Marvel, Apex Avenger');
  const MARVEL = marvel.name;
  const KREE = parsed('SYNTHETIC Kree Soldier', 'Creature — Kree Soldier', '', {
    manaCost: '{1}{R}',
    power: '2',
    toughness: '2',
  });

  const start = () =>
    scenario()
      .define(marvel)
      .define(KREE)
      .seat(0)
      .library(...LIBRARY)
      .hand(BOON)
      .battlefield('Forest')
      .battlefield(MARVEL)
      .battlefield(BEARS, { label: 'bears' })
      .battlefield(KREE.name, { label: 'kree' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(ELVES, { label: 'theirs' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is the engine shape: counters put on another creature, if it is not a Kree', () => {
    expect(marvel.faces[0]?.abilities[3]).toEqual({
      kind: 'triggered',
      trigger: { kind: 'countersAdded', what: { types: ['creature'], other: true }, by: 'you' },
      effect: {
        kind: 'addCounters',
        objects: { kind: 'this' },
        counter: '',
        count: { kind: 'triggerDamage' },
        counterOfTrigger: true,
      },
      optional: true,
      interveningIf: {
        kind: 'not',
        term: { kind: 'subjectMatches', filter: { subtypes: ['Kree'] } },
      },
    });
  });

  test('two +1/+1 counters on a creature that is not a Kree: she may put the same number and kind on herself', () => {
    const g = start();
    g.act(0).cast(BOON, { targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.counters(MARVEL, { '+1/+1': 2 });
  });

  test('she may decline: nothing on her', () => {
    const g = start();
    g.act(0).cast(BOON, { targets: ['bears'], pay: true });
    g.passAll();
    g.act(0).decline();
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.counters(MARVEL, {});
  });

  test('a Kree gets the counters and she gets none (the intervening "if", CR 603.4): no question is asked', () => {
    const g = start();
    g.act(0).cast(BOON, { targets: ['kree'], pay: true });
    g.passAll();
    g.expect.counters('kree', { '+1/+1': 2 });
    g.expect.counters(MARVEL, {});
    g.expect.pending('priority', 0);
  });

  test('counters put on herself are not "another creature"', () => {
    const g = start();
    g.act(0).cast(BOON, { targets: [MARVEL], pay: true });
    g.passAll();
    g.expect.counters(MARVEL, { '+1/+1': 2 });
    g.expect.pending('priority', 0);
  });

  test('counters you do not put (an opponent puts them on their own creature) are no trigger', () => {
    const g = scenario()
      .define(marvel)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(MARVEL)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOON)
      .battlefield('Forest')
      .battlefield(ELVES, { label: 'theirs' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast(BOON, { targets: ['theirs'], pay: true });
    g.passAll();
    g.expect.counters('theirs', { '+1/+1': 2 });
    g.expect.counters(MARVEL, {});
  });
});

describe('She-Hulk, Wallbreaker', () => {
  const sheHulk = real('She-Hulk, Wallbreaker');
  const SHE = sheHulk.name;
  const HERO = hero('SYNTHETIC Hero Scout');

  const start = () =>
    scenario()
      .define(sheHulk)
      .define(HERO)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SHE)
      .battlefield(HERO.name, { label: 'hero' })
      .battlefield(BEARS, { label: 'bears' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS, { label: 'b1' })
      .battlefield(ELVES, { label: 'b2' })
      .battlefield(WALL, { label: 'wall' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is the engine shape', () => {
    expect(sheHulk.faces[0]?.abilities.slice(1)).toEqual([
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: {
            kind: 'filter',
            filter: { subtypes: ['Hero'], controller: 'you' },
            other: true,
          },
          keyword: { kind: 'trample' },
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'becomesBlocked', what: { subtypes: ['Hero'], controller: 'you' } },
        effect: {
          kind: 'addCounters',
          objects: { kind: 'triggerSubject' },
          counter: '+1/+1',
          count: { kind: 'blockersOfTriggerSubject' },
        },
      },
    ]);
  });

  test('other Heroes you control have trample; a creature that is not a Hero does not', () => {
    const g = start();
    g.expect.derived('hero', { keywords: ['trample'] });
    g.expect.derived('bears', { keywords: [] });
  });

  test('a Hero blocked by two creatures gets two +1/+1 counters, blocked by one creature, one', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['hero']);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([
      { blocker: 'b1', attacker: 'hero' },
      { blocker: 'b2', attacker: 'hero' },
    ]);
    g.passAll();
    g.expect.counters('hero', { '+1/+1': 2 });
    g.expect.counters(SHE, {});
  });

  test('one blocker: one counter; she herself is a Hero', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack([SHE]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: 'wall', attacker: SHE }]);
    g.passAll();
    g.expect.counters(SHE, { '+1/+1': 1 });
  });

  test('unblocked Heroes get nothing, and a blocked creature that is not a Hero gets nothing', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['hero', 'bears']);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: 'wall', attacker: 'bears' }]);
    g.passAll();
    g.expect.counters('hero', {});
    g.expect.counters('bears', {});
  });

  test('two Heroes blocked: each triggers on its own, counting its own blockers', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack(['hero', SHE]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([
      { blocker: 'b1', attacker: 'hero' },
      { blocker: 'b2', attacker: 'hero' },
      { blocker: 'wall', attacker: SHE },
    ]);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.counters('hero', { '+1/+1': 2 });
    g.expect.counters(SHE, { '+1/+1': 1 });
  });
});

describe('Captain America, Team Leader', () => {
  const captain = real('Captain America, Team Leader');
  const CAP = captain.name;
  const HERO = hero('SYNTHETIC Hero Recruit');

  const start = () =>
    scenario()
      .define(captain)
      .define(HERO)
      .seat(0)
      .library(...LIBRARY)
      .hand(HERO.name, BEARS)
      .battlefield('Plains', { count: 4 })
      .battlefield('Forest', { count: 4 })
      .battlefield(CAP)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is the engine shape', () => {
    expect(captain.faces[0]?.abilities[0]).toEqual({
      kind: 'triggered',
      trigger: {
        kind: 'entersBattlefield',
        what: { subtypes: ['Hero'], other: true, controller: 'you' },
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'grantKeyword',
            objects: { kind: 'triggerSubject' },
            keyword: { kind: 'vigilance' },
            duration: 'untilEndOfTurn',
          },
          {
            kind: 'grantKeyword',
            objects: { kind: 'triggerSubject' },
            keyword: { kind: 'haste' },
            duration: 'untilEndOfTurn',
          },
          { kind: 'addCounters', objects: { kind: 'triggerSubject' }, counter: '+1/+1', count: 1 },
          {
            kind: 'addCounters',
            objects: { kind: 'this' },
            counter: '+1/+1',
            count: 1,
            together: true,
          },
        ],
      },
    });
  });

  test('another Hero enters: it gains vigilance and haste and gets a counter, and so does Captain America', () => {
    const g = start();
    g.act(0).cast(HERO.name, { pay: true });
    g.passAll();
    g.expect.counters(HERO.name, { '+1/+1': 1 });
    g.expect.counters(CAP, { '+1/+1': 1 });
    g.expect.derived(HERO.name, { keywords: ['vigilance', 'haste'], subtypes: ['Human', 'Hero'] });
    g.expect.pt(CAP, 4, 4);
    g.expect.pt(HERO.name, 3, 3);
  });

  test('the keywords last until end of turn only', () => {
    const g = start();
    g.act(0).cast(HERO.name, { pay: true });
    g.passAll();
    g.advanceTo('end', { turn: 'next' });
    g.expect.derived(HERO.name, { keywords: [] });
    g.expect.counters(HERO.name, { '+1/+1': 1 });
  });

  test('a creature that is not a Hero entering is no trigger', () => {
    const g = start();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters(BEARS, {});
    g.expect.counters(CAP, {});
  });
});

describe('Hercules, Olympian Hero', () => {
  const hercules = real('Hercules, Olympian Hero');
  const HERC = hercules.name;

  const start = (counters = 0) =>
    scenario()
      .define(hercules)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(HERC, counters === 0 ? {} : { counters: { '+1/+1': counters } })
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT, BOLT)
      .battlefield('Mountain', { count: 2 })
      .battlefield(BEARS, { label: 'bears' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is the engine shape', () => {
    expect(hercules.faces[0]?.abilities).toEqual([
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { kind: 'this' } },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
            {
              kind: 'grantKeyword',
              objects: { kind: 'this' },
              keyword: { kind: 'indestructible' },
              duration: 'untilEndOfTurn',
            },
          ],
        },
      },
      {
        kind: 'triggered',
        trigger: { kind: 'dealtDamage', what: { kind: 'this' }, firstTimeEachTurn: true },
        effect: {
          kind: 'addCounters',
          objects: { kind: 'this' },
          counter: '+1/+1',
          count: { kind: 'triggerDamage' },
        },
      },
    ]);
  });

  test('attacking: a +1/+1 counter on him and indestructible until end of turn', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack([HERC]);
    g.passAll();
    g.expect.counters(HERC, { '+1/+1': 1 });
    g.expect.derived(HERC, { keywords: ['indestructible'] });
  });

  test('blocked by Bears: dealt 2 damage for the first time, so two more counters (and he survives, indestructible)', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack([HERC]);
    g.passAll();
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: 'bears', attacker: HERC }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.counters(HERC, { '+1/+1': 3 });
    g.expect.pt(HERC, 6, 6);
  });

  test('"for the first time each turn": the first bolt gives counters, the second damage of the turn gives none', () => {
    const g = start(1); // 4/4
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt[1]', { targets: [HERC], pay: true });
    g.passAll();
    g.expect.counters(HERC, { '+1/+1': 4 });
    g.expect.pt(HERC, 7, 7);
    g.act(0).pass();
    g.act(1).cast(BOLT, { targets: [HERC], pay: true });
    g.passAll();
    g.expect.counters(HERC, { '+1/+1': 4 });
    g.expect.damage(HERC, 6);
  });

  test('damage that kills him gives no counters: he must survive it (CR 603.2, 400.7)', () => {
    const g = start(); // 3/3
    g.act(0).pass();
    g.act(1).cast('Lightning Bolt[1]', { targets: [HERC], pay: true });
    g.passAll();
    g.expect.zone(HERC, 'graveyard', { seat: 0 });
  });
});

describe('Falcon and Redwing', () => {
  const falcon = real('Falcon and Redwing');
  const FALCON = falcon.name;

  const start = (counters = 0) =>
    scenario()
      .define(falcon)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(FALCON, counters === 0 ? {} : { counters: { '+1/+1': counters } })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(SPIDER, { label: 'spider' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the card is the engine shape: as many 1/1 white Bird tokens with flying as the damage, then a counter', () => {
    expect(falcon.faces[0]?.abilities[1]).toEqual({
      kind: 'triggered',
      trigger: { kind: 'dealsCombatDamage', what: { kind: 'this' }, to: 'player' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'createToken',
            token: {
              kind: 'custom',
              definition: {
                name: 'Bird',
                manaCost: null,
                supertypes: [],
                types: ['creature'],
                subtypes: ['Bird'],
                colors: ['W'],
                power: 1,
                toughness: 1,
                loyalty: null,
                defense: null,
                oracleText: '',
                abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
              },
            },
            count: { kind: 'triggerDamage' },
          },
          { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
        ],
      },
    });
  });

  test('combat damage to a player: one Bird for one damage, then a counter on Falcon and Redwing', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack([FALCON]);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.find({ name: 'Bird', seat: 0 })).toHaveLength(1);
    g.expect.counters(FALCON, { '+1/+1': 1 });
    g.expect.derived(g.find({ name: 'Bird', seat: 0 })[0]?.id ?? '', {
      colors: ['W'],
      subtypes: ['Bird'],
      keywords: ['flying'],
    });
    g.expect.life(1, 39);
  });

  test('the Birds are as many as the damage dealt (3 power: 3 Birds); the counter comes after the tokens', () => {
    const g = start(2);
    g.advanceTo('declareAttackers');
    g.act(0).attack([FALCON]);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.find({ name: 'Bird', seat: 0 })).toHaveLength(3);
    g.expect.counters(FALCON, { '+1/+1': 3 });
    g.expect.life(1, 37);
  });

  test('blocked by a creature: no damage to a player, no Birds', () => {
    const g = start();
    g.advanceTo('declareAttackers');
    g.act(0).attack([FALCON]);
    g.advanceTo('declareBlockers', { block: false });
    g.act(1).declareBlockers([{ blocker: 'spider', attacker: FALCON }]);
    g.advanceTo('endOfCombat');
    expect(g.find({ name: 'Bird', seat: 0 })).toHaveLength(0);
    g.expect.counters(FALCON, {});
  });
});
