/**
 * The codex and the scene art (issue 1175): what the state keeps of the people, factions and cards of the story, how cards are
 * filed by their type, and what stays hidden. SYNTHETIC cards and characters.
 */
import type { ScryfallClient, StoredCard, StoredFace } from '@commander-arena/cards';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { DM_SYSTEM, sceneBlock } from '../src/campaign/prompt';
import {
  type CampaignState,
  CODEX_CAP,
  campaignStateSchema,
  newCampaignState,
  type SceneReply,
} from '../src/campaign/schema';
import { applyScene, withMentions } from '../src/campaign/world';
import { Codex } from '../src/ui/campaign/Codex';
import { codexNames, codexView, sceneArt, sceneMentions } from '../src/ui/campaign/codex-model';
import { lookUpCards } from '../src/ui/campaign/use-cards';
import { scene } from './campaign-fakes';

const face = (name: string, typeLine: string): StoredFace => ({
  name,
  typeLine,
  manaCost: '',
  oracleText: '',
  power: null,
  toughness: null,
  loyalty: null,
  defense: null,
  colors: [],
  imageUris: { normal: `full:${name}`, large: null, artCrop: `crop:${name}` },
  artist: 'Synthetic Artist',
});
const card = (...faces: StoredFace[]): StoredCard => ({
  oracleId: 'o',
  scryfallId: 's',
  name: faces.map((f) => f.name).join(' // '),
  layout: 'normal',
  faces,
  cmc: 0,
  colorIdentity: [],
  keywords: [],
  producedMana: [],
  commanderLegality: 'legal',
  edhrecRank: null,
  gameChanger: null,
  relatedParts: [],
  fetchedAt: 0,
});
const CARDS = new Map(
  [
    card(face('Synthetic Tower', 'Land')),
    card(face('Forest', 'Basic Land — Forest')),
    card(face('Synthetic Blast', 'Instant')),
    card(face('Synthetic Lantern', 'Artifact')),
    card(face('Synthetic Boar', 'Creature — Boar')),
    card(face('Mira, Synthetic Captain', 'Legendary Creature — Human Pirate')),
    card(face('Synthetic Giant', 'Creature — Giant'), face('Hurl Away', 'Sorcery — Adventure')),
  ].map((c) => [c.name, c]),
);
const names = (phrase: string, name = phrase) => ({ phrase, card: name });
const start = () => newCampaignState('short', 'x');
const after = (state: CampaignState, seq: number, reply: Partial<SceneReply>) =>
  applyScene(state, scene(reply), seq);

describe('the codex', () => {
  test('files each card the story named by its own type, once, newest first', () => {
    const all = [
      names('Synthetic Tower'),
      names('Synthetic Blast'),
      names('Synthetic Lantern'),
      names('Synthetic Boar'),
      names('Hurl Away', 'Synthetic Giant // Hurl Away'),
      names('Forest'),
      names('No Such Card'),
    ];
    let state = after(start(), 1, { narration: all.map((m) => m.phrase).join(' '), mentions: all });
    state = after(state, 2, { narration: 'Synthetic Tower', mentions: [names('Synthetic Tower')] });
    const { sections, count } = codexView(state, CARDS, 2);
    const shown = Object.fromEntries(
      Object.entries(sections).map(([id, items]) => [id, items.map((i) => i.name)]),
    );
    expect(shown).toEqual({
      people: ['Synthetic Boar'],
      places: ['Synthetic Tower'],
      spells: ['Hurl Away', 'Synthetic Blast'],
      items: ['Synthetic Lantern'],
      other: [],
    });
    expect(count).toBe(5);
    expect(sections.places[0]?.fresh).toBe(false);
  });

  test('a person shows an attitude, and what it was when the latest scene changed it', () => {
    const mira = {
      name: 'Mira',
      card: 'Mira, Synthetic Captain',
      attitude: 'wary' as const,
      note: 'SECRET NOTE',
    };
    const mentions = [names('Mira', 'Mira, Synthetic Captain'), names('Synthetic Boar')];
    let state = after(start(), 1, {
      narration: 'Mira waits by a Synthetic Boar.',
      characters: [mira],
      mentions,
    });
    expect(codexView(state, CARDS, 1).sections.people).toMatchObject([
      { name: 'Mira', attitude: 'wary', was: null, fresh: true },
      { name: 'Synthetic Boar', attitude: null },
    ]);
    state = after(state, 2, { characters: [{ ...mira, attitude: 'ally' }] });
    const view = codexView(state, CARDS, 2);
    expect(view.sections.people).toMatchObject([
      { attitude: 'ally', was: 'wary', fresh: false },
      { name: 'Synthetic Boar' },
    ]);
    const out = renderToStaticMarkup(<Codex view={view} open onClose={() => {}} />);
    expect(out).toContain('(was wary)');
    expect(out).toContain('crop:Mira, Synthetic Captain');
    expect(out).not.toContain('SECRET NOTE');
    expect(codexView(state, CARDS, 3).sections.people[0]).toMatchObject({ was: null });
  });

  test('people saved before the codex stay hidden until a scene names them again', () => {
    const traitor = {
      name: 'Mira',
      card: 'Mira, Synthetic Captain',
      attitude: 'hostile',
      note: '',
    };
    const { codex: _, ...old } = start();
    const state = campaignStateSchema.parse({ ...old, characters: [traitor], factions: [] });
    expect(state.codex).toBeNull();
    expect(codexNames(state)).toEqual([]);
    expect(codexView(state, CARDS, 4).count).toBe(0);
    expect(sceneBlock({ state, recent: [], scenesLeft: 9, seq: 5, input: null })).toContain(
      'not in the codex yet',
    );
    const again = after(state, 5, {
      characters: [{ name: 'Mira', card: null, attitude: 'friendly', note: '' }],
    });
    // Its hidden attitude is not told as the one before.
    expect(codexView(again, CARDS, 5).sections.people).toMatchObject([
      { attitude: 'friendly', was: null },
    ]);
  });

  test('words that do not name their card are not kept, and the oldest go past the cap', () => {
    expect(withMentions([], [names('Eldraine', 'Synthetic Giant')], 1)).toEqual([]);
    const full = Array.from({ length: CODEX_CAP }, (_, i) => ({
      ...names(`Card ${i}`),
      scene: 1,
    }));
    const next = withMentions(full, [names('Synthetic Boar')], 2);
    expect(next).toHaveLength(CODEX_CAP);
    expect(next.at(-1)?.card).toBe('Synthetic Boar');
    expect(next[0]?.card).toBe('Card 1');
  });
});

describe('the scene art', () => {
  const art = (narration: string, ...mentions: ReturnType<typeof names>[]) =>
    sceneArt(sceneMentions(narration, mentions), CARDS)?.card ?? null;

  test('the first place named, else the first card in the narration, else none', () => {
    const text = 'A Synthetic Boar runs from Synthetic Blast to Synthetic Tower.';
    const [boar, blast, tower] = ['Boar', 'Blast', 'Tower'].map((n) => names(`Synthetic ${n}`));
    if (boar === undefined || blast === undefined || tower === undefined) throw new Error('names');
    expect(art(text, blast, boar, tower)).toBe('Synthetic Tower');
    expect(art(text, blast, boar)).toBe('Synthetic Boar');
    expect(art('In the Forest.', names('Forest'))).toBeNull();
    expect(art('Nothing.')).toBeNull();
  });
});

test('parts of the page that need the same cards share one lookup, and a missing card is asked again', async () => {
  const asked: string[][] = [];
  const client = {
    resolveNames: async (wanted: readonly string[]) => {
      asked.push([...wanted]);
      const found = new Map(wanted.flatMap((n) => (CARDS.has(n) ? [[n, CARDS.get(n)]] : [])));
      return { found, failures: [] };
    },
  } as unknown as ScryfallClient;
  const [art, codex] = await Promise.all([
    lookUpCards(client, ['Synthetic Tower', 'No Such Card']),
    lookUpCards(client, ['Synthetic Blast', 'Synthetic Tower']),
  ]);
  expect([...art.keys()]).toEqual(['Synthetic Tower']);
  expect([...codex.keys()]).toEqual(['Synthetic Blast', 'Synthetic Tower']);
  await lookUpCards(client, ['No Such Card', 'Synthetic Tower']);
  expect(asked).toEqual([
    ['Synthetic Tower', 'No Such Card'],
    ['Synthetic Blast'],
    ['No Such Card'],
  ]);
});

test('the DM is told to draw on lands and spells, and that attitudes are seen', () => {
  expect(DM_SYSTEM).toContain('nonbasic land cards');
  expect(DM_SYSTEM).toContain('real instant or sorcery');
  expect(DM_SYSTEM).toContain('the attitude they show the player');
});
