// Cabaretti Cacophony deck (issue 172), group G1: Bess, Soul Nourisher, Gahiji, Honored One and Zurzoth, Chaos Rider read from their real Oracle text and run by the engine.
// Pins: CR 603.2c (one or more), CR 603.6a (enters), CR 208.4b (base power and toughness), CR 508.1b and 508.6 (attacking a player or a planeswalker), CR 603.4 (intervening if),
// CR 121.1 (drawing), CR 101.4 (APNAP order), CR 701.9b (random discard).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { real } from './agatha-helpers';
import { NO_OVERRIDES, spellCard } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const ELVES = 'Llanowar Elves'; // 1/1
const FILLER = Array.from({ length: 14 }, () => 'Island');

const synthetic = (card: ReturnType<typeof syntheticCard>) => {
  const imported = importCard(card, undefined, NO_OVERRIDES);
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  return imported.definition;
};

describe('Bess, Soul Nourisher', () => {
  const bess = real('Bess, Soul Nourisher');
  const twoTokens = synthetic(
    spellCard('SYNTHETIC Two Soldiers', 'Create two 1/1 white Soldier creature tokens.', {
      type: 'Sorcery',
      manaCost: '{W}',
    }),
  );
  const twoBears = synthetic(
    spellCard('SYNTHETIC Two Bears', 'Create two 2/2 green Bear creature tokens.', {
      type: 'Sorcery',
      manaCost: '{G}',
    }),
  );

  const board = (hand: readonly string[], mine: readonly string[] = []) =>
    scenario({ seats: 3 })
      .define(bess)
      .define(twoTokens)
      .define(twoBears)
      .seat(0)
      .library(...FILLER)
      .hand(...hand)
      .battlefield('Bess, Soul Nourisher', ...mine)
      .pool('GGWW')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the lowering is a batch trigger on other creatures you control with base power and toughness 1/1', () => {
    expect(bess.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'entersBatch',
        what: {
          types: ['creature'],
          other: true,
          controller: 'you',
          basePowerIs: 1,
          baseToughnessIs: 1,
        },
      },
      effect: { kind: 'addCounters', objects: { kind: 'this' }, counter: '+1/+1', count: 1 },
    });
  });

  test('a 1/1 creature that enters puts a +1/+1 counter on Bess (CR 603.6a)', () => {
    const g = board([ELVES]);
    g.act(0).cast(ELVES, { pay: true });
    g.passAll();
    g.expect.counters('Bess, Soul Nourisher', { '+1/+1': 1 });
    g.expect.invariants();
  });

  test('a creature with other base power and toughness does not (CR 208.4b)', () => {
    const g = board([BEARS]);
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.counters('Bess, Soul Nourisher', {});
  });

  test('two 1/1 tokens that enter together are one event: one counter (CR 603.2c)', () => {
    const g = board([twoTokens.name]);
    g.act(0).cast(twoTokens.name, { pay: true });
    g.passAll();
    g.expect.counters('Bess, Soul Nourisher', { '+1/+1': 1 });
  });

  test('two 2/2 tokens give none', () => {
    const g = board([twoBears.name]);
    g.act(0).cast(twoBears.name, { pay: true });
    g.passAll();
    g.expect.counters('Bess, Soul Nourisher', {});
  });

  test('a 1/1 that an opponent controls gives none', () => {
    const g = scenario({ seats: 3 })
      .define(bess)
      .seat(0)
      .library(...FILLER)
      .battlefield('Bess, Soul Nourisher')
      .seat(1)
      .library(...FILLER)
      .hand(ELVES)
      .pool('G')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 1, turn: 2 })
      .build();
    g.act(1).cast(ELVES, { pay: true });
    g.passAll();
    g.expect.counters('Bess, Soul Nourisher', {});
  });

  test('when Bess attacks each other 1/1 you control gets +X/+X for X counters on her, and nothing else does', () => {
    const g = scenario({ seats: 3 })
      .define(bess)
      .seat(0)
      .library(...FILLER)
      .battlefield('Bess, Soul Nourisher', { counters: { '+1/+1': 2 }, label: 'bess' })
      .battlefield(ELVES, { label: 'elf' })
      .battlefield(BEARS, { label: 'bear' })
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bess', target: { player: 1 } }]);
    g.passAll();
    g.expect.pt('elf', 3, 3);
    g.expect.pt('bear', 2, 2);
    // Bess herself is 1/1 with two counters and is not "each other creature".
    g.expect.pt('bess', 3, 3);
    g.expect.invariants();
  });
});

describe('Gahiji, Honored One', () => {
  const gahiji = real('Gahiji, Honored One');
  const walker = synthetic(
    syntheticCard({
      name: 'SYNTHETIC Test Walker',
      typeLine: 'Legendary Planeswalker — Test',
      manaCost: '{2}',
      loyalty: '4',
      oracleText: '',
    }),
  );

  /** Seat 0 has Gahiji and a Bear; seat 1 has a Bear and a planeswalker; seat 2 has a Bear and a planeswalker. */
  const board = (active: number): ScenarioGame =>
    scenario({ seats: 3 })
      .define(gahiji)
      .define(walker)
      .seat(0)
      .library(...FILLER)
      .battlefield('Gahiji, Honored One', { label: 'gahiji' })
      .battlefield(BEARS, { label: 'bear0' })
      .battlefield(walker.name, { label: 'walker0' })
      .seat(1)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'bear1' })
      .battlefield(walker.name, { label: 'walker1' })
      .seat(2)
      .library(...FILLER)
      .battlefield(BEARS, { label: 'bear2' })
      .at('precombatMain', { active, turn: 3 })
      .build();

  test('the lowering is an attack trigger of any creature at an opponent or a planeswalker an opponent controls', () => {
    expect(gahiji.faces[0]?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { types: ['creature'] }, at: 'opponentOrPlaneswalkers' },
      }),
    );
  });

  test('your creature attacking an opponent gets +2/+0 until end of turn (CR 508.1b)', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bear0', target: { player: 1 } }]);
    g.passAll();
    g.expect.pt('bear0', 4, 2);
    g.expect.pt('gahiji', 4, 4);
  });

  test('your creature attacking a planeswalker an opponent controls gets +2/+0', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bear0', target: 'walker1' }]);
    g.passAll();
    g.expect.pt('bear0', 4, 2);
  });

  test("another player's creature attacking another of your opponents gets it too, whoever controls it (CR 508.6)", () => {
    const g = board(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: 'bear1', target: { player: 2 } }]);
    g.passAll();
    g.expect.pt('bear1', 4, 2);
  });

  test('a creature attacking you, or a planeswalker you control, gets nothing', () => {
    const g = board(1);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).declareAttackers([{ attacker: 'bear1', target: { player: 0 } }]);
    g.passAll();
    g.expect.pt('bear1', 2, 2);
    const h = board(2);
    h.advanceTo('declareAttackers', { attack: false });
    h.act(2).declareAttackers([{ attacker: 'bear2', target: 'walker0' }]);
    h.passAll();
    h.expect.pt('bear2', 2, 2);
  });

  test('two attackers each get the +2/+0, each from its own trigger', () => {
    const g = board(0);
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'bear0', target: { player: 1 } },
      { attacker: 'gahiji', target: { player: 2 } },
    ]);
    g.act(0).orderTriggers(0, 1);
    g.passAll();
    g.expect.pt('bear0', 4, 2);
    g.expect.pt('gahiji', 6, 4);
  });
});

describe('Zurzoth, Chaos Rider', () => {
  const zurzoth = real('Zurzoth, Chaos Rider');
  const cantrip = synthetic(
    spellCard('SYNTHETIC Cantrip Pair', 'Draw two cards.', { manaCost: '{U}' }),
  );
  const walker = synthetic(
    syntheticCard({
      name: 'SYNTHETIC Test Walker',
      typeLine: 'Legendary Planeswalker — Test',
      manaCost: '{2}',
      loyalty: '4',
      oracleText: '',
    }),
  );

  const devil = synthetic(
    syntheticCard({
      name: 'SYNTHETIC Test Devil',
      typeLine: 'Creature — Devil',
      manaCost: '{R}',
      power: '1',
      toughness: '1',
      oracleText: '',
    }),
  );

  const devils = (g: ScenarioGame, seat: number) =>
    g.find({ name: 'Devil', zone: 'battlefield', seat });

  const drawBoard = (active: number) =>
    scenario({ seats: 3 })
      .define(zurzoth)
      .define(cantrip)
      .seat(0)
      .library(...FILLER)
      .battlefield('Zurzoth, Chaos Rider')
      .seat(1)
      .library(...FILLER)
      .hand(cantrip.name)
      .pool('U')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active, turn: 3 })
      .build();

  test('the lowering has the draw trigger with its intervening if and a Devil token that pings when it dies', () => {
    expect(zurzoth.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'drawn', who: 'opponent', nth: 1 },
      interveningIf: { kind: 'not', term: { kind: 'triggerPlayerTurn' } },
      effect: {
        kind: 'createToken',
        token: {
          kind: 'custom',
          definition: {
            name: 'Devil',
            colors: ['R'],
            power: 1,
            toughness: 1,
            abilities: [{ kind: 'triggered', trigger: { kind: 'dies', what: { kind: 'this' } } }],
          },
        },
      },
    });
    expect(zurzoth.faces[0]?.abilities[1]).toMatchObject({
      kind: 'triggered',
      trigger: {
        kind: 'attackBatch',
        who: 'you',
        atLeast: 1,
        what: { subtypes: ['Devil'] },
        attackedPlayers: true,
      },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'draw',
            player: { kind: 'all', of: [{ kind: 'you' }, { kind: 'triggerAttackedPlayers' }] },
          },
          { kind: 'discard', random: true },
        ],
      },
    });
  });

  test("an opponent's first draw in a turn that is not theirs makes one Devil, and the second makes none (CR 603.4, 121.1)", () => {
    const g = drawBoard(0);
    g.act(0).pass();
    g.act(1).cast(cantrip.name, { pay: true });
    g.passAll();
    g.expect.handSize(1, 2);
    expect(devils(g, 0)).toHaveLength(1);
    g.expect.invariants();
  });

  test('the Devil token deals 1 damage to any target when it dies (CR 700.4)', () => {
    const kill = synthetic(
      spellCard('SYNTHETIC Smite Devil', 'Destroy target creature.', {
        type: 'Instant',
        manaCost: '{R}',
      }),
    );
    const g = scenario({ seats: 3 })
      .define(zurzoth)
      .define(cantrip)
      .define(kill)
      .seat(0)
      .library(...FILLER)
      .battlefield('Zurzoth, Chaos Rider')
      .hand(kill.name)
      .pool('R')
      .seat(1)
      .library(...FILLER)
      .hand(cantrip.name)
      .pool('U')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).pass();
    g.act(1).cast(cantrip.name, { pay: true });
    g.passAll();
    const token = devils(g, 0)[0];
    expect(token).toBeDefined();
    g.act(0).cast(kill.name, { targets: [token?.id ?? ''], pay: true });
    g.passAll();
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    expect(g.state.seats[2]?.life).toBe(39);
  });

  test('a card an opponent draws in their own turn makes no Devil (CR 603.4)', () => {
    const g = drawBoard(1);
    g.act(1).cast(cantrip.name, { pay: true });
    g.passAll();
    g.expect.handSize(1, 2);
    expect(devils(g, 0)).toHaveLength(0);
  });

  test('a card the controller draws makes no Devil', () => {
    const g = scenario({ seats: 3 })
      .define(zurzoth)
      .define(cantrip)
      .seat(0)
      .library(...FILLER)
      .battlefield('Zurzoth, Chaos Rider')
      .hand(cantrip.name)
      .pool('U')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(cantrip.name, { pay: true });
    g.passAll();
    expect(devils(g, 0)).toHaveLength(0);
  });

  /** Seat 0 has Zurzoth and a second Devil (a Devil token), plus a Bear; seats 1 and 2 have a card in hand each. */
  const attackBoard = () =>
    scenario({ seats: 3 })
      .define(zurzoth)
      .define(walker)
      .seat(0)
      .library(...FILLER)
      .hand('Island')
      .battlefield('Zurzoth, Chaos Rider', { label: 'zur' })
      .battlefield(BEARS, { label: 'bear' })
      .seat(1)
      .library(...FILLER)
      .hand('Island')
      .battlefield(walker.name, { label: 'walker1' })
      .seat(2)
      .library(...FILLER)
      .hand('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('a Devil attacking two players: you and both of those players draw a card then discard one at random, once (CR 603.2c)', () => {
    const g = scenario({ seats: 3 })
      .define(zurzoth)
      .define(devil)
      .seat(0)
      .library(...FILLER)
      .hand('Island')
      .battlefield('Zurzoth, Chaos Rider', { label: 'zur' })
      .battlefield(devil.name, { label: 'zur2' })
      .seat(1)
      .library(...FILLER)
      .hand('Island')
      .seat(2)
      .library(...FILLER)
      .hand('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'zur', target: { player: 1 } },
      { attacker: 'zur2', target: { player: 2 } },
    ]);
    g.passAll();
    for (const seat of [0, 1, 2]) {
      g.expect.handSize(seat, 1);
      expect(g.state.seats[seat]?.graveyard).toHaveLength(1);
      expect(g.state.seats[seat]?.library).toHaveLength(13);
    }
    g.expect.invariants();
  });

  test('two Devils attacking the same player: one trigger, and that player draws once', () => {
    const g = scenario({ seats: 3 })
      .define(zurzoth)
      .define(devil)
      .seat(0)
      .library(...FILLER)
      .hand('Island')
      .battlefield('Zurzoth, Chaos Rider', { label: 'zur' })
      .battlefield(devil.name, { label: 'zur2' })
      .seat(1)
      .library(...FILLER)
      .hand('Island')
      .seat(2)
      .library(...FILLER)
      .hand('Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'zur', target: { player: 1 } },
      { attacker: 'zur2', target: { player: 1 } },
    ]);
    g.passAll();
    expect(g.state.seats[0]?.graveyard).toHaveLength(1);
    expect(g.state.seats[1]?.graveyard).toHaveLength(1);
    // The player who was not attacked draws and discards nothing.
    expect(g.state.seats[2]?.graveyard).toHaveLength(0);
    expect(g.state.seats[2]?.library).toHaveLength(14);
  });

  test('a Devil that attacks only a planeswalker triggers nothing: it attacks no player (CR 508.1b)', () => {
    const g = attackBoard();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'zur', target: 'walker1' }]);
    g.passAll();
    for (const seat of [0, 1, 2]) {
      expect(g.state.seats[seat]?.graveyard).toHaveLength(0);
      expect(g.state.seats[seat]?.hand).toHaveLength(1);
    }
  });

  test('a creature that is not a Devil triggers nothing', () => {
    const g = attackBoard();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'bear', target: { player: 1 } }]);
    g.passAll();
    for (const seat of [0, 1, 2]) {
      expect(g.state.seats[seat]?.graveyard).toHaveLength(0);
    }
  });

  test('a Devil attacking a player and a planeswalker draws only for the player', () => {
    const g = scenario({ seats: 3 })
      .define(zurzoth)
      .define(devil)
      .define(walker)
      .seat(0)
      .library(...FILLER)
      .hand('Island')
      .battlefield('Zurzoth, Chaos Rider', { label: 'zur' })
      .battlefield(devil.name, { label: 'zur2' })
      .seat(1)
      .library(...FILLER)
      .hand('Island')
      .seat(2)
      .library(...FILLER)
      .hand('Island')
      .battlefield(walker.name, { label: 'walker2' })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: 'zur', target: { player: 1 } },
      { attacker: 'zur2', target: 'walker2' },
    ]);
    g.passAll();
    expect(g.state.seats[0]?.graveyard).toHaveLength(1);
    expect(g.state.seats[1]?.graveyard).toHaveLength(1);
    expect(g.state.seats[2]?.graveyard).toHaveLength(0);
  });
});
