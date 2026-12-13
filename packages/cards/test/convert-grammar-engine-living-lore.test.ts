// Living Lore (Prismari Performance deck): the REAL Oracle text from the golden corpus goes through the grammar with no override, is defined in an engine scenario and is played through
// applyAction, so the nodes the parser writes for the real text are what the engine runs. Pins (rules text unverified in this session: the CR file is not in the repository, the numbers are
// those the code already cites): CR 614.12 (an "as enters" replacement is applied before the permanent is on the battlefield), CR 607.2a (linked abilities: "the exiled card" is the card
// exiled with this permanent), CR 604.3 and 613.4a (a characteristic-defining ability), CR 202.3e (an {X} in the mana cost of a card in exile counts 0), CR 400.7 (a card that left exile is a
// new object), CR 608.2g (casting without paying its mana cost), CR 603.2 (a combat damage trigger). Games of three and four seats.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, spellCard } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function supported(imported: ReturnType<typeof importCard>, name: string): CardDefinition {
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  return supported(importCard(fromGoldenCard(card), undefined, NO_OVERRIDES), name);
}

const lore = real('Living Lore');
// SYNTHETIC: a spell with an {X} in its cost, whose mana value in exile is the value without X (CR 202.3e).
const xBurn = supported(
  importCard(
    spellCard('SYNTHETIC X Burn', 'SYNTHETIC X Burn deals X damage to any target.', {
      type: 'Instant',
      manaCost: '{X}{R}',
    }),
    undefined,
    NO_OVERRIDES,
  ),
  'SYNTHETIC X Burn',
);
const LIB = ['Island', 'Island', 'Island', 'Island', 'Island', 'Island'] as const;

test('Living Lore reads as supported and is a valid card', () => {
  expect(validateCard(lore)).toEqual([]);
  expect(lore.faces[0]?.abilities.map((a) => a.kind)).toEqual([
    'replacement',
    'static',
    'triggered',
  ]);
});

/** Seat 0 holds Living Lore and four Islands with `graveyard` in its graveyard; 2 seats. */
function castable(graveyard: readonly string[], extra: readonly CardDefinition[] = []) {
  let b = scenario();
  for (const def of [lore, xBurn, ...extra]) b = b.define(def);
  return b
    .seat(0)
    .library(...LIB)
    .hand(lore.name)
    .battlefield('Island', 'Island', 'Island', 'Island')
    .graveyard(...graveyard)
    .seat(1)
    .library(...LIB)
    .at('precombatMain')
    .build();
}

describe('Living Lore (real text): as it enters', () => {
  test('with one instant or sorcery card in the graveyard it is exiled, and the power and toughness are its mana value', () => {
    const g = castable(['Divination']);
    g.act(0).cast(lore.name, { pay: true });
    g.passAll();
    g.expect.zone('Divination', 'exile', { seat: 0 });
    g.expect.zone(lore.name, 'battlefield', { seat: 0 });
    g.expect.pt(lore.name, 3, 3);
    g.expect.invariants();
  });

  test('with several the controller chooses, and the others stay in the graveyard', () => {
    const g = castable(['Lightning Bolt', 'Divination', 'Grizzly Bears']);
    g.act(0).cast(lore.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseCards', 0);
    // The creature card is no instant or sorcery card: it is not offered.
    const decision = g.state.pending;
    expect(decision?.kind === 'chooseCards' ? decision.purpose : null).toBe('entersExile');
    expect(decision?.kind === 'chooseCards' ? decision.legal.length : 0).toBe(2);
    g.act(0).chooseCards({ name: 'Lightning Bolt', zone: 'graveyard' });
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    g.expect.zone('Divination', 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
    g.expect.pt(lore.name, 1, 1);
    g.expect.invariants();
  });

  test('with none it enters as a 0/0 and is put into the graveyard (a creature card is no choice)', () => {
    const g = castable(['Grizzly Bears']);
    g.act(0).cast(lore.name, { pay: true });
    g.passAll();
    g.expect.zone(lore.name, 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 0 });
  });

  test('an {X} in the mana cost of the exiled card counts 0 in exile', () => {
    const g = castable([xBurn.name]);
    g.act(0).cast(lore.name, { pay: true });
    g.passAll();
    g.expect.zone(xBurn.name, 'exile', { seat: 0 });
    // {X}{R}: the {R} counts, the {X} is 0.
    g.expect.pt(lore.name, 1, 1);
  });

  test('the cards of the other players graveyards are not offered', () => {
    const g = scenario()
      .define(lore)
      .seat(0)
      .library(...LIB)
      .hand(lore.name)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .graveyard('Lightning Bolt')
      .seat(1)
      .library(...LIB)
      .graveyard('Divination')
      .at('precombatMain')
      .build();
    g.act(0).cast(lore.name, { pay: true });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    g.expect.zone('Divination', 'graveyard', { seat: 1 });
    g.expect.pt(lore.name, 1, 1);
  });

  test('with 3 and 4 seats only the controller graveyard is read, whoever is active', () => {
    for (const seats of [3, 4] as const) {
      let b = scenario({ seats }).define(lore);
      b = b
        .seat(0)
        .library(...LIB)
        .graveyard('Lightning Bolt')
        .seat(1)
        .library(...LIB)
        .hand(lore.name)
        .battlefield('Island', 'Island', 'Island', 'Island')
        .graveyard('Divination')
        .seat(2)
        .library(...LIB)
        .graveyard('Lightning Bolt', 'Lightning Bolt');
      if (seats === 4) b = b.seat(3).library(...LIB);
      const g = b.at('precombatMain', { active: 1, turn: 2 }).build();
      g.act(1).cast(lore.name, { pay: true });
      g.passAll();
      g.expect.zone('Divination', 'exile', { seat: 1 });
      g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
      g.expect.pt(lore.name, 3, 3);
      g.expect.invariants();
    }
  });

  test('the exiled card leaving exile makes it a 0/0 that is put into the graveyard', () => {
    // SYNTHETIC Exile Retriever (a fixture of the engine): "Return target card in exile to its owner's hand."
    const g = scenario()
      .define(lore)
      .seat(0)
      .library(...LIB)
      .hand(lore.name, 'SYNTHETIC Exile Retriever')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island')
      .graveyard('Divination')
      .seat(1)
      .library(...LIB)
      .at('precombatMain')
      .build();
    g.act(0).cast(lore.name, { pay: true });
    g.passAll();
    g.expect.pt(lore.name, 3, 3);
    g.act(0).cast('SYNTHETIC Exile Retriever', {
      pay: true,
      targets: [{ name: 'Divination', zone: 'exile' }],
    });
    g.passAll();
    g.expect.zone('Divination', 'hand', { seat: 0 });
    // CR 704.5f: a creature with toughness 0 is put into its owner's graveyard.
    g.expect.zone(lore.name, 'graveyard', { seat: 0 });
  });
});

describe('Living Lore (real text): when it deals combat damage', () => {
  /** Seat 0 casts Living Lore and keeps it until its next turn, when it can attack; `seats` players. */
  function attacking(
    seats: 2 | 3 | 4,
    graveyard: readonly string[],
    blockers: readonly string[] = [],
  ) {
    let b = scenario({ seats }).define(lore);
    b = b
      .seat(0)
      .library(...LIB)
      .hand(lore.name)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Mountain')
      .graveyard(...graveyard);
    for (let seat = 1; seat < seats; seat += 1) {
      const s = b.seat(seat as 1 | 2 | 3).library(...LIB);
      b = seat === 1 && blockers.length > 0 ? s.battlefield(...blockers) : s;
    }
    const g = b.at('precombatMain', { active: 0, turn: 1 }).build();
    g.act(0).cast(lore.name, { pay: true });
    g.passAll();
    g.advanceTo('upkeep', { turn: seats + 1 });
    g.advanceTo('declareAttackers');
    return g;
  }

  test('sacrificing it casts the exiled card without paying its mana cost', () => {
    const g = attacking(2, ['Lightning Bolt']);
    g.act(0).attack(lore.name);
    g.advanceTo('combatDamage');
    g.passAll();
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    // The sacrifice is done; the free cast is offered among the cards exiled with it, as the permanent was.
    g.expect.zone(lore.name, 'graveyard', { seat: 0 });
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards({ name: 'Lightning Bolt', zone: 'exile' });
    // The free cast goes through the steps of casting a spell with no mana paid (CR 608.2g): the targets are chosen, then it waits on the stack.
    expect(g.state.pending?.kind).toBe('targets');
    g.act(0).chooseTargets({ player: 1 });
    g.expect.zone('Lightning Bolt', 'stack', { seat: 0 });
    g.passAll();
    // 1 combat damage from Living Lore (a 1/1), then 3 from Lightning Bolt.
    g.expect.life(1, 36);
    g.expect.zone('Lightning Bolt', 'graveyard', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the sacrifice keeps it and nothing is cast', () => {
    const g = attacking(2, ['Lightning Bolt']);
    g.act(0).attack(lore.name);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).decline();
    g.expect.zone(lore.name, 'battlefield', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    g.expect.pt(lore.name, 1, 1);
  });

  test('after the sacrifice the cast may be declined and the card stays in exile', () => {
    const g = attacking(2, ['Lightning Bolt']);
    g.act(0).attack(lore.name);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseCards();
    g.expect.zone(lore.name, 'graveyard', { seat: 0 });
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
  });

  test.each([3, 4] as const)(
    'with %i seats the trigger and the cast are the controllers',
    (seats) => {
      const g = attacking(seats, ['Divination']);
      g.act(0).attack(lore.name, { player: 2 });
      g.advanceTo('combatDamage');
      g.passAll();
      g.act(0).accept();
      g.act(0).chooseCards({ name: 'Divination', zone: 'exile' });
      // Cast without paying its mana cost (CR 608.2g): Divination is on the stack, or has resolved and drawn two cards.
      g.passAll();
      g.expect.zone('Divination', 'graveyard', { seat: 0 });
      g.expect.zone(lore.name, 'graveyard', { seat: 0 });
      g.expect.invariants();
    },
  );
});
