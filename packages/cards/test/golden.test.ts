// The golden corpus (D-066): real Oracle text, committed, parsed in CI without network access.
// `fixtures/corpus/golden/` records what the parser does with each card (support status, the
// diagnostics, a hash of the AST), one file per card, so two pull requests that change different
// cards do not conflict. A test fails when a card's status changes, and another when its
// diagnostics or AST change, so a parser change shows up as a reviewed diff of those files:
//
//   UPDATE_GOLDEN=1 pnpm exec vitest run packages/cards/test/golden.test.ts
//
// rewrites the files that changed, adds new cards and deletes the files of cards no longer in the
// corpus. 75% of the cards are training and 25% hold-out, split by the last hex digit of the oracle
// id; the hold-out coverage is reported next to the training coverage so rules written to examples
// rather than to templates show up as a gap between the two.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';
import {
  fromGoldenCard,
  type GoldenCard,
  type GoldenGroup,
  goldenGroup,
  goldenKey,
  importCard,
  parseGolden,
} from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const EXPECTED = new URL('./fixtures/corpus/golden/', import.meta.url);

const cards: readonly GoldenCard[] = parseGolden(readFileSync(CORPUS, 'utf8'));

/**
 * The other cards of the corpus, by name, for a meld card's melded face (D-280): a record marked `related` is the combined face of a meld pair, which the app fetches
 * with the pair. A corpus that does not hold it leaves the meld card unsupported with the reason "was not available", which is the truth about that corpus.
 */
const byName = new Map(cards.map((c) => [c.name.toLowerCase(), fromGoldenCard(c)] as const));
const related = (name: string) => byName.get(name.toLowerCase());

/** The real parser, with no hand-written override (a fixture would hide what the grammar does). */
function analyse(card: GoldenCard) {
  const imported = importCard(
    fromGoldenCard(card),
    undefined,
    NO_OVERRIDES,
    undefined,
    undefined,
    related,
  );
  const { status, unparsed, reasons } = imported.support;
  return {
    name: card.name,
    group: goldenGroup(card),
    status,
    unparsed: unparsed.map((u) => ({
      face: u.face,
      ability: u.ability,
      text: u.text,
      reason: u.reason,
      slot: u.slot,
      closestRule: u.closestRule,
      needs: u.needs,
    })),
    reasons,
    ast: hash(imported.definition.faces),
  };
}

/** Canonical JSON (sorted keys) hashed with 32-bit FNV-1a: enough to notice an AST change. */
function hash(value: unknown): string {
  return fnv1a(
    JSON.stringify(value, (_key, v) =>
      v !== null && typeof v === 'object' && !Array.isArray(v)
        ? Object.fromEntries(Object.entries(v).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
        : v,
    ),
  );
}

/** 32-bit FNV-1a of a text, as 8 hex digits. */
function fnv1a(text: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, '0');
}

type Result = ReturnType<typeof analyse>;
type Summary = Readonly<Record<GoldenGroup, { supported: number; total: number }>>;

function summarise(results: readonly Result[]): Summary {
  const out: Record<GoldenGroup, { supported: number; total: number }> = {
    training: { supported: 0, total: 0 },
    holdout: { supported: 0, total: 0 },
    acceptance: { supported: 0, total: 0 },
  };
  for (const r of results) {
    out[r.group].total += 1;
    if (r.status === 'supported') out[r.group].supported += 1;
  }
  return out;
}

// A card kept only as the melded face of a pair is no card of the corpus: it is not counted in any group (D-280).
const counted = cards.filter((card) => card.related !== true);
const results = new Map(counted.map((card) => [fileOf(goldenKey(card)), analyse(card)] as const));

/**
 * The file of a card in `golden/`: its oracle id, or, for a card known only by name, a slug of the
 * name and a hash of the whole key, so the file stays readable and two names that slug alike (or
 * differ only in case, on a case-insensitive disk) still get two files.
 */
function fileOf(key: string): string {
  if (/^[0-9a-f-]{36}$/.test(key)) return `${key}.json`;
  const slug = key
    .replace(/^name:/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60);
  return `name-${slug}-${fnv1a(key)}.json`;
}

/** What a card's file holds: its result, pretty-printed so a diff reads line by line. */
const fileText = (result: Result) => `${JSON.stringify(result, null, 2)}\n`;

/** The card files committed in `golden/` (none when the directory is missing). */
const recorded = (): string[] =>
  existsSync(EXPECTED)
    ? readdirSync(EXPECTED, { withFileTypes: true })
        .filter((entry) => entry.isFile() && entry.name.endsWith('.json'))
        .map((entry) => entry.name)
    : [];

const readOrNull = (file: string): string | null => {
  try {
    return readFileSync(new URL(file, EXPECTED), 'utf8');
  } catch {
    return null;
  }
};

if (process.env.UPDATE_GOLDEN === '1') {
  // Only the files whose content changed are written, so an unchanged card keeps its file untouched.
  mkdirSync(EXPECTED, { recursive: true });
  for (const [file, result] of results) {
    const text = fileText(result);
    if (readOrNull(file) !== text) writeFileSync(new URL(file, EXPECTED), text);
  }
  for (const file of recorded()) if (!results.has(file)) rmSync(new URL(file, EXPECTED));
}

const expected: ReadonlyMap<string, Result> = new Map(
  recorded().map((file) => [file, JSON.parse(readOrNull(file) ?? 'null') as Result] as const),
);
const REGENERATE = 'run UPDATE_GOLDEN=1 pnpm exec vitest run packages/cards/test/golden.test.ts';

describe('the golden file', () => {
  test('has real cards, one per line, each with a source, and no duplicates', () => {
    expect(cards.length).toBeGreaterThanOrEqual(20);
    expect(new Set(cards.map(goldenKey)).size).toBe(cards.length);
    for (const card of cards) {
      expect(card.source, card.name).not.toBe('');
      expect(card.faces.length, card.name).toBeGreaterThan(0);
      expect(card.name, 'no SYNTHETIC text in the real corpus').not.toMatch(/SYNTHETIC/);
    }
  });

  test('every card with a known oracle id has a well-formed one', () => {
    for (const card of cards) {
      if (card.oracleId !== null) expect(card.oracleId, card.name).toMatch(/^[0-9a-f-]{36}$/);
    }
  });

  test('a card without an oracle id says where its text came from instead', () => {
    for (const card of cards.filter((c) => c.oracleId === null)) {
      expect(card.source, card.name).toMatch(/engine-fixture/);
    }
  });
});

describe('the snapshot gate', () => {
  test('gives each card a file of its own', () => {
    expect(results.size).toBe(counted.length);
  });

  test('lists exactly the cards of the corpus', () => {
    expect([...expected.keys()].sort(), REGENERATE).toEqual([...results.keys()].sort());
  });

  test('no golden card changed support status', () => {
    const changed = [...results.entries()]
      .filter(([file, r]) => expected.get(file)?.status !== r.status)
      .map(([file, r]) => `${r.name}: ${expected.get(file)?.status} -> ${r.status}`);
    expect(
      changed,
      `a support status changed; ${REGENERATE} after checking it is intended`,
    ).toEqual([]);
  });

  test('no golden card changed what is reported about it, or the AST it parses to', () => {
    const changed = [...results.entries()]
      .filter(([file, r]) => JSON.stringify(expected.get(file)) !== JSON.stringify(r))
      .map(([, r]) => r.name);
    expect(changed, `the diagnostics or the AST of these cards changed; ${REGENERATE}`).toEqual([]);
  });
});

describe('training and hold-out coverage (D-066)', () => {
  const summary = summarise([...results.values()]);

  // Not recorded in a file: a shared total would make every two pull requests that change cards
  // conflict on it. Each card's file shows its own status change in review.
  test('is reported', () => {
    const share = (g: GoldenGroup) =>
      summary[g].total === 0 ? 'n/a' : `${summary[g].supported}/${summary[g].total}`;
    console.info(
      `golden coverage: training ${share('training')}, hold-out ${share('holdout')}, acceptance ${share('acceptance')}`,
    );
    expect(summary.training.total + summary.holdout.total + summary.acceptance.total).toBe(
      results.size,
    );
  });

  test('the split is deterministic: the last hex digit 0 to b is training, c to f hold-out', () => {
    const plain = cards.find((c) => c.acceptance !== true) as GoldenCard;
    const at = (oracleId: string): GoldenGroup => goldenGroup({ ...plain, oracleId });
    const digits = [...'0123456789abcdef'];
    expect(digits.map((d) => at(`00000000-0000-0000-0000-00000000000${d}`))).toEqual([
      ...Array(12).fill('training'),
      ...Array(4).fill('holdout'),
    ]);
    expect(at('00000000-0000-0000-0000-00000000000C')).toBe('holdout');
  });

  test('an acceptance card is outside the split, and a card with no id is split by its name', () => {
    expect(goldenGroup({ ...(cards[0] as GoldenCard), acceptance: true })).toBe('acceptance');
    const named = (name: string) =>
      goldenGroup({ ...(cards[0] as GoldenCard), oracleId: null, name });
    expect(named('Plains')).toBe(named('Plains'));
    const groups = new Set(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H', 'I', 'J'].map(named));
    expect(groups.has('training')).toBe(true);
    expect(groups.has('holdout')).toBe(true);
  });

  test('the owner’s acceptance cards are in the corpus and are reported apart', () => {
    expect(summary.acceptance.total).toBeGreaterThanOrEqual(1);
    expect(cards.some((c) => c.acceptance === true && c.name.startsWith('Korvold'))).toBe(true);
  });
});

describe('budget', () => {
  // Per card and after one warm-up pass, so the guard does not tighten as the corpus grows and a
  // cold start does not count; still loose enough to catch only a pathological rule.
  test.skipIf(process.env.TEST_TIER === 'pr')(
    'after a warm-up pass, the corpus parses in under 8 ms per card on average',
    () => {
      for (const card of cards) analyse(card);
      // A fixed number of parses, not a fixed number of passes: 20 passes over the corpus grew with every deck-support pull request and ran out the
      // time limit on the CI runner at 2,255 cards (about 123 s). About 6,000 parses (3 passes today) measure the average as well and stay near 20 s there.
      const passes = Math.max(1, Math.ceil(6000 / cards.length));
      // CPU time of this test's own process, not the clock: a shared CI runner that runs several test files at once makes the clock count the time spent waiting for a
      // processor, which says nothing about the parser. Each test file has a process of its own.
      // Measured on the CI runner: 1.3 to 1.83 ms per card on 25 November, 2.1 to 2.7 ms by 29 November (0.81 ms on a laptop) as the grammar grew; the time is spread
      // over the corpus (median card 0.5 ms on the laptop, the 25 slowest cards 5.5% of the total), not one slow rule. By 14 December the same code read 3.4 to 5.1 ms
      // on the runner from one run to the next (CPU time still moves with a shared machine's caches), and 5 ms failed by 3%. 8 ms leaves room for that spread and still
      // fails a rule that doubles the parse.
      const start = process.cpuUsage();
      for (let i = 0; i < passes; i++) for (const card of cards) analyse(card);
      const used = process.cpuUsage(start);
      const perCard = (used.user + used.system) / 1000 / (passes * cards.length);
      console.info(`parse budget: ${perCard.toFixed(3)} ms per card over ${passes} passes`);
      expect(perCard).toBeLessThan(8);
    },
    120_000,
  );
});
