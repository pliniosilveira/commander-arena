// Doom Prevails deck, group "exileplay": Extract Power, Klaw (Master of Sound), Superior Foes of Spider-Man and Helmut Zemo (Mastermind), read from their REAL Oracle text (the corpus's
// golden.jsonl) by the grammar alone and run by the engine through applyAction, in games of two, three and four seats. The cards used around them are the engine's fixtures.
// Pins: CR 101.4 (each player: every library, in turn order from the active player), CR 406.3 (face-down exile, looking at the card), CR 118.9 (without paying the mana cost), CR 305.1 and 601.2 (play and
// cast), CR 609.4b (mana of any type), CR 400.7 (a card that leaves exile is a new object, so the permission is gone), CR 607.2a (linked abilities: "another card with this creature"), CR 608.2c and
// 608.2g (a cast as an effect resolves; "if you do"), CR 614.1a (exile instead of the graveyard), CR 603.2c (that player).
import { validateCard } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { real } from './agatha-helpers';

const EXTRACT = real('Extract Power');
const KLAW = real('Klaw, Master of Sound');
const FOES = real('Superior Foes of Spider-Man');
const ZEMO = real('Helmut Zemo, Mastermind');

const BEARS = 'Grizzly Bears'; // {1}{G} 2/2
const BOLT = 'Lightning Bolt'; // {R} instant
const ANGEL = 'Serra Angel'; // {3}{W}{W} 4/4 flier, mana value 5
const CHEAP = 'Isamaru, Hound of Konda'; // {W} 2/2, mana value 1
const FILLER = Array.from({ length: 12 }, () => 'Island');

type Builder = ReturnType<typeof scenario>;

describe('the four cards are valid and supported', () => {
  for (const def of [EXTRACT, KLAW, FOES, ZEMO]) {
    test(def.name, () => {
      expect(validateCard(def)).toEqual([]);
    });
  }

  test('the real text reads as the nodes the engine runs', () => {
    expect(EXTRACT.faces[0]?.spell?.effect).toMatchObject({
      kind: 'sequence',
      effects: [
        { kind: 'exileTop', count: 1, from: { kind: 'eachPlayer' }, faceDown: true, lookAt: true },
        {
          kind: 'mayPlay',
          objects: { kind: 'moved' },
          free: true,
          lasts: 'whileExiled',
          lookAt: true,
        },
      ],
    });
    expect(FOES.faces[0]?.abilities).toContainEqual({
      kind: 'triggered',
      trigger: {
        kind: 'castSpell',
        filter: { stackKind: 'spell', manaValue: { cmp: 'atLeast', value: 4 } },
        by: 'you',
      },
      effect: {
        kind: 'sequence',
        effects: [
          { kind: 'may', effect: { kind: 'exileTop', count: 1, linked: true } },
          {
            kind: 'conditional',
            condition: { kind: 'didPrevious' },
            effect: {
              kind: 'mayPlay',
              objects: { kind: 'moved' },
              lasts: 'untilSourceExilesAnother',
            },
          },
        ],
      },
    });
  });
});

describe('Extract Power: the top card of each player’s library, face down, free to play while it stays exiled', () => {
  const board = (seats: 2 | 3 | 4, top: readonly (readonly string[])[]): ScenarioGame => {
    let b: Builder = scenario({ seats })
      .define(EXTRACT)
      .seat(0)
      .life(20)
      .hand(EXTRACT.name)
      .battlefield('Island', { count: 6 })
      .library(...(top[0] ?? []), ...FILLER);
    for (let s = 1; s < seats; s++)
      b = b.seat(s as 1 | 2 | 3).library(...(top[s] ?? []), ...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const cast = (g: ScenarioGame) => {
    g.act(0).cast(EXTRACT.name, { pay: true });
    g.passAll();
  };

  test('two players: both top cards are exiled face down, and only the caster may look at them', () => {
    const g = board(2, [[BEARS], [ANGEL]]);
    cast(g);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    const exiled = Object.values(g.state.objects).filter((o) => o.zone === 'exile');
    expect(exiled).toHaveLength(2);
    for (const card of exiled) {
      expect(card.exiledFaceDown).toBe(true);
      expect(card.lookers).toEqual([0]);
    }
    g.expect.librarySize(0, FILLER.length);
    g.expect.librarySize(1, FILLER.length);
    g.expect.invariants();
  });

  test('three players: every library loses its top card, the opponents’ cards are castable for no mana (CR 118.9)', () => {
    const g = board(3, [['Forest'], [ANGEL], [BEARS]]);
    cast(g);
    for (const s of [0, 1, 2] as const) g.expect.librarySize(s, FILLER.length);
    g.expect.zone(ANGEL, 'exile', { seat: 1 });
    g.expect.zone(BEARS, 'exile', { seat: 2 });
    // The caster has no mana left (six Islands, the spell costs six), and the Angel is white: it is cast for free.
    g.act(0).cast({ name: ANGEL, seat: 1 }, { alternative: 'free' });
    g.passAll();
    g.expect.zone(ANGEL, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('four players: all four cards are exiled; a land card is played as a land drop; the permission outlives the turn', () => {
    const g = board(4, [['Forest'], ['Plains'], ['Swamp'], [BEARS]]);
    cast(g);
    for (const s of [0, 1, 2, 3] as const) g.expect.librarySize(s, FILLER.length);
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(4);
    g.act(0).playLand({ name: 'Plains', seat: 1 });
    g.expect.zone('Plains', 'battlefield', { seat: 0 });
    // Later turns of the caster: the other cards can still be cast (they remain exiled).
    for (let i = 0; i < 4; i++) g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.step('precombatMain', { active: 0, turn: 7 });
    g.expect.legal(0, { cast: { name: BEARS, seat: 3 }, alternative: 'free' });
    g.expect.legal(0, { playLand: { name: 'Swamp', seat: 2 } });
  });

  test('the permission is the caster’s only: an opponent cannot play the cards (CR 406.3)', () => {
    const g = board(2, [[BEARS], [ANGEL]]);
    cast(g);
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.illegal(1, { cast: { name: ANGEL, seat: 1 } });
    g.expect.illegal(1, { cast: { name: BEARS, seat: 0 } });
  });

  test('an empty library exiles nothing and does not stop the others', () => {
    let b: Builder = scenario({ seats: 3 })
      .define(EXTRACT)
      .seat(0)
      .hand(EXTRACT.name)
      .battlefield('Island', { count: 6 })
      .library(BEARS, ...FILLER)
      .seat(1)
      .library()
      .seat(2)
      .library(ANGEL, ...FILLER);
    b = b.seat(0);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    cast(g);
    g.expect.zone(BEARS, 'exile', { seat: 0 });
    g.expect.zone(ANGEL, 'exile', { seat: 2 });
    expect(Object.values(g.state.objects).filter((o) => o.zone === 'exile')).toHaveLength(2);
  });
});

describe('Klaw, Master of Sound: the top card of the player it damaged, played while exiled with mana of any type', () => {
  const board = (seats: 2 | 3 | 4, top: readonly (readonly string[])[]): ScenarioGame => {
    let b: Builder = scenario({ seats })
      .define(KLAW)
      .seat(0)
      .life(20)
      .battlefield(KLAW.name)
      .battlefield('Plains', 'Plains')
      .library(...FILLER);
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s as 1 | 2 | 3)
        .life(20)
        .library(...(top[s] ?? []), ...FILLER);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  const hit = (g: ScenarioGame, at: 1 | 2 | 3) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(KLAW.name, { player: at });
    g.advanceTo('postcombatMain');
  };

  test('hitting a player exiles the top card of that player’s library face down; only its controller looks', () => {
    const g = board(2, [[], [BOLT]]);
    hit(g, 1);
    g.expect.life(1, 17);
    g.expect.zone(BOLT, 'exile', { seat: 1 });
    const bolt = g.object({ name: BOLT, zone: 'exile' });
    expect(bolt.exiledFaceDown).toBe(true);
    expect(bolt.lookers).toEqual([0]);
    g.expect.librarySize(1, FILLER.length);
    g.expect.invariants();
  });

  test('mana of any type pays for the spell: two Plains cast a red spell, and the card is the caster’s to cast later (CR 609.4b)', () => {
    const g = board(2, [[], [BOLT]]);
    hit(g, 1);
    g.expect.legal(0, { cast: { name: BOLT, seat: 1 } });
    g.act(0).cast({ name: BOLT, zone: 'exile', seat: 1 }, { pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.expect.life(1, 14);
    g.expect.invariants();
  });

  test('three players: only the player damaged loses a card from the top of the library', () => {
    const g = board(3, [[], [BEARS], [ANGEL]]);
    hit(g, 2);
    g.expect.zone(ANGEL, 'exile', { seat: 2 });
    g.expect.librarySize(2, FILLER.length);
    g.expect.librarySize(1, FILLER.length + 1);
    g.expect.noObject(BEARS, { zone: 'exile' });
  });

  test('four players: a land card exiled this way is played as a land drop, in a later turn too', () => {
    const g = board(4, [[], ['Forest'], ['Mountain'], ['Swamp']]);
    hit(g, 3);
    g.expect.zone('Swamp', 'exile', { seat: 3 });
    g.act(0).playLand({ name: 'Swamp', seat: 3 });
    g.expect.zone('Swamp', 'battlefield', { seat: 0 });
  });

  test('"whenever you play a card from exile, ~ gains indestructible until end of turn" (a land or a spell)', () => {
    const g = board(2, [[], ['Forest']]);
    g.expect.derived(KLAW.name, { keywords: ['deathtouch'] });
    hit(g, 1);
    g.expect.derived(KLAW.name, { keywords: ['deathtouch'] });
    g.act(0).playLand({ name: 'Forest', seat: 1 });
    g.passAll();
    g.expect.derived(KLAW.name, { keywords: ['deathtouch', 'indestructible'] });
    // ... until end of turn only.
    g.advanceTo('precombatMain', { turn: 'next' });
    g.advanceTo('precombatMain', { turn: 'next' });
    g.expect.derived(KLAW.name, { keywords: ['deathtouch'] });
  });

  test('a card exiled from the hand of nobody is no "play from exile": casting from the hand does not trigger it', () => {
    const g = scenario()
      .define(KLAW)
      .seat(0)
      .hand(BEARS)
      .battlefield(KLAW.name)
      .battlefield('Forest', 'Forest')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(BEARS, { pay: true });
    g.passAll();
    g.expect.derived(KLAW.name, { keywords: ['deathtouch'] });
  });
});

describe('Superior Foes of Spider-Man: exile the top card when you cast a spell with mana value 4 or greater, and play it until you exile another', () => {
  const board = (seats: 2 | 3 | 4, library: readonly string[], hand: readonly string[]) => {
    let b: Builder = scenario({ seats })
      .define(FOES)
      .seat(0)
      .life(20)
      .hand(...hand)
      .battlefield(FOES.name)
      .battlefield('Plains', { count: 10 })
      .library(...library, ...FILLER);
    for (let s = 1; s < seats; s++) b = b.seat(s as 1 | 2 | 3).library(...FILLER);
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  /** Casts the card from the hand and lets every player pass: the trigger resolves and asks the controller whether to exile the card. */
  const cast = (g: ScenarioGame, name: string, seats = 2) => {
    g.act(0).cast({ name, zone: 'hand', nth: 0 }, { pay: true });
    for (let i = 0; i < seats; i += 1) g.pass();
  };

  test('a spell with mana value 4 or greater: accept, and the top card of your library is exiled and playable', () => {
    const g = board(2, ['Forest', 'Plains'], [ANGEL]);
    cast(g, ANGEL);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.passAll();
    g.expect.legal(0, { playLand: 'Forest' });
    g.act(0).playLand('Forest');
    g.expect.zone('Forest', 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test('declining exiles nothing and creates no permission', () => {
    const g = board(2, ['Forest'], [ANGEL]);
    cast(g, ANGEL);
    g.act(0).decline();
    g.expect.noObject('Forest', { zone: 'exile' });
    g.expect.librarySize(0, FILLER.length + 1);
    expect(g.state.continuousEffects.some((e) => e.change.kind === 'playPermission')).toBe(false);
  });

  test('a spell with mana value 3 or less does not trigger it', () => {
    const g = board(2, ['Forest'], [CHEAP]);
    g.act(0).cast(CHEAP, { pay: true });
    expect(g.state.stack.length).toBe(1);
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
    g.expect.noObject('Forest', { zone: 'exile' });
  });

  test('the permission lasts until you exile another card with it: the second exile ends the first (CR 607.2a, 611.2a)', () => {
    const g = board(3, ['Forest', 'Mountain'], [ANGEL, ANGEL]);
    cast(g, ANGEL, 3);
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.legal(0, { playLand: 'Forest' });
    cast(g, ANGEL, 3);
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Mountain', 'exile', { seat: 0 });
    g.expect.zone('Forest', 'exile', { seat: 0 });
    g.expect.illegal(0, { playLand: 'Forest' });
    g.expect.legal(0, { playLand: 'Mountain' });
  });

  test('it is the permanent that counts: with the top card of an empty library nothing is exiled and the old permission stays', () => {
    const g = scenario({ seats: 4 })
      .define(FOES)
      .seat(0)
      .hand(ANGEL, ANGEL)
      .battlefield(FOES.name)
      .battlefield('Plains', { count: 10 })
      .library('Forest')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    cast(g, ANGEL, 4);
    g.act(0).accept();
    g.passAll();
    g.expect.zone('Forest', 'exile', { seat: 0 });
    cast(g, ANGEL, 4);
    g.act(0).accept();
    g.passAll();
    // No card was left to exile, so nothing ended the first permission.
    g.expect.legal(0, { playLand: 'Forest' });
  });
});

describe('Helmut Zemo, Mastermind: cast an instant or sorcery from the graveyard when he attacks, exile it instead, and grow', () => {
  const board = (seats: 2 | 3 | 4, graveyard: readonly string[]) => {
    let b: Builder = scenario({ seats })
      .define(ZEMO)
      .seat(0)
      .life(20)
      .battlefield(ZEMO.name)
      .battlefield('Mountain', 'Mountain', 'Mountain')
      .library(...FILLER);
    for (const name of graveyard) b = b.graveyard(name);
    for (let s = 1; s < seats; s++) {
      b = b
        .seat(s as 1 | 2 | 3)
        .life(20)
        .library(...FILLER);
    }
    return b.at('precombatMain', { active: 0, turn: 3 }).build();
  };
  /** Zemo attacks; the one legal target is chosen by the engine, and the trigger resolves up to the question "cast it?". */
  const attack = (g: ScenarioGame, seats: number, at: 1 | 2 | 3 = 1) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack(ZEMO.name, { player: at });
    expect(g.state.stack.length).toBe(1);
    for (let i = 0; i < seats; i += 1) g.pass();
  };

  test('the card cast is exiled after it resolves, and Zemo gets a +1/+1 counter', () => {
    const g = board(2, [BOLT]);
    attack(g, 2);
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(1, 17);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.noObject(BOLT, { zone: 'graveyard' });
    g.expect.counters(ZEMO.name, { '+1/+1': 1 });
    g.expect.pt(ZEMO.name, 3, 3);
    g.expect.invariants();
  });

  test('declined: the card stays in the graveyard and there is no counter', () => {
    const g = board(2, [BOLT]);
    attack(g, 2);
    g.act(0).decline();
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.counters(ZEMO.name, {});
  });

  test('the mana value is limited by his power (2): a card with mana value 3 is not a target, one with mana value 1 is', () => {
    const g = board(2, [BOLT, 'Divination']);
    attack(g, 2);
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).payAuto();
    g.passAll();
    // The Bolt was the only legal target: the Divination stays where it was.
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.zone('Divination', 'graveyard', { seat: 0 });
  });

  test('with nothing in the graveyard that fits the trigger has no target and is removed from the stack (CR 603.3d)', () => {
    const g = board(2, ['Divination']);
    g.advanceTo('declareAttackers');
    g.act(0).attack(ZEMO.name);
    expect(g.state.stack.length).toBe(0);
  });

  test('three players, attacking the third: the cast spell may target any opponent, and the card is exiled', () => {
    const g = board(3, [BOLT]);
    attack(g, 3, 2);
    g.act(0).accept();
    g.act(0).chooseTargets({ player: 1 });
    g.act(0).payAuto();
    g.passAll();
    g.expect.life(1, 17);
    g.expect.life(2, 20);
    g.expect.zone(BOLT, 'exile', { seat: 0 });
    g.expect.counters(ZEMO.name, { '+1/+1': 1 });
  });

  test('four players: a card in an opponent’s graveyard is not a target (from your graveyard)', () => {
    const g = scenario({ seats: 4 })
      .define(ZEMO)
      .seat(0)
      .battlefield(ZEMO.name)
      .library(...FILLER)
      .seat(1)
      .graveyard(BOLT)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .seat(3)
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(ZEMO.name, { player: 3 });
    expect(g.state.stack.length).toBe(0);
  });
});
