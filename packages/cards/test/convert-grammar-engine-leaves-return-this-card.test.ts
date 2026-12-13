// Issue 163: Lucius the Eternal. The card is read through the grammar only (no override), its text exactly as Scryfall gave it to the issue, and played in an engine scenario on three and
// four seats: "When ~ dies, exile it and choose target creature an opponent controls. When that creature leaves the battlefield, return this card from exile to the battlefield under its
// owner's control." (CR 603.7, 603.7c, 603.6c, 400.7, 608.2b, 110.2)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const read = (name: string, oracleText: string) =>
  importCard(
    fromGoldenCard({
      oracleId: null,
      name,
      layout: 'normal',
      colorIdentity: ['B', 'R'],
      edhrecRank: null,
      faces: [
        {
          name,
          manaCost: '{3}{B}{R}',
          typeLine: 'Legendary Creature — Astartes Warrior',
          oracleText,
          power: '5',
          toughness: '3',
          loyalty: null,
          defense: null,
          colors: ['B', 'R'],
        },
      ],
      source: 'deck-support workflow (Scryfall API), issue #163',
    } as GoldenCard),
    undefined,
    NO_OVERRIDES,
  );

const NAME = 'Lucius the Eternal';
const TEXT = `Haste\nArmour of Shrieking Souls — When ${NAME} dies, exile it and choose target creature an opponent controls. When that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control.`;
const LUCIUS = read(NAME, TEXT);
const BOLT = 'Lightning Bolt';
const BEARS = 'Grizzly Bears';
const ELVES = 'Llanowar Elves';
const FILLER = ['Swamp', 'Swamp', 'Swamp', 'Swamp'] as const;

const table = (seats: 3 | 4) => {
  let s = scenario({ seats })
    .define(LUCIUS.definition)
    .seat(0)
    .library(...FILLER)
    .hand(BOLT)
    .battlefield(NAME, 'Mountain', 'Mountain')
    .seat(1)
    .library(...FILLER)
    .hand(BOLT)
    .battlefield(BEARS, 'Mountain', 'Mountain')
    .seat(2)
    .library(...FILLER)
    .battlefield(ELVES);
  if (seats === 4)
    s = s
      .seat(3)
      .library(...FILLER)
      .battlefield('Serra Angel');
  return s.at('precombatMain', { active: 0, turn: 3 }).build();
};

describe('the card read', () => {
  test('supported, nothing left unparsed, validateCard is clean', () => {
    expect(LUCIUS.support.status).toBe('supported');
    expect(LUCIUS.support.unparsed).toEqual([]);
    expect(validateCard(LUCIUS.definition)).toEqual([]);
  });

  test('the AST: haste, and a dies trigger that exiles the card and waits for the target to leave', () => {
    expect(LUCIUS.definition.faces[0]?.abilities).toEqual([
      { kind: 'keyword', keyword: { kind: 'haste' } },
      {
        kind: 'triggered',
        trigger: { kind: 'dies', what: { kind: 'this' } },
        targets: [
          {
            id: 't1',
            what: {
              kind: 'object',
              filter: { zone: 'battlefield', types: ['creature'], controller: 'opponent' },
            },
          },
        ],
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: { kind: 'thisCard' } },
            {
              kind: 'delayedLeaves',
              objects: { kind: 'target', id: 't1' },
              effect: {
                kind: 'moveToZone',
                objects: { kind: 'moved' },
                to: 'battlefield',
                controller: 'owner',
              },
            },
          ],
        },
      },
    ]);
  });
});

describe('the sentence alone stays unsupported (the engine never half runs it)', () => {
  test('without the exile of the card before it', () => {
    const card = read(
      'Test Warrior',
      "When Test Warrior dies, choose target creature an opponent controls. When that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control.",
    );
    expect(card.support.status).toBe('unsupported');
  });

  test('with a second target', () => {
    const card = read(
      'Test Warrior',
      "When Test Warrior dies, exile it and choose target creature an opponent controls and target player. When that creature leaves the battlefield, return this card from exile to the battlefield under its owner's control.",
    );
    expect(card.support.status).toBe('unsupported');
  });
});

describe.each([3, 4] as const)('at a table of %i seats', (seats) => {
  /** The warrior dies to its owner's Bolt; its trigger is on the stack and its owner chooses the creature of an opponent. */
  const dies = (target: string, owner = 1) => {
    const g = table(seats);
    g.act(0).cast(BOLT, { pay: true, targets: [NAME] });
    g.passAll();
    g.act(0).chooseTargets(target);
    return { g, owner };
  };

  test('the target is among the creatures of every opponent, never the owner’s own', () => {
    const g = table(seats);
    g.act(0).cast(BOLT, { pay: true, targets: [NAME] });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('targets');
    const legal = d?.kind === 'targets' ? (d.specs[0]?.legal ?? []) : [];
    expect(legal).toHaveLength(seats - 1);
    expect(legal.every((t) => t.kind === 'object')).toBe(true);
  });

  test('exiled on resolution; returns to the battlefield under its owner’s control when the creature leaves', () => {
    const { g } = dies(ELVES);
    g.passAll();
    g.expect.zone(NAME, 'exile', { seat: 0 });
    // The creature of another opponent leaving does not bring it back.
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(NAME, 'exile', { seat: 0 });
    expect(g.state.delayedTriggers).toHaveLength(1);
    g.expect.invariants();
  });

  test('the creature leaves the battlefield: the card returns, once', () => {
    const { g } = dies(BEARS);
    g.passAll();
    g.expect.zone(NAME, 'exile', { seat: 0 });
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
    g.expect.invariants();
  });

  test('the creature gone before the trigger resolves: the card stays in the graveyard (CR 608.2b)', () => {
    const { g } = dies(BEARS);
    g.pass();
    g.act(1).cast(BOLT, { pay: true, targets: [BEARS] });
    g.passAll();
    g.expect.zone(NAME, 'graveyard', { seat: 0 });
    expect(g.state.delayedTriggers).toEqual([]);
  });
});
