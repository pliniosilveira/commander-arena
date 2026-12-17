// "For each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature. Exile those tokens at end of
// combat." (Mirror Match, real Oracle text from the golden corpus) read through the grammar and played through applyAction with three seats. The other cards are SYNTHETIC.
// Pins: CR 506.3e (a creature put onto the battlefield blocking blocks only an attacker of its controller or a planeswalker that player controls), CR 509.1h (the attacker becomes
// blocked), CR 509.3a, 509.3c and 509.3d (no "blocks" trigger for a creature put onto the battlefield blocking; "becomes blocked" and "becomes blocked by" do trigger), CR 707.2
// (copiable values), CR 603.7c and 511.1 (the delayed exile at end of combat).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = cards.find(({ name }) => name === 'Mirror Match');
if (golden === undefined) throw new Error('Mirror Match is not in the golden corpus');
const imported = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const MATCH: CardDefinition = imported.definition;

const SNEAK = parsed('SYNTHETIC Sneak', 'Creature — Rogue', "~ can't be blocked.", {
  manaCost: '{1}{U}',
  power: '1',
  toughness: '1',
});
// A copy of it that blocks gains its controller nothing (CR 509.3a); the attacker's controller gains 2 once (CR 509.3c) and 3 for each creature blocking it (CR 509.3d).
const WATCHED = parsed(
  'SYNTHETIC Watched Brute',
  'Creature — Beast',
  'Whenever ~ blocks, you gain 1 life.\nWhenever ~ becomes blocked, you gain 2 life.\nWhenever ~ becomes blocked by a creature, you gain 3 life.',
  { manaCost: '{2}{G}', power: '1', toughness: '4' },
);
const WALKER = parsed(
  'SYNTHETIC Mirror Walker',
  'Legendary Planeswalker — Quiet',
  '+1: Draw a card.',
  {
    manaCost: '{3}',
    loyalty: '4',
  },
);
const BEARS = 'Grizzly Bears';
const GOBLIN = 'Raging Goblin';
const VANILLA = 'SYNTHETIC Vanilla 3/3';
const ISLANDS = Array.from({ length: 10 }, () => 'Island');

describe('the text is read', () => {
  test('a copy of each creature attacking you or a planeswalker you control, blocking it, exiled at end of combat', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(MATCH.faces[0]?.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        {
          kind: 'createCopies',
          objects: {
            kind: 'each',
            filter: {
              zone: 'battlefield',
              types: ['creature'],
              attackingYou: 'orPlaneswalkers',
            },
          },
          blockingOriginals: true,
        },
        {
          kind: 'delayedTrigger',
          at: { step: 'combatEnd', whose: 'each' },
          effect: { kind: 'exile', objects: { kind: 'moved' } },
        },
      ],
    });
    expect(validateCard(MATCH)).toEqual([]);
  });

  test.each([
    // The token blocks the creature it copies, nothing else is read.
    "For each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking target creature.",
    "For each creature attacking you or a planeswalker you control, create a token that's a copy of that creature.",
    "For each creature attacking you or a planeswalker you control, create a token that's a copy of that creature and that's blocking that creature and draw a card.",
  ])('is not read: %s', (text) => {
    const card = importCard(
      syntheticCard({
        name: 'SYNTHETIC Not Read',
        typeLine: 'Instant',
        oracleText: text,
        manaCost: '{U}',
      }),
      undefined,
      NO_OVERRIDES,
    );
    expect(card.support.status).toBe('unsupported');
  });
});

describe('Mirror Match on three seats', () => {
  /**
   * Seat 1 attacks: Bears and the unblockable Sneak attack seat 0, the Goblin attacks seat 0's planeswalker, the Vanilla 3/3 attacks seat 2. Nobody declares a blocker, then seat 0
   * casts Mirror Match in the declare blockers step.
   */
  function cast(extra: readonly string[] = []): ScenarioGame {
    const b = scenario({ seats: 3 }).define(MATCH).define(SNEAK).define(WATCHED).define(WALKER);
    b.seat(0)
      .hand(MATCH.name)
      .battlefield('Island', { count: 6 })
      .battlefield(WALKER.name)
      .library(...ISLANDS);
    b.seat(1)
      .battlefield(BEARS, GOBLIN, VANILLA, SNEAK.name, ...extra)
      .library(...ISLANDS);
    b.seat(2).library(...ISLANDS);
    const g = b.at('precombatMain', { active: 1, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([
      { attacker: BEARS, target: { player: 0 } },
      { attacker: SNEAK.name, target: { player: 0 } },
      { attacker: GOBLIN, target: WALKER.name },
      { attacker: VANILLA, target: { player: 2 } },
      ...extra.map((attacker) => ({ attacker, target: { player: 0 } as const })),
    ]);
    g.advanceTo('declareBlockers');
    while (g.state.pending?.kind === 'declareBlockers') g.act(g.state.pending.seat).noBlocks();
    // Priority is the active player's first (CR 117.3b): seat 1 passes, seat 0 casts.
    while (g.state.pending?.kind === 'priority' && g.state.pending.seat !== 0) {
      g.act(g.state.pending.seat).pass();
    }
    g.act(0).cast(MATCH.name, { pay: true });
    g.passAll();
    return g;
  }
  const tokensOf = (g: ScenarioGame) =>
    g.state.combat?.blocks.filter((b) => g.state.objects[b.blocker]?.token != null) ?? [];
  /** The attacker of that name: seat 1's, not a copy of it. */
  const original = (g: ScenarioGame, name: string) => g.id({ name, seat: 1, zone: 'battlefield' });
  const blockerOf = (g: ScenarioGame, attacker: string) =>
    g.state.combat?.blocks
      .filter((b) => b.attacker === original(g, attacker))
      .map((b) => b.blocker) ?? [];

  test('the attackers of the caster and of their planeswalker are each blocked by a copy of themselves; the attacker of the other opponent is not', () => {
    const g = cast();
    expect(tokensOf(g)).toHaveLength(3);
    for (const attacker of [BEARS, SNEAK.name, GOBLIN]) {
      const [token] = blockerOf(g, attacker);
      expect(blockerOf(g, attacker)).toHaveLength(1);
      // The token is a copy of the attacker, under the caster's control.
      expect(g.find({ name: attacker, seat: 0, zone: 'battlefield' }).map((o) => o.id)).toEqual([
        token,
      ]);
      expect(
        g.state.combat?.attackers.find((a) => a.object === original(g, attacker))?.blocked,
      ).toBe(true);
    }
    expect(blockerOf(g, VANILLA)).toEqual([]);
    expect(g.find({ name: VANILLA, zone: 'battlefield' })).toHaveLength(1);
    g.expect.invariants();
  });

  test('blocked attackers deal no damage to the caster; the tokens still on the battlefield are exiled at end of combat', () => {
    const g = cast([WATCHED.name]);
    g.act(1).orderTriggers(0, 1);
    g.passAll();
    const life0 = g.state.seats[0]?.life;
    const life2 = g.state.seats[2]?.life;
    g.advanceTo('combatDamage');
    expect(g.state.seats[0]?.life).toBe(life0);
    expect(g.state.seats[2]?.life).toBe((life2 ?? 0) - 3);
    // The 1/4 Brute and its copy both survive the damage; the 2/2, 1/1 pairs traded.
    expect(g.find({ name: WATCHED.name, seat: 0, zone: 'battlefield' })).toHaveLength(1);
    g.advanceTo('postcombatMain');
    expect(g.find({ name: WATCHED.name, seat: 0, zone: 'battlefield' })).toEqual([]);
    expect(
      Object.values(g.state.objects).filter((o) => o.token !== null && o.zone === 'battlefield'),
    ).toEqual([]);
    expect(g.find({ name: WATCHED.name, seat: 1, zone: 'battlefield' })).toHaveLength(1);
    expect(g.find({ name: VANILLA, zone: 'battlefield' })).toHaveLength(1);
    g.expect.invariants();
  });

  test('no "blocks" trigger for the token; "becomes blocked" and "becomes blocked by" trigger for the attacker', () => {
    const g = cast([WATCHED.name]);
    const [token] = blockerOf(g, WATCHED.name);
    expect(g.find({ name: WATCHED.name, seat: 0, zone: 'battlefield' }).map((o) => o.id)).toEqual([
      token,
    ]);
    // The triggers have resolved; no combat damage yet. Both players started at 40.
    // Two triggers of seat 1 (CR 509.3c, 509.3d); none of seat 0's token (CR 509.3a).
    const d = g.state.pending;
    expect(d?.kind === 'orderTriggers' ? [d.seat, d.triggers.length] : null).toEqual([1, 2]);
    g.act(1).orderTriggers(0, 1);
    g.passAll();
    expect(g.state.stack).toEqual([]);
    expect(g.state.seats[0]?.life).toBe(40);
    expect(g.state.seats[1]?.life).toBe(45);
    g.expect.invariants();
  });
});
