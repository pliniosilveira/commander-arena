// Mounts the board for three or more players on a store holding a view built with the engine's
// scenario DSL (real fixture cards; no game is played), so the layout can be drawn and photographed
// before the app starts such a game. `mount(opponents)` draws one human and that many opponents.
import { getView } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { createRoot } from 'react-dom/client';
import { GameHost } from '../../src/game/host';
import { createAppStore } from '../../src/store';
import { TableGame } from '../../src/ui/board/TableGame';
import { StoreProvider } from '../../src/ui/store-context';
import '../../src/styles.css';

const FILLER = Array.from({ length: 12 }, () => 'Island');
/** Each seat's commander, in its command zone; seat 0's has been cast twice (tax +4). */
const COMMANDERS = ['Isamaru, Hound of Konda', 'Serra Angel', 'Giant Spider', 'Grizzly Bears'];
const FIELDS: readonly (readonly string[])[] = [
  ['Island', 'Island', 'Island', 'Grizzly Bears', 'Serra Angel', 'Sol Ring'],
  ['Forest', 'Forest', 'Giant Spider', 'Grizzly Bears'],
  ['Swamp', 'Swamp', 'Swamp', 'Serra Angel', 'Grizzly Bears'],
  ['Island', 'Forest', 'Giant Spider'],
];

const COMBAT_FIELDS: readonly (readonly string[])[] = [
  ['Giant Spider'],
  ['Grizzly Bears', 'Serra Angel'],
  ['Forest'],
  ['Island'],
];

/** The questions of the declare attackers and declare blockers steps, still unanswered. */
const ATTACK_FIELDS: readonly (readonly string[])[] = [
  ['Grizzly Bears', 'Serra Angel', 'Giant Spider'],
  ['SYNTHETIC Vanilla Planeswalker', 'Grizzly Bears'],
  ['Forest'],
  ['Island'],
];

/** Big boards: lands of every name (each name is a tile of its own), many creatures, full piles. */
const BIG_LANDS = ['Plains', 'Island', 'Swamp', 'Mountain', 'Forest', 'Command Tower'];
const BIG_CREATURES = [
  'Grizzly Bears',
  'Llanowar Elves',
  'Serra Angel',
  'Typhoid Rats',
  'Giant Spider',
  'Youthful Knight',
  'Fencing Ace',
  'Wall of Stone',
  'Raging Goblin',
];

/**
 * `combat`: seat 1 attacks with Grizzly Bears (at you) and Serra Angel (at seat 2), and you block the
 * Bears with Giant Spider, so the view is of a declared four-player combat. `'stack'`: you have
 * cast Lightning Bolt at seat 2 and it waits on the stack. `'big'`: every seat has a big board (`BIG_LANDS`,
 * tapped and untapped, `BIG_CREATURES`, Sol Ring) and a graveyard and an exile. `'attack'`: it is your turn and the declare
 * attackers question waits, seat 1 has a planeswalker. `'block'`: seat 1 has attacked you with two creatures and the declare
 * blockers question waits for you.
 */
export function mount(
  opponents: number,
  lost: readonly number[] = [],
  mode: boolean | 'stack' | 'big' | 'attack' | 'block' = false,
): void {
  const combat = mode === true || mode === 'block';
  const attacking = mode === 'attack';
  const b = scenario({ seats: opponents + 1 });
  for (let seat = 0; seat <= opponents; seat++) {
    b.seat(seat)
      .life(lost.includes(seat) ? 0 : 40)
      .library(...FILLER)
      .commander(COMMANDERS[seat] ?? 'Grizzly Bears', seat === 0 ? { casts: 2 } : {})
      .battlefield(
        ...((attacking ? ATTACK_FIELDS[seat] : combat ? COMBAT_FIELDS[seat] : FIELDS[seat]) ?? []),
      );
    if (seat === 0 && mode === 'stack') b.battlefield('Mountain');
    if (mode === 'big') {
      for (const land of BIG_LANDS) b.battlefield(land).battlefield(land, { tapped: true });
      b.battlefield(...BIG_CREATURES, 'Sol Ring')
        .graveyard('Lightning Bolt', 'Grizzly Bears')
        .exile('Serra Angel');
    }
    if (seat === 0) b.hand('Lightning Bolt', 'Grizzly Bears', 'Island', 'Sol Ring');
  }
  const g = b.at('precombatMain', { active: combat ? 1 : 0 }).build();
  if (attacking) g.advanceTo('declareAttackers');
  if (combat) {
    g.advanceTo('declareAttackers');
    g.act(1).declareAttackers([
      { attacker: 'Grizzly Bears', target: { player: 0 } },
      { attacker: 'Serra Angel', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers', { block: false });
    if (mode === true) {
      g.act(0).declareBlockers([{ blocker: 'Giant Spider', attacker: 'Grizzly Bears' }]);
    }
  }
  if (mode === 'stack') g.act(0).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true });
  if (lost.length > 0) {
    // A seat at 0 life loses the game at the next check of state-based actions (CR 704.5a): pass once.
    g.act(0).pass();
  }
  const view = getView(g.state, 0);
  const store = createAppStore({ client: new GameHost({ clock: () => 0 }) });
  store.setState({
    screen: 'table',
    snapshot: {
      revision: 1,
      view,
      steps: [],
      log: [],
      actionCount: 0,
      aiFallbacks: 0,
      error: null,
      undoDepth: 0,
      logReset: null,
    },
  });
  const container = document.createElement('div');
  container.className = 'app';
  document.body.replaceChildren(container);
  createRoot(container).render(
    <StoreProvider store={{ ...store, getInitialState: store.getState }}>
      <TableGame />
    </StoreProvider>,
  );
}
