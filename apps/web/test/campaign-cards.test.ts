/**
 * The cards of a campaign (issue 1175): the check of every card the DM gives, the swaps between the deck and the inventory, quest
 * cards (placed, locked, released, the replaced card offered back) and the session saving all of it with the story.
 * SYNTHETIC: every card here is made up; none is a real card.
 */
import {
  type ColorLetter,
  normalizeNameKey,
  type ScryfallClient,
  type StoredCard,
  type SupportReport,
} from '@commander-arena/cards';
import { describe, expect, test } from 'vitest';
import { type CardVerdict, createCardCheck } from '../src/campaign/cards';
import { commanderNamesOf, deckHas, mainCardsOf, swapCard } from '../src/campaign/deck';
import { campaignBlock, sceneBlock } from '../src/campaign/prompt';
import { type CampaignState, newCampaignState } from '../src/campaign/schema';
import { CampaignSession } from '../src/campaign/session';
import {
  applyCards,
  isLocked,
  keepQuestCard,
  putBack,
  questsToPlace,
  swapIn,
} from '../src/campaign/world';
import { PLAN, playing, RecordedDm, scene } from './campaign-fakes';

const DECK = [
  'Commander:',
  '1 Synthetic Wanderer (SYN) 1',
  '',
  'Deck:',
  '1 Synthetic Grove Guard (SYN) 7',
  '1 Synthetic Old Map',
  '97 Forest',
].join('\n');

let serial = 0;
function card(
  name: string,
  identity: readonly ColorLetter[] = ['G'],
  extra: Partial<StoredCard> = {},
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
        manaCost: '{2}',
        typeLine: name === 'Forest' ? 'Basic Land — Forest' : 'Artifact',
        oracleText: '',
        power: null,
        toughness: null,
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
    edhrecRank: null,
    gameChanger: null,
    relatedParts: [],
    fetchedAt: 0,
    ...extra,
  } as StoredCard;
}

const CARDS = [
  card('Synthetic Wanderer'),
  card('Synthetic Grove Guard'),
  card('Synthetic Old Map', []),
  card('Synthetic Lantern', []),
  card('Synthetic Elf Scout'),
  card('Synthetic Fire Imp', ['R']),
  card('Synthetic Banned Relic', [], { commanderLegality: 'banned' }),
  card('Synthetic Broken Idol', []),
  card('Forest', []),
];

function fakeClient(cards = CARDS, failing: readonly string[] = []): ScryfallClient {
  return {
    async resolveNames(names) {
      const found = new Map<string, StoredCard>();
      const notFound: string[] = [];
      const failures: { requested: string; reason: string }[] = [];
      for (const name of names) {
        if (failing.includes(name)) {
          failures.push({ requested: name, reason: 'network' });
          continue;
        }
        const hit = cards.find((c) => normalizeNameKey(c.name) === normalizeNameKey(name));
        if (hit) found.set(normalizeNameKey(name), hit);
        else notFound.push(name);
      }
      return { found, notFound, fuzzy: [], failures } as unknown as Awaited<
        ReturnType<ScryfallClient['resolveNames']>
      >;
    },
  };
}

const support = async (c: StoredCard): Promise<SupportReport> => ({
  status: c.name.includes('Broken') ? 'unsupported' : 'supported',
  parserVersion: 1,
  source: 'parser',
  unparsed: [],
  reasons: [],
});

const check = createCardCheck({ client: fakeClient(), support });
const held = (extra: Partial<{ inventory: string[]; quests: string[] }> = {}) => ({
  deck: DECK,
  inventory: [],
  quests: [],
  ...extra,
});

function playingState(extra: Partial<CampaignState> = {}): CampaignState {
  return { ...newCampaignState('short', 'A forest tale'), phase: 'playing', ...extra };
}

describe('the deck as a list', () => {
  test('reads the commanders and the 99 with the import parser', () => {
    expect(commanderNamesOf(DECK)).toEqual(['Synthetic Wanderer']);
    expect(mainCardsOf(DECK)).toEqual([
      { name: 'Synthetic Grove Guard', count: 1 },
      { name: 'Synthetic Old Map', count: 1 },
      { name: 'Forest', count: 97 },
    ]);
    expect(deckHas(DECK, 'synthetic wanderer')).toBe(true);
    expect(deckHas(DECK, 'Synthetic Lantern')).toBe(false);
  });

  test('a swap keeps every other line as written and the deck at 100', () => {
    const swapped = swapCard(DECK, 'Synthetic Grove Guard', 'Synthetic Lantern');
    expect(swapped).toBe(
      [
        'Commander:',
        '1 Synthetic Wanderer (SYN) 1',
        '',
        'Deck:',
        '1 Synthetic Old Map',
        '97 Forest',
        '1 Synthetic Lantern',
      ].join('\n'),
    );
    const fewerForests = swapCard(DECK, 'Forest', 'Synthetic Lantern') ?? '';
    expect(mainCardsOf(fewerForests)).toContainEqual({ name: 'Forest', count: 96 });
    expect(mainCardsOf(fewerForests).reduce((n, e) => n + e.count, 0)).toBe(99);
  });

  test('a commander and a card not in the deck cannot be cut', () => {
    expect(swapCard(DECK, 'Synthetic Wanderer', 'Synthetic Lantern')).toBeNull();
    expect(swapCard(DECK, 'Synthetic Lantern', 'Synthetic Elf Scout')).toBeNull();
  });
});

describe('the card check', () => {
  test('passes a supported, legal card in the colors that the player does not hold', async () => {
    expect(await check(['synthetic lantern', 'Synthetic Elf Scout'], held())).toEqual([
      { ok: true, name: 'Synthetic Lantern' },
      { ok: true, name: 'Synthetic Elf Scout' },
    ]);
  });

  test('refuses each kind of card that cannot be given, with why', async () => {
    const verdicts = await check(
      [
        'Synthetic Nothing',
        'Synthetic Fire Imp',
        'Synthetic Banned Relic',
        'Synthetic Broken Idol',
        'Forest',
        'Synthetic Old Map',
        'Synthetic Lantern',
        'Synthetic Elf Scout',
        'Synthetic Elf Scout',
      ],
      held({ inventory: ['Synthetic Lantern'] }),
    );
    const reasons = verdicts.map((v) => (v.ok ? 'ok' : v.reason));
    expect(reasons).toEqual([
      'no Magic card has exactly that name',
      "Synthetic Fire Imp is red, outside the commander's colors",
      'Synthetic Banned Relic is not legal in Commander',
      'the game does not support Synthetic Broken Idol yet',
      'a basic land is not a card to find',
      'the player already has Synthetic Old Map, and a Commander deck holds one copy',
      'the player already has Synthetic Lantern, and a Commander deck holds one copy',
      'ok',
      'the player already has Synthetic Elf Scout, and a Commander deck holds one copy',
    ]);
  });

  test('a card that could not be looked up is refused, not guessed', async () => {
    const flaky = createCardCheck({
      client: fakeClient(CARDS, ['Synthetic Lantern']),
      support,
    });
    expect(await flaky(['Synthetic Lantern'], held())).toEqual([
      { ok: false, name: 'Synthetic Lantern', reason: 'it could not be looked up right now' },
    ]);
  });
});

describe('the card check with a commander whose color is chosen before the game (CR 903.4b)', () => {
  const base = card('Synthetic Piper', []);
  const piper: StoredCard = {
    ...base,
    faces: base.faces.map((f) => ({
      ...f,
      typeLine: 'Legendary Creature — Synthetic',
      oracleText:
        'If Synthetic Piper is your commander, choose a color before the game begins. Synthetic Piper is the chosen color.',
    })),
  };
  const colorCheck = createCardCheck({ client: fakeClient([...CARDS, piper]), support });
  const deckWith = (line: string) =>
    ['Commander:', '1 Synthetic Piper', '', 'Deck:', line, '1 Synthetic Old Map'].join('\n');
  const ok = async (line: string, names: string[]) =>
    (await colorCheck(names, { ...held(), deck: deckWith(line) })).map((v) => v.ok);

  test('the color the deck has is the only one', async () => {
    expect(await ok('97 Forest', ['Synthetic Elf Scout'])).toEqual([true]);
    const green = await ok('1 Synthetic Grove Guard', [
      'Synthetic Elf Scout',
      'Synthetic Fire Imp',
    ]);
    expect(green).toEqual([true, false]);
  });

  test('a colorless deck takes a card of any one color, and the next one of that color only', async () => {
    expect(await ok('1 Synthetic Lantern', ['Synthetic Fire Imp', 'Synthetic Elf Scout'])).toEqual([
      true,
      false,
    ]);
  });
});

describe('the world’s cards', () => {
  const ok = (name: string): CardVerdict => ({ ok: true, name });

  test('a found card goes to the inventory, a quest card to the quests, a refused one to the notes', () => {
    const { state, record } = applyCards(
      playingState(),
      {
        cards: [
          { name: 'synthetic lantern', kind: 'found', reason: 'In a hollow tree.' },
          { name: 'Synthetic Elf Scout', kind: 'quest', reason: 'Guide her home.' },
          { name: 'Synthetic Fire Imp', kind: 'found', reason: 'A gift.' },
        ],
        questsReleased: [],
      },
      [
        ok('Synthetic Lantern'),
        ok('Synthetic Elf Scout'),
        { ok: false, name: 'Synthetic Fire Imp', reason: 'it is red' },
      ],
    );
    expect(state.inventory).toEqual(['Synthetic Lantern']);
    expect(state.quests).toEqual([
      { card: 'Synthetic Elf Scout', reason: 'Guide her home.', replaced: null },
    ]);
    expect(state.cardNotes).toEqual(['Synthetic Fire Imp (found): it is red.']);
    expect(record.map((r) => r.refused)).toEqual([null, null, 'it is red']);
    expect(questsToPlace(state)).toHaveLength(1);
  });

  test('one quest at a time: a second quest card is refused', () => {
    const state = playingState({
      quests: [{ card: 'Synthetic Elf Scout', reason: 'Guide her.', replaced: null }],
    });
    const { state: next } = applyCards(
      state,
      {
        cards: [{ name: 'Synthetic Lantern', kind: 'quest', reason: 'Carry it.' }],
        questsReleased: [],
      },
      [ok('Synthetic Lantern')],
    );
    expect(next.quests).toHaveLength(1);
    expect(next.cardNotes[0]).toContain('one quest at a time');
  });

  test('a placed quest card is locked until its release, then its replaced card is offered back', () => {
    const start = playingState({
      quests: [{ card: 'Synthetic Elf Scout', reason: 'Guide her.', replaced: null }],
    });
    const placed = swapIn(start, DECK, 'Synthetic Elf Scout', 'Synthetic Grove Guard');
    if (!placed.ok) throw new Error(placed.problem);
    expect(placed.state.inventory).toEqual(['Synthetic Grove Guard']);
    expect(deckHas(placed.deck, 'Synthetic Elf Scout')).toBe(true);
    expect(isLocked(placed.state, 'Synthetic Elf Scout')).toBe(true);
    expect(questsToPlace(placed.state)).toEqual([]);
    // Locked: it cannot be swapped out while its quest lasts.
    const out = swapIn(
      { ...placed.state, inventory: [...placed.state.inventory, 'Synthetic Lantern'] },
      placed.deck,
      'Synthetic Lantern',
      'Synthetic Elf Scout',
    );
    expect(out).toEqual({
      ok: false,
      problem: 'Synthetic Elf Scout is on a quest and stays in your deck until it ends.',
    });

    const released = applyCards(
      placed.state,
      { cards: [], questsReleased: ['Synthetic Elf Scout'] },
      [],
    ).state;
    expect(released.quests).toEqual([]);
    expect(released.offers).toEqual([
      { card: 'Synthetic Elf Scout', replaced: 'Synthetic Grove Guard' },
    ]);

    const back = putBack(released, placed.deck, 0);
    if (!back.ok) throw new Error(back.problem);
    expect(back.deck).toContain('Synthetic Grove Guard');
    expect(deckHas(back.deck, 'Synthetic Elf Scout')).toBe(false);
    expect(back.state.inventory).toEqual(['Synthetic Elf Scout']);
    expect(back.state.offers).toEqual([]);
    expect(keepQuestCard(released, 0).offers).toEqual([]);
  });

  test('a swap needs a card that is in the inventory and one of the 99 to replace', () => {
    const state = playingState({ inventory: ['Synthetic Lantern'] });
    expect(swapIn(state, DECK, 'Synthetic Elf Scout', 'Forest')).toMatchObject({ ok: false });
    expect(swapIn(state, DECK, 'Synthetic Lantern', 'Synthetic Wanderer')).toMatchObject({
      ok: false,
    });
    const swapped = swapIn(state, DECK, 'Synthetic Lantern', 'Synthetic Old Map');
    if (!swapped.ok) throw new Error(swapped.problem);
    expect(swapped.state.inventory).toEqual(['Synthetic Old Map']);
  });

  test('the DM is told the inventory, the quests and the refused cards', () => {
    const state = playingState({
      plan: { ...PLAN, secretNotes: 'x' } as unknown as CampaignState['plan'],
      inventory: ['Synthetic Lantern'],
      quests: [{ card: 'Synthetic Elf Scout', reason: 'Guide her.', replaced: null }],
      cardNotes: ['Synthetic Fire Imp (found): it is red.'],
    });
    const text = [
      campaignBlock(state, 'Synthetic Wanderer'),
      sceneBlock({ state, recent: [], scenesLeft: 5, seq: 1, input: 'Look around' }),
    ].join('\n');
    expect(text).toContain("- The player's inventory: Synthetic Lantern");
    expect(text).toContain('- Quest card Synthetic Elf Scout: Guide her. (not in the deck yet)');
    expect(text).toContain('Cards you gave that could not be given:');
    expect(text).toContain('Synthetic Fire Imp (found): it is red.');
  });
});

describe('the session', () => {
  test('checks the cards of a scene, saves them with it and tells the DM what was refused', async () => {
    const dm = new RecordedDm();
    const cardCheck = createCardCheck({ client: fakeClient(), support });
    const { session, campaigns } = await playing(dm, { cardCheck }, DECK);
    dm.queue(
      scene({
        cards: [
          { name: 'Synthetic Lantern', kind: 'found', reason: 'In a hollow tree.' },
          { name: 'Synthetic Fire Imp', kind: 'found', reason: 'A gift.' },
        ],
      }),
    );
    expect(await session.play(null)).toEqual({ ok: true });
    expect(session.state.inventory).toEqual(['Synthetic Lantern']);
    expect(session.recentScenes.at(-1)?.scene.cards).toEqual([
      { name: 'Synthetic Lantern', kind: 'found', refused: null },
      {
        name: 'Synthetic Fire Imp',
        kind: 'found',
        refused: "Synthetic Fire Imp is red, outside the commander's colors",
      },
    ]);

    dm.queue(scene());
    expect(await session.play('Look around')).toEqual({ ok: true });
    expect(JSON.stringify(dm.calls.at(-1))).toContain('Synthetic Fire Imp (found)');
    // Told once: the notes go with the next scene only.
    expect(session.state.cardNotes).toEqual([]);

    expect(await session.swapIn('Synthetic Lantern', 'Synthetic Old Map')).toEqual({ ok: true });
    const reopened = await CampaignSession.open({ dm, campaigns }, session.id);
    expect(deckHas(reopened.deck, 'Synthetic Lantern')).toBe(true);
    expect(reopened.state.inventory).toEqual(['Synthetic Old Map']);
  });

  test('without a card check every card is refused, and the story still goes on', async () => {
    const dm = new RecordedDm();
    const { session } = await playing(dm, {}, DECK);
    dm.queue(scene({ cards: [{ name: 'Synthetic Lantern', kind: 'found', reason: 'Found.' }] }));
    expect(await session.play(null)).toEqual({ ok: true });
    expect(session.state.inventory).toEqual([]);
    expect(session.state.cardNotes).toEqual([
      'Synthetic Lantern (found): cards cannot be checked on this page.',
    ]);
  });

  test('a swap the rules refuse saves nothing', async () => {
    const dm = new RecordedDm();
    const { session } = await playing(dm, {}, DECK);
    const before = session.deck;
    expect(await session.swapIn('Synthetic Lantern', 'Forest')).toEqual({
      ok: false,
      problem: 'Synthetic Lantern is not in your inventory.',
    });
    expect(session.deck).toBe(before);
  });
});
