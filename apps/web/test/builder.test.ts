/**
 * The deck builder's session, tools and Claude loop (issue 1174), with a scripted API and no network. Every card is
 * SYNTHETIC: invented names, ids, ranks and rules text.
 */
import {
  type CardSearch,
  type ColorLetter,
  normalizeNameKey,
  type ScryfallClient,
  type StoredCard,
  type SupportReport,
} from '@commander-arena/cards';
import { describe, expect, test } from 'vitest';
import {
  type BuilderAnswer,
  type BuilderApi,
  type BuilderCall,
  type BuilderEvent,
  type HistoryMessage,
  runTurn,
  stepText,
} from '../src/builder/agent';
import { withCacheBreakpoint } from '../src/builder/claude';
import { BuilderConversation, type ConversationLine, freeName } from '../src/builder/conversation';
import { buildDeckFromSpec, specMessage } from '../src/builder/headless';
import { replyBlocks, spansOf } from '../src/builder/reply-format';
import { BuilderSession } from '../src/builder/session';
import { runTool, targetsOf } from '../src/builder/tools';

let serial = 0;
function stored(
  name: string,
  typeLine: string,
  text: string,
  identity: readonly ColorLetter[] = [],
  rank: number | null = null,
): StoredCard {
  serial += 1;
  return {
    oracleId: `synthetic-oracle-${serial}`,
    scryfallId: `synthetic-id-${serial}`,
    name,
    layout: 'normal',
    faces: [
      {
        name,
        manaCost: identity.length > 0 ? `{${identity[0]}}` : '{2}',
        typeLine,
        oracleText: text,
        power: typeLine.includes('Creature') ? '2' : null,
        toughness: typeLine.includes('Creature') ? '2' : null,
        loyalty: null,
        defense: null,
        colors: [...identity],
        imageUris: null,
        artist: null,
      },
    ],
    cmc: 2,
    colorIdentity: identity,
    keywords: [],
    producedMana: [],
    commanderLegality: 'legal',
    edhrecRank: rank,
    gameChanger: null,
    relatedParts: [],
    fetchedAt: 0,
  };
}

function library(): StoredCard[] {
  const cards: StoredCard[] = [
    stored(
      'Synthetic Elf Lord',
      'Legendary Creature — Elf',
      'Elves you control get +1/+1.',
      ['G'],
      1,
    ),
    stored(
      'Synthetic Theme Elf',
      'Creature — Elf',
      'Other Elves you control get +1/+1.',
      ['G'],
      500,
    ),
    stored('Synthetic Broken Elf', 'Creature — Elf', 'Synthetic unplayable text.', ['G'], 2),
    stored('Plains', 'Basic Land — Plains', '({T}: Add {W}.)', ['W']),
    stored('Forest', 'Basic Land — Forest', '({T}: Add {G}.)', ['G']),
    stored('Synthetic Red Rock', 'Artifact', '{T}: Add {R}.', ['R'], 3),
    stored(
      'Synthetic Elf Tutor',
      'Sorcery',
      'Search your library for a card, put it into your hand, then shuffle.',
      ['G'],
      4,
    ),
    { ...stored('Synthetic Elf Changer', 'Creature — Elf', '', ['G'], 5), gameChanger: true },
    stored('Synthetic Walker', 'Legendary Planeswalker — Elf', '+1: You gain 1 life.', ['G'], 600),
    stored('Synthetic Broken Queen', 'Legendary Creature — Elf', 'Unplayable.', ['G'], 601),
  ];
  for (let i = 1; i <= 15; i += 1)
    cards.push(stored(`Synthetic Rock ${i}`, 'Artifact', '{T}: Add {C}.', [], 10 + i));
  for (let i = 1; i <= 15; i += 1)
    cards.push(stored(`Synthetic Draw ${i}`, 'Sorcery', 'Draw two cards.', ['G'], 30 + i));
  for (let i = 1; i <= 12; i += 1)
    cards.push(stored(`Synthetic Removal ${i}`, 'Instant', 'Destroy target creature.', [], 50 + i));
  for (let i = 1; i <= 4; i += 1)
    cards.push(stored(`Synthetic Wipe ${i}`, 'Sorcery', 'Destroy all creatures.', [], 70 + i));
  for (let i = 1; i <= 60; i += 1)
    cards.push(stored(`Synthetic Bear ${i}`, 'Creature — Bear', '', ['G'], 100 + i));
  for (let i = 1; i <= 20; i += 1)
    cards.push(stored(`Synthetic Land ${i}`, 'Land', '{T}: Add {C}.', [], 200 + i));
  return cards;
}

function fakes(extra: readonly StoredCard[] = []) {
  const cards = [...library(), ...extra];
  const searches: { query: string; identity: readonly ColorLetter[]; page: number }[] = [];
  const inIdentity = (card: StoredCard, identity: readonly ColorLetter[]) =>
    card.colorIdentity.every((c) => identity.includes(c));
  const search: CardSearch = {
    async search(query, options) {
      searches.push({ query, identity: options.identity, page: options.page ?? 1 });
      const hits = cards
        .filter((card) => inIdentity(card, options.identity))
        .filter((card) =>
          query === ''
            ? true
            : query.includes('t:land')
              ? card.faces[0]?.typeLine.includes('Land')
              : query.includes('elf')
                ? card.name.includes('Elf')
                : false,
        );
      return { cards: hits, total: hits.length, hasMore: false };
    },
  };
  const client: ScryfallClient = {
    async resolveNames(names) {
      const found = new Map<string, StoredCard>();
      const notFound: string[] = [];
      for (const name of names) {
        const card = cards.find((c) => normalizeNameKey(c.name) === normalizeNameKey(name));
        if (card) found.set(normalizeNameKey(name), card);
        else notFound.push(name);
      }
      return { found, notFound, fuzzy: [], failures: [] };
    },
  };
  const support = async (card: StoredCard): Promise<SupportReport> => ({
    status: card.name.includes('Broken') ? 'unsupported' : 'supported',
    parserVersion: 1,
    source: 'parser',
    unparsed: card.name.includes('Broken')
      ? [
          {
            face: 0,
            ability: 0,
            text: 'Synthetic unplayable text.',
            stoppedAt: '',
            closestRule: 'none',
          },
        ]
      : [],
    reasons: [],
  });
  const session = new BuilderSession({ search, client, support });
  return { session, searches };
}

describe('BuilderSession', () => {
  test('searches inside the commander identity once a commander is set, all colors before', async () => {
    const { session, searches } = fakes();
    await session.searchCards('is:commander elf');
    expect(searches[0]?.identity).toEqual(['W', 'U', 'B', 'R', 'G']);
    await session.buildDeck({ commanders: ['Synthetic Elf Lord'] });
    await session.searchCards('elf');
    expect(searches[searches.length - 1]?.identity).toEqual(['G']);
  });

  test('builds a ready 100-card deck and its decklist text', async () => {
    const { session } = fakes();
    const result = await session.buildDeck({
      commanders: ['Synthetic Elf Lord'],
      picks: [
        'Synthetic Theme Elf',
        'Synthetic Broken Elf',
        'Synthetic Red Rock',
        'Synthetic Nowhere',
      ],
    });
    if ('error' in result) throw new Error(result.error);
    expect(result.report.ready).toBe(true);
    expect(result.report.cardCount).toBe(100);
    expect(result.deck).toContain('1 Synthetic Theme Elf');
    expect(result.addedByGame).not.toContain('Synthetic Theme Elf');
    expect(result.addedByGame).not.toContain('Forest');
    // Every nonbasic line of the deck except the one pick (Broken Elf, Red Rock and Nowhere were skipped).
    const nonbasic = result.deck.filter((l) => !/ (Forest|Plains)$/.test(l));
    expect(result.addedByGame).toHaveLength(nonbasic.length - 1);
    expect(result.skipped).toEqual([
      { name: 'Synthetic Broken Elf', reason: 'unsupported' },
      { name: 'Synthetic Red Rock', reason: 'outside color identity' },
      { name: 'Synthetic Nowhere', reason: 'not found' },
    ]);
    const text = session.decklistText() ?? '';
    expect(text.startsWith('Commander\n1 Synthetic Elf Lord\n\nDeck\n')).toBe(true);
    const total = text
      .split('\n')
      .map((line) => Number(/^(\d+) /.exec(line)?.[1] ?? 0))
      .reduce((a, b) => a + b, 0);
    expect(total).toBe(100);
  });

  test('swap_cards keeps a removed card out and puts the new one in', async () => {
    const { session } = fakes();
    await session.buildDeck({ commanders: ['Synthetic Elf Lord'], picks: ['Synthetic Theme Elf'] });
    const swapped = await session.swapCards(['Synthetic Rock 1'], ['Synthetic Bear 60']);
    if ('error' in swapped) throw new Error(swapped.error);
    expect(swapped.deck).not.toContain('1 Synthetic Rock 1');
    expect(swapped.deck).toContain('1 Synthetic Bear 60');
    expect(swapped.deck).toContain('1 Synthetic Theme Elf');
  });

  test('card_details shows the text the engine cannot play', async () => {
    const { session } = fakes();
    const details = await session.cardDetails(['Synthetic Broken Elf', 'Synthetic Nowhere']);
    expect(details.cards[0]?.supported).toBe(false);
    expect(details.cards[0]?.unsupportedText).toEqual(['Synthetic unplayable text.']);
    expect(details.notFound).toEqual(['Synthetic Nowhere']);
  });

  test('refuses a commander that cannot be one', async () => {
    const { session } = fakes();
    const result = await session.buildDeck({ commanders: ['Synthetic Theme Elf'] });
    expect(result).toEqual({
      error: expect.stringContaining('Synthetic Theme Elf cannot be a commander'),
    });
  });
});

describe('runTool', () => {
  test('a bad input is an error Claude can read, not a throw', async () => {
    const { session } = fakes();
    const outcome = await runTool(session, 'card_details', { names: 'Sol Ring' });
    expect(outcome.isError).toBe(true);
    expect(JSON.parse(outcome.content).error).toContain('names');
    expect((await runTool(session, 'nope', {})).isError).toBe(true);
    expect((await runTool(session, 'finish', { deck_name: 'X' })).isError).toBe(true);
  });

  test('targets: known fields only, inside their bounds', () => {
    expect(targetsOf({ lands: 38, ramp: 99, max_game_changers: null, extra: 1 })).toEqual({
      lands: 38,
      maxGameChangers: null,
    });
    expect(targetsOf('x')).toBeNull();
  });

  test('step lines in plain words', () => {
    expect(stepText('search_cards', { query: 'o:elf' })).toBe('Searching cards: o:elf');
    expect(stepText('swap_cards', { remove: ['A'], add: ['B'] })).toBe('Swapping out A in B');
  });
});

function answer(content: BuilderAnswer['content'], stop: string): BuilderAnswer {
  return {
    content,
    stop_reason: stop,
    model: 'claude-sonnet-5-5',
    usage: { input_tokens: 100, output_tokens: 20, cache_read_input_tokens: 50 },
  };
}

function scripted(answers: BuilderAnswer[]): BuilderApi & { calls: BuilderCall[] } {
  const calls: BuilderCall[] = [];
  return {
    calls,
    async create(call) {
      calls.push({ ...call, messages: structuredClone(call.messages) as HistoryMessage[] });
      const next = answers.shift();
      if (!next) throw new Error('no more scripted answers');
      return next;
    },
  };
}

describe('runTurn', () => {
  test('runs the tools until Claude answers, and hands the finished deck over', async () => {
    const { session } = fakes();
    const api = scripted([
      answer(
        [
          { type: 'text', text: 'Building an elf deck.' },
          {
            type: 'tool_use',
            id: 't1',
            name: 'build_deck',
            input: { commanders: ['Synthetic Elf Lord'], picks: ['Synthetic Theme Elf'] },
          },
        ],
        'tool_use',
      ),
      answer(
        [{ type: 'tool_use', id: 't2', name: 'finish', input: { deck_name: 'Elves' } }],
        'tool_use',
      ),
      answer([{ type: 'text', text: 'Here is your elf deck.' }], 'end_turn'),
    ]);
    const history: HistoryMessage[] = [];
    const events: BuilderEvent[] = [];
    let cost = 0;
    const result = await runTurn({
      api,
      session,
      history,
      message: 'An elf deck, please.',
      onEvent: (e) => events.push(e),
      onUsage: (u) => {
        cost += u.input;
      },
    });
    expect(result.problem).toBeNull();
    expect(result.finished?.name).toBe('Elves');
    expect(result.finished?.text).toContain('1 Synthetic Theme Elf');
    expect(result.reply).toBe('Building an elf deck.\n\nHere is your elf deck.');
    expect(cost).toBe(300);
    expect(events.map((e) => e.kind)).toEqual(['reply', 'step', 'step', 'finished', 'reply']);
    // The second call saw the build result as the answer to its tool call.
    const second = api.calls[1]?.messages ?? [];
    const results = second[second.length - 1]?.content as {
      tool_use_id: string;
      content: string;
    }[];
    expect(results[0]?.tool_use_id).toBe('t1');
    expect(JSON.parse(results[0]?.content ?? '{}').report.ready).toBe(true);
    expect(history.map((m) => m.role)).toEqual([
      'user',
      'assistant',
      'user',
      'assistant',
      'user',
      'assistant',
    ]);
  });

  test('stops after the step limit, and a new message joins the waiting tool results', async () => {
    const { session } = fakes();
    const search = answer(
      [{ type: 'tool_use', id: 's', name: 'search_cards', input: { query: 'elf' } }],
      'tool_use',
    );
    const api = scripted([search, search, answer([{ type: 'text', text: 'Done.' }], 'end_turn')]);
    const history: HistoryMessage[] = [];
    const first = await runTurn({ api, session, history, message: 'Elves', maxSteps: 2 });
    expect(first.problem).toContain('2 steps');
    expect(history[history.length - 1]?.role).toBe('user');
    await runTurn({ api, session, history, message: 'Go on' });
    const roles = history.map((m) => m.role);
    expect(roles.every((role, i) => i === 0 || role !== roles[i - 1])).toBe(true);
  });

  test('the cache breakpoint goes on the last block of the last message only', () => {
    const messages: HistoryMessage[] = [
      { role: 'user', content: [{ type: 'text', text: 'a' }] },
      { role: 'assistant', content: [{ type: 'text', text: 'b' }] },
      { role: 'user', content: [{ type: 'text', text: 'c' }] },
    ];
    const marked = withCacheBreakpoint(messages) as { content: Record<string, unknown>[] }[];
    expect(marked[0]?.content[0]?.cache_control).toBeUndefined();
    expect(marked[2]?.content[0]?.cache_control).toEqual({ type: 'ephemeral' });
    expect(JSON.stringify(messages)).not.toContain('cache_control');
  });
});

describe('buildDeckFromSpec', () => {
  const build = answer(
    [
      {
        type: 'tool_use',
        id: 'b',
        name: 'build_deck',
        input: { commanders: ['Synthetic Elf Lord'], must_include: ['Synthetic Theme Elf'] },
      },
    ],
    'tool_use',
  );
  const finish = answer(
    [{ type: 'tool_use', id: 'f', name: 'finish', input: { deck_name: 'Elf Warband' } }],
    'tool_use',
  );
  const done = answer([{ type: 'text', text: 'Ready.' }], 'end_turn');

  test('the spec becomes one message, and a ready deck comes back', async () => {
    const { session } = fakes();
    const api = scripted([build, finish, done]);
    const spec = {
      description: 'The elf queen guarding the forest gate.',
      commander: 'Synthetic Elf Lord',
      mustInclude: ['Synthetic Theme Elf'],
    };
    const result = await buildDeckFromSpec({ api, session, spec });
    if (!result.ok) throw new Error(result.problem);
    expect(result.name).toBe('Elf Warband');
    expect(result.text).toContain('1 Synthetic Theme Elf');
    expect(result.report.ready).toBe(true);
    const first = api.calls[0]?.messages[0]?.content[0] as { text: string };
    expect(first.text).toBe(specMessage(spec));
    expect(first.text).toContain('no Game Changers and no tutors');
    expect(specMessage({ description: 'x', boss: true })).toContain(
      'at most 1 Game Changer and 1 tutor',
    );
  });

  test('a question gets one nudge; a second stop without finish is a problem', async () => {
    const question = answer([{ type: 'text', text: 'Which colors?' }], 'end_turn');
    const nudged = await buildDeckFromSpec({
      api: scripted([question, build, finish, done]),
      session: fakes().session,
      spec: { description: 'Elves.' },
    });
    expect(nudged.ok).toBe(true);
    const failed = await buildDeckFromSpec({
      api: scripted([question, question]),
      session: fakes().session,
      spec: { description: 'Elves.' },
    });
    expect(failed).toEqual({ ok: false, problem: 'Claude did not finish the deck.' });
  });

  test('an ordinary enemy gets no Game Changer or tutor even when Claude asks for no cap', async () => {
    const { session } = fakes();
    const uncapped = answer(
      [
        {
          type: 'tool_use',
          id: 'u',
          name: 'build_deck',
          input: {
            commanders: ['Synthetic Elf Lord'],
            picks: ['Synthetic Elf Tutor', 'Synthetic Elf Changer'],
            targets: { max_game_changers: null, max_tutors: null },
          },
        },
      ],
      'tool_use',
    );
    const ordinary = await buildDeckFromSpec({
      api: scripted([uncapped, finish, done]),
      session,
      spec: { description: 'Elves.' },
    });
    if (!ordinary.ok) throw new Error(ordinary.problem);
    expect(ordinary.text).not.toContain('Synthetic Elf Tutor');
    expect(ordinary.text).not.toContain('Synthetic Elf Changer');
    expect(session.current?.skipped.map((s) => s.reason)).toEqual([
      'too many tutors',
      'too many Game Changers',
    ]);
    const boss = await buildDeckFromSpec({
      api: scripted([uncapped, finish, done]),
      session: fakes().session,
      spec: { description: 'The elf queen.', boss: true },
    });
    if (!boss.ok) throw new Error(boss.problem);
    expect(boss.text).toContain('1 Synthetic Elf Tutor');
    expect(boss.text).toContain('1 Synthetic Elf Changer');
  });

  const buildWith = (input: Record<string, unknown>) =>
    answer([{ type: 'tool_use', id: 'w', name: 'build_deck', input }], 'tool_use');

  test('a legal, supported deck short of a job is played, with no extra call', async () => {
    const api = scripted([
      buildWith({ commanders: ['Synthetic Elf Lord'], targets: { wipe: 8 } }),
      finish,
      done,
    ]);
    const { session } = fakes();
    const result = await buildDeckFromSpec({ api, session, spec: { description: 'Elves.' } });
    if (!result.ok) throw new Error(result.problem);
    expect(result.report.ready).toBe(false);
    expect(result.report.short.map((s) => s.role)).toEqual(['wipe']);
    expect(api.calls).toHaveLength(3);
  });

  test('a deck that cannot be played goes back to Claude once, with what is wrong', async () => {
    const broken = buildWith({ commanders: ['Synthetic Broken Queen'] });
    const api = scripted([broken, finish, done, build, finish, done]);
    const fixed = await buildDeckFromSpec({
      api,
      session: fakes().session,
      spec: { description: 'Elves.' },
    });
    if (!fixed.ok) throw new Error(fixed.problem);
    expect(fixed.text).toContain('Commander\n1 Synthetic Elf Lord');
    expect(JSON.stringify(api.calls[3]?.messages)).toContain(
      'the game cannot play Synthetic Broken Queen',
    );
    const failed = await buildDeckFromSpec({
      api: scripted([broken, finish, done, finish, done]),
      session: fakes().session,
      spec: { description: 'Elves.' },
    });
    expect(failed).toEqual({
      ok: false,
      problem:
        'The deck Claude finished cannot be played: the game cannot play Synthetic Broken Queen.',
    });
  });

  test('a planeswalker cannot lead a deck, alone or beside a creature', async () => {
    for (const commanders of [['Synthetic Walker'], ['Synthetic Walker', 'Synthetic Elf Lord']]) {
      const { session } = fakes();
      const result = await session.buildDeck({ commanders });
      expect(result).toEqual({
        error: expect.stringContaining('Synthetic Walker cannot be a commander'),
      });
      expect(session.current).toBeNull();
    }
    expect(specMessage({ description: 'x', commander: 'Synthetic Walker' })).toContain(
      'put Synthetic Walker among the other cards',
    );
  });

  test('a refusal is reported, not retried', async () => {
    const api = scripted([answer([], 'refusal')]);
    const result = await buildDeckFromSpec({
      api,
      session: fakes().session,
      spec: { description: 'x' },
    });
    expect(result).toEqual({ ok: false, problem: 'Claude declined this request.' });
    expect(api.calls).toHaveLength(1);
  });
});

describe('BuilderConversation', () => {
  const finishAs = (id: string, name: string) =>
    answer([{ type: 'tool_use', id, name: 'finish', input: { deck_name: name } }], 'tool_use');
  const build = answer(
    [
      {
        type: 'tool_use',
        id: 'b',
        name: 'build_deck',
        input: { commanders: ['Synthetic Elf Lord'] },
      },
    ],
    'tool_use',
  );
  const swap = answer(
    [
      {
        type: 'tool_use',
        id: 's',
        name: 'swap_cards',
        input: { remove: ['Synthetic Rock 1'], add: ['Synthetic Bear 60'] },
      },
    ],
    'tool_use',
  );
  const done = answer([{ type: 'text', text: 'Done.' }], 'end_turn');

  test('a renamed deck keeps its first name, and a saved name is never taken over', async () => {
    const api = scripted([
      build,
      finishAs('f1', 'Elves'),
      done,
      swap,
      finishAs('f2', 'Elf Army'),
      done,
    ]);
    const conversation = new BuilderConversation({
      api,
      session: fakes().session,
      savedNames: async () => ['elves', 'Elves (2)'],
      price: () => 0.01,
    });
    const decks: { name: string; text: string }[] = [];
    const lines: ConversationLine[] = [];
    let cost = 0;
    const on = {
      line: (l: ConversationLine) => lines.push(l),
      deck: (name: string, text: string) => decks.push({ name, text }),
      cost: (total: number) => {
        cost = total;
      },
    };
    await conversation.send('Elves', on);
    await conversation.send('Swap a rock for a bear', on);
    expect(decks.map((d) => d.name)).toEqual(['Elves (3)', 'Elves (3)']);
    expect(decks[1]?.text).toContain('1 Synthetic Bear 60');
    expect(cost).toBeCloseTo(0.06);
    expect(lines.filter((l) => l.kind === 'you').map((l) => l.text)).toEqual([
      'Elves',
      'Swap a rock for a bear',
    ]);
  });

  test('a failed call is a line, not a throw, and saves nothing', async () => {
    const api: BuilderApi = {
      async create() {
        throw new Error('the API key was refused');
      },
    };
    const lines: ConversationLine[] = [];
    let saved = 0;
    await new BuilderConversation({
      api,
      session: fakes().session,
      savedNames: async () => [],
      price: () => 0,
    }).send('Elves', {
      line: (l) => lines.push(l),
      deck: () => {
        saved += 1;
      },
      cost: () => {},
    });
    expect(lines[lines.length - 1]).toEqual({
      kind: 'problem',
      text: 'Claude could not answer: the API key was refused',
    });
    expect(saved).toBe(0);
  });

  test('free names', () => {
    expect(freeName('Elves', [])).toBe('Elves');
    expect(freeName(' Elves ', ['ELVES'])).toBe('Elves (2)');
    expect(freeName('', [])).toBe('Claude deck');
  });
});

describe('replyBlocks', () => {
  test('paragraphs, lists and bold, from what Claude writes', () => {
    const text =
      '**Plan:** go wide.\nThen drain.\n\n**Dragons:**\n- Synthetic Dragon A\n* Synthetic Dragon B\n\n## Not as planned\nOne card was skipped.';
    expect(replyBlocks(text)).toEqual([
      {
        kind: 'paragraph',
        spans: [
          { text: 'Plan:', bold: true },
          { text: ' go wide. Then drain.', bold: false },
        ],
      },
      { kind: 'paragraph', spans: [{ text: 'Dragons:', bold: true }] },
      {
        kind: 'list',
        items: [
          [{ text: 'Synthetic Dragon A', bold: false }],
          [{ text: 'Synthetic Dragon B', bold: false }],
        ],
      },
      {
        kind: 'paragraph',
        spans: [{ text: 'Not as planned One card was skipped.', bold: false }],
      },
    ]);
  });

  test('an unpaired ** stays as text', () => {
    expect(spansOf('a ** b')).toEqual([{ text: 'a ** b', bold: false }]);
  });
});

describe('a commander whose color is chosen before the game (CR 903.4b)', () => {
  const piper = stored(
    'Synthetic Piper',
    'Legendary Creature — Bard',
    'If Synthetic Piper is your commander, choose a color before the game begins. Synthetic Piper is the chosen color.',
  );

  test('the deck takes the color of the named cards, is legal, and searches stay open to every color', async () => {
    const { session, searches } = fakes([piper]);
    const result = await session.buildDeck({
      commanders: ['Synthetic Piper'],
      picks: ['Synthetic Theme Elf', 'Synthetic Elf Tutor'],
    });
    if ('error' in result) throw new Error(result.error);
    expect(result.report.ready).toBe(true);
    expect(result.deck).toContain('1 Synthetic Theme Elf');
    expect(result.deck.some((l) => l.endsWith(' Forest'))).toBe(true);
    expect(result.deck.some((l) => l.endsWith(' Plains'))).toBe(false);
    await session.searchCards('elf');
    expect(searches[searches.length - 1]?.identity).toEqual(['W', 'U', 'B', 'R', 'G']);
  });
});
