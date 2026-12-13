// Coven Counters / Midnight Hunt Commander, group G9: the REAL Oracle text of Riders of Gavony ("Human creatures you control have protection from creatures of the chosen type.")
// and Sigarda, Heron's Grace ("You and Humans you control have hexproof.") from the golden corpus, imported through the grammar with no override, defined in an engine scenario and
// played through applyAction at tables of two, three and four seats. Pins: CR 614.12a (the creature type is chosen as the creature enters), CR 607.2d (the linked choice),
// CR 702.16a/b/e/f (protection from creatures of a type: targeting, damage, blocking), CR 702.11b (hexproof of a player and of permanents: only the opponents' spells and
// abilities may not target), CR 604.1 (static abilities of the permanent).
import { readFileSync } from 'node:fs';
import {
  type CardDefinition,
  type GameState,
  type ObjectId,
  validateCard,
} from '@commander-arena/engine';
import { type CardQuery, scenario } from '@commander-arena/engine/testing';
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

/** Whether the blocker may block the attacker, read from the declareBlockers decision (the DSL's `canBlock` names no defending player at a table of three or four). */
function mayBlock(
  g: { state: GameState; id(card: CardQuery): ObjectId },
  blocker: string,
  seat: number,
  attacker: string,
): boolean {
  const d = g.state.pending;
  if (d?.kind !== 'declareBlockers') throw new Error('no block decision');
  const attackerId = g.id({ name: attacker, seat: 0 });
  const blockerId = g.id({ name: blocker, seat });
  return d.candidates.find((c) => c.blocker === blockerId)?.canBlock.includes(attackerId) ?? false;
}

const FILLER = Array.from({ length: 12 }, () => 'Plains');
const KNIGHT = 'Youthful Knight'; // 2/1 Human Knight
const ACE = 'Fencing Ace'; // 1/1 Human Soldier, double strike
const BEARS = 'Grizzly Bears'; // 2/2 Bear
const BOLT = 'Lightning Bolt';

describe('Riders of Gavony: protection from creatures of the chosen type for Human creatures you control (CR 702.16a)', () => {
  const riders = real('Riders of Gavony');
  const RIDERS = riders.name;

  test('the card is valid and says what the engine runs', () => {
    expect(validateCard(riders)).toEqual([]);
    expect(riders.faces[0]?.abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'vigilance' } },
      { kind: 'replacement', replacement: { kind: 'asEntersChoose', what: 'creatureType' } },
      {
        kind: 'static',
        static: {
          kind: 'grantKeyword',
          subject: {
            kind: 'filter',
            filter: { types: ['creature'], subtypes: ['Human'], controller: 'you' },
          },
          keyword: { kind: 'protection', from: 'chosenCreatureType' },
        },
      },
    ]);
  });

  test('it asks for a creature type as it enters and keeps the answer', () => {
    const g = scenario()
      .define(riders)
      .seat(0)
      .hand(RIDERS)
      .battlefield('Plains', 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .build();
    g.act(0).cast(RIDERS, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Soldier');
    g.expect.chosen(RIDERS, { creatureType: 'Soldier' });
    g.expect.invariants();
  });

  const board = (seats: 2 | 3 | 4, chosen: string) => {
    let b = scenario({ seats })
      .define(riders)
      .seat(0)
      .battlefield(RIDERS, { chosen: { creatureType: chosen } })
      .battlefield(KNIGHT)
      .battlefield(BEARS)
      .library(...FILLER);
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s)
        .battlefield(ACE)
        .battlefield(BEARS)
        .library(...FILLER);
    }
    return b.at('precombatMain', { active: 1, turn: 2 }).build();
  };

  for (const seats of [2, 3, 4] as const) {
    test(`${seats} seats: only my Humans have it, and from the chosen type only`, () => {
      const g = board(seats, 'Soldier');
      // The Human Knight and Riders itself (a Human Knight) are protected from Soldiers; the Bear is not.
      g.expect.derived(KNIGHT, { keywords: ['firstStrike', 'protection'] });
      g.expect.derived(RIDERS, { keywords: ['vigilance', 'protection'] });
      g.expect.derived({ name: BEARS, seat: 0 }, { keywords: [] });
      g.expect.invariants();
    });

    test(`${seats} seats: a Soldier of any defending opponent can not block my Human, a Bear can`, () => {
      for (let defender = 1; defender < seats; defender++) {
        let b = scenario({ seats })
          .define(riders)
          .seat(0)
          .battlefield(RIDERS, { chosen: { creatureType: 'Soldier' } })
          .battlefield(KNIGHT)
          .library(...FILLER);
        for (let s = 1; s < seats; s++) {
          b = b
            .seat(s)
            .battlefield(ACE)
            .battlefield(BEARS)
            .library(...FILLER);
        }
        const game = b.at('precombatMain', { active: 0, turn: 3 }).build();
        game.advanceTo('declareAttackers');
        game.act(0).attack(KNIGHT, { player: defender });
        game.advanceTo('declareBlockers');
        game.expect.pending('declareBlockers', defender);
        expect(mayBlock(game, ACE, defender, KNIGHT)).toBe(false);
        expect(mayBlock(game, BEARS, defender, KNIGHT)).toBe(true);
      }
    });

    test(`${seats} seats: with another type chosen a Soldier may block (CR 702.16f)`, () => {
      let b = scenario({ seats })
        .define(riders)
        .seat(0)
        .battlefield(RIDERS, { chosen: { creatureType: 'Elf' } })
        .battlefield(KNIGHT)
        .library(...FILLER);
      for (let s = 1; s < seats; s++) {
        b = b
          .seat(s)
          .battlefield(ACE)
          .library(...FILLER);
      }
      const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
      g.advanceTo('declareAttackers');
      g.act(0).attack(KNIGHT, { player: 1 });
      g.advanceTo('declareBlockers');
      g.expect.pending('declareBlockers', 1);
      expect(mayBlock(g, ACE, 1, KNIGHT)).toBe(true);
    });
  }

  test("damage from a Soldier to my Human is prevented (CR 702.16e); without Riders' choice the Knight dies", () => {
    const fight = (chosen: string) => {
      const g = scenario({ seats: 3 })
        .define(riders)
        .seat(0)
        .battlefield(RIDERS, { chosen: { creatureType: chosen } })
        .battlefield(KNIGHT)
        .library(...FILLER)
        .seat(1)
        .battlefield(ACE)
        .library(...FILLER)
        .seat(2)
        .library(...FILLER)
        .at('precombatMain', { active: 1, turn: 2 })
        .build();
      g.advanceTo('declareAttackers');
      g.act(1).attack(ACE, { player: 0 });
      g.advanceTo('declareBlockers');
      g.act(0).declareBlockers([{ blocker: KNIGHT, attacker: ACE }]);
      g.advanceTo('endOfCombat');
      return g;
    };
    fight('Soldier').expect.zone(KNIGHT, 'battlefield', { seat: 0 });
    fight('Elf').expect.zone(KNIGHT, 'graveyard', { seat: 0 });
  });
});

describe("Sigarda, Heron's Grace: you and Humans you control have hexproof (CR 702.11b)", () => {
  const sigarda = real("Sigarda, Heron's Grace");
  const SIGARDA = sigarda.name;

  test('the card is valid and says what the engine runs', () => {
    expect(validateCard(sigarda)).toEqual([]);
    const abilities = sigarda.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({ kind: 'static', static: { kind: 'playerHexproof' } });
    expect(abilities).toContainEqual({
      kind: 'static',
      static: {
        kind: 'grantKeyword',
        subject: {
          kind: 'filter',
          filter: { subtypes: ['Human'], controller: 'you' },
        },
        keyword: { kind: 'hexproof' },
      },
    });
  });

  /** The legal targets of the Bolt of seat `caster` at a table where seat 0 has Sigarda, a Human and a Bear. */
  const targets = (seats: 2 | 3 | 4, caster: 1 | 2 | 3) => {
    let b = scenario({ seats })
      .define(sigarda)
      .seat(0)
      .battlefield(SIGARDA)
      .battlefield(KNIGHT)
      .battlefield(BEARS)
      .library(...FILLER);
    for (let s = 1; s < seats; s++) {
      b = b.seat(s).library(...FILLER);
      if (s === caster) b = b.hand(BOLT).battlefield('Mountain');
    }
    const g = b.at('precombatMain', { active: caster, turn: 2 }).build();
    g.act(caster).cast(BOLT);
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error('no target decision');
    const legal = pending.specs[0]?.legal ?? [];
    return {
      players: legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : [])).sort(),
      objects: legal.flatMap((t) => (t.kind === 'object' ? [t.id] : [])),
      id: (card: string) => g.id({ name: card, seat: 0 }),
    };
  };

  for (const seats of [2, 3, 4] as const) {
    test(`${seats} seats: every opponent can target neither me nor my Humans, but my Bear and Sigarda`, () => {
      for (let caster = 1; caster < seats; caster++) {
        const t = targets(seats, caster as 1 | 2 | 3);
        expect(t.players, `caster ${caster}`).not.toContain(0);
        expect(t.players, `caster ${caster}`).toContain(caster);
        expect(t.objects).not.toContain(t.id(KNIGHT));
        expect(t.objects).toContain(t.id(BEARS));
        expect(t.objects).toContain(t.id(SIGARDA));
      }
    });
  }

  test('I may target myself and my Humans with my own spells', () => {
    const g = scenario({ seats: 3 })
      .define(sigarda)
      .seat(0)
      .battlefield(SIGARDA)
      .battlefield(KNIGHT)
      .battlefield('Mountain')
      .hand(BOLT)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT);
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error('no target decision');
    const legal = pending.specs[0]?.legal ?? [];
    expect(legal.flatMap((t) => (t.kind === 'player' ? [t.seat] : [])).sort()).toEqual([0, 1, 2]);
    expect(legal.flatMap((t) => (t.kind === 'object' ? [t.id] : []))).toContain(g.id(KNIGHT));
  });

  test('without Sigarda the opponent may target everything', () => {
    const g = scenario({ seats: 2 })
      .seat(0)
      .battlefield(KNIGHT)
      .library(...FILLER)
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(BOLT);
    const pending = g.state.pending;
    if (pending?.kind !== 'targets') throw new Error('no target decision');
    expect(
      (pending.specs[0]?.legal ?? []).flatMap((t) => (t.kind === 'player' ? [t.seat] : [])).sort(),
    ).toEqual([0, 1]);
  });
});
