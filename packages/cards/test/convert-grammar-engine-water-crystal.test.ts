// The Water Crystal (issue 1101, deck support Emet-Selch): the wording of the REAL card, read through the grammar only (never a fixture), defined in an engine scenario and played
// through applyAction. The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "Blue spells you cast cost {1} less to cast. / If an opponent would mill one or more cards, they mill that many cards plus four instead. / {4}{U}{U}, {T}: Each opponent mills cards
// equal to the number of cards in your hand." (CR 601.2f, 701.17a, 614.1a, 614.5; rulings 2025-06-06: two Crystals make eight more; a card put into a graveyard without the word "mill"
// is not changed.)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'Blue spells you cast cost {1} less to cast.\nIf an opponent would mill one or more cards, they mill that many cards plus four instead.\n{4}{U}{U}, {T}: Each opponent mills cards equal to the number of cards in your hand.';

const CRYSTAL = parsed('SYNTHETIC Parsed The Water Crystal', 'Legendary Artifact', TEXT, {
  manaCost: '{2}{U}{U}',
  colors: ['U'],
});
const CRYSTAL_TWO = parsed('SYNTHETIC Parsed Second Crystal', 'Artifact', TEXT, {
  manaCost: '{2}{U}{U}',
  colors: ['U'],
});
const MILL_TWO = parsed('SYNTHETIC Parsed Mill Two', 'Instant', 'Target player mills two cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const MILL_SELF = parsed('SYNTHETIC Parsed Self Mill', 'Instant', 'Mill two cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const DISCARD = parsed('SYNTHETIC Parsed Discard', 'Sorcery', 'Target player discards a card.', {
  manaCost: '{B}',
  colors: ['B'],
});

const LIB = Array.from({ length: 30 }, () => 'Island');

describe('the card is valid and reads as the Oracle text says', () => {
  test('valid, with the mill replacement for the opponents and four more cards', () => {
    expect(validateCard(CRYSTAL)).toEqual([]);
    const abilities = CRYSTAL.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'millPlus', players: 'opponents', extra: 4 },
    });
  });

  test.each([
    TEXT.replace('an opponent would', 'a player would'),
    TEXT.replace('that many cards plus four', 'twice that many cards'),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Near',
        manaCost: '{2}{U}{U}',
        typeLine: 'Legendary Artifact',
        oracleText: text,
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('The Water Crystal in a game', () => {
  const board = (crystals: readonly string[], hand: readonly string[]) =>
    scenario({ seats: 3 })
      .define(CRYSTAL)
      .define(CRYSTAL_TWO)
      .define(MILL_TWO)
      .define(MILL_SELF)
      .define(DISCARD)
      .seat(0)
      .library(...LIB)
      .hand(...hand)
      .battlefield('Island', { count: 2 })
      .battlefield('Swamp')
      .battlefield(...crystals)
      .seat(1)
      .library(...LIB)
      .hand('Island')
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('an opponent who would mill two mills six', () => {
    const g = board([CRYSTAL.name], [MILL_TWO.name]);
    g.act(0).cast(MILL_TWO.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.librarySize(1, 24);
    g.expect.librarySize(2, 30);
    g.expect.invariants();
  });

  test('the controller milling themselves is not changed', () => {
    const g = board([CRYSTAL.name], [MILL_SELF.name]);
    g.act(0).cast(MILL_SELF.name, { pay: true });
    g.passAll();
    g.expect.librarySize(0, 28);
  });

  test('two Crystals make eight more (ruling 2025-06-06)', () => {
    const g = board([CRYSTAL.name, CRYSTAL_TWO.name], [MILL_TWO.name]);
    g.act(0).cast(MILL_TWO.name, { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.librarySize(2, 20);
  });

  test('a card put into a graveyard without the word "mill" is not changed (ruling 2025-06-06)', () => {
    const g = board([CRYSTAL.name], [DISCARD.name]);
    g.act(0).cast(DISCARD.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.librarySize(1, 30);
    g.expect.zone('Island', 'graveyard', { seat: 1 });
  });

  test('the activated ability mills each opponent the hand size plus four', () => {
    const g = scenario({ seats: 3 })
      .define(CRYSTAL)
      .seat(0)
      .library(...LIB)
      .hand('Island', 'Island')
      .battlefield('Island', { count: 6 })
      .battlefield(CRYSTAL.name)
      .seat(1)
      .library(...LIB)
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(CRYSTAL.name, { pay: true });
    g.passAll();
    g.expect.librarySize(1, 24);
    g.expect.librarySize(2, 24);
    g.expect.librarySize(0, 30);
  });
});
