// The Undead Unleashed deck, group 14: "Whenever Gorex attacks or dies, choose a card at random exiled with Gorex and put that card into its owner's hand." The sentence is the same
// instruction as "return a card exiled with ~ at random to its owner's hand" (CR 607.2a, 701.13): one of the cards the permanent exiled, picked by the game. It reads only where the
// face links the cards (Gorex's additional cost), as the full real card does in convert-grammar-engine-undead-unleashed-f-gorex.test.ts. The lines are the real Oracle text of the
// golden corpus, with SYNTHETIC siblings and the near misses the grammar must not read.
import { describe, expect, test } from 'vitest';

import { dropped, readAll } from './parser-p5-helpers';

const COST =
  'As an additional cost to cast this spell, you may exile any number of creature cards from your graveyard.';
const BODY = "choose a card at random exiled with ~ and put that card into its owner's hand.";
const AT_RANDOM = {
  kind: 'moveToZone',
  objects: { kind: 'linkedExile' },
  to: 'hand',
  atRandom: true,
};

const triggered = (parsed: ReturnType<typeof readAll>) =>
  parsed.abilities.filter((a) => a.kind === 'triggered');

describe('the real line', () => {
  test('Gorex: attacks or dies, a card at random exiled with it goes to its owner’s hand', () => {
    const parsed = readAll(`${COST}\nWhenever ~ attacks or dies, ${BODY}`, 'creature', ['Zombie']);
    const found = triggered(parsed);
    expect(found.map((a) => a.trigger.kind).sort()).toEqual(['attacks', 'dies']);
    for (const ability of found) expect(ability.effect).toEqual(AT_RANDOM);
  });
});

describe('siblings', () => {
  test('attacks alone, dies alone', () => {
    for (const [when, kind] of [
      ['attacks', 'attacks'],
      ['dies', 'dies'],
    ] as const) {
      const found = triggered(
        readAll(`${COST}\nWhenever ~ ${when}, ${BODY}`, 'creature', ['Zombie']),
      );
      expect(found.map((a) => a.trigger.kind)).toEqual([kind]);
      expect(found[0]?.effect).toEqual(AT_RANDOM);
    }
  });
});

describe('near misses stay unread', () => {
  test.each([
    "Whenever ~ attacks, choose a card exiled with ~ and put that card into its owner's hand.",
    'Whenever ~ attacks, choose a card at random exiled with ~ and put that card into your hand.',
    "Whenever ~ attacks, choose two cards at random exiled with ~ and put those cards into their owner's hand.",
    "Whenever ~ attacks, choose a card at random exiled with target creature and put that card into its owner's hand.",
  ])('%s', (text) => {
    expect(dropped(`${COST}\n${text}`, 'creature')).toBeDefined();
  });

  test('with no linked exile on the face the line is not run', () => {
    expect(dropped(`Whenever ~ attacks, ${BODY}`, 'creature')).toMatchObject({
      reason: 'notRunnable',
    });
  });
});
