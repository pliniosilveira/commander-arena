// The Mystic Intellect deck (issue 204), the group of copies and casts from a graveyard: Sevinne, the Chronoclasm, Increasing Vengeance, Refuse // Cooperate, Devil's Play and
// Runic Repetition. The REAL cards of the golden corpus, read through the grammar only and played through applyAction with three seats. Stand-ins are SYNTHETIC (named so).
// Pins: CR 702.34a (flashback), CR 107.3a (an {X} of an alternative cost), CR 707.10 and 707.10c (copies of spells, new targets), CR 601.2a and 603.2 (cast triggers and the zone a
// spell was cast from), CR 202.3 (mana value, with X on the stack), CR 115.1 (targets), CR 406.1 and 108.3 (exile, owners), CR 702.127a (aftermath).
import { readFileSync } from 'node:fs';
import type { Action, CardDefinition, GameState } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = Array.from({ length: 20 }, () => 'Island');
const BOLT = 'Lightning Bolt';

type Game = {
  state: GameState;
  passAll(): unknown;
  legalActions(seat: 0 | 1 | 2): readonly Action[];
  choose(seat: 0 | 1 | 2, action: Action): unknown;
};

/** Resolves the stack: the triggers in the order offered, new targets for copies left as they are. */
function settle(g: Game) {
  for (let i = 0; i < 40; i += 1) {
    const d = g.state.pending;
    if (d === null) break;
    if (d.kind === 'priority') {
      if (g.state.stack.length === 0) break;
      g.passAll();
    } else {
      const seat = d.seat as 0 | 1 | 2;
      // A copy keeps the targets of the spell it copies (CR 707.10c: the new targets are a choice).
      const keep =
        d.kind === 'targets' && d.current !== undefined
          ? g
              .legalActions(seat)
              .find(
                (a) =>
                  a.kind === 'chooseTargets' &&
                  JSON.stringify(a.targets) === JSON.stringify(d.current),
              )
          : undefined;
      g.choose(seat, keep ?? (g.legalActions(seat)[0] as Action));
    }
  }
}

describe("Devil's Play (Flashback {X}{R}{R}{R})", () => {
  const PLAY = real("Devil's Play");
  test('cast from the hand for X, then from the graveyard for its flashback cost with a new X, then exiled (CR 702.34a, 107.3a)', () => {
    const g = scenario({ seats: 3 })
      .define(PLAY)
      .seat(0)
      .hand(PLAY.name)
      .battlefield('Mountain', { count: 9 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(PLAY.name, { x: 2, targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 38);
    g.expect.zone(PLAY.name, 'graveyard', { seat: 0 });
    // Six lands left: {X}{R}{R}{R} with X up to 3.
    g.act(0).cast(PLAY.name, {
      alternative: 'flashback',
      x: 3,
      targets: [{ player: 2 }],
      pay: true,
    });
    g.passAll();
    g.expect.life(2, 37);
    g.expect.zone(PLAY.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Runic Repetition (target exiled card with flashback you own)', () => {
  const REPETITION = real('Runic Repetition');
  const PLAY = real("Devil's Play");
  test('returns its owner own exiled flashback card; another player card and a card without flashback are not targets (CR 406.1, 108.3)', () => {
    const g = scenario({ seats: 3 })
      .define(REPETITION)
      .define(PLAY)
      .seat(0)
      .hand(REPETITION.name)
      .exile(PLAY.name, { label: 'mine' })
      .exile(BOLT, { label: 'bolt' })
      .battlefield('Island', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .exile(PLAY.name, { label: 'theirs' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(REPETITION.name);
    g.expect.pending('targets', 0);
    for (const other of ['theirs', 'bolt']) {
      expect(
        g.act(0).try.action({
          kind: 'chooseTargets',
          targets: [{ kind: 'object', id: g.id(other), specId: 't1' }],
        }).ok,
        other,
      ).toBe(false);
    }
    g.act(0).chooseTargets('mine');
    g.act(0).payAuto();
    g.passAll();
    g.expect.zone(PLAY.name, 'hand', { seat: 0 });
    g.expect.zone(PLAY.name, 'exile', { seat: 1 });
    g.expect.invariants();
  });
});

describe('Refuse // Cooperate', () => {
  const REFUSE = real('Refuse // Cooperate');
  const PLAY = real("Devil's Play");
  test("Refuse deals damage to the target spell's controller equal to its mana value, X included (CR 202.3, 115.1)", () => {
    const g = scenario({ seats: 3 })
      .define(REFUSE)
      .define(PLAY)
      .seat(0)
      .hand(REFUSE.name)
      .battlefield('Mountain', { count: 4 })
      .library(...FILLER)
      .seat(1)
      .hand(PLAY.name)
      .battlefield('Mountain', { count: 4 })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    // Devil's Play with X = 3 has mana value 4 on the stack (CR 202.3e).
    g.act(1).cast(PLAY.name, { x: 3, targets: [{ player: 2 }], pay: true });
    g.pass(1);
    g.pass(2);
    g.act(0).cast(REFUSE.name, { face: 0, targets: [PLAY.name], pay: true });
    settle(g);
    g.expect.life(1, 36);
    g.expect.life(2, 37);
    g.expect.life(0, 40);
    g.expect.zone(REFUSE.name, 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('Cooperate, cast from the graveyard, copies an instant spell and is exiled (CR 702.127a, 707.10)', () => {
    const g = scenario({ seats: 3 })
      .define(REFUSE)
      .seat(0)
      .graveyard(REFUSE.name)
      .hand(BOLT)
      .battlefield('Mountain')
      .battlefield('Island', { count: 3 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(REFUSE.name, { face: 1, targets: [BOLT], pay: true });
    settle(g);
    g.expect.life(1, 34);
    g.expect.zone(REFUSE.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });
});

describe('Increasing Vengeance (copy target spell you control; twice if cast from a graveyard)', () => {
  const VENGEANCE = real('Increasing Vengeance');
  const build = (where: 'hand' | 'graveyard') => {
    const b = scenario({ seats: 3 }).define(VENGEANCE).seat(0);
    return (where === 'hand' ? b.hand(VENGEANCE.name) : b.graveyard(VENGEANCE.name))
      .hand(BOLT)
      .battlefield('Mountain', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
  };

  test('from the hand: one copy of the spell (CR 707.10)', () => {
    const g = build('hand');
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(VENGEANCE.name, { targets: [BOLT], pay: true });
    settle(g);
    g.expect.life(1, 34);
    g.expect.zone(VENGEANCE.name, 'graveyard', { seat: 0 });
  });

  test('with flashback from the graveyard: two copies, and the card is exiled (CR 702.34a, 707.10)', () => {
    const g = build('graveyard');
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(VENGEANCE.name, { alternative: 'flashback', targets: [BOLT], pay: true });
    settle(g);
    g.expect.life(1, 31);
    g.expect.zone(VENGEANCE.name, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('only a spell its controller controls is a target', () => {
    const g = scenario({ seats: 3 })
      .define(VENGEANCE)
      .seat(0)
      .hand(VENGEANCE.name)
      .battlefield('Mountain', { count: 2 })
      .library(...FILLER)
      .seat(1)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(BOLT, { targets: [{ player: 0 }], pay: true });
    g.pass(1);
    expect(
      g.legalActions(0).some((a) => a.kind === 'castSpell'),
      'no spell of seat 0 on the stack',
    ).toBe(false);
  });
});

describe('Sevinne, the Chronoclasm (copy your first instant or sorcery spell from your graveyard each turn)', () => {
  const SEVINNE = real('Sevinne, the Chronoclasm');
  const PLAY = real("Devil's Play");
  const VENGEANCE = real('Increasing Vengeance');

  test('the first spell from the graveyard is copied with the same X; the second is not (CR 603.2, 707.10)', () => {
    const g = scenario({ seats: 3 })
      .define(SEVINNE)
      .define(PLAY)
      .seat(0)
      .battlefield(SEVINNE.name)
      .graveyard(PLAY.name, { label: 'first' })
      .graveyard(PLAY.name, { label: 'second' })
      .battlefield('Mountain', { count: 10 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast('first', { alternative: 'flashback', x: 2, targets: [{ player: 1 }], pay: true });
    expect(g.state.stack).toHaveLength(2);
    settle(g);
    g.expect.life(1, 36);
    g.act(0).cast('second', {
      alternative: 'flashback',
      x: 1,
      targets: [{ player: 2 }],
      pay: true,
    });
    expect(g.state.stack).toHaveLength(1);
    settle(g);
    g.expect.life(2, 39);
    g.expect.invariants();
  });

  test('the copy of Increasing Vengeance was not cast from a graveyard: it makes one copy, the original two (the ruling)', () => {
    const g = scenario({ seats: 3 })
      .define(SEVINNE)
      .define(VENGEANCE)
      .seat(0)
      .battlefield(SEVINNE.name)
      .graveyard(VENGEANCE.name)
      .hand(BOLT)
      .battlefield('Mountain', { count: 6 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT, { targets: [{ player: 1 }], pay: true });
    g.act(0).cast(VENGEANCE.name, { alternative: 'flashback', targets: [BOLT], pay: true });
    settle(g);
    // Lightning Bolt, one copy from the copy of Increasing Vengeance, two from the original: 4 × 3.
    g.expect.life(1, 28);
    g.expect.invariants();
  });

  test('damage that would be dealt to Sevinne is prevented', () => {
    const g = scenario({ seats: 3 })
      .define(SEVINNE)
      .seat(0)
      .battlefield(SEVINNE.name)
      .hand(BOLT)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(BOLT, { targets: [SEVINNE.name], pay: true });
    settle(g);
    g.expect.zone(SEVINNE.name, 'battlefield', { seat: 0 });
  });
});

describe('what the lowering builds', () => {
  test("Devil's Play: a flashback keyword whose mana cost has an {X}", () => {
    expect(real("Devil's Play").faces[0]?.abilities).toEqual([
      {
        kind: 'keyword',
        keyword: { kind: 'flashback', cost: [{ kind: 'mana', symbols: ['X', 'R', 'R', 'R'] }] },
      },
    ]);
  });

  test('Runic Repetition: a target in exile with flashback that its caster owns, to the hand', () => {
    const spell = real('Runic Repetition').faces[0]?.spell;
    expect(spell?.targets?.[0]?.what).toEqual({
      kind: 'object',
      filter: { zone: 'exile', keywords: ['flashback'], ownedByYou: true },
    });
    expect(spell?.effect).toEqual({
      kind: 'moveToZone',
      objects: { kind: 'target', id: 't1' },
      to: 'hand',
    });
  });

  test('Refuse: damage to the controller of the target spell, its mana value', () => {
    expect(real('Refuse // Cooperate').faces[0]?.spell?.effect).toEqual({
      kind: 'dealDamage',
      amount: { kind: 'manaValueOf', of: { kind: 'target', id: 't1' } },
      to: { kind: 'controllerOf', of: { kind: 'target', id: 't1' } },
    });
  });

  test('Increasing Vengeance: two copies when cast from a graveyard, otherwise one, each with new targets allowed', () => {
    const t1 = { kind: 'target', id: 't1' } as const;
    expect(real('Increasing Vengeance').faces[0]?.spell?.effect).toEqual({
      kind: 'conditional',
      condition: { kind: 'castFromZone', zone: 'graveyard' },
      effect: { kind: 'copySpell', spell: t1, newTargets: 'may', count: 2 },
      else: { kind: 'copySpell', spell: t1, newTargets: 'may' },
    });
  });

  test('Sevinne: the first instant or sorcery spell its controller casts from their own graveyard each turn', () => {
    const trigger = real('Sevinne, the Chronoclasm').faces[0]?.abilities.find(
      (a) => a.kind === 'triggered',
    );
    expect(trigger).toMatchObject({
      trigger: {
        kind: 'castSpell',
        by: 'you',
        firstOfKind: true,
        filter: { castFromOwnGraveyard: true, stackKind: 'spell' },
      },
      effect: { kind: 'copySpell', spell: { kind: 'triggerSubject' }, newTargets: 'may' },
    });
  });
});
