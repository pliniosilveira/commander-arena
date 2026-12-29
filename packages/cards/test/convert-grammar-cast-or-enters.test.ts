// Family "Whenever you cast a <color> spell or a <basic land type> you control enters, you gain 1 life" (the five Staffs of the Magi). A SYNTHETIC artifact carries the real
// wording. Pins CR 603.2c (one ability, two events, each with its own subject), CR 601.2i (a cast spell triggers as it is cast) and CR 603.6a (a permanent that enters).
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const STAFF = parsed(
  'SYNTHETIC Staff',
  'Artifact',
  'Whenever you cast a blue spell or an Island you control enters, you gain 1 life.',
  { manaCost: '{3}' },
);
const BLUE = parsed('SYNTHETIC Blue Spell', 'Instant', 'Draw a card.', {
  manaCost: '{U}',
  colors: ['U'],
});
const RED = parsed('SYNTHETIC Red Spell', 'Instant', 'Draw a card.', {
  manaCost: '{R}',
  colors: ['R'],
});
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const board = (hand: readonly string[], lands: readonly string[]) =>
  scenario()
    .define(STAFF)
    .define(BLUE)
    .define(RED)
    .seat(0)
    .hand(...hand)
    .library(...LIBRARY)
    .battlefield(STAFF.name, ...lands)
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('cast a spell or a permanent enters', () => {
  test('the wording is read', () => {
    expect(STAFF.faces[0]?.abilities.filter((a) => a.kind === 'triggered').length).toBeGreaterThan(
      0,
    );
  });

  test('nearby wordings stay unread', () => {
    for (const text of [
      'Whenever you cast a blue spell or an Island you control enters or dies, you gain 1 life.',
      'Whenever an opponent casts a blue spell or an Island you control enters, you gain 1 life.',
    ]) {
      const card = syntheticCard({
        name: 'SYNTHETIC X',
        typeLine: 'Artifact',
        manaCost: '{3}',
        oracleText: text,
      });
      expect(parseOnly(card).support.status, text).not.toBe('supported');
    }
  });

  test('casting a blue spell gains 1 life', () => {
    const g = board([BLUE.name], ['Island']);
    g.expect.life(0, 40);
    g.act(0).cast(BLUE.name, { pay: true });
    g.passAll();
    g.expect.life(0, 41);
  });

  test('an Island entering gains 1 life', () => {
    const g = board(['Island'], []);
    g.act(0).playLand('Island');
    g.passAll();
    g.expect.life(0, 41);
  });

  test('a red spell and a Forest gain nothing', () => {
    const g = board([RED.name, 'Forest'], ['Mountain']);
    g.act(0).cast(RED.name, { pay: true });
    g.passAll();
    g.act(0).playLand('Forest');
    g.passAll();
    g.expect.life(0, 40);
  });
});
