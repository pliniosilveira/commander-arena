// A crowded battlefield to look at: the real game screen on a store holding views built with the engine's
// scenario DSL from the real cards of four shipped precons. No game runs behind it, so nothing can be
// clicked through; hovering, the preview panel and the Settings dialog work. Two combats were played with
// the DSL and each moment kept: the keys N (next) and B (back), or the small bar at the top, walk through
// them, so the combat effects can be watched on a full board. `pnpm dev` serves it at
// `/e2e/harness/crowded.html?opponents=1|3[&combat=1][&step=<n>][&bar=0]`; it is not part of the build.
// The table moves as in the game (`src/ui/board/Universe.tsx`): drag it, the wheel zooms, keys Z and H.
import type { GameEvent, GameView, StepId } from '@commander-arena/engine';
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from '../../src/App';
import { GameHost } from '../../src/game/host';
import { loadStoredSeatNames } from '../../src/game/seat-name';
import { createImportEnvironment } from '../../src/import';
import { createPrecons, type PreconDeck, SHIPPED } from '../../src/precons';
import { type AppStore, createAppStore } from '../../src/store';
import { setGameImages } from '../../src/ui/board/deck-images';
import { setGamePrintings } from '../../src/ui/board/deck-printings';
import { applyStoredCombatAnimations } from '../../src/ui/panels/animations';
import { applyStoredTextSize } from '../../src/ui/panels/text-size';
import { StoreProvider } from '../../src/ui/store-context';
import '../../src/styles.css';

type Builder = ReturnType<typeof scenario>;

/** The decks, by seat: you play the first one. */
const DECKS = [
  'elven-empire-kaldheim-commander',
  'token-triumph-starter-commander-decks',
  'first-flight-starter-commander-decks',
  'grave-danger-starter-commander-decks',
] as const;

/** Seat 0, you: fourteen creatures and thirteen tokens, every kind of mark on at least one of them. */
function yourSide(b: Builder): void {
  b.seat(0)
    .life(31)
    .library('Forest', 'Swamp', 'Wirewood Channeler', 'Voice of Many', 'Timberwatch Elf', 'Forest')
    .hand('Elven Ambush', 'Beast Whisperer', 'Casualties of War', 'Reclamation Sage', 'Swamp')
    .battlefield('Lathril, Blade of the Elves', { commander: true, counters: { '+1/+1': 2 } })
    .battlefield('Elvish Archdruid')
    .battlefield('Imperious Perfect')
    .battlefield('Dwynen, Gilt-Leaf Daen')
    .battlefield('Crown of Skemfar', { attachedTo: 'Dwynen, Gilt-Leaf Daen' })
    .battlefield('Llanowar Tribe', { tapped: true })
    .battlefield('Elvish Mystic', { tapped: true })
    .battlefield('Wood Elves', { fresh: true })
    .battlefield('Poison-Tip Archer')
    .battlefield('Abomination of Llanowar')
    .battlefield('Twinblade Assassins', { damage: 2 })
    .battlefield('End-Raze Forerunners')
    .battlefield('Rhys the Exiled', { tapped: true })
    .battlefield('Sylvan Messenger')
    .battlefield('Harald, King of Skemfar')
    .battlefield('Sol Ring')
    .battlefield('Arcane Signet', { tapped: true })
    .battlefield('Moldervine Reclamation')
    .battlefield('Binding the Old Gods', { counters: { lore: 2 } })
    .battlefield("Serpent's Soul-Jar")
    .battlefield('Forest', { count: 5 })
    .battlefield('Swamp', { count: 3 })
    .battlefield('Swamp', { tapped: true })
    .battlefield('Command Tower')
    .battlefield('Golgari Rot Farm')
    .battlefield('Jungle Hollow', { tapped: true })
    .battlefield('Path of Ancestry')
    .battlefield('Myriad Landscape');
}

function opponentOne(b: Builder): void {
  b.seat(1)
    .life(38)
    .library('Forest', 'Plains', 'Jade Mage', 'Sporemound', 'Forest', 'Plains')
    .battlefield('Emmara, Soul of the Accord', { commander: true })
    .battlefield('Hornet Queen')
    .battlefield('Verdant Force')
    .battlefield('Trostani Discordant')
    .battlefield('Mentor of the Meek')
    .battlefield("Karametra's Favor", { attachedTo: 'Mentor of the Meek' })
    .battlefield("Avacyn's Pilgrim", { tapped: true })
    .battlefield('Champion of Lambholt', { counters: { '+1/+1': 3 } })
    .battlefield('Great Oak Guardian')
    .battlefield('Thunderfoot Baloth')
    .battlefield('Ajani, Caller of the Pride')
    .battlefield('Sol Ring')
    .battlefield('Talisman of Unity', { tapped: true })
    .battlefield('Collective Blessing')
    .battlefield('Forest', { count: 4 })
    .battlefield('Plains', { count: 2 })
    .battlefield('Plains', { count: 2, tapped: true })
    .battlefield('Command Tower')
    .battlefield('Canopy Vista')
    .battlefield('Temple of Plenty');
}

function opponentTwo(b: Builder): void {
  b.seat(2)
    .life(40)
    .library('Island', 'Plains', 'Cloudblazer', 'Tide Skimmer', 'Island', 'Plains')
    .battlefield('Isperia, Supreme Judge', { commander: true })
    .battlefield("Sephara, Sky's Blade")
    .battlefield('Emeria Angel')
    .battlefield("Kangee's Lieutenant")
    .battlefield('Windreader Sphinx', { tapped: true })
    .battlefield('Skyscanner')
    .battlefield('Thunderclap Wyvern')
    .battlefield('Gideon Jura')
    .battlefield('Azorius Signet')
    .battlefield('Thought Vessel')
    .battlefield('Bident of Thassa')
    .battlefield('Favorable Winds')
    .battlefield('Island', { count: 4 })
    .battlefield('Plains', { count: 3 })
    .battlefield('Command Tower')
    .battlefield('Port Town', { tapped: true })
    .battlefield('Prairie Stream')
    .battlefield('Moorland Haunt');
}

function opponentThree(b: Builder): void {
  b.seat(3)
    .life(27)
    .library('Island', 'Swamp', 'Spark Reaper', 'Undead Augur', 'Island', 'Swamp')
    .battlefield('Gisa and Geralf', { commander: true })
    .battlefield('Josu Vess, Lich Knight')
    .battlefield('Gray Merchant of Asphodel')
    .battlefield('Lord of the Accursed')
    .battlefield('Diregraf Captain')
    .battlefield('Scourge of Nel Toth', { tapped: true })
    .battlefield('Vela the Night-Clad')
    .battlefield('Midnight Reaper', { fresh: true })
    .battlefield('Liliana, Untouched by Death')
    .battlefield('Dimir Signet')
    .battlefield('Heraldic Banner')
    .battlefield('Grimoire of the Dead', { counters: { study: 2 } })
    .battlefield("Liliana's Mastery")
    .battlefield('Swamp', { count: 4 })
    .battlefield('Island', { count: 3 })
    .battlefield('Command Tower')
    .battlefield('Sunken Hollow')
    .battlefield('Temple of Deceit', { tapped: true });
}

const SIDES = [yourSide, opponentOne, opponentTwo, opponentThree] as const;

type Game = ReturnType<Builder['build']>;

/** One moment of the walk: what the board shows, and the events that led to it (the combat effects play them). */
interface Moment {
  readonly label: string;
  readonly view: GameView;
  readonly events: readonly GameEvent[];
}

export interface CrowdedOptions {
  /** One opponent (the 1v1 board) or three (the table board). */
  readonly opponents: 1 | 3;
  /** Start at the moment "You block": opponent 1 attacks you and your blocks are declared. */
  readonly combat?: boolean;
  /** Start at this moment (from 1), when given. */
  readonly step?: number;
  /** Draw the small bar with the Back and Next buttons (the keys work without it). */
  readonly bar?: boolean;
}

/** Walks to `step`, answering what is asked on the way (a trigger to order, damage to divide) with the first legal answer. */
function walk(g: Game, step: StepId, options: { turn?: number; block?: false } = {}): void {
  for (let guard = 0; guard < 60; guard += 1) {
    try {
      g.advanceTo(step, options);
      return;
    } catch (error) {
      const seat = g.deciding;
      const [first] = g.legalActions(seat);
      if (first === undefined) throw error;
      g.choose(seat, first);
    }
  }
  throw new Error(`The walk to ${step} did not arrive`);
}

/**
 * Two or three combats, moment by moment: you attack, an opponent attacks you and, at the table,
 * one opponent attacks another. Each `shot` is a moment the page can show.
 */
function playCombats(g: Game, seats: number, shot: (label: string, since?: number) => void): void {
  const table = seats > 2;
  shot('Your main phase');

  walk(g, 'declareAttackers');
  g.act(0).declareAttackers(
    table
      ? [
          { attacker: 'End-Raze Forerunners', target: { player: 1 } },
          { attacker: 'Twinblade Assassins', target: { player: 1 } },
          { attacker: 'Sylvan Messenger', target: { player: 2 } },
          { attacker: 'Poison-Tip Archer', target: { player: 2 } },
        ]
      : [
          { attacker: 'End-Raze Forerunners', target: { player: 1 } },
          { attacker: 'Twinblade Assassins', target: { player: 1 } },
          { attacker: 'Sylvan Messenger', target: { player: 1 } },
          { attacker: 'Poison-Tip Archer', target: { player: 1 } },
        ],
  );
  shot('You attack');
  walk(g, 'declareBlockers', { block: false });
  g.act(1).declareBlockers([
    { blocker: 'Hornet Queen', attacker: 'End-Raze Forerunners' },
    { blocker: 'Verdant Force', attacker: 'Twinblade Assassins' },
  ]);
  if (table) g.act(2).declareBlockers([{ blocker: 'Emeria Angel', attacker: 'Sylvan Messenger' }]);
  shot(table ? 'Your opponents block' : 'Your opponent blocks');
  let mark = g.mark();
  walk(g, 'combatDamage');
  shot('Combat damage', mark);
  walk(g, 'postcombatMain');
  shot('After your combat');

  walk(g, 'declareAttackers', { turn: g.state.turn.number + 1 });
  g.act(1).declareAttackers([
    { attacker: 'Verdant Force', target: { player: 0 } },
    { attacker: 'Thunderfoot Baloth', target: { player: 0 } },
    { attacker: 'Great Oak Guardian', target: { player: 0 } },
  ]);
  shot('Opponent 1 attacks you');
  walk(g, 'declareBlockers', { block: false });
  // Champion of Lambholt is on the other side: only your creatures with at least its power can block.
  g.act(0).declareBlockers([
    { blocker: 'Dwynen, Gilt-Leaf Daen', attacker: 'Verdant Force' },
    { blocker: 'Abomination of Llanowar', attacker: 'Thunderfoot Baloth' },
  ]);
  shot('You block');
  mark = g.mark();
  walk(g, 'combatDamage');
  shot('Combat damage', mark);
  walk(g, 'postcombatMain');
  shot('After their combat');
  if (!table) return;

  walk(g, 'declareAttackers', { turn: g.state.turn.number + 1 });
  g.act(2).declareAttackers([
    { attacker: "Sephara, Sky's Blade", target: { player: 3 } },
    { attacker: 'Thunderclap Wyvern', target: { player: 3 } },
  ]);
  shot('Opponent 2 attacks opponent 3');
  mark = g.mark();
  walk(g, 'combatDamage');
  shot('Combat damage', mark);
  walk(g, 'postcombatMain');
  shot('After their combat');
}

/** The Back and Next buttons, and the keys B and N. Dev only, in no build. */
function StepBar({
  moments,
  start,
  show,
  store,
}: {
  moments: readonly Moment[];
  start: number;
  show: boolean;
  store: AppStore;
}) {
  const [at, setAt] = useState(start);
  const [revision, setRevision] = useState(1);
  useEffect(() => {
    const go = (to: number) => {
      const next = Math.max(0, Math.min(moments.length - 1, to));
      const moment = moments[next];
      if (next === at || moment === undefined) return;
      setAt(next);
      setRevision(revision + 1);
      store.setState({
        snapshot: {
          revision: revision + 1,
          view: moment.view,
          // Going forward plays what happened; going back only shows the earlier board.
          steps:
            next === at + 1 && moment.events.length > 0
              ? [{ seat: 0, action: { kind: 'pass' }, events: moment.events }]
              : [],
          log: [],
          actionCount: 0,
          aiFallbacks: 0,
          error: null,
          undoDepth: 0,
          logReset: null,
        },
      });
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === 'n' || e.key === 'N') go(at + 1);
      else if (e.key === 'b' || e.key === 'B') go(at - 1);
    };
    const onClick = (e: MouseEvent) => {
      const step = e.target instanceof HTMLElement ? e.target.dataset.crowdedStep : undefined;
      if (step !== undefined) go(at + Number(step));
    };
    window.addEventListener('keydown', onKey);
    window.addEventListener('click', onClick);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('click', onClick);
    };
  }, [at, revision, moments, store]);
  if (!show) return null;
  return (
    <div
      data-crowded-bar
      style={{
        position: 'fixed',
        top: 2,
        left: '50%',
        transform: 'translateX(-50%)',
        zIndex: 300,
        display: 'flex',
        alignItems: 'center',
        gap: 8,
        padding: '2px 8px',
        font: '12px system-ui, sans-serif',
        color: 'var(--text)',
        background: 'var(--bg-raised)',
        border: '1px solid var(--accent)',
        borderRadius: 8,
      }}
    >
      <button type="button" data-crowded-step="-1" disabled={at === 0}>
        ‹ Back (B)
      </button>
      <span data-crowded-label>
        {at + 1}/{moments.length} {moments[at]?.label}
      </span>
      <button type="button" data-crowded-step="1" disabled={at === moments.length - 1}>
        Next (N) ›
      </button>
    </div>
  );
}

export async function mount(options: CrowdedOptions): Promise<void> {
  const environment = createImportEnvironment();
  const precons = createPrecons(SHIPPED.snapshots, (client) => environment.serviceFor(client));
  const seats = options.opponents + 1;
  const decks: (PreconDeck & { ok: true })[] = [];
  for (const id of DECKS.slice(0, seats)) {
    const deck = await precons.prepare(id);
    if (!deck.ok) throw new Error(deck.reason);
    decks.push(deck);
  }
  // The board draws each seat's cards from the pictures and the printings of its own deck, as a started game does.
  setGamePrintings(decks.map((deck) => deck.info.decklist));
  setGameImages(decks.map((deck) => deck.images));

  const b = scenario({ seats });
  const defined = new Set<string>();
  for (const deck of decks) {
    for (const card of deck.deck.cards) {
      if (defined.has(card.name)) continue;
      defined.add(card.name);
      b.define(card);
    }
  }
  for (let seat = 0; seat < seats; seat += 1) SIDES[seat]?.(b);
  const g = b.at('precombatMain', { active: 0, turn: 9 }).build();
  // Thirteen equal tokens: one pile with a count badge ("Create a 1/1 green Elf Warrior creature token for each Elf you control").
  g.act(0).cast('Elven Ambush', { pay: true });
  g.passAll();
  const moments: Moment[] = [];
  playCombats(g, seats, (label, since) => {
    moments.push({
      label,
      view: getView(g.state, 0),
      events: since === undefined ? [] : g.eventsSince(since),
    });
  });
  const blocked = moments.findIndex((m) => m.label === 'You block');
  const start = Math.max(
    0,
    Math.min(
      moments.length - 1,
      options.step !== undefined ? options.step - 1 : options.combat === true ? blocked : 0,
    ),
  );
  const first = moments[start];
  if (first === undefined) throw new Error('No moment to show');

  const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
  store.setState({
    screen: seats > 2 ? 'table' : 'playing',
    snapshot: {
      revision: 1,
      view: first.view,
      steps: [],
      log: [],
      actionCount: 0,
      aiFallbacks: 0,
      error: null,
      undoDepth: 0,
      logReset: null,
    },
  });
  const container =
    document.getElementById('root') ?? document.body.appendChild(document.createElement('div'));
  createRoot(container).render(
    <StoreProvider store={{ ...store, getInitialState: store.getState }}>
      <App />
      <StepBar moments={moments} start={start} show={options.bar !== false} store={store} />
    </StoreProvider>,
  );
}

// The page `crowded.html` mounts from its address; a test that bundles this file calls `mount` itself.
if (typeof document !== 'undefined' && document.documentElement.dataset.crowded !== undefined) {
  const params = new URLSearchParams(window.location.search);
  applyStoredTextSize();
  loadStoredSeatNames();
  applyStoredCombatAnimations();
  const step = Number(params.get('step'));
  void mount({
    opponents: params.get('opponents') === '3' ? 3 : 1,
    combat: params.get('combat') === '1',
    ...(Number.isInteger(step) && step > 0 ? { step } : {}),
    bar: params.get('bar') !== '0',
  }).catch((error: unknown) => {
    document.body.textContent = error instanceof Error ? error.message : String(error);
  });
}
