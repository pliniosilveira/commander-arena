import { gunzipSync } from 'node:zlib';
import { type GameRecord, gameReportPayload, parseGameReportText } from '@commander-arena/cards';
import { describe, expect, it } from 'vitest';
import { type BugReportInput, bugReport, gameDataBlock } from '../src/import/bug-report';
import { MAX_ISSUE_URL_LENGTH } from '../src/import/deck-issue';

const input = (over: Partial<BugReportInput> = {}): BugReportInput => ({
  description: 'The stack froze\nafter I cast a spell',
  version: { commit: 'abc1234', date: '2026-11-20', engine: 5, parser: 6 },
  screenshot: true,
  ...over,
});

describe('bug report', () => {
  it('carries the description, the build and a note to paste the screenshot', () => {
    const r = bugReport(input());
    expect(r.title).toBe('Issue: The stack froze');
    expect(r.fitsInLink).toBe(true);
    expect(r.body).toContain('after I cast a spell');
    expect(r.body).toContain('Build abc1234 (2026-11-20)');
    expect(r.body).toContain('paste it below');
    expect(r.body).not.toContain('Game data');
  });

  it('asks GitHub to label the issue possible-issue, also in the short link', () => {
    expect(bugReport(input()).url).toContain('&labels=possible-issue');
    const long = bugReport(input({ description: 'x'.repeat(9000) }));
    expect(long.url).toContain('&labels=possible-issue');
  });

  it('leaves the screenshot note out when there is no screenshot', () => {
    expect(bugReport(input({ screenshot: false })).body).not.toContain('paste it below');
  });

  it('falls back to a short link when the description is too long for one', () => {
    const r = bugReport(input({ description: 'x'.repeat(9000) }));
    expect(r.fitsInLink).toBe(false);
    expect(r.url.length).toBeLessThanOrEqual(MAX_ISSUE_URL_LENGTH);
  });

  it('carries the game in the link: the decks by card name, a precon as its id, and every action', async () => {
    // SYNTHETIC: a deck list and a precon of made-up names.
    const record: GameRecord = {
      seed: 7,
      freeMulligan: true,
      ai: 'normal',
      decks: [
        {
          name: 'Mine',
          decklist: 'Commander\n1x Synthetic Hero (abc) 210\n\n99x Synthetic Land (xyz) 12a *F*',
          cards: [],
        },
        { name: 'Sold', precon: 'sold', decklist: '1 Synthetic Boss', asSold: true },
      ],
      emblems: [],
      actions: [{ seat: 0, action: { kind: 'pass' } }],
    };
    const version = input().version;
    const r = bugReport(input({ game: await gameDataBlock(record, version) }));
    expect(r.fitsInLink).toBe(true);
    const payload = gameReportPayload(new URL(r.url).searchParams.get('body') ?? '');
    if (payload === null) throw new Error('expected the game data');
    const game = parseGameReportText(
      gunzipSync(Buffer.from(payload, 'base64url')).toString('utf8'),
    );
    expect(game).toMatchObject({ seed: 7, engine: 5, parser: 6, app: 'abc1234' });
    expect(game.actions).toEqual(record.actions);
    expect(game.decks).toEqual([
      { name: 'Mine', decklist: 'Commander\n1x Synthetic Hero\n\n99x Synthetic Land' },
      { name: 'Sold', precon: 'sold', asSold: true },
    ]);
  });
});
