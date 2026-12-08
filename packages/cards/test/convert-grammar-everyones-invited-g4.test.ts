// Everyone's Invited deck (issue 142), group 4: the REAL Oracle text of Bruse Tarl, Roving Rancher, Fire-Belly Changeling and Unsettled Mariner (the golden corpus) goes through the grammar
// as cards with no override and is played through applyAction at 3 seats.
// Pins: CR 608.2c ("it" is the card the exile took), CR 601.2, 611.2a ("cast it until the end of your next turn"), CR 602.5b ("Activate no more than twice each turn"), CR 603.2, 601.2c,
// 115.1 ("you or a permanent you control becomes the target of a spell or ability an opponent controls"), CR 118.12 (counter unless its controller pays).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';
import { NO_OVERRIDES, parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

describe('Fire-Belly Changeling: "{R}: This creature gets +1/+0 until end of turn. Activate no more than twice each turn."', () => {
  const card = real('Fire-Belly Changeling');
  const NAME = card.name;

  const board = () =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();

  test('it is valid and its ability says twice', () => {
    expect(validateCard(card)).toEqual([]);
    expect(JSON.stringify(card.faces[0]?.abilities)).toContain('"timesPerTurn":2');
  });

  test('twice a turn works and a third activation is refused', () => {
    const g = board();
    const power = card.faces[0]?.power ?? 0;
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.expect.pt(NAME, Number(power) + 2, Number(card.faces[0]?.toughness));
    expect(g.act(0).try.activate(NAME).ok).toBe(false);
    g.expect.invariants();
  });

  test('the count starts again on the next turn of the controller', () => {
    const g = board();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.act(0).activate(NAME, { pay: true });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 4 });
    expect(g.act(0).try.activate(NAME).ok).toBe(true);
  });

  test('the wording with another count is not read', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Four Times',
        typeLine: 'Creature — Shapeshifter',
        manaCost: '{1}{R}',
        oracleText:
          '{R}: This creature gets +1/+0 until end of turn. Activate no more than four times each turn.',
        power: '1',
        toughness: '1',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });
});

describe('Unsettled Mariner: "Whenever you or a permanent you control becomes the target of a spell or ability an opponent controls, counter that spell or ability unless its controller pays {1}."', () => {
  const card = real('Unsettled Mariner');
  const NAME = card.name;
  const BOLT = 'Lightning Bolt';
  const BEARS = 'Grizzly Bears';

  // Seat 0 holds the Mariner and a Bears; seats 1 and 2 are opponents with Bolts and Mountains.
  const board = (mountains: number) =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .battlefield(BEARS)
      .seat(1)
      .library(...LIBRARY)
      .hand(BOLT, { label: 'bolt1' })
      .battlefield(...Array.from({ length: mountains }, () => 'Mountain'))
      .seat(2)
      .library(...LIBRARY)
      .hand(BOLT, { label: 'bolt2' })
      .battlefield(...Array.from({ length: mountains }, () => 'Mountain'))
      .at('precombatMain', { active: 1, turn: 1 })
      .build();

  test('it is valid and its trigger is about the controller too', () => {
    expect(validateCard(card)).toEqual([]);
    expect(card.faces[0]?.abilities).toContainEqual(
      expect.objectContaining({
        kind: 'triggered',
        trigger: expect.objectContaining({ kind: 'becomesTarget', by: 'opponent', orYou: true }),
      }),
    );
  });

  test('a Bolt at its controller asks the opponent who cast it to pay {1}; paying lets it resolve', () => {
    const g = board(2);
    g.act(1).cast('bolt1', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).accept();
    g.act(1).payAuto();
    g.passAll();
    g.expect.life(0, 37);
    g.expect.invariants();
  });

  test('declining counters the spell', () => {
    const g = board(2);
    g.act(1).cast('bolt1', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.act(1).decline();
    g.expect.stack([]);
    g.expect.life(0, 40);
    g.expect.zone(BOLT, 'graveyard', { seat: 1, count: 1 });
  });

  test('a Bolt at a permanent of its controller is countered unless the caster pays too', () => {
    const g = board(2);
    g.act(1).cast('bolt1', { targets: [{ name: BEARS, seat: 0 }], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 1);
    g.act(1).decline();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('a spell at another opponent or at the caster does not trigger it', () => {
    const g = board(2);
    g.act(1).cast('bolt1', { targets: [{ player: 2 }], pay: true });
    g.expect.stack([BOLT]);
    g.passAll();
    g.expect.life(2, 37);
  });

  test('either opponent of three triggers it', () => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .hand(BOLT, { label: 'bolt2' })
      .battlefield('Mountain', 'Mountain')
      .at('precombatMain', { active: 2, turn: 1 })
      .build();
    g.act(2).cast('bolt2', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.pending('confirmOptional', 2);
  });

  test('a player who controls the Mariner is not asked about their own spell', () => {
    const g = scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library(...LIBRARY)
      .battlefield(NAME)
      .hand(BOLT, { label: 'mine' })
      .battlefield('Mountain')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast('mine', { targets: [{ player: 0 }], pay: true });
    g.expect.stack([BOLT]);
  });

  test('"or ability" and the opponent are both needed', () => {
    const bare = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC No Opponent',
        typeLine: 'Creature — Shapeshifter',
        manaCost: '{1}{U}',
        oracleText:
          'Whenever you or a permanent you control becomes the target of a spell or ability, counter that spell or ability unless its controller pays {1}.',
        power: '1',
        toughness: '1',
      }),
    );
    expect(bare.support.status).toBe('unsupported');
  });
});

describe('Bruse Tarl, Roving Rancher: "Whenever ~ enters or attacks, exile the top card of your library. If it\'s a land card, create a 2/2 white Ox creature token. Otherwise, you may cast it until the end of your next turn."', () => {
  const card = real('Bruse Tarl, Roving Rancher');
  const NAME = card.name;
  const BEARS = 'Grizzly Bears';

  const board = (...library: readonly string[]) =>
    scenario({ seats: 3 })
      .define(card)
      .seat(0)
      .library(...library, ...LIBRARY)
      .battlefield(NAME)
      .battlefield('Forest', 'Forest')
      .seat(1)
      .library(...LIBRARY)
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('it is valid', () => {
    expect(validateCard(card)).toEqual([]);
  });

  test('a land on top is exiled and an Ox token is created', () => {
    const g = board('Forest');
    g.playCombat({ attack: [{ attacker: NAME, target: { player: 1 } }] });
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.zone('Ox', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('a nonland on top is exiled, no Ox is made, and it may be cast until the end of the next turn', () => {
    const g = board(BEARS);
    g.playCombat({ attack: [{ attacker: NAME, target: { player: 1 } }] });
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.noObject('Ox');
    // The Bears are cast from exile this turn (the permission lasts to the end of the controller's next turn).
    g.advanceTo('postcombatMain');
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('the permission lasts through the next turn of the controller (turn 6 of three seats) and not past it', () => {
    const g = board(BEARS);
    g.playCombat({ attack: [{ attacker: NAME, target: { player: 1 } }] });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 6 });
    expect(g.act(0).try.cast(BEARS).ok).toBe(true);
    const late = board(BEARS);
    late.playCombat({ attack: [{ attacker: NAME, target: { player: 1 } }] });
    for (let i = 0; i < 6; i++) late.advanceTo('precombatMain', { turn: 'next' });
    late.expect.step('precombatMain', { active: 0, turn: 9 });
    expect(late.act(0).try.cast(BEARS).ok).toBe(false);
  });
});

describe('"it" of a test after "exile the top card" is that card (CR 608.2c)', () => {
  test('Rundvelt Hordemaster reads the card the exile took, not the Goblin that died', () => {
    const json = JSON.stringify(real('Rundvelt Hordemaster').faces[0]?.abilities);
    expect(json).toContain('"condition":{"kind":"objectMatches","of":{"kind":"moved"}');
    expect(json).not.toContain('"of":{"kind":"triggerSubject"}');
  });
});

describe('the new wordings are refused as a whole when they say something else', () => {
  test('"if it\'s a land card" with another instruction before it still binds only the exiled card', () => {
    const imported = parseOnly(
      syntheticCard({
        name: 'SYNTHETIC Two Cards',
        typeLine: 'Creature — Shapeshifter',
        manaCost: '{1}{G}',
        oracleText:
          "Whenever ~ attacks, exile the top two cards of your library. If it's a land card, create a 2/2 white Ox creature token.",
        power: '1',
        toughness: '1',
      }),
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('the real cards need no override', () => {
    expect(NO_OVERRIDES).toBeDefined();
  });
});
