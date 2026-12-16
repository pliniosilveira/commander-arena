// Arcane Maelstrom (issue 197), group 11: Conspire, given to "each red or green instant or sorcery spell you cast". The REAL Oracle text of Wort, the Raidmother (the corpus's
// golden.jsonl) goes through the grammar as a card with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text
// are what the engine runs. Pins: CR 702.78a and 702.78b (Conspire: an optional additional cost of tapping two untapped creatures that each share a color with the spell, one question and one
// payment for each instance, and "when you cast this spell, if its conspire cost was paid" the spell is copied, with new targets possible), CR 601.2b and 601.2h (the cost is chosen and paid
// as the spell is cast), CR 603.4 (the intervening "if"), CR 707.10 (a copy is not cast), CR 613.1f (the grant is a layer 6 effect that is gone once Wort is). Three seats: only the
// creatures of the caster can be tapped, only the spells of the controller of Wort are given conspire. Cards named SYNTHETIC are not real.
import { readFileSync } from 'node:fs';
import { type CardDefinition, type GameObject, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const WORT = real('Wort, the Raidmother'); // 3/3, red and green
// SYNTHETIC: a second source of the same grant, so a spell has two instances of conspire.
const BANNER = parsed(
  'SYNTHETIC Banner',
  'Enchantment',
  'Each red or green instant or sorcery spell you cast has conspire.',
);
// SYNTHETIC: a green instant with a target, a red creature, and a red sorcery with a sacrifice as an additional cost.
const GROWTH = parsed(
  'SYNTHETIC Growth',
  'Instant',
  'Target creature gets +3/+3 until end of turn.',
  { manaCost: '{G}', colors: ['G'] },
);
const IMP = parsed('SYNTHETIC Imp', 'Creature — Imp', 'Flying', {
  manaCost: '{R}',
  colors: ['R'],
  power: '1',
  toughness: '1',
});
const OFFERING = parsed(
  'SYNTHETIC Offering',
  'Sorcery',
  'As an additional cost to cast this spell, sacrifice a creature.\n~ deals 2 damage to any target.',
  { manaCost: '{R}', colors: ['R'] },
);
const BOLT = 'Lightning Bolt'; // red instant
const MURDER = 'Murder'; // black instant
const DIVINATION = 'Divination'; // blue sorcery
const GOBLIN = 'Raging Goblin'; // red 1/1
const BEARS = 'Grizzly Bears'; // green 2/2
const SPIDER = 'Giant Spider'; // green 2/4
const ANGEL = 'Serra Angel'; // white 4/4
const ISLANDS = Array.from({ length: 10 }, () => 'Island');

const copiesOf = (g: ScenarioGame): GameObject[] =>
  g.state.stack
    .map((id) => g.state.objects[id])
    .filter((o): o is GameObject => o?.copyOf !== undefined);

const tapped = (g: ScenarioGame, name: string): boolean => g.object(name).tapped;

interface Board {
  /** The permanents of seat 0, besides one Mountain, one Forest and Wort. */
  readonly mine: readonly string[];
  /** Creatures of seat 0 that are tapped. */
  readonly tappedMine?: readonly string[];
  readonly hand?: readonly string[];
  readonly banner?: boolean;
  readonly wort?: boolean;
  /** The permanents of the opponents. */
  readonly theirs?: readonly string[];
  readonly caster?: 0 | 1;
}

const board = (b: Board): ScenarioGame => {
  const w = scenario({ seats: 3 })
    .define(WORT)
    .define(BANNER)
    .define(GROWTH)
    .define(IMP)
    .define(OFFERING);
  w.seat(0)
    .life(20)
    .library(...ISLANDS)
    .hand(...(b.hand ?? [BOLT]))
    .battlefield('Mountain', 'Mountain', 'Forest', 'Swamp', 'Swamp', 'Island', 'Island')
    .battlefield(...(b.wort === false ? [] : [WORT.name]))
    .battlefield(...b.mine);
  for (const name of b.tappedMine ?? []) w.battlefield(name, { tapped: true });
  if (b.banner === true) w.battlefield(BANNER.name);
  w.seat(1)
    .life(20)
    .library(...ISLANDS)
    .battlefield(...(b.theirs ?? []));
  w.seat(2)
    .life(20)
    .library(...ISLANDS);
  return w.at('precombatMain', { active: 0 }).build();
};

describe('Wort, the Raidmother (CR 702.78a, 613.1f): what the grammar writes', () => {
  test('the card is valid; the grant is conspire to the red or green instants and sorceries of its controller', () => {
    expect(validateCard(WORT)).toEqual([]);
    const grant = WORT.faces[0]?.abilities[1];
    expect(grant).toMatchObject({
      kind: 'static',
      static: {
        kind: 'grantKeywordToSpells',
        keyword: { kind: 'conspire' },
        what: { controller: 'you' },
      },
    });
    const what =
      grant?.kind === 'static' && grant.static.kind === 'grantKeywordToSpells'
        ? grant.static.what
        : undefined;
    // Four members, one for each color and kind: red instant, red sorcery, green instant, green sorcery.
    const members = (what?.anyOf ?? []).map((m) => `${m.colors?.join()} ${m.types?.join()}`).sort();
    expect(members).toEqual(['G instant', 'G sorcery', 'R instant', 'R sorcery']);
  });

  test('one color and one kind is a plain filter, no color is any color, and other wordings stay unread', () => {
    const one = parsed(
      'SYNTHETIC One',
      'Enchantment',
      'Each red sorcery spell you cast has conspire.',
    );
    expect(one.faces[0]?.abilities[0]).toMatchObject({
      static: { what: { colors: ['R'], types: ['sorcery'], controller: 'you' } },
    });
    const any = parsed(
      'SYNTHETIC Any',
      'Enchantment',
      'Each instant or sorcery spell you cast has conspire.',
    );
    expect(any.faces[0]?.abilities[0]).toMatchObject({
      static: { what: { anyOf: [{ types: ['instant'] }, { types: ['sorcery'] }] } },
    });
    for (const text of [
      'Each red or green instant or sorcery spell you cast has conspire',
      'Each red or green instant or sorcery spell your opponents cast has conspire.',
      'Each red or green instant or sorcery spell you cast has conspire and flying.',
      'Each red or green instant or sorcery spell you cast has conspire 2.',
      'Each red or green instant or sorcery spell you cast has convoke.',
    ]) {
      const imported = importCard(
        syntheticCard({
          name: 'SYNTHETIC Unread',
          typeLine: 'Enchantment',
          manaCost: '{2}',
          oracleText: text,
        }),
        undefined,
        NO_OVERRIDES,
      );
      expect(imported.support.status, text).not.toBe('supported');
    }
  });
});

describe('Wort, the Raidmother (CR 702.78a): paying the conspire cost', () => {
  test('a red spell asks once the mana is paid; with exactly two creatures that share a color, accepting taps them', () => {
    const g = board({ mine: [GOBLIN] });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    const d = g.state.pending;
    if (d?.kind !== 'confirmOptional') throw new Error(`expected confirmOptional, got ${d?.kind}`);
    expect(d).toMatchObject({ purpose: 'conspire', seat: 0 });
    g.act(0).accept();
    // Wort and the Raging Goblin are the two creatures that share red with the spell.
    expect(tapped(g, WORT.name)).toBe(true);
    expect(tapped(g, GOBLIN)).toBe(true);
    // The spell and, above it, the trigger (CR 603.4).
    expect(g.state.stack).toHaveLength(2);
    g.expect.invariants();
  });

  test('the copy is put onto the stack, is not cast, and its new targets are chosen by the caster', () => {
    const g = board({ mine: [GOBLIN] });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).accept();
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    expect(copiesOf(g)).toHaveLength(1);
    expect(copiesOf(g)[0]?.controller).toBe(0);
    expect(g.state.seats[0]?.spellsCastThisTurn).toBe(1);
    g.passAll();
    // The copy hit the third player, the spell the second.
    expect(g.state.seats[1]?.life).toBe(17);
    expect(g.state.seats[2]?.life).toBe(17);
    g.expect.invariants();
  });

  test('declining casts the spell with nothing tapped and no copy', () => {
    const g = board({ mine: [GOBLIN] });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).decline();
    expect(tapped(g, WORT.name)).toBe(false);
    expect(tapped(g, GOBLIN)).toBe(false);
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(copiesOf(g)).toHaveLength(0);
    expect(g.state.seats[1]?.life).toBe(17);
  });

  test('with exactly two creatures that share a color the question is the only one; the others stay untapped', () => {
    const g = board({ mine: [GOBLIN, BEARS], hand: [GROWTH.name] });
    // The green instant: Wort and the Bears share green with it; the Goblin does not.
    g.act(0).cast(GROWTH.name, { targets: [{ name: WORT.name }], pay: true });
    g.act(0).accept();
    expect(g.state.stack).toHaveLength(2);
    expect(tapped(g, BEARS)).toBe(true);
    expect(tapped(g, WORT.name)).toBe(true);
    expect(tapped(g, GOBLIN)).toBe(false);
  });

  test('three candidates: a choice of exactly two', () => {
    const g = board({ mine: [BEARS, SPIDER, ANGEL], hand: [GROWTH.name] });
    g.act(0).cast(GROWTH.name, { targets: [{ name: WORT.name }], pay: true });
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d).toMatchObject({ purpose: 'tap', forCost: true, min: 2, max: 2 });
    // Wort, the Bears and the Spider are green; the Angel is white and the lands are no creatures.
    expect(d.legal).toHaveLength(3);
    g.act(0).choosePermanents(BEARS, SPIDER);
    expect(tapped(g, BEARS)).toBe(true);
    expect(tapped(g, SPIDER)).toBe(true);
    expect(tapped(g, WORT.name)).toBe(false);
    expect(tapped(g, ANGEL)).toBe(false);
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ name: BEARS });
    expect(copiesOf(g)).toHaveLength(1);
    g.expect.invariants();
  });

  test('not asked with fewer than two creatures that share a color with the spell', () => {
    // Wort shares red with the Bolt; the Bears (green) and the Angel (white) do not.
    const g = board({ mine: [BEARS, ANGEL] });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('a tapped creature and a creature of an opponent are no candidates', () => {
    const g = board({ mine: [], tappedMine: [GOBLIN], theirs: [GOBLIN] });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('a spell that is neither red nor green, or not an instant or sorcery, is not given conspire', () => {
    const g = board({ mine: [GOBLIN], hand: [MURDER, DIVINATION] });
    g.act(0).cast(MURDER, { targets: [{ name: GOBLIN }], pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    g.passAll();
    g.act(0).cast(DIVINATION, { pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('the spells of another player are not given conspire', () => {
    const w = scenario({ seats: 3 }).define(WORT);
    w.seat(0)
      .life(20)
      .library(...ISLANDS)
      .battlefield(WORT.name);
    w.seat(1)
      .life(20)
      .library(...ISLANDS)
      .hand(BOLT)
      .battlefield('Mountain', GOBLIN, BEARS);
    w.seat(2)
      .life(20)
      .library(...ISLANDS);
    const g = w.at('precombatMain', { active: 1 }).build();
    g.act(1).cast(BOLT, { targets: [{ player: 2 }], pay: true });
    expect(g.state.pending?.kind).toBe('priority');
    expect(g.state.stack).toHaveLength(1);
  });

  test('cancelling takes the whole cast back (CR 733)', () => {
    const g = board({ mine: [GOBLIN] });
    const before = g.positionHash();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cancel();
    g.expect.position(before);
  });

  test('cancelling at the choice of the two creatures takes the cast back too', () => {
    const g = board({ mine: [BEARS, SPIDER], hand: [GROWTH.name] });
    const before = g.positionHash();
    g.act(0).cast(GROWTH.name, { targets: [{ name: WORT.name }], pay: true });
    g.act(0).accept();
    g.act(0).cancel();
    g.expect.position(before);
  });
});

describe('Wort, the Raidmother: cast for real', () => {
  test('the two Goblin Warrior tokens it makes share red and green with the spells it gives conspire', () => {
    const w = scenario({ seats: 3 }).define(WORT);
    w.seat(0)
      .life(20)
      .library(...ISLANDS)
      .hand(WORT.name, BOLT)
      .battlefield(...Array.from({ length: 8 }, () => 'Mountain'));
    w.seat(1)
      .life(20)
      .library(...ISLANDS);
    w.seat(2)
      .life(20)
      .library(...ISLANDS);
    const g = w.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(WORT.name, { pay: true });
    g.passAll();
    const tokens = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== null,
    );
    expect(tokens).toHaveLength(2);
    // The grant works from the moment Wort is on the battlefield: the Bolt asks, with Wort and both tokens to choose from (summoning sickness does not matter, CR 302.6).
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'choosePermanent') throw new Error(`expected choosePermanent, got ${d?.kind}`);
    expect(d.legal).toHaveLength(3);
    g.act(0).choose({ kind: 'choosePermanents', objects: tokens.map((t) => t.id) });
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    expect(g.state.seats[1]?.life).toBe(17);
    expect(g.state.seats[2]?.life).toBe(17);
    g.expect.invariants();
  });
});

describe('Wort, the Raidmother (CR 702.78b, 613.1f): two instances, and a spell that lost conspire', () => {
  test('two instances are asked one after the other, each with its own two creatures and its own copy', () => {
    const g = board({ mine: [GOBLIN, BEARS, SPIDER], banner: true });
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    // Instance one: Wort and the Goblin share red with it, and nothing else does: exactly two.
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', purpose: 'conspire' });
    g.act(0).accept();
    // Instance two: they are tapped now, no other creature shares red: it is not asked.
    expect(g.state.pending?.kind).toBe('priority');
    g.passAll();
    g.expect.pending('targets', 0);
    g.act(0).chooseTargets({ player: 2 });
    expect(copiesOf(g)).toHaveLength(1);
  });

  test('both instances paid: two copies; one paid: one copy; none: no copy', () => {
    const play = (answers: readonly boolean[]) => {
      // Four red-and-green creatures: two for each instance (the Bolt shares red with Wort and the three Goblin Warriors).
      const g = board({ mine: [GOBLIN, GOBLIN, GOBLIN], banner: true });
      g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
      for (const pay of answers) {
        const d = g.state.pending;
        if (d?.kind === 'confirmOptional') {
          g.act(0).choose(pay ? { kind: 'acceptOptional' } : { kind: 'declineOptional' });
        }
        if (g.state.pending?.kind === 'choosePermanent') {
          const legal = g.state.pending.legal;
          g.choose({ kind: 'choosePermanents', objects: legal.slice(0, 2) });
        }
      }
      return g;
    };
    expect(play([false, false]).state.stack).toHaveLength(1);
    const one = play([true, false]);
    expect(one.state.stack).toHaveLength(2);
    const both = play([true, true]);
    expect(both.state.stack).toHaveLength(2);
    both.passAll();
    for (let i = 0; i < 2; i++) {
      both.expect.pending('targets', 0);
      both.act(0).chooseTargets({ player: 2 });
    }
    expect(copiesOf(both)).toHaveLength(2);
    both.expect.invariants();
  });

  test('a spell that loses conspire as it is cast does not copy, even with the two creatures tapped', () => {
    // CR 613.1f: sacrificing Wort for the additional cost of the spell takes the grant away before the spell is cast.
    const g = board({ mine: [GOBLIN, IMP.name], hand: [OFFERING.name] });
    g.act(0).cast(OFFERING.name, { targets: [{ player: 1 }], pay: true });
    g.act(0).choosePermanents(WORT.name);
    g.expect.zone(WORT.name, 'graveyard', { seat: 0 });
    // Conspire was part of the cost when it was chosen (CR 601.2b): the Goblin and the Imp can be tapped for it.
    expect(g.state.pending).toMatchObject({ kind: 'confirmOptional', purpose: 'conspire' });
    g.act(0).accept();
    expect(tapped(g, GOBLIN)).toBe(true);
    expect(tapped(g, IMP.name)).toBe(true);
    // The spell no longer has conspire as it becomes cast: nothing triggers.
    expect(g.state.stack).toHaveLength(1);
    g.passAll();
    expect(copiesOf(g)).toHaveLength(0);
    expect(g.state.seats[1]?.life).toBe(18);
  });
});
