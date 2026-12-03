// The Explorers of the Deep deck, group D (issue 136): the lines of Bygone Marvels and Commit // Memory are read by the grammar, and the near misses are refused (flagged, never half run).
import { describe, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

describe('the lines of group D are read', () => {
  test('the cast trigger that copies the spell twice, with a count of permanent cards in the graveyard', () => {
    readAll(
      'When you cast ~, if there are eight or more permanent cards in your graveyard, copy ~ twice. You may choose new targets for the copies.',
      'sorcery',
    );
  });

  test('"permanent cards" count the cards of any permanent type, not instants or sorceries', () => {
    readAll(
      'When you cast ~, if there are eight or more permanent cards in your graveyard, you gain 1 life.',
      'sorcery',
    );
    dropped(
      'When you cast ~, if there are eight or more permanents cards in your graveyard, you gain 1 life.',
      'sorcery',
    );
  });

  test('the put of a spell or nonland permanent second from the top of its owner library', () => {
    readAll(
      "Put target spell or nonland permanent into its owner's library second from the top.",
      'instant',
    );
  });

  test('each player shuffles their hand and graveyard into their library, then draws', () => {
    readAll(
      'Each player shuffles their hand and graveyard into their library, then draws seven cards.',
      'sorcery',
    );
  });
});

describe('the near misses of group D are refused', () => {
  test('"copy ~ twice" is the spell only in the cast trigger of the spell itself', () => {
    dropped(
      'Whenever you cast a spell, copy ~ twice. You may choose new targets for the copies.',
      'sorcery',
    );
    dropped('When ~ enters, copy ~ twice. You may choose new targets for the copies.', 'creature');
  });

  test('other phrasings of the spell or permanent put and of the shuffle are not read', () => {
    dropped(
      "Put target spell or land permanent into its owner's library second from the top.",
      'instant',
    );
    dropped(
      'Each opponent shuffles their hand and graveyard into their library, then draws seven cards.',
      'sorcery',
    );
  });
});
