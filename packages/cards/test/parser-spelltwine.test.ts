// Spelltwine (issue 874): the real line read through the whole pipeline (with `~` for the card's own name), and near misses the grammar must not read.
import { describe, expect, test } from 'vitest';
import { read } from './parser-p5-helpers';

const REAL =
  "Exile target instant or sorcery card from your graveyard and target instant or sorcery card from an opponent's graveyard. Copy those cards. Cast the copies if able without paying their mana costs. Exile ~.";

describe('Spelltwine: exile two cards, copy both, cast the copies if able (CR 707.12, 608.2g)', () => {
  test('the real line: exile of two targets, a mandatory copyCardAndCast, then the spell exiles itself', () => {
    const parsed = read(REAL, 'sorcery');
    expect(parsed.unparsed).toEqual([]);
    expect(parsed.spell).toMatchObject({
      targets: [
        { id: 't1', what: { kind: 'object', filter: { zone: 'graveyard' } } },
        { id: 't2', what: { kind: 'object', filter: { zone: 'graveyard' } } },
      ],
    });
    const effect = parsed.spell?.effect as { effects: readonly { kind: string }[] } | undefined;
    const effects = effect?.effects ?? [];
    expect(effects.map((e) => e.kind).slice(0, 3)).toEqual(['exile', 'exile', 'copyCardAndCast']);
    // The second exile keeps the card the first moved, so "those cards" are both.
    expect(effects[0]).toEqual({ kind: 'exile', objects: { kind: 'target', id: 't1' } });
    expect(effects[1]).toEqual({
      kind: 'exile',
      objects: { kind: 'target', id: 't2' },
      alsoMoved: true,
    });
    expect(effects[2]).toEqual({
      kind: 'copyCardAndCast',
      objects: { kind: 'moved' },
      mandatory: true,
    });
  });

  test.each([
    [
      'the copies are not cast',
      REAL.replace(' Cast the copies if able without paying their mana costs.', ''),
    ],
    ['the copies are cast by paying', REAL.replace('without paying', 'by paying')],
    ['an optional cast', REAL.replace('Cast the copies if able', 'You may cast the copies')],
    ['no "if able"', REAL.replace('Cast the copies if able', 'Cast the copies')],
    [
      '"them" cast instead of the copies',
      REAL.replace('Cast the copies if able', 'Cast them if able'),
    ],
  ])('not read: %s', (_why, text) => {
    const parsed = read(text, 'sorcery');
    expect(JSON.stringify(parsed.spell ?? null)).not.toContain('copyCardAndCast');
  });
});
