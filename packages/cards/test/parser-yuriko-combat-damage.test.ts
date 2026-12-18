// Combat damage triggers of the Yuriko, the Tiger's Shadow deck (issue 1120). The Oracle text is the real text of the cards
// (packages/cards/test/fixtures/corpus/golden.jsonl); the cards named SYNTHETIC are test helpers. Every game has three seats,
// so "that player" is the player the creature damaged, never "the opponent" (CR 510.2, 603.2c).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the corpus, through the grammar only; it must be supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const FILLER = ['Island', 'Forest', 'Plains', 'Swamp'] as const;

describe('Prosperous Thief: one or more Ninja or Rogue creatures you control deal combat damage to a player', () => {
  const thief = real('Prosperous Thief');
  const rogue = parsed('SYNTHETIC Rogue', 'Creature — Human Rogue', 'Vigilance', {
    manaCost: '{1}{B}',
    colors: ['B'],
    power: '1',
    toughness: '1',
  });

  test('is valid and reads the types as a choice', () => {
    expect(validateCard(thief)).toEqual([]);
    expect(thief.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'combatDamageBatch',
        to: 'player',
        what: { controller: 'you', anyOf: [{ subtypes: ['Ninja'] }, { subtypes: ['Rogue'] }] },
      },
    });
  });

  test.each([
    ['and/or between singular types', 'one or more Ninja and/or Rogue creatures you control'],
    ['no controller', 'one or more Ninja or Rogue creatures'],
    ['a repeated type', 'one or more Ninja or Ninja creatures you control'],
  ])('%s is not read', (_what, group) => {
    expect(
      dropped(
        `Whenever ${group} deal combat damage to a player, create a Treasure token.`,
        'creature',
      ),
    ).toBeDefined();
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(thief)
      .define(rogue)
      .seat(0)
      .library(...FILLER)
      .battlefield(thief.name, { label: 'thief' })
      .battlefield(rogue.name, { label: 'rogue' })
      .battlefield('Grizzly Bears', { label: 'bears' })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const treasures = (g: ReturnType<typeof board>) =>
    g.find({ name: 'Treasure', zone: 'battlefield', seat: 0 }).length;

  test('a Rogue alone that damages a player makes one Treasure', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'rogue', target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(treasures(g)).toBe(1);
    g.expect.invariants();
  });

  test('a Ninja and a Rogue damaging one player: one trigger; two players damaged: one each (CR 603.2c)', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'thief', target: { player: 1 } },
      { attacker: 'rogue', target: { player: 1 } },
    ]);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(treasures(g)).toBe(1);

    const h = board();
    h.advanceTo('declareAttackers');
    h.act(0).declareAttackers([
      { attacker: 'thief', target: { player: 1 } },
      { attacker: 'rogue', target: { player: 2 } },
    ]);
    h.advanceTo('combatDamage');
    const d = h.state.pending;
    if (d?.kind === 'orderTriggers') h.act(d.seat).orderTriggers(...d.triggers.map((_, n) => n));
    h.passAll();
    expect(treasures(h)).toBe(2);
  });

  test('a creature of another type does not trigger it', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'bears', target: { player: 1 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 38);
    expect(treasures(g)).toBe(0);
  });
});

describe("Skullsnatcher: exile up to two target cards from that player's graveyard", () => {
  const snatcher = real('Skullsnatcher');

  test('is valid; the cards are of the graveyard of the player of the event', () => {
    expect(validateCard(snatcher)).toEqual([]);
    expect(snatcher.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      targets: [
        {
          what: { kind: 'object', filter: { zone: 'graveyard', controller: 'triggerPlayer' } },
          min: 0,
          max: 2,
        },
      ],
      effect: { kind: 'exile' },
    });
  });

  test('"that player" with no player before it is not read', () => {
    expect(
      dropped("Target player mills two cards. Exile target card from that player's graveyard."),
    ).toBeDefined();
  });

  const board = () =>
    scenario({ seats: 3 })
      .define(snatcher)
      .seat(0)
      .library(...FILLER)
      .battlefield(snatcher.name)
      .graveyard('Lightning Bolt')
      .seat(1)
      .library(...FILLER)
      .graveyard('Divination')
      .seat(2)
      .library(...FILLER)
      .graveyard('Grizzly Bears', 'Murder', 'Unsummon')
      .at('precombatMain', { active: 0 })
      .build();

  test('only cards of the graveyard of the player dealt damage can be chosen (three seats)', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: snatcher.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.expect.pending('targets', 0);
    // The three cards of seat 2, not the card of seat 1 nor the controller's own.
    const d = g.state.pending;
    expect(d?.kind === 'targets' ? d.specs[0]?.legal.length : undefined).toBe(3);
    g.act(0).chooseTargets('Grizzly Bears', 'Murder');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile', { seat: 2 });
    g.expect.zone('Murder', 'exile', { seat: 2 });
    g.expect.zone('Unsummon', 'graveyard', { seat: 2 });
    g.expect.zone('Divination', 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('up to two: no target at all is a legal choice', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: snatcher.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.act(0).chooseTargets();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 2 });
  });
});
