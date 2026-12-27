/**
 * The campaign screens (issue 1175) as static markup: what is missing without an account or a key, the list, the new-campaign
 * form, the plan (never its secret notes) and the story in its states. The loop behind them is tested in `campaign-dm.test.ts`.
 * SYNTHETIC: every title, story and deck name here is made up.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import type { CampaignSummary } from '../src/campaign/api';
import { dollars, estimateScenesUsd } from '../src/campaign/estimate';
import {
  type BattleResult,
  type CampaignState,
  newCampaignState,
  type PendingBattle,
  type PlanReply,
} from '../src/campaign/schema';
import type { NumberedScene } from '../src/campaign/session';
import { acceptPlan, withProposal } from '../src/campaign/world';
import { GameHost } from '../src/game/host';
import type { ImportReport } from '../src/import/types';
import type { DeckChoice } from '../src/precons';
import { createAppStore } from '../src/store';
import { CampaignList } from '../src/ui/campaign/CampaignList';
import { CampaignScreen } from '../src/ui/campaign/CampaignScreen';
import { NewCampaign } from '../src/ui/campaign/NewCampaign';
import { PlanView } from '../src/ui/campaign/PlanView';
import { JournalView, StoryView } from '../src/ui/campaign/StoryView';
import { MissingCards } from '../src/ui/import/DeckScreen';
import { StoreProvider } from '../src/ui/store-context';

const PLAN: PlanReply = {
  message: 'A short mystery. Darker or lighter?',
  title: 'The Drowned Bell',
  pitch: 'A bell rings under the sea.\n\nThe city above goes quiet.',
  setting: 'A port city',
  tone: 'Moody',
  difficulty: 'normal',
  battles: 3,
  scenes: 30,
  secretNotes: 'The harbor master rings the bell.',
};

const summary = (id: string, extra: Partial<CampaignSummary> = {}): CampaignSummary => ({
  id,
  title: `Story ${id}`,
  status: 'active',
  version: 1,
  sceneCount: 12,
  costCents: 41,
  createdAt: 0,
  updatedAt: 0,
  ...extra,
});

const scene = (seq: number, input: string | null, extra = {}): NumberedScene => ({
  seq,
  scene: {
    input,
    narration: `Scene ${seq} text.`,
    choices: ['Ask', 'Run'],
    battle: null,
    ...extra,
  },
});

const story = (patch: Partial<CampaignState> = {}): CampaignState => ({
  ...acceptPlan(withProposal(newCampaignState('short', 'x'), PLAN), 0),
  ...patch,
});

const noop = () => {};
const battleActions = {
  canPrepare: true,
  claudeBoss: true,
  claudeGameUsd: 0.42,
  onPrepare: noop,
  onFight: noop,
  onAftermath: noop,
  blocked: null as string | null,
  progress: [] as readonly string[],
};
const PLAYER_DECK = [
  'Commander:',
  '1 Synthetic Wanderer',
  '',
  'Deck:',
  '1 Synthetic Grove Guard',
  '1 Synthetic Elf Scout',
  '97 Forest',
].join('\n');
const storyProps = {
  battle: battleActions,
  deck: {
    deck: PLAYER_DECK,
    editable: true,
    actions: { onSwap: noop, onPutBack: noop, onKeep: noop },
  },
  streaming: null,
  busy: false,
  problem: null,
  onPlay: noop,
  onRetry: noop,
  onNewChapter: noop,
  onJournal: noop,
};

describe('the campaign screen', () => {
  test('without an account or a key it says what is missing and where to fix it', () => {
    // No account provider and no stored key in the tests.
    const out = renderToStaticMarkup(
      <StoreProvider store={createAppStore({ client: new GameHost({ clock: () => 0 }) })}>
        <CampaignScreen />
      </StoreProvider>,
    );
    expect(out).toContain('Story campaigns');
    expect(out).toContain('sign-in is not available on this site');
    expect(out).toContain('Add your API key');
  });
});

describe('the list', () => {
  test('each campaign with its status, scenes and cost; a new one while there is room', () => {
    const out = renderToStaticMarkup(
      <CampaignList
        campaigns={[summary('a'), summary('b', { status: 'finished', sceneCount: 1 })]}
        onOpen={noop}
        onNew={noop}
        onDelete={noop}
      />,
    );
    expect(out).toContain('Story a');
    expect(out).toContain('In progress · 12 scenes · cost so far 41¢');
    expect(out).toContain('Finished story · 1 scene');
    expect(out).toContain('>Continue<');
    expect(out).toContain('>Read<');
    expect(out).not.toMatch(/disabled=""[^>]*>New campaign/);
  });

  test('at 3 campaigns the new one is off, and the page says why', () => {
    const out = renderToStaticMarkup(
      <CampaignList
        campaigns={[summary('a'), summary('b'), summary('c')]}
        onOpen={noop}
        onNew={noop}
        onDelete={noop}
      />,
    );
    expect(out).toMatch(/disabled=""[^>]*>New campaign/);
    expect(out).toContain('Delete one to start another');
  });

  test('with none it invites the player to start', () => {
    const out = renderToStaticMarkup(
      <CampaignList campaigns={[]} onOpen={noop} onNew={noop} onDelete={noop} />,
    );
    expect(out).toContain('No campaign yet');
  });
});

describe('a new campaign', () => {
  test('the deck, the three lengths, how often it fights and the request', () => {
    const decks = [
      { id: 'saved:1', name: 'Sea Deck', commander: 'Synthetic Wanderer' },
    ] as unknown as DeckChoice[];
    const out = renderToStaticMarkup(<NewCampaign decks={decks} onStart={noop} onCancel={noop} />);
    // No deck is chosen for the player: the start screen's deck dialog picks one.
    expect(out).toContain('>Choose your deck</button>');
    expect(out).not.toContain('Sea Deck');
    expect(out).toContain('never changes your deck');
    expect(out).toContain('<strong>Short</strong>');
    expect(out).toContain('about 100 scenes');
    expect(out).toContain('about 250 scenes');
    // The battles of the length picked, short at first.
    expect(out).toContain('every 10 scenes, about 3 in all');
    expect(out).toContain('every 5 scenes, about 6 in all');
    expect(out).toContain('every 3 scenes, about 10 in all');
    // Nothing to send before the player writes their request.
    expect(out).toMatch(/disabled=""[^>]*>Ask Claude for a plan/);
  });
});

describe('the plan', () => {
  test('the conversation, the public plan and its estimate; never the secret notes', () => {
    const state = withProposal(newCampaignState('short', 'x'), PLAN);
    const out = renderToStaticMarkup(
      <PlanView state={state} estimate={() => 0.83} onAsk={noop} onAccept={noop} />,
    );
    expect(out).toContain('A short mystery. Darker or lighter?');
    expect(out).toContain('<p>A bell rings under the sea.</p><p>The city above goes quiet.</p>');
    expect(out).toContain('3 battles in about 30 scenes');
    expect(out).toContain('about 83¢ for 30 scenes');
    expect(out).toContain('building 3 enemy decks');
    expect(out).toContain('Accept this plan and begin');
    expect(out).not.toContain('harbor master');
  });

  test('a rough estimate grows with the scenes and the model', () => {
    const short = estimateScenesUsd(30, { kind: 'tiers' });
    expect(short).toBeGreaterThan(0.5);
    expect(short).toBeLessThan(2);
    expect(estimateScenesUsd(250, { kind: 'tiers' })).toBeGreaterThan(short * 7);
    expect(estimateScenesUsd(30, { kind: 'single', model: 'claude-haiku-5-5' })).toBeLessThan(
      short,
    );
    expect(dollars(0.834)).toBe('83¢');
    expect(dollars(12.5)).toBe('$12.50');
  });
});

describe('the story', () => {
  test('the scenes, the last scene’s choices and a box for anything else', () => {
    const out = renderToStaticMarkup(
      <StoryView {...storyProps} state={story()} scenes={[scene(1, null), scene(2, 'Ask')]} />,
    );
    expect(out).toContain('Scene 1 text.');
    expect(out).toContain('You: Ask');
    expect(out).toContain('>Run</button>');
    expect(out).toContain('Or do something else');
    expect(out).toContain('Read the whole story');
  });

  test('before the first scene it offers to begin', () => {
    const out = renderToStaticMarkup(<StoryView {...storyProps} state={story()} scenes={[]} />);
    expect(out).toContain('Begin the story');
  });

  test('the scene being written streams in, and nothing can be sent meanwhile', () => {
    const out = renderToStaticMarkup(
      <StoryView
        {...storyProps}
        busy={true}
        streaming="The fog lifts"
        state={story()}
        scenes={[scene(1, null)]}
      />,
    );
    expect(out).toContain('aria-busy="true"');
    expect(out).toContain('The fog lifts');
    expect(out).not.toContain('Or do something else');
  });

  test('a failed step says nothing was saved and offers to try again', () => {
    const out = renderToStaticMarkup(
      <StoryView
        {...storyProps}
        problem="The call to Claude failed: no connection to the API."
        state={story()}
        scenes={[scene(1, null)]}
      />,
    );
    expect(out).toContain('no connection to the API');
    expect(out).toContain('Nothing was saved');
    expect(out).toContain('Try again');
  });

  const ambush = (boss: boolean, patch: Partial<PendingBattle> = {}): PendingBattle => ({
    spec: { title: 'The Ambush', boss, enemy: 'Sea raiders.', commander: null, storyCards: [] },
    scene: 1,
    deck: null,
    result: null,
    losses: 0,
    fighting: null,
    ...patch,
  });
  const DECK = { name: 'Raiders of the Deep', text: '1 Synthetic Raider' };
  const LOSS: BattleResult = {
    outcome: 'lose',
    reason: 'Your life total reached 0.',
    turn: 8,
    playerLife: 0,
    enemyLife: 12,
    claude: false,
    moments: [],
  };
  const drawBattle = (pending: PendingBattle, extra: Partial<typeof storyProps> = {}) =>
    renderToStaticMarkup(
      <StoryView
        {...storyProps}
        {...extra}
        state={story({ pending })}
        scenes={[scene(1, null, { choices: [] })]}
      />,
    );

  test('a battle waits in its own card, with no choices, while its enemy deck builds by itself', () => {
    const out = drawBattle(ambush(true));
    expect(out).toContain('Boss battle');
    expect(out).toContain('The Ambush');
    // Nothing to press: the deck starts building as soon as the card shows.
    expect(out).toContain('while you read');
    expect(out).not.toContain('Build the enemy deck again');
    expect(out).not.toContain('Or do something else');
    expect(drawBattle(ambush(true), { busy: true })).toContain('building the enemy');
  });

  test('while the deck is built it shows the builder’s last steps, then reveals the enemy commander', () => {
    const steps = [
      'Searching cards: a',
      'Searching cards: b',
      'Reading c',
      'Building the deck',
      'Swapping in d',
    ];
    const building = drawBattle(ambush(true), {
      busy: true,
      battle: { ...battleActions, progress: steps },
    });
    expect(building).not.toContain('Searching cards: a');
    expect(building).toContain('Searching cards: b');
    expect(building).toContain('Swapping in d');
    const built = drawBattle(
      ambush(true, {
        deck: {
          name: DECK.name,
          text: 'Commander:\n1 Synthetic Raider Captain\n\nDeck:\n99 Island',
        },
      }),
    );
    expect(built).toContain('<span class="cmp-card-name">Synthetic Raider Captain</span>');
  });

  test('an ordinary battle is fought once, by the built-in AI', () => {
    const out = drawBattle(ambush(false, { deck: DECK }));
    expect(out).toContain('Enemy deck: Raiders of the Deep');
    expect(out).toContain('fought once');
    expect(out).toContain('>Fight<');
    expect(out).not.toContain('Who plays the boss');
  });

  test('a boss can be played by Claude, and fought again after a defeat', () => {
    expect(drawBattle(ambush(true, { deck: DECK }))).toContain('Who plays the boss');
    expect(drawBattle(ambush(true, { deck: DECK }))).toContain('about 42¢ a game');
    const lost = drawBattle(ambush(true, { deck: DECK, result: LOSS, losses: 2 }));
    expect(lost).toContain('You lost this battle 2 times');
    expect(lost).toContain('Fight again');
    expect(lost).toContain('Continue the story');
  });

  test('a played battle whose aftermath failed offers to tell it again', () => {
    const out = drawBattle(ambush(false, { deck: DECK, result: LOSS, losses: 1 }));
    expect(out).toContain('Tell what happened');
    expect(out).not.toContain('Fight again');
  });

  test('a finished story offers a new chapter', () => {
    const out = renderToStaticMarkup(
      <StoryView {...storyProps} state={story({ phase: 'finished' })} scenes={[scene(1, null)]} />,
    );
    expect(out).toContain('The end');
    expect(out).toContain('Start a new chapter');
    expect(out).not.toContain('Or do something else');
  });

  test('the journal shows every scene', () => {
    const out = renderToStaticMarkup(
      <JournalView scenes={[scene(1, null), scene(2, 'Ask')]} loading={false} onBack={noop} />,
    );
    expect(out).toContain('The whole story');
    expect(out).toContain('Scene 2 text.');
  });
});

test('the deck screen names the cards it could not look up', () => {
  const draw = (notFound: object[]) =>
    renderToStaticMarkup(
      <MissingCards
        report={{ notFound, fuzzy: [] } as unknown as ImportReport}
        onRetry={() => {}}
      />,
    );
  expect(draw([])).toBe('');
  const out = draw([
    { name: 'Forest', count: 3 },
    { name: 'Synthetic Lantern', count: 1 },
  ]);
  expect(out).toContain('4 cards of this deck could not be looked up right now');
  expect(out).toContain('Forest, Synthetic Lantern');
  expect(out).toContain('Try again');
});

describe('the deck and inventory', () => {
  const draw = (patch: Partial<CampaignState>, extra: Partial<typeof storyProps> = {}) =>
    renderToStaticMarkup(
      <StoryView {...storyProps} {...extra} state={story(patch)} scenes={[scene(1, null)]} />,
    );

  test('stays folded behind a link until something in it waits for the player', () => {
    const out = draw({ inventory: ['Synthetic Lantern'] });
    expect(out).toContain('Your inventory (1)');
    expect(out).not.toContain('Swap into my deck');
  });

  test('a quest card to place opens it, and holds the battle back', () => {
    const quest = { card: 'Synthetic Scout', reason: 'Guide her home.', replaced: null };
    const out = draw(
      {
        quests: [quest],
        inventory: ['Synthetic Lantern'],
        pending: {
          spec: {
            title: 'The Ambush',
            enemy: 'Raiders',
            boss: false,
            commander: null,
            storyCards: [],
          },
          scene: 1,
          deck: { name: 'Raiders of the Deep', text: '1 Forest' },
          result: null,
          losses: 0,
          fighting: null,
        },
      },
      {
        battle: { ...battleActions, blocked: 'Put Synthetic Scout in your deck first.' },
      },
    );
    expect(out).toContain('Quest card: Synthetic Scout.');
    expect(out).toContain('Guide her home.');
    expect(out).toContain('Put it in my deck');
    expect(out).toContain('Swap into my deck');
    // The replaceable cards: the 99, never the commander.
    expect(out).toContain('>Synthetic Grove Guard</option>');
    expect(out).not.toContain('>Synthetic Wanderer</option>');
    expect(out).toContain('Put Synthetic Scout in your deck first.');
    expect(out).toMatch(/disabled=""[^>]*>Fight</);
  });

  test('the deck has a button of its own, where decks can be looked up', () => {
    expect(draw({})).not.toContain('View your deck');
    const out = renderToStaticMarkup(
      <StoryView {...storyProps} onViewDeck={noop} state={story()} scenes={[scene(1, null)]} />,
    );
    expect(out).toContain('View your deck');
  });

  test('a released quest card offers its replaced card back; a placed one is marked locked', () => {
    const out = draw({
      quests: [{ card: 'Synthetic Elf Scout', reason: 'Guide her.', replaced: 'Forest' }],
      offers: [{ card: 'Synthetic Grove Guard', replaced: 'Synthetic Old Map' }],
      inventory: ['Synthetic Old Map'],
    });
    expect(out).toContain('The quest of Synthetic Grove Guard is over.');
    expect(out).toContain('Put Synthetic Old Map back');
    expect(out).toContain('Keep Synthetic Grove Guard');
    expect(out).toContain('until its quest ends: Synthetic Elf Scout');
    expect(out).not.toContain('>Synthetic Elf Scout</option>');
  });

  test('a finished campaign shows the deck read-only', () => {
    const out = draw(
      { phase: 'finished', offers: [{ card: 'Synthetic Grove Guard', replaced: 'Forest' }] },
      { deck: { ...storyProps.deck, editable: false } },
    );
    expect(out).toContain('The quest of Synthetic Grove Guard is over.');
    expect(out).not.toContain('Put Forest back');
  });

  test('a scene shows the cards it gave and the ones it could not give', () => {
    const out = renderToStaticMarkup(
      <StoryView
        {...storyProps}
        state={story()}
        scenes={[
          scene(1, null, {
            cards: [
              { name: 'Synthetic Lantern', kind: 'found', refused: null },
              { name: 'Synthetic Fire Imp', kind: 'found', refused: 'it is red' },
            ],
          }),
        ]}
      />,
    );
    expect(out).toContain('You found: Synthetic Lantern (in your inventory)');
    expect(out).toContain('Synthetic Fire Imp could not be given: it is red.');
  });
});
