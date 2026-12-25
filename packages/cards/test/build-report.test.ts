/** The deck builder's deck report (issue 1174). All cards are SYNTHETIC; see build-helpers.ts. */
import { describe, expect, test } from 'vitest';
import { checkDeck, fillDeck } from '../src/build/index';
import { candidate, fullPool, REMOVAL_TEXT, ranked } from './build-helpers';
import { legend } from './validate-helpers';

const commander = candidate(legend('Synthetic Golgari Commander', ['B', 'G']));

function deckFrom(pool = fullPool()) {
  const filled = fillDeck({ commanders: [commander.stored], pool });
  const byName = new Map(pool.map((c) => [c.stored.name, c]));
  return filled.main.map((entry) => ({
    card: byName.get(entry.card.name) ?? candidate(entry.card),
    count: entry.count,
  }));
}

describe('checkDeck', () => {
  test('a filled deck is ready', () => {
    const report = checkDeck({ commanders: [commander], main: deckFrom() });
    expect(report.ready).toBe(true);
    expect(report.legal).toBe(true);
    expect(report.cardCount).toBe(100);
    expect(report.short).toEqual([]);
    expect(report.unsupported).toEqual([]);
  });

  test('names an unsupported card, its job and supported replacements for it', () => {
    const pool = fullPool();
    const main = deckFrom(pool);
    const broken = candidate(
      ranked('Synthetic Broken Removal', 1, {
        typeLine: 'Instant',
        text: REMOVAL_TEXT,
        identity: ['B'],
      }),
      false,
    );
    const swapped = [{ card: broken, count: 1 }, ...main.slice(1)];
    const report = checkDeck({ commanders: [commander], main: swapped, pool });
    expect(report.ready).toBe(false);
    expect(report.unsupported).toHaveLength(1);
    expect(report.unsupported[0]?.name).toBe('Synthetic Broken Removal');
    expect(report.unsupported[0]?.roles).toEqual(['removal']);
    const replacement = report.unsupported[0]?.replacements[0];
    expect(replacement).toMatch(/^Synthetic Removal Spell/);
    expect(main.some((e) => e.card.stored.name === replacement)).toBe(false);
  });

  test('does not suggest a card that only helps other colors', () => {
    const text = `Red spells you cast cost {1} less to cast.\n${REMOVAL_TEXT}`;
    const medal = candidate(ranked('Synthetic Red Medal', 0, { typeLine: 'Artifact', text }));
    const pool = [medal, ...fullPool()];
    const report = checkDeck({
      commanders: [commander],
      main: deckFrom(pool),
      pool,
      targets: { removal: 20 },
      suggestions: 50,
    });
    const candidates = report.short.find((s) => s.role === 'removal')?.candidates ?? [];
    expect(candidates).not.toHaveLength(0);
    expect(candidates).not.toContain('Synthetic Red Medal');
  });

  test('lists a short job with cards that would fill it', () => {
    const pool = fullPool();
    const main = deckFrom(pool).filter((e) => !e.card.stored.name.startsWith('Synthetic Wipe'));
    const report = checkDeck({ commanders: [commander], main, pool });
    const wipe = report.short.find((s) => s.role === 'wipe');
    expect(wipe?.count).toBe(0);
    expect(wipe?.target).toBe(2);
    expect(wipe?.candidates.length).toBeGreaterThan(0);
    expect(report.legal).toBe(false); // two cards short of 100
  });

  test('flags Game Changers over the cap', () => {
    const main = deckFrom();
    const first = main[0];
    if (!first) throw new Error('empty deck');
    const changer = {
      ...first,
      card: { ...first.card, stored: { ...first.card.stored, gameChanger: true } },
    };
    const report = checkDeck({
      commanders: [commander],
      main: [changer, ...main.slice(1)],
      targets: { maxGameChangers: 0 },
    });
    expect(report.gameChangers).toEqual([first.card.stored.name]);
    expect(report.tooManyGameChangers).toBe(true);
    expect(report.ready).toBe(false);
  });
});
