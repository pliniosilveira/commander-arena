// Next of Kin (Riveteer Rampage deck): "When enchanted creature dies, you may put a creature card you own with lesser mana value from your hand or from the command zone onto the
// battlefield. If you do, return this card to the battlefield attached to that creature at the beginning of the next end step." The real card (the golden corpus holds it) goes through
// the grammar with no override (NO_OVERRIDES), is validated and is played through applyAction.
// Pins: CR 603.10a and 608.2h (the creature that died is read as it last was, for its mana value), CR 202.3 ("lesser" is strictly less), CR 108.3 (the cards the player owns),
// CR 903.8 and CR 408.1 (a commander in the command zone is a card there, its mana value is the card's, with no commander tax), CR 110.2a (it enters under the control of the
// player who puts it), CR 603.7c, 400.7 and 303.4f, 303.4g (the delayed ability is about the creature that was put, a new object, and the Aura's own card).
// The creatures are SYNTHETIC cards made by the grammar; the board is the engine's own fixtures (Lightning Bolt, Mountain, Plains).
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = cards.find((candidate) => candidate.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  return imported.definition;
}

const creature = (name: string, manaCost: string, toughness = '2') =>
  parsed(name, 'Creature — Bear', '', { manaCost, power: '2', toughness, colors: ['G'] });

const NEXT = real('Next of Kin');
const NEXT_NAME = 'Next of Kin';
const VICTIM = creature('SYNTHETIC Victim Three', '{2}{G}', '3'); // mana value 3, dies to Lightning Bolt
const ONE = creature('SYNTHETIC One Drop', '{G}');
const TWO = creature('SYNTHETIC Two Drop', '{1}{G}');
const THREE = creature('SYNTHETIC Three Drop', '{2}{G}');
const FOUR = creature('SYNTHETIC Four Drop', '{3}{G}');
const BIG_COMMANDER = creature('SYNTHETIC Big Commander', '{4}{G}{G}');
const SMALL_COMMANDER = creature('SYNTHETIC Small Commander', '{1}{G}');
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const defined = () =>
  scenario({ seats: 3 })
    .define(NEXT)
    .define(VICTIM)
    .define(ONE)
    .define(TWO)
    .define(THREE)
    .define(FOUR)
    .define(BIG_COMMANDER)
    .define(SMALL_COMMANDER);

/** Seat 0 controls the enchanted creature and has the Aura; Bolt kills it. Three seats at the table. */
function board(options: { commanderName?: string; oppHand?: string[]; stolen?: boolean } = {}) {
  const b = defined()
    .seat(0)
    .hand(BOLT, TWO.name, THREE.name, FOUR.name, ONE.name)
    .library(...LIBRARY)
    .battlefield('Mountain');
  if (options.commanderName !== undefined) b.commander(options.commanderName, { casts: 2 });
  // The Aura is seat 0's and sits on the Victim, which seat 0 controls; with `stolen` seat 1 owns it (CR 108.3, 110.2a).
  b.battlefield(NEXT_NAME, { attachedTo: VICTIM.name });
  if (options.stolen !== true) b.battlefield(VICTIM.name);
  b.seat(1).library(...LIBRARY);
  if (options.stolen === true) b.battlefield(VICTIM.name, { controller: 0 });
  b.hand(...(options.oppHand ?? []));
  b.seat(2)
    .library(...LIBRARY)
    .hand(ONE.name);
  return b.at('precombatMain', { active: 0, turn: 1 }).build();
}

const kill = (g: ReturnType<typeof board>) => {
  g.act(0).cast(BOLT, { targets: [VICTIM.name], pay: true });
  g.passAll();
};

describe('the card is supported and validates', () => {
  test('the real card has no problem', () => {
    expect(validateCard(NEXT)).toEqual([]);
  });

  test('the lowering: a may, a put from the hand or the command zone, a delayed return attached to what was put', () => {
    const [, trigger] = NEXT.faces[0]?.abilities ?? [];
    expect(trigger).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'dies', what: { kind: 'attached' } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'may',
            effect: {
              kind: 'moveToZone',
              objects: {
                kind: 'choose',
                filter: {
                  zone: 'hand',
                  types: ['creature'],
                  ownedByYou: true,
                  manaValueBelow: { kind: 'manaValueOf', of: { kind: 'triggerSubject' } },
                },
                alsoCommand: true,
              },
              to: 'battlefield',
            },
          },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: {
              kind: 'delayedTrigger',
              at: { step: 'endStep', whose: 'each' },
              effect: {
                kind: 'moveToZone',
                objects: { kind: 'thisCard' },
                to: 'battlefield',
                attachTo: { kind: 'moved' },
              },
            },
          },
        ],
      },
    });
  });
});

describe('"you may put a creature card you own with lesser mana value from your hand or from the command zone" (CR 202.3, 108.3, 903.8)', () => {
  test('only the cards of the hand with a lesser mana value than the creature that died are offered (a three: the one and the two)', () => {
    const g = board();
    kill(g);
    g.act(0).accept();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseCards');
    if (d?.kind !== 'chooseCards') return;
    expect(d.legal).toHaveLength(2);
    expect(d.alsoCommand).toBe(true);
    g.act(0).chooseCards(TWO.name);
    g.expect.zone(TWO.name, 'battlefield', { seat: 0 });
    // The three and the four stayed in the hand: equal and greater mana values are no lesser.
    g.expect.zone(THREE.name, 'hand', { seat: 0 });
    g.expect.zone(FOUR.name, 'hand', { seat: 0 });
  });

  test('a commander in the command zone with a lesser mana value is offered, whatever its commander tax (CR 903.8)', () => {
    const g = board({ commanderName: SMALL_COMMANDER.name });
    // The commander was cast twice before: the tax is {4}, which no mana value counts.
    kill(g);
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a card choice');
    expect(d.legal).toHaveLength(3);
    g.act(0).chooseCards({ name: SMALL_COMMANDER.name, zone: 'command', seat: 0 });
    g.expect.zone(SMALL_COMMANDER.name, 'battlefield', { seat: 0 });
  });

  test('a commander with an equal or greater mana value is not offered', () => {
    const g = board({ commanderName: BIG_COMMANDER.name });
    kill(g);
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a card choice');
    const commander = Object.values(g.state.objects).find(
      (o) => o.zone === 'command' && o.owner === 0,
    );
    expect(commander).toBeDefined();
    expect(d.legal).not.toContain(commander?.id);
    expect(d.legal).toHaveLength(2);
  });

  test('declining puts nothing onto the battlefield and the Aura does not come back', () => {
    const g = board();
    kill(g);
    g.act(0).decline();
    g.expect.zone(TWO.name, 'hand', { seat: 0 });
    g.expect.zone(NEXT_NAME, 'graveyard', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(NEXT_NAME, 'graveyard', { seat: 0 });
  });

  test('the cards of the other players are never offered (three seats)', () => {
    const g = board({ oppHand: [ONE.name] });
    kill(g);
    g.act(0).accept();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected a card choice');
    for (const id of d.legal) expect(g.state.objects[id]?.owner).toBe(0);
  });
});

describe('"If you do, return this card to the battlefield attached to that creature at the beginning of the next end step" (CR 603.7c, 303.4f)', () => {
  test('the Aura returns attached to the creature that was put onto the battlefield', () => {
    const g = board();
    kill(g);
    g.act(0).accept();
    g.act(0).chooseCards(TWO.name);
    g.passAll();
    g.expect.zone(NEXT_NAME, 'graveyard', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(NEXT_NAME, 'battlefield', { seat: 0 });
    g.expect.attached(NEXT_NAME, { name: TWO.name, seat: 0 });
  });

  test('a creature that is gone by the end step leaves the Aura in the graveyard (CR 303.4g, 400.7)', () => {
    const g = defined()
      .seat(0)
      .hand(BOLT, BOLT, TWO.name)
      .library(...LIBRARY)
      .battlefield('Mountain', 'Mountain', VICTIM.name)
      .battlefield(NEXT_NAME, { attachedTo: VICTIM.name })
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(`${BOLT}[0]`, { targets: [VICTIM.name], pay: true });
    g.passAll();
    g.act(0).accept();
    // Only the two drop has a lesser mana value than the three of the Victim in this hand: it is the one card, put with no further question.
    g.passAll();
    g.expect.zone(TWO.name, 'battlefield', { seat: 0 });
    g.act(0).cast(BOLT, { targets: [TWO.name], pay: true });
    g.passAll();
    g.advanceTo('end');
    g.passAll();
    g.expect.zone(NEXT_NAME, 'graveyard', { seat: 0 });
  });

  test('an enchanted creature an opponent owns: the controller of the Aura puts their own card, under their control', () => {
    const g = board({ stolen: true });
    kill(g);
    g.act(0).accept();
    g.act(0).chooseCards(TWO.name);
    g.passAll();
    // The creature enters under the control of the player who put it (CR 110.2a): the controller of the ability.
    g.expect.zone(TWO.name, 'battlefield', { seat: 0 });
    g.advanceTo('end');
    g.passAll();
    g.expect.attached(NEXT_NAME, { name: TWO.name, seat: 0 });
  });
});
