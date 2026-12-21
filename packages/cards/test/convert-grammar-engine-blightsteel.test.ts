// Blightsteel Colossus (top-1000 group 5): "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead.", read through the grammar only
// (never a fixture) and played in an engine scenario through applyAction. The names start with "SYNTHETIC"; the line is the Oracle text of the golden corpus.
// Pins: CR 614.1a and CR 614.6 (a replacement effect of the object itself, from any zone where it has its ability), CR 701.20a (reveal), CR 701.24 (shuffle), CR 700.4 ("dies" is
// a battlefield-to-graveyard move: the creature never dies), CR 111.7 and CR 704.5d (a token that is put into a library ceases to exist).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const LINE =
  "If ~ would be put into a graveyard from anywhere, reveal ~ and shuffle it into its owner's library instead.";
const TEXT = `Infect\nIndestructible\n${LINE}`;

const COLOSSUS = parsed('SYNTHETIC Parsed Colossus', 'Artifact Creature — Construct', TEXT, {
  manaCost: '{1}{U}',
  colors: [],
  power: '11',
  toughness: '11',
});
const SACRIFICE = parsed(
  'SYNTHETIC Parsed Edict',
  'Sorcery',
  'Target opponent sacrifices a creature.',
  { manaCost: '{B}', colors: ['B'] },
);
const MILL = parsed('SYNTHETIC Parsed Mill', 'Sorcery', 'Target player mills three cards.', {
  manaCost: '{U}',
  colors: ['U'],
});
const DISCARD = parsed('SYNTHETIC Parsed Discard', 'Sorcery', 'Target opponent discards a card.', {
  manaCost: '{B}',
  colors: ['B'],
});
const COPY = parsed(
  'SYNTHETIC Parsed Copy',
  'Sorcery',
  "Create a token that's a copy of target creature.",
  { manaCost: '{U}', colors: ['U'] },
);
const EDICT_ALL = parsed(
  'SYNTHETIC Parsed Edict All',
  'Sorcery',
  'Each player sacrifices a creature.',
  { manaCost: '{B}', colors: ['B'] },
);
const COUNTER = parsed('SYNTHETIC Parsed Counter', 'Instant', 'Counter target spell.', {
  manaCost: '{U}',
  colors: ['U'],
});
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});

const LIB = Array.from({ length: 12 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;

/** Three seats: 0 casts, 1 owns the Colossus, 2 sits by. `mine` and `theirs` add to the seats' zones. */
const board = (
  mine: (b: Builder) => Builder,
  theirs: (b: Builder) => Builder = (b) => b,
): ReturnType<Builder['build']> =>
  theirs(
    mine(
      scenario({ seats: 3 })
        .define(COLOSSUS)
        .define(SACRIFICE)
        .define(MILL)
        .define(DISCARD)
        .define(COUNTER)
        .define(COPY)
        .define(EDICT_ALL)
        .define(BEAR)
        .seat(0)
        .library(...LIB)
        .battlefield('Swamp', 'Island', 'Island'),
    ).seat(1),
  )
    .library(...LIB)
    .seat(2)
    .library(...LIB)
    .at('precombatMain', { active: 0 })
    .build();

describe('the face is valid and reads as the Oracle text says', () => {
  test('a replacement of the object itself', () => {
    expect(validateCard(COLOSSUS)).toEqual([]);
    expect(COLOSSUS.faces[0]?.abilities).toContainEqual({
      kind: 'replacement',
      replacement: { kind: 'shuffleIntoLibraryInsteadOfGraveyard' },
    });
  });

  test.each([
    LINE.replace('reveal ~ and ', ''),
    LINE.replace('reveal ~ and shuffle it', 'shuffle it'),
    LINE.replace('from anywhere', 'from the battlefield'),
    LINE.replace("its owner's library", 'your library'),
    LINE.replace('If ~', 'If a creature'),
    LINE.replace('and shuffle it into its owner', 'and put it on top of its owner'),
    LINE.replace(' instead.', '.'),
  ])('a near miss is not read: %s', (line) => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Near Colossus',
        manaCost: '{1}{U}',
        typeLine: 'Artifact Creature — Construct',
        oracleText: line.replaceAll('~', 'SYNTHETIC Near Colossus'),
        power: '11',
        toughness: '11',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('the Colossus in a game (3 seats)', () => {
  test('sacrificed: it never dies, it is revealed and shuffled into its owner’s library', () => {
    const g = board(
      (b) => b.hand(SACRIFICE.name),
      (b) => b.battlefield(COLOSSUS.name),
    );
    g.act(0).cast(SACRIFICE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone(COLOSSUS.name, 'library', { seat: 1 });
    g.expect.noObject(COLOSSUS.name, { zone: 'graveyard' });
    g.expect.librarySize(1, 13);
    expect(g.events.some((e) => e.kind === 'died')).toBe(false);
    expect(g.events).toContainEqual(expect.objectContaining({ kind: 'libraryShuffled', seat: 1 }));
    expect(g.events).toContainEqual(
      expect.objectContaining({ kind: 'cardsRevealed', seat: 1, names: [COLOSSUS.name] }),
    );
    g.expect.librarySize(0, 12);
    g.expect.librarySize(2, 12);
    g.expect.invariants();
  });

  test('another creature is put into the graveyard as usual', () => {
    const g = board(
      (b) => b.hand(SACRIFICE.name),
      (b) => b.battlefield(BEAR.name),
    );
    g.act(0).cast(SACRIFICE.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 1 });
    g.expect.librarySize(1, 12);
  });

  test('milled: a Colossus among the cards is shuffled back instead of going to the graveyard', () => {
    const g = board(
      (b) => b.hand(MILL.name),
      (b) => b.library(COLOSSUS.name),
    );
    // The first card named is the top of the library: the Colossus is milled with two Islands.
    g.act(0).cast(MILL.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.noObject(COLOSSUS.name, { zone: 'graveyard' });
    g.expect.zone(COLOSSUS.name, 'library', { seat: 1 });
    expect(g.events).toContainEqual(expect.objectContaining({ kind: 'libraryShuffled', seat: 1 }));
    g.expect.invariants();
  });

  test('discarded: it goes back into the library of its owner', () => {
    const g = board(
      (b) => b.hand(DISCARD.name),
      (b) => b.hand(COLOSSUS.name),
    );
    g.act(0).cast(DISCARD.name, { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.noObject(COLOSSUS.name, { zone: 'graveyard' });
    g.expect.zone(COLOSSUS.name, 'library', { seat: 1 });
    g.expect.librarySize(1, 13);
  });

  test('a token copy of it goes to the library and ceases to exist there (CR 111.7, 704.5d)', () => {
    const g = board(
      (b) => b.hand(COPY.name, EDICT_ALL.name).battlefield('Swamp', 'Island'),
      (b) => b.battlefield(COLOSSUS.name),
    );
    g.act(0).cast(COPY.name, { targets: [COLOSSUS.name], pay: true });
    g.passAll();
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token !== null)).toHaveLength(1);
    g.act(0).cast(EDICT_ALL.name, { pay: true });
    g.passAll();
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token !== null)).toHaveLength(0);
    g.expect.zone(COLOSSUS.name, 'library', { seat: 1 });
    g.expect.librarySize(0, 12);
    g.expect.librarySize(1, 13);
    expect(g.events.some((e) => e.kind === 'died')).toBe(false);
    g.expect.invariants();
  });

  test('countered on the stack: it goes back into its owner’s library, not to the graveyard', () => {
    const g = board(
      (b) => b.hand(COLOSSUS.name),
      (b) => b.hand(COUNTER.name).battlefield('Island'),
    );
    g.act(0).cast(COLOSSUS.name, { pay: true });
    g.act(0).pass();
    g.act(1).cast(COUNTER.name, { targets: [{ name: COLOSSUS.name, zone: 'stack' }], pay: true });
    g.passAll();
    g.expect.noObject(COLOSSUS.name, { zone: 'graveyard' });
    g.expect.zone(COLOSSUS.name, 'library', { seat: 0 });
    g.expect.librarySize(0, 13);
    g.expect.zone(COUNTER.name, 'graveyard', { seat: 1 });
    g.expect.invariants();
  });
});
