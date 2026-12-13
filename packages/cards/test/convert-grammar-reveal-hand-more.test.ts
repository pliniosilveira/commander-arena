// The leftovers of the revealed-hand family (Duress, Thoughtseize, Cruelclaw's Heist; CR 701.9, 701.13, 701.20a, 402.3, 608.2d): the choice limited by mana value ("a nonland card from it with
// mana value 3 or less"), the card EXILED instead of discarded ("... and exile that card", "Exile that card."), and a few more kinds of card ("a nonland permanent card", "a Spirit or Arcane
// card"). SYNTHETIC cards; the Oracle lines are the real example lines of the family of reports/families.json (the owner's run). Played through applyAction on three seats.
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped, spellEffect } from './parser-p5-helpers';

const HAND = 'Target player reveals their hand.';

describe('the choice limited by mana value (CR 202.3, 608.2d)', () => {
  test.each([
    [
      `${HAND} You choose a nonland card from it with mana value 3 or less. That player discards that card.`,
      { notTypes: ['land'], manaValueAtMost: 3 },
    ],
    [
      `${HAND} You choose a nonland card with mana value 3 or less from it. That player discards that card.`,
      { notTypes: ['land'], manaValueAtMost: 3 },
    ],
    [
      `${HAND} You choose a card from it with mana value 3 or greater. That player discards that card.`,
      { manaValue: { cmp: 'atLeast', value: 3 } },
    ],
    [
      `${HAND} You choose a nonland card with mana value X or less from it. That player discards that card.`,
      { notTypes: ['land'], manaValueAtMost: { kind: 'x' } },
    ],
  ] as const)('%s', (text, filter) => {
    expect(spellEffect(text, 'sorcery')).toMatchObject({
      kind: 'moveToZone',
      discard: true,
      objects: { revealHand: true, filter },
    });
  });

  test('a limit on both sides, a limit that is not a number, or "less than" is not read', () => {
    for (const text of [
      `${HAND} You choose a nonland card with mana value 3 or less from it with mana value 2 or greater. That player discards that card.`,
      `${HAND} You choose a nonland card from it with mana value less than 3. That player discards that card.`,
      `${HAND} You choose a nonland card from it with mana value 3. That player discards that card.`,
    ]) {
      expect(dropped(text, 'sorcery'), text).toMatchObject({ reason: 'unrecognised' });
    }
  });
});

describe('the card is exiled (CR 701.13)', () => {
  test.each([
    [`${HAND} You choose a nonland card from it. Exile that card.`, { notTypes: ['land'] }],
    [`${HAND} You choose a nonland card from it and exile that card.`, { notTypes: ['land'] }],
    [
      `${HAND} You choose an artifact or creature card from it. Exile that card.`,
      { anyOf: [{ types: ['artifact'] }, { types: ['creature'] }] },
    ],
    [
      `${HAND} You choose a card from it with mana value 4 or greater and exile that card.`,
      { manaValue: { cmp: 'atLeast', value: 4 } },
    ],
  ] as const)('%s', (text, filter) => {
    expect(spellEffect(text, 'sorcery')).toMatchObject({
      kind: 'moveToZone',
      to: 'exile',
      objects: { revealHand: true, filter },
    });
  });

  test('another instruction in the same sentence, or another duration, is not read', () => {
    for (const text of [
      `${HAND} You choose a nonland card from it and exile that card and draw a card.`,
      `${HAND} You choose a nonland card from it. Exile that card until end of turn.`,
    ]) {
      expect(dropped(text, 'sorcery'), text).toMatchObject({ reason: 'unrecognised' });
    }
  });
});

describe('more kinds of card', () => {
  test.each([
    [
      'a nonland permanent card',
      {
        anyOf: [
          { types: ['artifact'] },
          { types: ['creature'] },
          { types: ['enchantment'] },
          { types: ['planeswalker'] },
          { types: ['battle'] },
        ],
      },
    ],
    ['a Spirit or Arcane card', { anyOf: [{ subtypes: ['Spirit'] }, { subtypes: ['Arcane'] }] }],
  ] as const)('%s', (phrase, filter) => {
    expect(
      spellEffect(
        `${HAND} You choose ${phrase} from it. That player discards that card.`,
        'sorcery',
      ),
    ).toMatchObject({ kind: 'moveToZone', discard: true, objects: { filter } });
  });
});

describe('the cards play (CR 701.9, 701.13, 202.3)', () => {
  const CHEAP = 'Llanowar Elves'; // mana value 1
  const DEAR = 'Serra Angel'; // mana value 5

  const limited = parsed(
    'SYNTHETIC Small Pick',
    'Sorcery',
    'Target player reveals their hand. You choose a nonland card from it with mana value 3 or less. That player discards that card.',
    { manaCost: '{B}' },
  );
  const exiler = parsed(
    'SYNTHETIC Exile Pick',
    'Sorcery',
    'Target opponent reveals their hand. You choose a card from it with mana value 4 or greater and exile that card.',
    { manaCost: '{B}' },
  );

  test('are valid', () => {
    expect(validateCard(limited)).toEqual([]);
    expect(validateCard(exiler)).toEqual([]);
  });

  const table = (card: typeof limited) =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .hand(card.name)
      .pool('B')
      .seat(1)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .hand(CHEAP, DEAR, 'Forest')
      .seat(2)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  const cast = (g: ScenarioGame, name: string) => {
    g.act(0)
      .cast(name)
      .targets([{ player: 1 }])
      .pay();
    g.passAll();
  };

  test('"mana value 3 or less": only the cheap card can be chosen, and it is discarded', () => {
    const g = table(limited);
    cast(g, limited.name);
    g.expect.zone(CHEAP, 'graveyard', { seat: 1 });
    g.expect.zone(DEAR, 'hand', { seat: 1 });
    g.expect.eventLog([{ kind: 'discarded', seat: 1 }]);
  });

  test('"mana value 4 or greater and exile": only the dear card is exiled, not discarded', () => {
    const g = table(exiler);
    cast(g, exiler.name);
    g.expect.zone(DEAR, 'exile', { seat: 1 });
    g.expect.zone(CHEAP, 'hand', { seat: 1 });
    g.expect.zone('Forest', 'hand', { seat: 1 });
  });
});

describe('exiled until the permanent leaves the battlefield (CR 610.3, 607.2a)', () => {
  const FREEBOOTER = 'SYNTHETIC Hand Pirate';
  const text =
    'When ~ enters, target opponent reveals their hand. You choose a noncreature, nonland card from it. Exile that card until ~ leaves the battlefield.';
  const pirate = parsed(FREEBOOTER, 'Creature — Pirate', text, {
    manaCost: '{1}{B}',
    power: '1',
    toughness: '2',
  });

  test('is valid and the exile lasts until the permanent leaves', () => {
    expect(validateCard(pirate)).toEqual([]);
    const json = JSON.stringify(pirate.faces[0]?.abilities);
    expect(json).toContain('"untilSourceLeaves":true');
  });

  test('a spell is not read (nothing for it to leave)', () => {
    expect(
      dropped(
        `${HAND} You choose a nonland card from it. Exile that card until ~ leaves the battlefield.`,
        'sorcery',
      ),
    ).toMatchObject({ reason: 'notRunnable' });
  });

  const table = () =>
    scenario({ seats: 3 })
      .define(pirate)
      .seat(0)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .hand(pirate.name, 'Lightning Bolt')
      .battlefield('Swamp', 'Swamp', 'Mountain', 'Mountain')
      .seat(1)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .hand('Llanowar Elves', 'Lightning Bolt', 'Forest')
      .seat(2)
      .library('Plains', 'Plains', 'Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the chosen card is exiled, and comes back when the permanent leaves', () => {
    const g = table();
    g.act(0).cast(pirate.name, { pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    // The only noncreature, nonland card of the hand is chosen without a question.
    g.expect.zone('Lightning Bolt', 'exile', { seat: 1 });
    g.expect.zone('Llanowar Elves', 'hand', { seat: 1 });
    g.act(0).cast('Lightning Bolt', { targets: [pirate.name], pay: true });
    g.passAll();
    g.expect.zone('Lightning Bolt', 'hand', { seat: 1 });
    g.expect.invariants();
  });
});
