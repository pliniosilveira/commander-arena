// Majestic Myriarch (Symbiotic Swarm deck, issue 200), the real card read through the grammar with no override: "Majestic Myriarch's power and toughness are each equal to twice the
// number of creatures you control. / At the beginning of each combat, this creature gains flying until end of turn if you control a creature with flying. The same is true for first
// strike, double strike, deathtouch, haste, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance." (CR 604.3, 208.2a, 613.4a, 603.2, 611.2a, 608.2c, 613.1f.)
// The other creatures are SYNTHETIC, written with the wording of real cards.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FILLER = Array.from({ length: 14 }, () => 'Island');
const MYRIARCH = real('Majestic Myriarch');
const body = (name: string, text: string, stats: [string, string] = ['1', '1']) =>
  parsed(`SYNTHETIC ${name}`, 'Creature — Bear', text, {
    manaCost: '{1}',
    power: stats[0],
    toughness: stats[1],
  });

const FLIER = body('Myriarch Flier', 'Flying');
const BITER = body('Myriarch Biter', 'Deathtouch, haste');
const BEAR = body('Myriarch Bear', '');
const SKULKER = body('Myriarch Skulker', 'Skulk');
const FOE_FLIER = body('Myriarch Foe Flier', 'Flying, lifelink');
const FOE_BEAR = body('Myriarch Foe Bear', '');
const WALKER = body('Myriarch Walker', 'Swampwalk');
// Gives itself reach at the beginning of each combat, so the keyword is there only once its trigger has resolved.
const REACHER = body(
  'Myriarch Reacher',
  'At the beginning of each combat, ~ gains reach until end of turn.',
);
const ALL = [FLIER, BITER, BEAR, SKULKER, FOE_FLIER, FOE_BEAR, WALKER, REACHER];

const build = (
  opts: {
    seats?: 2 | 3 | 4;
    active?: number;
    mine?: readonly string[];
    theirs?: readonly string[];
    graveyard?: readonly string[];
  } = {},
) => {
  const seats = opts.seats ?? 2;
  let b = scenario({ seats }).define(MYRIARCH);
  for (const card of ALL) b = b.define(card);
  const mine = b
    .seat(0)
    .library(...FILLER)
    .battlefield(...(opts.mine ?? [MYRIARCH.name]));
  if (opts.graveyard !== undefined) mine.graveyard(...opts.graveyard);
  for (let seat = 1; seat < seats; seat++) {
    b.seat(seat)
      .library(...FILLER)
      .battlefield(...(opts.theirs ?? []));
  }
  return b.at('precombatMain', { active: (opts.active ?? 0) as 0 | 1, turn: 3 }).build();
};

/** Seat 1 holds a Lightning Bolt and a Mountain; seat 0 has the Myriarch, a Bear and a Flier. */
const bolted = (active: 0 | 1 = 1) => {
  let b = scenario().define(MYRIARCH);
  for (const card of ALL) b = b.define(card);
  b.seat(0)
    .library(...FILLER)
    .battlefield(MYRIARCH.name, BEAR.name, FLIER.name);
  b.seat(1)
    .library(...FILLER)
    .hand('Lightning Bolt')
    .battlefield('Mountain');
  return b.at('precombatMain', { active, turn: 3 }).build();
};

describe('the grammar reads the real card', () => {
  test('Majestic Myriarch is fully supported through the grammar only', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'Majestic Myriarch',
        typeLine: 'Creature — Chimera',
        manaCost: '{4}{G}',
        power: '*',
        toughness: '*',
        oracleText:
          "Majestic Myriarch's power and toughness are each equal to twice the number of creatures you control.\nAt the beginning of each combat, this creature gains flying until end of turn if you control a creature with flying. The same is true for first strike, double strike, deathtouch, haste, hexproof, indestructible, lifelink, menace, reach, trample, and vigilance.",
      }),
    );
    expect(imported.support.status).toBe('supported');
    expect(imported.support.unparsed).toEqual([]);
    const text = JSON.stringify(imported.definition.faces[0]?.abilities);
    expect(text).toContain('"kind":"characteristicPt"');
    expect(text).toContain('"kind":"times","factor":2');
    expect(text).toContain('"step":"beginCombat","whose":"each"');
  });

  test('the trigger names the twelve keywords in the order written, one conditional each', () => {
    const trigger = MYRIARCH.faces[0]?.abilities.find((a) => a.kind === 'triggered');
    expect(trigger?.kind).toBe('triggered');
    if (trigger?.kind !== 'triggered' || trigger.effect.kind !== 'sequence') {
      throw new Error('a sequence of effects was expected');
    }
    const effects = trigger.effect.effects;
    expect(effects).toHaveLength(12);
    expect(
      effects.map((e) =>
        e.kind === 'conditional' && e.effect.kind === 'grantKeyword'
          ? e.effect.keyword.kind
          : e.kind,
      ),
    ).toEqual([
      'flying',
      'firstStrike',
      'doubleStrike',
      'deathtouch',
      'haste',
      'hexproof',
      'indestructible',
      'lifelink',
      'menace',
      'reach',
      'trample',
      'vigilance',
    ]);
  });

  test.each([
    [
      'a landwalk in the list',
      'flying until end of turn if you control a creature with flying. The same is true for landwalk and haste.',
    ],
    [
      'a protection in the list',
      'flying until end of turn if you control a creature with flying. The same is true for protection and haste.',
    ],
    [
      'a different keyword tested',
      'flying until end of turn if you control a creature with reach. The same is true for haste.',
    ],
    [
      'an opponent’s creature tested',
      'flying until end of turn if an opponent controls a creature with flying. The same is true for haste.',
    ],
    [
      'a keyword twice',
      'flying until end of turn if you control a creature with flying. The same is true for haste and haste.',
    ],
  ])('does not read %s', (_why, rest) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Myriarch Variant',
        typeLine: 'Creature — Chimera',
        manaCost: '{4}{G}',
        power: '2',
        toughness: '2',
        oracleText: `At the beginning of each combat, this creature gains ${rest}`,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Majestic Myriarch: twice the number of creatures you control (CR 604.3, 208.2a)', () => {
  test('it counts itself, so it is at least 2/2, and each creature you control adds two', () => {
    const alone = build();
    alone.expect.pt(MYRIARCH.name, 2, 2);
    const g = build({ mine: [MYRIARCH.name, BEAR.name, FLIER.name] });
    g.expect.pt(MYRIARCH.name, 6, 6);
    g.expect.invariants();
  });

  test('only the creatures you control count, whatever the opponents have (4 seats)', () => {
    const g = build({
      seats: 4,
      mine: [MYRIARCH.name, BEAR.name],
      theirs: [FOE_BEAR.name, FOE_FLIER.name],
    });
    // Seats 1 to 3 each control the two creatures; none of the six is counted.
    g.expect.pt(MYRIARCH.name, 4, 4);
    g.expect.invariants();
  });

  test('it follows the board: a creature that dies takes two points off each (CR 611.3a)', () => {
    const g = bolted();
    g.expect.pt(MYRIARCH.name, 6, 6);
    g.act(1).cast('Lightning Bolt', { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.pt(MYRIARCH.name, 4, 4);
  });

  test('in a graveyard it applies too (CR 604.3): twice the creatures its owner controls', () => {
    const g = build({ mine: [BEAR.name, FLIER.name], graveyard: [MYRIARCH.name] });
    g.expect.pt({ name: MYRIARCH.name, zone: 'graveyard' }, 4, 4);
  });
});

describe('Majestic Myriarch: the keywords at the beginning of each combat (CR 603.2, 611.2a, 608.2c)', () => {
  const combat = (g: ReturnType<typeof build>) => {
    g.advanceTo('beginningOfCombat');
    g.passAll();
  };

  test('it gains each listed keyword that a creature you control has, and no other', () => {
    const g = build({ mine: [MYRIARCH.name, FLIER.name, BITER.name, BEAR.name, SKULKER.name] });
    combat(g);
    g.expect.derived(MYRIARCH.name, { keywords: ['flying', 'deathtouch', 'haste'] });
    // The creatures that had them keep exactly theirs: only the Myriarch gains.
    g.expect.derived(BEAR.name, { keywords: [] });
    g.expect.invariants();
  });

  test('a keyword that is not in the list is not gained (skulk), nor is a landwalk', () => {
    const g = build({ mine: [MYRIARCH.name, SKULKER.name, WALKER.name] });
    combat(g);
    g.expect.derived(MYRIARCH.name, { keywords: [] });
  });

  test('the keywords of the opponents’ creatures are not looked at (3 seats)', () => {
    const g = build({
      seats: 3,
      mine: [MYRIARCH.name, BEAR.name],
      theirs: [FOE_FLIER.name],
    });
    combat(g);
    g.expect.derived(MYRIARCH.name, { keywords: [] });
  });

  test('it triggers at the beginning of combat on an opponent’s turn too, from your own creatures', () => {
    const g = build({ active: 1, mine: [MYRIARCH.name, FLIER.name], theirs: [FOE_BEAR.name] });
    combat(g);
    g.expect.derived(MYRIARCH.name, { keywords: ['flying'] });
  });

  test('with no creature that has any of them, it gains nothing', () => {
    const g = build({ mine: [MYRIARCH.name, BEAR.name] });
    combat(g);
    g.expect.derived(MYRIARCH.name, { keywords: [] });
  });

  test('the keywords last until end of turn only', () => {
    const g = build({ mine: [MYRIARCH.name, FLIER.name] });
    combat(g);
    g.advanceTo('end');
    g.expect.derived(MYRIARCH.name, { keywords: ['flying'] });
    g.advanceTo('upkeep', { turn: 'next' });
    g.expect.derived(MYRIARCH.name, { keywords: [] });
  });

  test('a keyword another trigger gave before this one resolves counts (the ruling of 2017-07-14)', () => {
    const first = build({ mine: [MYRIARCH.name, REACHER.name] });
    first.advanceTo('beginningOfCombat');
    // Put the Myriarch's trigger on the stack first, so that it resolves last, after the Reacher has given itself reach.
    first.act(0).orderTriggers(MYRIARCH.name, REACHER.name);
    first.passAll();
    first.expect.derived(MYRIARCH.name, { keywords: ['reach'] });

    const second = build({ mine: [MYRIARCH.name, REACHER.name] });
    second.advanceTo('beginningOfCombat');
    // The other way round, the Myriarch looks before the Reacher has reach and gains nothing.
    second.act(0).orderTriggers(REACHER.name, MYRIARCH.name);
    second.passAll();
    second.expect.derived(MYRIARCH.name, { keywords: [] });
  });

  test('what it gains is fixed as the ability resolves: the creature leaving later takes nothing back', () => {
    const g = bolted(1);
    g.advanceTo('beginningOfCombat');
    g.passAll();
    g.expect.derived(MYRIARCH.name, { keywords: ['flying'] });
    g.act(1).cast('Lightning Bolt', { targets: [FLIER.name], pay: true });
    g.passAll();
    g.expect.derived(MYRIARCH.name, { keywords: ['flying'] });
    g.expect.invariants();
  });
});
