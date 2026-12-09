/**
 * The words of the nodes of O-Kagachi, Vengeful Kami and Primeval Spawn (issue 166): the condition about a player who attacked you in their last turn, the replacement that
 * exiles a permanent entering without mana spent on it, and the cast of any number of spells with a total mana value limit. Pure models, no DOM.
 */
import type { Effect, Replacement } from '@commander-arena/engine';
import { expect, test } from 'vitest';
import { gameConditionWords } from '../src/game/condition-text';
import { castFreeText } from '../src/game/dinosaurs-text';
import { replacementWording } from '../src/game/static-text';

test('the condition says who attacked you', () => {
  expect(gameConditionWords({ kind: 'triggerPlayerAttackedYouLastTurn' })).toBe(
    'that player attacked you during their last turn',
  );
  expect(
    gameConditionWords({ kind: 'not', term: { kind: 'triggerPlayerAttackedYouLastTurn' } }),
  ).toBe("that player didn't attack you during their last turn");
});

test('the replacement says it is exiled when it was not cast or no mana was spent', () => {
  const replacement: Replacement = { kind: 'exileUnlessCastWithMana' };
  expect(replacementWording(replacement, 'creature')).toBe(
    "If this creature would enter and it wasn't cast or no mana was spent to cast it, exile it instead",
  );
});

test('the cast says the total mana value limit', () => {
  const effect: Effect = {
    kind: 'castFree',
    objects: { kind: 'moved' },
    max: 'any',
    totalManaValueAtMost: 10,
  };
  expect(castFreeText(effect)).toBe(
    'You may cast any number of spells with total mana value 10 or less from among those cards without paying their mana costs',
  );
});
