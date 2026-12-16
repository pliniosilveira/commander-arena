// Yannik, Scavenging Sentinel (the REAL card of the golden corpus, read through the grammar only): "When Yannik enters, exile another creature you control until Yannik leaves the
// battlefield. When you do, distribute X +1/+1 counters among any number of target creatures, where X is the exiled creature's power." Pins CR 610.3 (the exile lasts until Yannik
// leaves, and nothing is exiled when it has left already), CR 608.2d (the creature is chosen as the ability resolves, not targeted), CR 111.7 (a token exiled ceases to exist), CR 603.12
// (the reflexive ability), CR 608.2h and 113.7a (the power is the creature's as it last existed on the battlefield), CR 601.2d and 603.3d (the division is announced as the reflexive
// ability goes on the stack, each target getting at least one, none being allowed) and CR 122.6 (counters put on an object), on two, three and four seats. The rulings quoted come from
// the deck issue's rulings comment (they could not be fetched from Scryfall here).
import { readFileSync } from 'node:fs';
import type { CardDefinition, ChosenTarget } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function withText(name: string, text: string) {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const [face] = card.faces;
  if (face === undefined) throw new Error(`${name} has no face`);
  // The card's own name is what normalization turns into "~": the Oracle text of Yannik says "Yannik".
  const short = face.name.split(',')[0] ?? face.name;
  return importCard(
    fromGoldenCard({ ...card, faces: [{ ...face, oracleText: text.replaceAll('~', short) }] }),
    undefined,
    NO_OVERRIDES,
  );
}

function real(name: string): CardDefinition {
  const card = GOLDEN.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.status, name).toBe('supported');
  expect(imported.support.unparsed, name).toEqual([]);
  return imported.definition;
}

const YANNIK = real('Yannik, Scavenging Sentinel');
const BEARS = 'Grizzly Bears';
const SPIDER = 'Giant Spider';
const SERRA = 'Serra Angel';
// A sorcery that makes a 3/3 token, to have a creature that ceases to exist when it is exiled.
const BEAST = parsed(
  'SYNTHETIC Beast Call',
  'Sorcery',
  'Create a 3/3 green Beast creature token.',
  { manaCost: '{G}' },
);
const KILL = parsed('SYNTHETIC Kill', 'Instant', 'Destroy target creature.', { manaCost: '{B}' });
const FILLER = Array.from({ length: 12 }, () => 'Forest');

const pick = (g: ReturnType<typeof table>, shares: readonly (readonly [string, number])[]) =>
  g.act(0).try.action({
    kind: 'chooseTargets',
    targets: shares.map(
      ([label, share]): ChosenTarget => ({
        kind: 'object',
        id: g.id(label),
        specId: 't1',
        share,
      }),
    ),
  });

/**
 * Casts Yannik and puts its two enters triggers on the stack: the partner-with search (CR 702.124, "target player may put Nikara into their hand") and the exile. Seat 0 has
 * priority with both on the stack.
 */
const castYannik = (g: ReturnType<typeof table>) => {
  g.act(0).cast(YANNIK.name, { pay: true });
  g.passAll();
  g.act(0).orderTriggers(0, 1);
  g.act(0).chooseTargets({ player: 0 });
};

/** Resolves the partner-with search (nothing to find in the library: declined) and the exile of Yannik's own ability, up to the choice of the creature or the targets that follow. */
const enter = (g: ReturnType<typeof table>) => {
  castYannik(g);
  g.passAll();
  g.act(0).decline();
  g.passAll();
};

/** Seat 0 has Yannik in hand and the mana for it; the creatures named are on its side; each other seat has a Bears. */
const table = (
  seats: 2 | 3 | 4,
  mine: readonly (readonly [string, string, Record<string, number>?])[],
  hand: readonly string[] = [YANNIK.name],
) => {
  let b = scenario({ seats })
    .define(YANNIK)
    .define(BEAST)
    .define(KILL)
    .seat(0)
    .hand(...hand)
    .battlefield('Forest', { count: 3 })
    .battlefield('Plains', { count: 2 })
    .library(...FILLER);
  for (const [name, label, counters] of mine) {
    b = b.battlefield(name, counters === undefined ? { label } : { label, counters });
  }
  b = b.seat(1).battlefield(BEARS, { label: 'theirs' }).battlefield('Swamp').hand(KILL.name);
  b = b.library(...FILLER);
  if (seats >= 3)
    b = b
      .seat(2)
      .battlefield(BEARS, { label: 'third' })
      .library(...FILLER);
  if (seats === 4)
    b = b
      .seat(3)
      .battlefield(BEARS, { label: 'fourth' })
      .library(...FILLER);
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
};

describe('how the text reads', () => {
  test('is an enters trigger: a choice of another creature you control exiled until it leaves, then a reflexive ability with the division', () => {
    const trigger = YANNIK.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        {
          kind: 'moveToZone',
          objects: {
            kind: 'choose',
            filter: { types: ['creature'], zone: 'battlefield', controller: 'you', other: true },
          },
          to: 'exile',
          untilSourceLeaves: true,
        },
        {
          kind: 'reflexive',
          carriesMovedFrom: true,
          targets: [
            {
              id: 't1',
              what: { kind: 'object', filter: { types: ['creature'] } },
              divide: { total: { kind: 'powerOf', of: { kind: 'movedFrom' } } },
            },
          ],
          effect: { kind: 'distributeCounters', counter: '+1/+1' },
        },
      ],
    });
    // The creature exiled is chosen as the ability resolves (CR 608.2d): the trigger itself has no target.
    expect(trigger?.targets ?? []).toEqual([]);
  });
});

describe('Yannik, Scavenging Sentinel (CR 610.3, 603.12, 608.2h, 601.2d)', () => {
  test.each([2, 3, 4] as const)(
    '%i seats: the creature chosen is exiled, and its power is divided among the targets of the reflexive ability',
    (seats) => {
      const g = table(seats, [
        [BEARS, 'bears'],
        [SPIDER, 'spider'],
      ]);
      enter(g);
      // Two creatures could be exiled (Yannik is not one of them, CR 109.1): the controller chooses, nothing is targeted.
      expect(g.state.pending?.kind).toBe('choosePermanent');
      g.act(0).choosePermanents('bears');
      g.expect.zone(BEARS, 'exile', { seat: 0 });
      expect(g.state.pending?.kind).toBe('targets');
      // Power 2 is divided among targets of any player: one on Yannik, one on a creature an opponent controls.
      expect(
        pick(g, [
          [YANNIK.name, 1],
          ['theirs', 1],
        ]).ok,
      ).toBe(true);
      g.passAll();
      g.expect.counters(YANNIK.name, { '+1/+1': 1 });
      g.expect.counters('theirs', { '+1/+1': 1 });
      g.expect.counters('spider', {});
      g.expect.zone(YANNIK.name, 'battlefield', { seat: 0 });
      g.expect.invariants();
    },
  );

  test('the power is the exiled creature as it last existed on the battlefield: its +1/+1 counters count (CR 608.2h, 113.7a)', () => {
    const g = table(2, [
      [BEARS, 'bears', { '+1/+1': 2 }],
      [SERRA, 'angel'],
    ]);
    enter(g);
    g.act(0).choosePermanents('bears');
    // 2 + 2 = 4 is the power: exactly 4 is given out.
    expect(pick(g, [['angel', 3]]).ok).toBe(false);
    expect(pick(g, [['angel', 5]]).ok).toBe(false);
    expect(
      pick(g, [
        ['angel', 3],
        [YANNIK.name, 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    g.expect.counters('angel', { '+1/+1': 3 });
    g.expect.counters(YANNIK.name, { '+1/+1': 1 });
  });

  test('each target gets at least one counter, the shares add up to X, and the targets are any creatures', () => {
    const g = table(2, [
      [SERRA, 'angel'],
      [BEARS, 'bears'],
    ]);
    enter(g);
    g.act(0).choosePermanents('angel');
    expect(
      pick(g, [
        ['bears', 4],
        [YANNIK.name, 0],
      ]).ok,
    ).toBe(false);
    expect(
      pick(g, [
        ['bears', 1],
        [YANNIK.name, 1],
      ]).ok,
    ).toBe(false);
    expect(pick(g, [['theirs', 5]]).ok).toBe(false);
    expect(
      pick(g, [
        ['bears', 2],
        ['theirs', 1],
        [YANNIK.name, 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.counters('theirs', { '+1/+1': 1 });
    g.expect.counters(YANNIK.name, { '+1/+1': 1 });
  });

  test('with one creature to exile nothing is asked: it is exiled at once, and Yannik can target itself', () => {
    const g = table(2, [[SPIDER, 'spider']]);
    enter(g);
    g.expect.zone(SPIDER, 'exile', { seat: 0 });
    expect(g.state.pending?.kind).toBe('targets');
    expect(pick(g, [[YANNIK.name, 2]]).ok).toBe(true);
    g.passAll();
    g.expect.counters(YANNIK.name, { '+1/+1': 2 });
  });

  test('zero targets may be chosen: no creature receives counters (ruling 2020-04-17)', () => {
    const g = table(2, [
      [BEARS, 'bears'],
      [SPIDER, 'spider'],
    ]);
    enter(g);
    g.act(0).choosePermanents('spider');
    expect(pick(g, []).ok).toBe(true);
    g.passAll();
    g.expect.zone(SPIDER, 'exile', { seat: 0 });
    g.expect.counters(YANNIK.name, {});
    g.expect.counters('bears', {});
    g.expect.invariants();
  });

  test('a token exiled ceases to exist, and still lets the ability distribute counters (ruling 2020-04-17, CR 111.7)', () => {
    const g = table(2, [[BEARS, 'bears']], [BEAST.name, YANNIK.name]);
    g.act(0).cast(BEAST.name, { pay: true });
    g.passAll();
    // The token and the Bears are the creatures to exile among.
    enter(g);
    expect(g.state.pending?.kind).toBe('choosePermanent');
    const pending = g.state.pending;
    if (pending?.kind !== 'choosePermanent') return;
    expect(pending.legal).toHaveLength(2);
    g.act(0).choosePermanents({ name: 'Beast' });
    // Power 3 of the token as it was: three counters to give out, though nothing is left to return.
    expect(Object.values(g.state.objects).some((o) => o.token != null && o.zone === 'exile')).toBe(
      false,
    );
    expect(pick(g, [['bears', 4]]).ok).toBe(false);
    expect(
      pick(g, [
        ['bears', 2],
        [YANNIK.name, 1],
      ]).ok,
    ).toBe(true);
    g.passAll();
    g.expect.counters('bears', { '+1/+1': 2 });
    g.expect.counters(YANNIK.name, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('the creature returns under its owner when Yannik leaves the battlefield, as a new object with no counters (CR 610.3, ruling 2020-04-17)', () => {
    const g = table(2, [[BEARS, 'bears', { '+1/+1': 1 }]]);
    enter(g);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    expect(pick(g, [[YANNIK.name, 3]]).ok).toBe(true);
    g.passAll();
    g.expect.counters(YANNIK.name, { '+1/+1': 3 });
    g.act(0).pass();
    g.act(1).cast(KILL.name, { pay: true, targets: [{ name: YANNIK.name }] });
    g.passAll();
    g.expect.zone(YANNIK.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.counters('bears', {});
  });

  test('if Yannik left the battlefield before the ability resolves nothing is exiled and the reflexive ability does not trigger (ruling 2020-04-17)', () => {
    const g = table(2, [
      [BEARS, 'bears'],
      [SPIDER, 'spider'],
    ]);
    castYannik(g);
    // Both enters triggers are on the stack and the opponent kills Yannik in response.
    g.act(0).pass();
    g.act(1).cast(KILL.name, { pay: true, targets: [{ name: YANNIK.name }] });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(YANNIK.name, 'graveyard', { seat: 0 });
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(SPIDER, 'battlefield', { seat: 0 });
    // Nothing is waiting: no question, no reflexive ability on the stack.
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(0);
    g.expect.invariants();
  });

  test('"another": with no other creature of yours nothing is exiled, so there is no reflexive ability', () => {
    const g = table(2, []);
    enter(g);
    g.expect.zone(YANNIK.name, 'battlefield', { seat: 0 });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(0);
    g.expect.counters(YANNIK.name, {});
    // A creature an opponent controls is never exiled by it.
    g.expect.zone(BEARS, 'battlefield', { seat: 1 });
  });

  test('a target that becomes illegal in response loses its share, which is not given to another (ruling 2020-04-17)', () => {
    const g = table(2, [[SPIDER, 'spider']]);
    enter(g);
    expect(
      pick(g, [
        ['theirs', 1],
        [YANNIK.name, 1],
      ]).ok,
    ).toBe(true);
    g.act(0).pass();
    g.act(1).cast(KILL.name, { pay: true, targets: ['theirs'] });
    g.passAll();
    g.expect.counters(YANNIK.name, { '+1/+1': 1 });
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });
});

describe('the wording stays narrow (SYNTHETIC texts)', () => {
  const unsupported = (text: string) =>
    expect(withText('Yannik, Scavenging Sentinel', text).support.status).toBe('unsupported');
  const supported = (text: string) =>
    expect(withText('Yannik, Scavenging Sentinel', text).support.status).toBe('supported');

  test('the exile alone, and with the division, are read', () => {
    supported('When ~ enters, exile another creature you control until ~ leaves the battlefield.');
    supported(
      "When ~ enters, exile another creature you control until ~ leaves the battlefield. When you do, distribute X +1/+1 counters among any number of target creatures, where X is the exiled creature's power.",
    );
  });

  test('near misses are not read', () => {
    // Not until it leaves the battlefield: another effect.
    unsupported(
      "When ~ enters, exile another creature you control. When you do, distribute X +1/+1 counters among any number of target creatures, where X is the exiled creature's power.",
    );
    // An opponent's creature is not one the controller chooses among here.
    unsupported(
      'When ~ enters, exile another creature an opponent controls until ~ leaves the battlefield.',
    );
    // An X that nothing defines is never read in an ability.
    unsupported(
      'When ~ enters, exile another creature you control until ~ leaves the battlefield. When you do, distribute X +1/+1 counters among any number of target creatures.',
    );
    // The exiled creature's power is read only after an exile of the same ability.
    unsupported(
      "When ~ enters, distribute X +1/+1 counters among any number of target creatures, where X is the exiled creature's power.",
    );
    // A spell has no permanent to leave the battlefield.
    expect(
      withText(
        'Biogenic Upgrade',
        'Exile another creature you control until ~ leaves the battlefield.',
      ).support.status,
    ).toBe('unsupported');
  });
});
