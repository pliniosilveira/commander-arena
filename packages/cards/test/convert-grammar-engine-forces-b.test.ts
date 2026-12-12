// Forces of the Imperium, group B: the REAL Oracle text of the acceptance cards (fixtures/corpus/golden.jsonl) goes through the grammar as a card with no override, is
// defined in an engine scenario and played through applyAction, so the nodes the parser writes for the real text are what the engine runs.
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const BOLT = 'Lightning Bolt'; // {R}, mana value 1
const BEARS = 'Grizzly Bears'; // {1}{G}, mana value 2
const SPIDER = 'Giant Spider'; // {3}{G}, mana value 4

describe('Epistolary Librarian (CR 608.2g, 118.9, 202.3, 107.3c)', () => {
  const CARD = real('Epistolary Librarian');
  const NAME = CARD.name;
  const game = (attackers: number) =>
    scenario()
      .define(CARD)
      .seat(0)
      .life(20)
      .battlefield(NAME, ...Array.from({ length: attackers - 1 }, () => 'Serra Angel'))
      .hand(BOLT, BEARS, SPIDER)
      .seat(1)
      .life(20)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it is valid', () => {
    expect(validateCard(CARD)).toEqual([]);
  });

  test('two attackers: a spell of mana value 2 or less is offered, the Spider is not, and the cast is free', () => {
    const g = game(2);
    g.advanceTo('declareAttackers');
    g.act(0).attack([NAME, 'Serra Angel']);
    g.passAll();
    const decision = g.state.pending;
    expect(decision?.kind).toBe('chooseCards');
    if (decision?.kind !== 'chooseCards') return;
    expect([...decision.legal].sort()).toEqual([g.id(BOLT), g.id(BEARS)].sort());
    g.act(0).chooseCards(BOLT);
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.life(1, 17);
  });

  test('alone, only the spell of mana value 1 is offered', () => {
    const g = game(1);
    g.advanceTo('declareAttackers');
    g.act(0).attack(NAME);
    g.passAll();
    const decision = g.state.pending;
    expect(decision?.kind).toBe('chooseCards');
    if (decision?.kind !== 'chooseCards') return;
    expect([...decision.legal]).toEqual([g.id(BOLT)]);
  });
});

describe('Belisarius Cawl (CR 107.3a, 118.3, 602.2b)', () => {
  const CARD = real('Belisarius Cawl');
  const NAME = CARD.name;
  const SOL = 'Sol Ring';
  // The second ability: "{T}, Tap X untapped creatures you control: Look at the top X cards of your library. You may reveal an artifact card from among them and put it into your hand."
  const game = () =>
    scenario()
      .define(CARD)
      .seat(0)
      .battlefield(NAME, 'Grizzly Bears', 'Serra Angel', 'Llanowar Elves')
      .library('Island', SOL, 'Forest', 'Mountain')
      .seat(1)
      .library('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it is valid', () => {
    expect(validateCard(CARD)).toEqual([]);
  });

  test('X = 2 taps two other creatures and looks at the top two: the artifact goes to the hand, the rest to the bottom', () => {
    const g = game();
    g.act(0).activate(NAME, { ability: 1, x: 2 });
    // Three untapped creatures besides Cawl: the player names two of them.
    const tapped = g.state.pending;
    expect(tapped?.kind).toBe('choosePermanent');
    if (tapped?.kind !== 'choosePermanent') return;
    expect(tapped.purpose).toBe('tap');
    expect([tapped.min, tapped.max]).toEqual([2, 2]);
    expect(tapped.legal).not.toContain(g.id(NAME));
    g.act(0).choosePermanents('Grizzly Bears', 'Serra Angel');
    g.passAll();
    g.expect.tapped(NAME);
    g.expect.tapped('Grizzly Bears');
    g.expect.tapped('Serra Angel');
    g.expect.tapped('Llanowar Elves', false);
    const look = g.state.pending;
    expect(look?.kind).toBe('chooseCards');
    if (look?.kind !== 'chooseCards') return;
    // Only the top two cards (Island, Sol Ring) are looked at; the artifact is the one that may be taken.
    expect(look.legal).toEqual([g.id(SOL)]);
    g.act(0).chooseCards(SOL);
    g.expect.zone(SOL, 'hand', { seat: 0 });
  });

  test('X = 0 taps nothing, looks at no card and the game goes on', () => {
    const g = game();
    g.act(0).activate(NAME, { ability: 1, x: 0 });
    g.passAll();
    g.expect.tapped(NAME);
    g.expect.tapped('Grizzly Bears', false);
    g.expect.zone(SOL, 'library', { seat: 0 });
    g.expect.pending('priority', 0);
  });

  test('the largest X offered is the number of untapped creatures that can be tapped, Cawl itself being tapped for {T}', () => {
    const g = game();
    g.act(0).activate(NAME, { ability: 1 });
    const x = g.state.pending;
    expect(x?.kind).toBe('chooseX');
    if (x?.kind !== 'chooseX') return;
    expect(x.max).toBe(3);
  });
});

describe('Inquisitorial Rosette (CR 508.4, 603.2, 611.2c)', () => {
  const CARD = real('Inquisitorial Rosette');
  const NAME = CARD.name;
  const FILLER = Array.from({ length: 5 }, () => 'Island');
  const game = (seats: 2 | 3) => {
    let b = scenario({ seats })
      .define(CARD)
      .seat(0)
      .battlefield('Grizzly Bears', { label: 'bears' })
      .battlefield('Serra Angel', { label: 'angel' })
      .battlefield(NAME, { label: 'rosette', attachedTo: 'bears' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves', { label: 'elves' })
      .library(...FILLER);
    if (seats === 3)
      b = b
        .seat(2)
        .battlefield('Giant Spider', { label: 'spider' })
        .library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };

  test('it is valid', () => {
    expect(validateCard(CARD)).toEqual([]);
  });

  test('the equipped creature attacks: a 2/2 vigilance Warrior joins the attack and every attacker has menace', () => {
    const g = game(2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['bears', 'angel']);
    g.passAll();
    const token = g.object('Astartes Warrior');
    expect(g.state.combat?.attackers.map((a) => a.object)).toContain(token.id);
    // The token was never declared as an attacker, so it is untapped (vigilance is not what keeps it untapped: it was never tapped to attack).
    expect(token.tapped).toBe(false);
    g.expect.invariants();
    // Every attacking creature has menace until end of turn: a lone blocker cannot block any of them, the token included.
    g.advanceTo('declareBlockers', { block: false });
    for (const attacker of ['bears', 'angel', token.id]) {
      const lone = g.act(1).try.declareBlockers([{ blocker: 'elves', attacker }]);
      expect(lone.ok, String(attacker)).toBe(false);
    }
  });

  test('an unequipped creature attacking does not trigger it', () => {
    const g = game(2);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(['angel']);
    g.passAll();
    expect(() => g.object('Astartes Warrior')).toThrow();
  });

  test('with three seats the controller chooses which opponent the token attacks', () => {
    const g = game(3);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('bears', { player: 1 });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    expect(d).toMatchObject({ seat: 0, purpose: 'attackTarget' });
    g.act(0).chooseOption('player:2');
    const token = g.object('Astartes Warrior');
    const entry = g.state.combat?.attackers.find((a) => a.object === token.id);
    expect(entry?.target).toEqual({ kind: 'player', seat: 2 });
  });
});

describe('Redemptor Dreadnought (CR 118.8, 601.2b, 607.2a, 608.2h)', () => {
  const CARD = real('Redemptor Dreadnought');
  const NAME = CARD.name;
  const ANGEL = 'Serra Angel'; // 4/4, a creature card in the graveyard
  const game = (graveyard: readonly string[]) =>
    scenario()
      .define(CARD)
      .seat(0)
      .hand(NAME)
      .graveyard(...graveyard)
      .battlefield('Sol Ring', 'Sol Ring', 'Sol Ring')
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .seat(1)
      .life(20)
      .library(...Array.from({ length: 6 }, () => 'Island'))
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  const exiledWith = (g: ReturnType<typeof game>) => g.object(NAME).linkedExile ?? [];

  test('it is valid', () => {
    expect(validateCard(CARD)).toEqual([]);
  });

  test('exiling a creature card as the cost links it: the attack gives +X/+X, X the power of the exiled card', () => {
    const g = game([ANGEL]);
    g.act(0).cast(NAME, { pay: true });
    const asked = g.state.pending;
    expect(asked?.kind).toBe('chooseCards');
    if (asked?.kind !== 'chooseCards') return;
    expect(asked).toMatchObject({ purpose: 'exile', min: 0, max: 1, forCost: true });
    g.act(0).chooseCards(ANGEL);
    g.passAll();
    g.expect.zone(ANGEL, 'exile', { seat: 0 });
    expect(exiledWith(g)).toHaveLength(1);
    // The Dreadnought has no haste: it attacks the next turn it can, a 4/4 that gets +4/+4 (the power of the Angel).
    g.advanceTo('declareAttackers', { turn: 5, attack: false });
    g.act(0).attack(NAME);
    g.passAll();
    g.expect.pt(NAME, 8, 8);
    g.expect.invariants();
  });

  test('attacking without a linked card gives nothing', () => {
    const g = game([ANGEL]);
    g.act(0).cast(NAME, { pay: true });
    g.act(0).chooseCards();
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 5, attack: false });
    g.act(0).attack(NAME);
    g.passAll();
    g.expect.pt(NAME, 4, 4);
  });

  test('declining the exile casts the spell with nothing linked', () => {
    const g = game([ANGEL]);
    g.act(0).cast(NAME, { pay: true });
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(ANGEL, 'graveyard', { seat: 0 });
    expect(exiledWith(g)).toHaveLength(0);
  });

  test('with no creature card in the graveyard nothing is asked', () => {
    const g = game(['Lightning Bolt']);
    g.act(0).cast(NAME, { pay: true });
    g.passAll();
    g.expect.zone(NAME, 'battlefield', { seat: 0 });
    expect(exiledWith(g)).toHaveLength(0);
  });
});
