// "Search your library for a red or white instant card with mana value 4 or less and cast that card without paying its mana cost. Then shuffle." (Sunforger; CR 701.23, 608.2g, 118.9,
// 105.1): the REAL Oracle text of the effect (the corpus's golden.jsonl, issue 193) goes through the grammar and is played through applyAction. The cost "Unattach this Equipment" is
// another group's (its own cost kind), so the line is read here with that cost taken off and the mana alone: the effect is what this test is about, and the card is SYNTHETIC. The
// engine's SYNTHETIC sibling (`synthetic-search-cast.ts`, another name) says what the effect must read as.
import { readFileSync } from 'node:fs';
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parseGolden } from '../src/index';
import { parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = GOLDEN.find((c) => c.name === 'Sunforger')?.faces[0]?.oracleText;
if (real === undefined) throw new Error('Sunforger is not in the golden corpus');
const LINE = real.split('\n').find((l) => l.startsWith('{R}{W}, Unattach this Equipment:'));
if (LINE === undefined) throw new Error('the Sunforger line is not in the golden text');

const NAME = 'SYNTHETIC Forge Without Unattach';
const BLADE = 'SYNTHETIC Tutor Blade';
const card: CardDefinition = parsed(
  NAME,
  'Artifact — Equipment',
  LINE.replace(', Unattach this Equipment', ''),
  {
    manaCost: '{3}',
  },
);

const effectOf = (c: CardDefinition) => {
  const ability = c.faces[0]?.abilities.find((a) => a.kind === 'activated');
  return ability?.kind === 'activated' ? ability.effect : undefined;
};

const WARD = 'SYNTHETIC White Ward';
const BOLT = 'Lightning Bolt';
const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'];

describe('the real effect of Sunforger', () => {
  test('is valid, and is the effect of the engine SYNTHETIC sibling', () => {
    expect(validateCard(card)).toEqual([]);
    expect(effectOf(card)).toEqual(effectOf(syntheticCard(BLADE)));
  });

  test('the search casts the card found: red or white, a mana value of 4 or less, an instant', () => {
    const g = scenario()
      .define(card)
      .seat(0)
      .battlefield(NAME, 'Mountain', 'Plains')
      .library(
        WARD,
        BOLT,
        'SYNTHETIC Costly Red Ward',
        'SYNTHETIC Black Ward',
        'Murder',
        'Grizzly Bears',
        ...FILLER,
      )
      .seat(1)
      .life(20)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected the search');
    expect([...d.legal].sort()).toEqual([g.id(WARD), g.id(BOLT)].sort());
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.eventLog([{ kind: 'spellCast' }, { kind: 'libraryShuffled', seat: 0 }], { since: 0 });
    g.expect.invariants();
  });
});

describe('the wordings the grammar reads', () => {
  const lines = [
    'Search your library for a red instant card and cast that card without paying its mana cost. Then shuffle.',
    'Search your library for an instant card with mana value 3 or less and cast it without paying its mana cost. Then shuffle.',
    'Search your library for a red or white creature card, put it into your hand, then shuffle.',
  ];
  test.each(lines)('%s', (text) => {
    const c = parsed('SYNTHETIC Wording', 'Sorcery', text, { manaCost: '{R}' });
    expect(validateCard(c)).toEqual([]);
  });

  test('a search that casts its card has no destination other than the cast', () => {
    const c = parsed('SYNTHETIC Wording', 'Sorcery', lines[0] as string, { manaCost: '{R}' });
    const effect = c.faces[0]?.spell?.effect;
    // The shuffle is the sentence "Then shuffle.", after the search.
    expect(effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'search', max: 1, destinations: [{ zone: 'cast', count: 1 }], reveal: false },
        { kind: 'shuffle' },
      ],
    });
  });

  test('"..., then shuffle" in the same sentence is the search\'s own shuffle', () => {
    const c = parsed(
      'SYNTHETIC Wording',
      'Sorcery',
      'Search your library for a red instant card and cast it without paying its mana cost, then shuffle.',
      { manaCost: '{R}' },
    );
    expect(c.faces[0]?.spell?.effect).toMatchObject({
      kind: 'search',
      destinations: [{ zone: 'cast', count: 1 }],
      shuffle: true,
    });
  });
});
