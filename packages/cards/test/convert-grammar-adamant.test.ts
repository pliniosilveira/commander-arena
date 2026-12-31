// Adamant (CR 207.2c, 106.1, 601.2h, 608.2c, 400.7d): "If at least three red mana was spent to cast this spell, ..." in the text of a spell or of the creature that spell becomes
// (Rally for the Throne, Slaying Fire, Embereth Paladin, Foreboding Fruit and the other cards of Throne of Eldraine). SYNTHETIC cards with the real wordings, played through applyAction.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const FIRE = parsed(
  'SYNTHETIC Adamant Fire',
  'Instant',
  'SYNTHETIC Adamant Fire deals 3 damage to any target.\nAdamant — If at least three red mana was spent to cast this spell, it deals 4 damage instead.',
  { manaCost: '{2}{R}', colors: ['R'] },
);
const PALADIN = parsed(
  'SYNTHETIC Adamant Paladin',
  'Creature — Knight',
  'Adamant — If at least three red mana was spent to cast this spell, this creature enters with a +1/+1 counter on it.',
  { manaCost: '{3}{R}', colors: ['R'], power: '2', toughness: '2' },
);
const INSIGHT = parsed(
  'SYNTHETIC Adamant Insight',
  'Sorcery',
  'Adamant — If at least three blue mana was spent to cast this spell, you gain 3 life.',
  { manaCost: '{2}{U}', colors: ['U'] },
);
const LIBRARY = ['Mountain', 'Mountain', 'Mountain', 'Mountain'];

function game(card: ReturnType<typeof parsed>, lands: readonly string[]) {
  const b = scenario({ seats: 2 }).define(card);
  b.seat(0)
    .hand(card.name)
    .battlefield(...lands)
    .library(...LIBRARY);
  b.seat(1).library(...LIBRARY);
  return b.at('precombatMain', { active: 0 }).build();
}

describe('the cards are valid', () => {
  test('all pass the card validator', () => {
    expect(validateCard(FIRE)).toEqual([]);
    expect(validateCard(PALADIN)).toEqual([]);
    expect(validateCard(INSIGHT)).toEqual([]);
  });

  test('the color and the count of the wording are the ones of the condition', () => {
    expect(JSON.stringify(INSIGHT)).toContain(
      '"kind":"colorManaSpentAtLeast","color":"U","count":3',
    );
    expect(JSON.stringify(FIRE)).toContain('"kind":"colorManaSpentAtLeast","color":"R","count":3');
  });
});

describe('the real wordings are read', () => {
  const cast = (text: string, typeLine = 'Sorcery') =>
    parseOnly(
      syntheticCard({
        name: 'SYNTHETIC X',
        typeLine,
        manaCost: '{3}{B}',
        oracleText: text,
        ...(typeLine.startsWith('Creature') ? { power: '2', toughness: '2' } : {}),
      }),
    ).support.status;
  test.each([
    'Adamant — If at least three white mana was spent to cast this spell, you gain 1 life for each creature you control.',
    'Adamant — If at least three black mana was spent to cast this spell, mill four cards.',
    'Adamant — If at least three blue mana was spent to cast this spell, scry 3.',
    'Adamant — If at least three black mana was spent to cast this spell, create a Food token.',
    'Creatures you control get +1/+1 until end of turn.\nAdamant — If at least three white mana was spent to cast this spell, creatures you control gain vigilance until end of turn.',
    'SYNTHETIC X deals 5 damage to target creature.\nAdamant — If at least three red mana was spent to cast this spell, SYNTHETIC X deals 3 damage to that creature’s controller.',
  ])('%s', (text) => {
    expect(cast(text), text).toBe('supported');
  });
  test('the permanent: "this creature enters with a +1/+1 counter on it"', () => {
    expect(
      cast(
        'Adamant — If at least three green mana was spent to cast this spell, this creature enters with a +1/+1 counter on it.',
        'Creature — Knight',
      ),
    ).toBe('supported');
  });
});

describe('what stays unread, whole', () => {
  test.each([
    'Adamant — If at least three red mana were spent to cast this spell, create a Food token.',
    'Adamant — If at least three purple mana was spent to cast this spell, create a Food token.',
    'Adamant — If at least {R}{R}{R} was spent to cast this spell, create a Food token.',
    'Adamant — If three or more red mana was spent to cast this spell, create a Food token.',
    'Adamant — If at least zero red mana was spent to cast this spell, create a Food token.',
  ])('%s', (text) => {
    const card = syntheticCard({
      name: 'SYNTHETIC X',
      typeLine: 'Sorcery',
      manaCost: '{3}{R}',
      oracleText: text,
    });
    expect(parseOnly(card).support.status, text).not.toBe('supported');
  });
});

describe('in a game', () => {
  test('a spell with three red mana among those spent deals 4', () => {
    const g = game(FIRE, ['Mountain', 'Mountain', 'Mountain']);
    g.act(0).cast(FIRE.name, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 36);
    g.expect.invariants();
  });

  test('with only two red among the mana spent it deals 3', () => {
    const g = game(FIRE, ['Mountain', 'Mountain', 'Island']);
    g.act(0).cast(FIRE.name, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 37);
    g.expect.invariants();
  });

  test('three blue mana among those spent count for a blue wording', () => {
    const g = game(INSIGHT, ['Island', 'Island', 'Island']);
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    g.expect.life(0, 43);
  });

  test('and one blue among them does not', () => {
    const g = game(INSIGHT, ['Island', 'Mountain', 'Mountain']);
    g.act(0).cast(INSIGHT.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
  });

  test('a creature cast with three red mana enters with the counter', () => {
    const g = game(PALADIN, ['Mountain', 'Mountain', 'Mountain', 'Island']);
    g.act(0).cast(PALADIN.name, { pay: true });
    g.passAll();
    g.expect.counters(PALADIN.name, { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('cast with two red mana it enters without one', () => {
    const g = game(PALADIN, ['Mountain', 'Mountain', 'Island', 'Island']);
    g.act(0).cast(PALADIN.name, { pay: true });
    g.passAll();
    g.expect.counters(PALADIN.name, {});
    g.expect.invariants();
  });
});
