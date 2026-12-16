/**
 * Declare attackers when another player chooses the attackers (CR 508.1, Master Warcraft: "You choose which creatures attack this turn"),
 * on the two questions the engine asks (`attackingPlayer`, then `chosenBy` and `chosenAttacks`): the bar text, what the board offers,
 * the drag zones, the dock panel, the answer sent, and that "Pass turn" and "Skip combat" never answer for another player.
 * The decisions are SYNTHETIC shapes of the engine's decision over a small view, not taken from a real game.
 */
import type {
  Action,
  AttackTarget,
  DeclareAttackersDecision,
  GameView,
  ObjectId,
  ObjectView,
  PendingDecision,
} from '@commander-arena/engine';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { DEFAULT_STOPS, passTurnVerdict } from '../src/policy/should-stop';
import { objectIndex } from '../src/ui/decisions/lookup';
import { buildModel, type Controller } from '../src/ui/decisions/model';
import { DockPanel } from '../src/ui/decisions/Overlays';
import { initialUi, type UiState, uiFor } from '../src/ui/decisions/ui-state';
import { dragSpec, labelFor, resolveDrop, zoneKey } from '../src/ui/dnd/model';

const o = (n: number): ObjectId => `o${n}`;

const card = (n: number, name: string, patch: Partial<ObjectView> = {}): ObjectView =>
  ({
    id: o(n),
    name,
    controller: 0,
    owner: 0,
    types: ['creature'],
    subtypes: [],
    tapped: false,
    keywords: [],
    summoningSick: false,
    ...patch,
  }) as ObjectView;

// The viewer (seat 0) cast the card; the opponent (seat 1) is the active player and owns the creatures.
const board = [
  card(1, 'Grizzly Bears'),
  card(2, 'Jace', { types: ['planeswalker'] }),
  card(10, 'Goblin Guide', { controller: 1, owner: 1 }),
  card(11, 'Serra Angel', { controller: 1, owner: 1 }),
];

const viewOf = (
  pending: PendingDecision | null,
  patch: Partial<GameView> = {},
  seatCount = 2,
): GameView =>
  ({
    viewer: 0,
    turn: 3,
    activeSeat: 1,
    step: 'declareAttackers',
    battlefield: board,
    stack: [],
    exile: [],
    combat: null,
    result: null,
    seats: Array.from({ length: seatCount }, (_, id) => ({
      id,
      hand: id === 0 ? [] : null,
      graveyard: [],
      command: [],
      mulligans: 0,
    })),
    pending,
    ...patch,
  }) as unknown as GameView;

function harness(pending: PendingDecision, patch: Partial<GameView> = {}, seatCount = 2) {
  const view = viewOf(pending, patch, seatCount);
  const acts: Action[] = [];
  const said: string[] = [];
  let ui: UiState = uiFor(initialUi(null), pending);
  const ctl: Controller = {
    act: (a) => acts.push(a),
    update: (change) => {
      ui = change(ui);
    },
    openChooser: () => {},
    explain: (text) => said.push(text),
  };
  const model = () => buildModel(view, pending, ui, ctl);
  return { view, model, acts, said, ui: () => ui };
}

const me: AttackTarget = { kind: 'player', seat: 0 };
const walker: AttackTarget = { kind: 'permanent', object: o(2) };

/** The first question: the viewer chooses which of seat 1's creatures attack. Each could attack the viewer or the planeswalker. */
const first: DeclareAttackersDecision & PendingDecision = {
  id: 'd1',
  seat: 0,
  kind: 'declareAttackers',
  attackingPlayer: 1,
  mustAttack: [],
  candidates: [
    { attacker: o(10), targets: [me, walker] },
    { attacker: o(11), targets: [me, walker] },
  ],
};

/** The same question when every creature has a single target: nothing is asked again. */
const firstOneTarget: DeclareAttackersDecision & PendingDecision = {
  ...first,
  candidates: [
    { attacker: o(10), targets: [me] },
    { attacker: o(11), targets: [me] },
  ],
};

/** The second question: the viewer is the active player; the opponent chose the Goblin Guide and the Serra Angel. */
const second: DeclareAttackersDecision & PendingDecision = {
  id: 'd2',
  seat: 0,
  kind: 'declareAttackers',
  chosenBy: 1,
  chosenAttacks: [
    { attacker: o(1), target: { kind: 'player', seat: 1 } },
    { attacker: o(3), target: { kind: 'player', seat: 2 } },
  ],
  mustAttack: [o(1), o(3)],
  candidates: [
    {
      attacker: o(1),
      targets: [
        { kind: 'player', seat: 1 },
        { kind: 'player', seat: 2 },
      ],
    },
    {
      attacker: o(3),
      targets: [
        { kind: 'player', seat: 1 },
        { kind: 'player', seat: 2 },
      ],
    },
  ],
};

const tableBoard = [card(1, 'Grizzly Bears'), card(3, 'Serra Angel'), card(4, 'Llanowar Elves')];

describe('first question: choose which creatures of another player attack', () => {
  test('the bar says whose creatures are chosen, and that the active player chooses what each attacks', () => {
    const m = harness(first).model();
    expect(m.bar.prompt).toBe("Choose which of the opponent's creatures attack.");
    expect(m.bar.detail).toBe(
      'Click the creatures that attack. The opponent chooses what each attacks.',
    );
    const h = harness(first);
    h.model().interaction.onObject(o(10));
    expect(h.model().bar.detail).toBe(
      '1 creature attacking. The opponent chooses what each attacks.',
    );
  });

  test('at a table the opponent is named by number', () => {
    const view = { ...first, attackingPlayer: 2 };
    expect(harness(view, {}, 3).model().bar.prompt).toBe(
      "Choose which of Opponent 2's creatures attack.",
    );
  });

  test('the creatures are clickable, the players and planeswalkers are not, and nothing names a target', () => {
    const h = harness(first);
    let m = h.model();
    expect(m.interaction.clickable).toEqual(new Set([o(10), o(11)]));
    expect(m.interaction.clickableSeats).toEqual(new Set());
    m.interaction.onObject(o(10));
    m.interaction.onSeat(0);
    m.interaction.onObject(o(2));
    m = h.model();
    expect(m.interaction.badge(o(10))).toBe('Attacking');
    expect(m.interaction.aiming).toBeUndefined();
    expect(m.interaction.selectedSeats).toEqual(new Set());
    // The placeholder target is not drawn as an arrow.
    expect(m.interaction.pendingAttacks).toEqual([]);
    // A click on a planeswalker or a player aimed nothing and added nothing.
    expect(h.ui().attacks).toEqual([{ attacker: o(10), target: me }]);
  });

  test('the answer carries the first target as a placeholder, or the preferred one', () => {
    const h = harness(first);
    h.model().interaction.onObject(o(11));
    h.model().interaction.onObject(o(10));
    h.model()
      .bar.buttons.find((b) => b.key === 'attack')
      ?.run();
    expect(h.acts).toEqual([
      {
        kind: 'declareAttackers',
        attacks: [
          { attacker: o(11), target: me },
          { attacker: o(10), target: me },
        ],
      },
    ]);
    // No player first in the list: the first target is sent.
    const onlyWalker = harness({
      ...first,
      candidates: [{ attacker: o(10), targets: [walker, me] }],
    });
    onlyWalker.model().interaction.onObject(o(10));
    expect(onlyWalker.ui().attacks).toEqual([{ attacker: o(10), target: me }]);
  });

  test('Attack with all stays; with every creature picked it clears them', () => {
    const h = harness(first);
    const all = () => h.model().bar.buttons.find((b) => b.key === 'all-out');
    expect(all()?.label).toBe('Attack with all');
    all()?.run();
    expect(h.ui().attacks.map((p) => p.attacker)).toEqual([o(10), o(11)]);
    expect(all()?.label).toBe('Clear attackers');
  });

  test('with a single target each, the usual target hints stay (nothing is asked again)', () => {
    const m = harness(firstOneTarget).model();
    expect(m.interaction.clickableSeats).toEqual(new Set([0]));
    expect(m.bar.detail).toBe('Click the creatures that attack.');
    const h = harness(firstOneTarget);
    h.model().interaction.onObject(o(10));
    expect(h.model().interaction.pendingAttacks).toEqual([{ attacker: o(10), target: me }]);
  });

  test('a required creature stays in the attack and says why', () => {
    const h = harness({ ...first, mustAttack: [o(10)] });
    expect(h.ui().attacks.map((p) => p.attacker)).toEqual([o(10)]);
    h.model().interaction.onObject(o(10));
    expect(h.said).toEqual(['Goblin Guide must attack each combat if able.']);
    expect(h.ui().attacks.map((p) => p.attacker)).toEqual([o(10)]);
    expect(h.model().bar.detail).toContain('1 creature attacking. Goblin Guide must attack');
  });

  test('"at least one" is asked in words and keeps the declaration from being empty', () => {
    const h = harness({ ...first, mustAttackWithOne: true });
    expect(h.model().bar.detail).toContain('At least one creature must attack if able.');
    expect(h.model().bar.buttons.find((b) => b.key === 'attack')?.disabled).toBe(true);
    h.model().interaction.onObject(o(10));
    expect(h.model().bar.buttons.find((b) => b.key === 'attack')?.disabled).toBe(false);
  });

  test('the dock has no "Who is attacked" panel and no cost of attacking', () => {
    const h = harness(first);
    h.model().interaction.onObject(o(10));
    h.model().interaction.onObject(o(11));
    const dock = renderToStaticMarkup(
      <Dock
        view={h.view}
        pending={first}
        ui={h.ui()}
        model={h.model()}
        update={() => {}}
        act={() => {}}
        error={null}
      />,
    );
    expect(dock).toBe('');
  });
});

describe('second question: the active player chooses what each chosen creature attacks', () => {
  const tableView = { battlefield: tableBoard, activeSeat: 0 };

  test('the bar names who chose the attackers and what is left to choose', () => {
    const m = harness(second, tableView, 3).model();
    expect(m.bar.prompt).toBe('Opponent 1 chose your attackers: choose what each attacks.');
    expect(harness(second, tableView).model().bar.prompt).toBe(
      'The opponent chose your attackers: choose what each attacks.',
    );
    expect(m.bar.detail).toBe(
      'Click a creature, then a player or planeswalker, to change what it attacks.',
    );
  });

  test('the selection starts from what the chooser declared, whatever the engine would default to', () => {
    const h = harness(second, tableView, 3);
    expect(h.ui().attacks).toEqual([
      { attacker: o(1), target: { kind: 'player', seat: 1 } },
      { attacker: o(3), target: { kind: 'player', seat: 2 } },
    ]);
    const m = h.model();
    expect(m.interaction.selected).toEqual(new Set([o(1), o(3)]));
    expect(m.interaction.badge(o(1))).toBe('Chosen, attacks Opponent 1');
    expect(m.interaction.badge(o(3))).toBe('Chosen, attacks Opponent 2');
  });

  test('there is no Attack with all and no Clear attackers; the declaration is the only button', () => {
    const buttons = harness(second, tableView, 3).model().bar.buttons;
    expect(buttons.map((b) => b.key)).toEqual(['attack']);
    expect(buttons[0]?.label).toBe('Declare attackers (2)');
    expect(buttons[0]?.disabled).toBe(false);
  });

  test('a creature is aimed by a click and a player is its new target; it cannot leave the attack', () => {
    const h = harness(second, tableView, 3);
    h.model().interaction.onObject(o(1));
    expect(h.said).toEqual(['Grizzly Bears was chosen to attack.']);
    expect(h.model().interaction.aiming).toBe(o(1));
    h.model().interaction.onSeat(2);
    expect(h.ui().attacks).toEqual([
      { attacker: o(1), target: { kind: 'player', seat: 2 } },
      { attacker: o(3), target: { kind: 'player', seat: 2 } },
    ]);
    // A second click on the aimed creature does not take it out of the attack.
    h.model().interaction.onObject(o(1));
    expect(h.ui().attacks.map((p) => p.attacker)).toEqual([o(1), o(3)]);
  });

  test('the answer names exactly the chosen creatures', () => {
    const h = harness(second, tableView, 3);
    h.model().interaction.onObject(o(3));
    h.model().interaction.onSeat(1);
    h.model().bar.buttons[0]?.run();
    expect(h.acts).toEqual([
      {
        kind: 'declareAttackers',
        attacks: [
          { attacker: o(1), target: { kind: 'player', seat: 1 } },
          { attacker: o(3), target: { kind: 'player', seat: 1 } },
        ],
      },
    ]);
    // Llanowar Elves was not chosen: it cannot be clicked in.
    expect(h.model().interaction.clickable.has(o(4))).toBe(false);
  });

  test('the dock still asks who each attacks', () => {
    const h = harness(second, tableView, 3);
    const dock = renderToStaticMarkup(
      <Dock
        view={h.view}
        pending={second}
        ui={h.ui()}
        model={h.model()}
        update={() => {}}
        act={() => {}}
        error={null}
      />,
    );
    expect(dock).toContain('Who is attacked');
  });
});

describe('drag and drop', () => {
  const index = objectIndex(viewOf(first));

  test('first question: one zone, the placeholder, worded as choosing the creature', () => {
    const ui = initialUi(first);
    const spec = dragSpec(first, ui, index, 0, o(10), 'permanent', 2);
    expect(spec?.zones.map((z) => zoneKey(z.target))).toEqual(['seat:0']);
    expect(labelFor(spec, { kind: 'seat', seat: 0 })).toBe('Make Goblin Guide attack');
    const drop = resolveDrop(first, ui, index, 0, o(10), 'permanent', { kind: 'seat', seat: 0 }, 2);
    if (drop.kind !== 'ui') throw new Error('a drop changes the selection');
    expect(drop.change(ui).attacks).toEqual([{ attacker: o(10), target: me }]);
    // The planeswalker is not a zone.
    expect(
      resolveDrop(first, ui, index, 0, o(10), 'permanent', { kind: 'object', id: o(2) }, 2),
    ).toEqual({ kind: 'none' });
  });

  test('first question with a single target each: the usual "Attack ..." zone', () => {
    const spec = dragSpec(firstOneTarget, initialUi(firstOneTarget), index, 0, o(10), 'permanent');
    expect(labelFor(spec, { kind: 'seat', seat: 0 })).toBe('Attack You');
  });

  test('second question: a zone for each player the creature may attack, none to leave the attack', () => {
    const ui = initialUi(second);
    const tableIndex = objectIndex(viewOf(second, { battlefield: tableBoard }, 3));
    const spec = dragSpec(second, ui, tableIndex, 0, o(1), 'permanent', 3);
    expect(spec?.zones.map((z) => zoneKey(z.target))).toEqual(['seat:1', 'seat:2']);
    expect(labelFor(spec, { kind: 'seat', seat: 2 })).toBe('Attack Opponent 2');
  });
});

describe('"Pass turn" and "Skip combat" never answer for another player', () => {
  const sim = (pending: PendingDecision, patch: Partial<GameView> = {}): GameView =>
    viewOf(pending, { turn: 4, ...patch });
  const verdict = (view: GameView) => passTurnVerdict(view, DEFAULT_STOPS, 4);
  const plain: DeclareAttackersDecision & PendingDecision = {
    id: 'd0',
    seat: 0,
    kind: 'declareAttackers',
    mustAttack: [],
    candidates: [{ attacker: o(1), targets: [{ kind: 'player', seat: 1 }] }],
  };

  test('the ordinary declaration of the viewer is still skipped', () => {
    expect(verdict(sim(plain, { activeSeat: 0 }))).toBe('declareNoAttack');
  });

  test('the first question (the viewer is not the active player) ends the yield', () => {
    expect(verdict(sim(first))).toBe('end');
  });

  test('even where the viewer is the active player and nothing is required', () => {
    expect(
      verdict(sim({ ...first, attackingPlayer: 0 } as PendingDecision, { activeSeat: 0 })),
    ).toBe('end');
    expect(verdict(sim({ ...second, mustAttack: [] }, { activeSeat: 0 }))).toBe('end');
    expect(verdict(sim(second, { activeSeat: 0 }))).toBe('end');
  });
});

/** The dock panel as markup ('' when the decision draws none). */
function Dock(props: Parameters<typeof DockPanel>[0]) {
  return DockPanel(props);
}
