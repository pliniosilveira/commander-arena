// Hades, Sorcerer of Eld, the back face of Emet-Selch, Unsundered (issue 1101, deck support Emet-Selch): the wording of the REAL face, read through the grammar only (never a
// fixture), defined in an engine scenario and played through applyAction. The names start with "SYNTHETIC"; the Oracle text is that of the golden corpus.
//
// "Vigilance / Echo of the Lost — During your turn, you may play cards from your graveyard. / If a card or token would be put into your graveyard from anywhere, exile it instead."
// (CR 305.1 and CR 601.2a: playing a card from another zone follows the normal timing and costs; CR 614.1a and CR 614.6: a replacement effect; rulings: Hades exiles itself when it
// would die, and "dies" abilities of permanents you own do not trigger.)
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const TEXT =
  'Vigilance\nEcho of the Lost — During your turn, you may play cards from your graveyard.\nIf a card or token would be put into your graveyard from anywhere, exile it instead.';

const HADES = parsed('SYNTHETIC Parsed Hades', 'Legendary Creature — Avatar', TEXT, {
  manaCost: '{1}{U}{B}',
  colors: ['U', 'B'],
  power: '6',
  toughness: '6',
});
const DRAW = parsed('SYNTHETIC Parsed Draw', 'Sorcery', 'Draw two cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const WIPE = parsed('SYNTHETIC Parsed Wipe', 'Sorcery', 'Destroy all creatures.', {
  manaCost: '{B}',
  colors: ['B'],
});

const LIB = Array.from({ length: 20 }, () => 'Island');

describe('the face is valid and reads as the Oracle text says', () => {
  test('valid, with the graveyard play on your turn and the exile replacement', () => {
    expect(validateCard(HADES)).toEqual([]);
    const abilities = HADES.faces[0]?.abilities ?? [];
    expect(abilities).toContainEqual({
      kind: 'static',
      static: { kind: 'playFromGraveyardYourTurn' },
    });
    expect(abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'exileInsteadOfYourGraveyard' },
    });
  });

  test.each([
    TEXT.replace('During your turn, you', 'You'),
    TEXT.replace('play cards', 'cast spells'),
    TEXT.replace('into your graveyard', "into an opponent's graveyard"),
    TEXT.replace(' from anywhere', ''),
  ])('a near miss is not read: %s', (text) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Near',
        manaCost: '{1}{U}{B}',
        typeLine: 'Legendary Creature — Avatar',
        oracleText: text,
        power: '6',
        toughness: '6',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Hades in a game', () => {
  const board = (active: 0 | 1, graveyard: readonly string[], hand: readonly string[] = []) =>
    scenario({ seats: 3 })
      .define(HADES)
      .define(DRAW)
      .define(WIPE)
      .seat(0)
      .library(...LIB)
      .hand(...hand)
      .graveyard(...graveyard)
      .battlefield('Island', 'Swamp')
      .battlefield(HADES.name)
      .seat(1)
      .library(...LIB)
      .battlefield('Swamp', 'Grizzly Bears')
      .hand(WIPE.name)
      .graveyard('Forest')
      .seat(2)
      .library(...LIB)
      .at('precombatMain', { active, turn: 3 })
      .build();

  test('on your turn, a land and a spell are played from your graveyard, and the spell is exiled after it resolves', () => {
    const g = board(0, ['Forest', DRAW.name]);
    g.act(0).playLand('Forest');
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.act(0).cast(DRAW.name, { pay: true });
    g.passAll();
    g.expect.zone(DRAW.name, 'exile', { seat: 0 });
    g.expect.librarySize(0, 18);
    g.expect.invariants();
  });

  test("not on an opponent's turn", () => {
    const g = board(1, [DRAW.name]);
    g.expect.illegal(0, { cast: DRAW.name });
  });

  test('your permanents and Hades itself are exiled instead of dying; the opponent’s creature dies', () => {
    const g = board(1, []);
    g.act(1).cast(WIPE.name, { pay: true });
    g.passAll();
    g.expect.zone(HADES.name, 'exile', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
    g.expect.zone(WIPE.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });

  test('your own wipe exiles Hades, then goes to your graveyard: Hades has already left (CR 608.2n)', () => {
    const g = board(0, [], [WIPE.name]);
    g.act(0).cast(WIPE.name, { pay: true });
    g.passAll();
    g.expect.zone(HADES.name, 'exile', { seat: 0 });
    g.expect.zone(WIPE.name, 'graveyard', { seat: 0 });
    g.expect.zone('Grizzly Bears', 'graveyard', { seat: 1 });
  });
});
