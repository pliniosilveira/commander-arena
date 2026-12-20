/**
 * The campaign screens (issue 1175) as static markup: what is missing without an account or a key, the list, the new-campaign
 * form, the plan (never its secret notes) and the story in its states. The loop behind them is tested in `campaign-dm.test.ts`.
 * SYNTHETIC: every title, story and deck name here is made up.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import type { CampaignSummary } from '../src/campaign/api';
import { dollars, estimateScenesUsd } from '../src/campaign/estimate';
import { type CampaignState, newCampaignState, type PlanReply } from '../src/campaign/schema';
import type { NumberedScene } from '../src/campaign/session';
import { acceptPlan, withProposal } from '../src/campaign/world';
import { GameHost } from '../src/game/host';
import type { DeckChoice } from '../src/precons';
import { createAppStore } from '../src/store';
import { CampaignList } from '../src/ui/campaign/CampaignList';
import { CampaignScreen } from '../src/ui/campaign/CampaignScreen';
import { NewCampaign } from '../src/ui/campaign/NewCampaign';
import { PlanView } from '../src/ui/campaign/PlanView';
import { JournalView, StoryView } from '../src/ui/campaign/StoryView';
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
const storyProps = {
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
  test('the deck, the three lengths and the request', () => {
    const decks = [
      { id: 'saved:1', name: 'Sea Deck', commander: 'Synthetic Wanderer' },
    ] as unknown as DeckChoice[];
    const out = renderToStaticMarkup(<NewCampaign decks={decks} onStart={noop} onCancel={noop} />);
    expect(out).toContain('Sea Deck (Synthetic Wanderer)');
    expect(out).toContain('never changes your deck');
    expect(out).toContain('<strong>Short</strong>');
    expect(out).toContain('5 to 10 battles, about 100 scenes');
    expect(out).toContain('10 to 20 battles, about 250 scenes');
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

  test('a battle waits in its own card, with no choices', () => {
    const state = story({
      pending: {
        spec: { title: 'The Ambush', boss: true, enemy: 'Sea raiders.', commander: null },
        scene: 1,
      },
    });
    const out = renderToStaticMarkup(
      <StoryView {...storyProps} state={state} scenes={[scene(1, null, { choices: [] })]} />,
    );
    expect(out).toContain('Boss battle');
    expect(out).toContain('The Ambush');
    expect(out).not.toContain('Or do something else');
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
