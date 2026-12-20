/**
 * The story campaigns (issue 1175): the list, a new campaign, the plan, the story and its journal. Campaigns are saved on the
 * player's account, so the screen needs a signed-in player (on the site where accounts work) and the player's Anthropic key
 * (the Claude opponent's settings); without either it says what is missing and where to fix it.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { type CampaignApi, type CampaignSummary, createCampaignApi } from '../../campaign/api';
import { createDmApi } from '../../campaign/claude';
import type { DmApi } from '../../campaign/dm';
import { dollars, estimateScenesUsd } from '../../campaign/estimate';
import {
  CampaignSession,
  type NumberedScene,
  readScenes,
  type StepResult,
} from '../../campaign/session';
import { readKey, readMode } from '../../game/claude/settings';
import { useAccount } from '../account-context';
import { usePrecons } from '../precons-context';
import { useActions } from '../store-context';
import { useDeckChoices } from '../use-deck-choices';
import { CampaignList } from './CampaignList';
import { NewCampaign, type NewCampaignInput } from './NewCampaign';
import { PlanView } from './PlanView';
import { JournalView, StoryView } from './StoryView';
import '../screens/screens.css';
import './campaign.css';

const NO_SUBSCRIBE = () => () => undefined;

export interface CampaignDeps {
  readonly dm: DmApi;
  readonly campaigns: CampaignApi;
}

/** Signed in, and a key saved: the campaigns themselves. Otherwise what is missing. */
export function CampaignScreen({ deps }: { deps?: CampaignDeps }) {
  const actions = useActions();
  const account = useAccount();
  const status = useSyncExternalStore(
    account?.subscribe ?? NO_SUBSCRIBE,
    () => account?.view().status ?? null,
    () => account?.view().status ?? null,
  );
  const [key] = useState(() => readKey());
  const ready = deps !== undefined || (status?.user != null && key !== null);
  const live = useMemo<CampaignDeps>(
    () =>
      deps ?? {
        dm: createDmApi({ apiKey: key ?? '', mode: readMode() }),
        campaigns: createCampaignApi((url, init) => fetch(url, init)),
      },
    [deps, key],
  );
  return (
    <main className="cmp-screen">
      <header className="cmp-head">
        <button type="button" className="scr-link" onClick={() => actions.backToMenu()}>
          ← Menu
        </button>
        <h1>Story campaigns</h1>
      </header>
      {ready ? (
        <Campaigns deps={live} />
      ) : (
        <div className="cmp-needs">
          <p>
            Claude tells the story as your Dungeon Master, and the battles are real games. Your
            campaigns are saved on your account.
          </p>
          {status?.user == null && (
            <p role="note">
              {status?.available ? (
                <>
                  Sign in to play a campaign.{' '}
                  <button type="button" className="scr-link" onClick={() => actions.openSettings()}>
                    Open Settings
                  </button>
                </>
              ) : (
                'Campaigns need an account, and sign-in is not available on this site.'
              )}
            </p>
          )}
          {key === null && (
            <p role="note">
              Campaigns use your own Anthropic API key, and you see what they cost as you play.{' '}
              <button type="button" className="scr-link" onClick={() => actions.openClaude()}>
                Add your API key
              </button>
            </p>
          )}
        </div>
      )}
    </main>
  );
}

type View = 'list' | 'new' | 'story' | 'journal';

function Campaigns({ deps }: { deps: CampaignDeps }) {
  const precons = usePrecons();
  const { choices } = useDeckChoices();
  const mode = useMemo(() => readMode(), []);
  const [view, setView] = useState<View>('list');
  const [list, setList] = useState<readonly CampaignSummary[] | null>(null);
  const [session, setSession] = useState<CampaignSession | null>(null);
  const [, setTick] = useState(0);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);
  const [reload, setReload] = useState(false);
  const [retry, setRetry] = useState<(() => Promise<StepResult>) | null>(null);
  const [streaming, setStreaming] = useState<string | null>(null);
  const [journal, setJournal] = useState<readonly NumberedScene[] | null>(null);

  useEffect(() => {
    if (view !== 'list' || list !== null) return;
    let current = true;
    void deps.campaigns.list().then(
      (campaigns) => {
        if (current) setList(campaigns);
      },
      (error: unknown) => {
        if (current) setProblem(`Your campaigns could not be loaded: ${messageOf(error)}`);
      },
    );
    return () => {
      current = false;
    };
  }, [deps, view, list]);

  /** Runs one step; a failed step keeps its problem and can be tried again. */
  const run = async (step: () => Promise<StepResult>): Promise<boolean> => {
    setBusy(true);
    setProblem(null);
    setReload(false);
    try {
      const result = await step();
      if (!result.ok) {
        setProblem(result.problem);
        setReload(result.reload === true);
        setRetry(() => step);
      } else {
        setRetry(null);
      }
      return result.ok;
    } catch (error) {
      setProblem(messageOf(error));
      setRetry(() => step);
      return false;
    } finally {
      setBusy(false);
      setStreaming(null);
      setTick((n) => n + 1);
    }
  };

  const play = (s: CampaignSession, input: string | null) =>
    run(() => {
      setStreaming('');
      return s.play(input, (text) => setStreaming(text));
    });

  const open = async (id: string) => {
    setBusy(true);
    setProblem(null);
    try {
      setSession(await CampaignSession.open(deps, id));
      setView('story');
    } catch (error) {
      setProblem(`This campaign could not be opened: ${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const start = async (input: NewCampaignInput) => {
    setBusy(true);
    setProblem(null);
    try {
      // Only a valid deck of supported cards can play the battles.
      const prepared = await precons.prepare(input.deckId);
      if (!prepared.ok) {
        setProblem(`This deck cannot be used: ${prepared.reason}`);
        return;
      }
      const deck = prepared.replay.decklist;
      if (deck === undefined) {
        setProblem('This deck has no decklist to copy into the campaign.');
        return;
      }
      const created = await CampaignSession.create(deps, {
        deck,
        length: input.length,
        request: input.request,
      });
      if (created === null) {
        setProblem('You already have 3 campaigns. Delete one to start another.');
        return;
      }
      setSession(created);
      setList(null);
      setView('story');
      setBusy(false);
      await run(() => created.proposePlan(null));
    } catch (error) {
      setProblem(messageOf(error));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    try {
      await deps.campaigns.remove(id);
      setList((current) => current?.filter((c) => c.id !== id) ?? null);
    } catch (error) {
      setProblem(`The campaign could not be deleted: ${messageOf(error)}`);
    } finally {
      setBusy(false);
    }
  };

  const readJournal = async (s: CampaignSession) => {
    setView('journal');
    setJournal(null);
    const all: NumberedScene[] = [];
    let before = s.sceneCount + 1;
    try {
      while (before > 1) {
        const page = await readScenes(await deps.campaigns.scenes(s.id, before));
        if (page.length === 0) break;
        all.unshift(...page);
        before = page[0]?.seq ?? 1;
      }
      setJournal(all);
    } catch (error) {
      setProblem(`The journal could not be loaded: ${messageOf(error)}`);
      setJournal(all);
    }
  };

  const backToList = () => {
    setSession(null);
    setProblem(null);
    setRetry(null);
    setList(null);
    setView('list');
  };

  if (view === 'new') {
    return (
      <NewCampaign
        decks={choices}
        busy={busy}
        problem={problem}
        onStart={(input) => void start(input)}
        onCancel={() => setView('list')}
      />
    );
  }

  if ((view === 'story' || view === 'journal') && session !== null) {
    const state = session.state;
    return (
      <div className="cmp-open">
        <div className="cmp-open-head">
          <button type="button" className="scr-link" disabled={busy} onClick={backToList}>
            ← Your campaigns
          </button>
          <h2>{session.title}</h2>
          <span className="cmp-help">
            {state.chapter > 1 ? `Chapter ${state.chapter} · ` : ''}cost so far{' '}
            {dollars(session.costCents / 100)}
          </span>
        </div>
        {reload && (
          <div className="cmp-problem" role="alert">
            <p>{problem}</p>
            <button type="button" className="scr-btn" onClick={() => void open(session.id)}>
              Reload the campaign
            </button>
          </div>
        )}
        {view === 'journal' ? (
          <JournalView
            scenes={journal ?? []}
            loading={journal === null}
            onBack={() => setView('story')}
          />
        ) : state.phase === 'planning' ? (
          <>
            <PlanView
              state={state}
              estimate={(scenes) => estimateScenesUsd(scenes, mode)}
              busy={busy}
              onAsk={(message) => void run(() => session.proposePlan(message))}
              onAccept={() =>
                void run(() => session.acceptPlan()).then((ok) => {
                  if (ok) void play(session, null);
                })
              }
            />
            {problem !== null && !reload && (
              <div className="cmp-problem" role="alert">
                <p>{problem}</p>
                {retry !== null && (
                  <button type="button" className="scr-btn" onClick={() => void run(retry)}>
                    Try again
                  </button>
                )}
              </div>
            )}
          </>
        ) : (
          <StoryView
            state={state}
            scenes={session.recentScenes}
            streaming={streaming}
            busy={busy}
            problem={reload ? null : problem}
            onPlay={(input) => void play(session, input)}
            onRetry={() => {
              if (retry !== null) void run(retry);
            }}
            onNewChapter={(request) =>
              void run(() => session.startChapter(request)).then((ok) => {
                if (ok) void run(() => session.proposePlan(null));
              })
            }
            onJournal={() => void readJournal(session)}
          />
        )}
      </div>
    );
  }

  return (
    <>
      {problem !== null && (
        <p className="scr-error" role="alert">
          {problem}
        </p>
      )}
      {list === null && problem === null ? (
        <p className="cmp-help">Loading your campaigns…</p>
      ) : (
        <CampaignList
          campaigns={list ?? []}
          busy={busy}
          onOpen={(id) => void open(id)}
          onNew={() => {
            setProblem(null);
            setView('new');
          }}
          onDelete={(id) => void remove(id)}
        />
      )}
    </>
  );
}

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
