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

describe('Moon-Circuit Hacker: you may draw a card. If you do, discard a card unless ~ entered this turn', () => {
  const hacker = real('Moon-Circuit Hacker');

  test('is valid; the discard is conditional on the permanent not having entered this turn', () => {
    expect(validateCard(hacker)).toEqual([]);
    expect(JSON.stringify(hacker.faces[0]?.abilities[1])).toContain(
      '"condition":{"kind":"not","term":{"kind":"thisEnteredThisTurn"}},"effect":{"kind":"discard"',
    );
  });

  const board = (onBattlefield: boolean) => {
    const b = scenario({ seats: 3 })
      .define(hacker)
      .seat(0)
      .library(...FILLER);
    if (onBattlefield) b.battlefield(hacker.name);
    else b.hand(hacker.name).battlefield('Island', 'Grizzly Bears');
    return b
      .hand('Lightning Bolt')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };
  const handOf = (g: ReturnType<typeof board>) => g.state.seats[0]?.hand.length ?? 0;

  test('on the battlefield since an earlier turn: draw, then discard (three seats)', () => {
    const g = board(true);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: hacker.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    const before = handOf(g);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Lightning Bolt');
    g.passAll();
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    expect(handOf(g)).toBe(before);
    g.expect.invariants();
  });

  test('declining the draw: no discard either', () => {
    const g = board(true);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: hacker.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    const before = handOf(g);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(handOf(g)).toBe(before);
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
  });

  test('put onto the battlefield this turn by ninjutsu: draw and keep the hand (CR 400.7)', () => {
    const g = board(false);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 2 } }]);
    g.advanceTo('declareBlockers');
    g.act(0).activate(hacker.name, { pay: true });
    g.passAll();
    g.expect.zone(hacker.name, 'battlefield', { seat: 0 });
    g.advanceTo('combatDamage');
    const before = handOf(g);
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.passAll();
    expect(handOf(g)).toBe(before + 1);
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    g.expect.life(2, 38);
    g.expect.invariants();
  });
});

describe('Dokuchi Silencer: you may discard a creature card. When you do, destroy target creature or planeswalker that player controls', () => {
  const silencer = real('Dokuchi Silencer');

  test('is valid: a discard of a creature card, then a reflexive trigger aimed at the damaged player', () => {
    expect(validateCard(silencer)).toEqual([]);
    expect(silencer.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'may',
            effect: { kind: 'discard', count: 1, cards: { types: ['creature'] } },
          },
          {
            kind: 'reflexive',
            targets: [{ what: { filter: { controller: 'triggerPlayer' } } }],
            effect: { kind: 'destroy' },
          },
        ],
      },
    });
  });

  const board = (...hand: string[]) =>
    scenario({ seats: 3 })
      .define(silencer)
      .seat(0)
      .library(...FILLER)
      .battlefield(silencer.name)
      .hand(...hand)
      .seat(1)
      .library(...FILLER)
      .battlefield('Serra Angel')
      .seat(2)
      .library(...FILLER)
      .battlefield('Giant Spider')
      .at('precombatMain', { active: 0 })
      .build();

  test('discarding a creature card destroys a creature of the player dealt damage (three seats)', () => {
    const g = board('Grizzly Bears', 'Lightning Bolt');
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: silencer.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    // The one creature card is the only card that can be discarded; the reflexive trigger's one legal target is seat 2's Spider.
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    g.passAll();
    g.expect.zone('Giant Spider', 'graveyard', { seat: 2 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
    g.expect.invariants();
  });

  test('no creature card in hand: nothing is discarded and nothing destroyed', () => {
    const g = board('Lightning Bolt');
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: silencer.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 0 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
  });

  test('declining: nothing is discarded and nothing destroyed', () => {
    const g = board('Grizzly Bears');
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: silencer.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Serra Angel', 'battlefield', { seat: 1 });
  });
});

describe('Biting-Palm Ninja: remove a menace counter. When you do, that player reveals their hand and you choose a nonland card from it. Exile that card', () => {
  const ninja = real('Biting-Palm Ninja');

  test('is valid: enters with a menace counter; the reflexive exile is from the hand of the player dealt damage', () => {
    expect(validateCard(ninja)).toEqual([]);
    expect(ninja.faces[0]?.abilities[1]).toMatchObject({
      kind: 'replacement',
      replacement: { kind: 'entersWithCounters', counter: 'menace', count: 1 },
    });
    expect(ninja.faces[0]?.abilities[2]).toMatchObject({
      kind: 'triggered',
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'removeCounters', counter: 'menace', count: 1 } },
          {
            kind: 'reflexive',
            effect: {
              kind: 'moveToZone',
              objects: { kind: 'choose', fromHandOf: { kind: 'triggerPlayer' }, revealHand: true },
              to: 'exile',
            },
          },
        ],
      },
    });
  });

  test('"that player" with no player before it is not read', () => {
    expect(
      dropped(
        'That player reveals their hand and you choose a nonland card from it. Exile that card.',
      ),
    ).toBeDefined();
  });

  const board = (menace: number) =>
    scenario({ seats: 3 })
      .define(ninja)
      .seat(0)
      .library(...FILLER)
      .battlefield(ninja.name, menace > 0 ? { counters: { menace } } : {})
      .seat(1)
      .library(...FILLER)
      .hand('Divination')
      .seat(2)
      .library(...FILLER)
      .hand('Lightning Bolt', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();

  test('removing the counter exiles a nonland card of the hand of the player dealt damage (three seats)', () => {
    const g = board(1);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: ninja.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.counters(ninja.name, {});
    g.passAll();
    // The one nonland card of seat 2's hand is the only choice.
    if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards('Lightning Bolt');
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 2 });
    g.expect.zone('Forest', 'hand', { seat: 2 });
    g.expect.zone('Divination', 'hand', { seat: 1 });
    g.expect.invariants();
  });

  test('no menace counter to remove: nothing is exiled (CR 603.12)', () => {
    const g = board(0);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: ninja.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    if (g.state.pending?.kind === 'confirmOptional') g.act(0).accept();
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 2 });
  });

  test('declining keeps the counter and the hand', () => {
    const g = board(1);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: ninja.name, target: { player: 1 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.counters(ninja.name, { menace: 1 });
    g.expect.zone('Divination', 'hand', { seat: 1 });
  });
});
