// The Subjective Reality deck (issue 209), the cards about players and their cards. Each group imports SYNTHETIC cards through the grammar (never through a fixture), defines them in an
// engine scenario and plays them through applyAction. Every card name starts with "SYNTHETIC"; the wording of each text is that of the real card, taken from the card data the deck
// support workflow fetched from Scryfall for the issue. No real card's text is claimed beyond that.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

// ---- Varina, Lich Queen: "Whenever you attack with one or more Zombies, draw that many cards, then discard that many cards. You gain that much life." (CR 508.1, 603.2c, 608.2c; the
// rulings: the discard and the life gained are the number of Zombies that attacked, even if a different number of cards was drawn).

const VARINA = parsed(
  'SYNTHETIC Parsed Varina',
  'Legendary Creature — Zombie Wizard',
  'Whenever you attack with one or more Zombies, draw that many cards, then discard that many cards. You gain that much life.\n{2}, Exile two cards from your graveyard: Create a tapped 2/2 black Zombie creature token.',
  { manaCost: '{1}{W}{U}{B}', colors: ['W', 'U', 'B'], power: '4', toughness: '4' },
);
const GHOUL = parsed('SYNTHETIC Parsed Ghoul', 'Creature — Zombie', '', {
  manaCost: '{1}{B}',
  colors: ['B'],
  power: '2',
  toughness: '2',
});
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});

describe('Varina, Lich Queen: draw, discard and gain life for each Zombie that attacked', () => {
  const start = () =>
    scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(VARINA)
      .define(GHOUL)
      .define(BEAR)
      .battlefield(VARINA.name)
      .battlefield(GHOUL.name)
      .battlefield(BEAR.name)
      .hand('Island')
      .library('Plains', 'Swamp', 'Forest', 'Mountain')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains')
      .seat(2)
      .life(20)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();

  test('two Zombies and a Bear attack: draw two, discard two, gain two life', () => {
    const g = start();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([
      { attacker: VARINA.name, target: { player: 1 } },
      { attacker: GHOUL.name, target: { player: 2 } },
      { attacker: BEAR.name, target: { player: 1 } },
    ]);
    g.passAll();
    // Three cards in hand (the Island and the two drawn): two of them are discarded.
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Island', 'Plains');
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.zone('Island', 'graveyard', { seat: 0 });
    g.expect.life(0, 22);
    g.expect.invariants();
  });

  test('a lone Bear attacking does not trigger it', () => {
    const g = start();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BEAR.name, target: { player: 1 } }]);
    g.passAll();
    g.expect.handSize(0, 1);
    g.expect.life(0, 20);
  });
});

// ---- Dream Cache: "Draw three cards, then put two cards from your hand both on top of your library or both on the bottom of your library." (CR 121.1, 401.4, 608.2d: the controller
// chooses the place as the spell resolves, then the two cards and their order).

const DREAM_CACHE = parsed(
  'SYNTHETIC Parsed Dream Cache',
  'Sorcery',
  'Draw three cards, then put two cards from your hand both on top of your library or both on the bottom of your library.',
  { manaCost: '{2}{U}', colors: ['U'] },
);

describe('Dream Cache: draw three, then two cards back on top or on the bottom', () => {
  const start = () =>
    scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(DREAM_CACHE)
      .hand(DREAM_CACHE.name)
      .battlefield('Island', 'Island', 'Island')
      .library('Plains', 'Swamp', 'Forest', 'Mountain', 'Grizzly Bears')
      .seat(1)
      .library('Plains')
      .seat(2)
      .library('Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();
  const library = (g: ReturnType<typeof start>) =>
    (g.state.seats[0]?.library ?? []).map((id) => {
      const o = g.state.objects[id];
      const c = o?.card == null ? undefined : g.state.cards[o.card];
      return c === undefined ? '?' : (g.state.definitions[c.definition]?.name ?? '?');
    });

  test('both on top: the first card chosen ends on top', () => {
    const g = start();
    g.act(0).cast(DREAM_CACHE.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Both on top of your library');
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Forest', 'Plains');
    g.expect.handSize(0, 1);
    expect(library(g)).toEqual(['Forest', 'Plains', 'Mountain', 'Grizzly Bears']);
    g.expect.invariants();
  });

  test('both on the bottom: the first card chosen ends deepest', () => {
    const g = start();
    g.act(0).cast(DREAM_CACHE.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Both on the bottom of your library');
    g.expect.pending('chooseCards', 0);
    g.act(0).chooseCards('Forest', 'Plains');
    g.expect.handSize(0, 1);
    expect(library(g)).toEqual(['Mountain', 'Grizzly Bears', 'Plains', 'Forest']);
    g.expect.invariants();
  });
});

// ---- Skull Storm: "Each opponent sacrifices a creature of their choice. Each opponent who can't loses half their life, rounded up." (CR 701.21a, 101.4, 107.1a, 119.3; ruling: the life
// to lose is worked out as the spell resolves, from each player's own life total).

const SKULL_STORM = parsed(
  'SYNTHETIC Parsed Skull Storm',
  'Sorcery',
  "When you cast this spell, copy it for each time you've cast your commander from the command zone this game.\nEach opponent sacrifices a creature of their choice. Each opponent who can't loses half their life, rounded up.",
  { manaCost: '{7}{B}{B}', colors: ['B'] },
);

describe('Skull Storm: each opponent sacrifices a creature, or loses half their life', () => {
  test('the opponent with a creature sacrifices it; the one without loses half their life, rounded up; the caster is not touched', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(SKULL_STORM)
      .define(BEAR)
      .hand(SKULL_STORM.name)
      .battlefield('Swamp', { count: 9 })
      .library('Plains')
      .seat(1)
      .life(20)
      .battlefield(BEAR.name)
      .library('Plains')
      .seat(2)
      .life(21)
      .library('Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();
    g.act(0).cast(SKULL_STORM.name, { pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 1 });
    g.expect.life(0, 20);
    g.expect.life(1, 20);
    g.expect.life(2, 10);
    g.expect.invariants();
  });

  test('the caster without a creature loses nothing: only opponents who could not sacrifice lose life', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(SKULL_STORM)
      .hand(SKULL_STORM.name)
      .battlefield('Swamp', { count: 9 })
      .library('Plains')
      .seat(1)
      .life(7)
      .library('Plains')
      .seat(2)
      .life(1)
      .library('Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();
    g.act(0).cast(SKULL_STORM.name, { pay: true });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 3);
    g.expect.life(2, 0);
  });
});

// SYNTHETIC wording (no real card claimed): a sacrifice by every player, then "each opponent who can't", which leaves out the caster who could not sacrifice either.
const EVERYONE_SACRIFICES = parsed(
  'SYNTHETIC Parsed Everyone Sacrifices',
  'Sorcery',
  "Each player sacrifices a creature of their choice. Each opponent who can't loses 3 life.",
  { manaCost: '{B}', colors: ['B'] },
);

describe('"each opponent who can\'t" keeps only the opponents among the players who could not sacrifice', () => {
  test('the caster with no creature loses no life', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(EVERYONE_SACRIFICES)
      .define(BEAR)
      .hand(EVERYONE_SACRIFICES.name)
      .battlefield('Swamp')
      .library('Plains')
      .seat(1)
      .life(20)
      .battlefield(BEAR.name)
      .library('Plains')
      .seat(2)
      .life(20)
      .library('Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();
    g.act(0).cast(EVERYONE_SACRIFICES.name, { pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'graveyard', { seat: 1 });
    g.expect.life(0, 20);
    g.expect.life(1, 20);
    g.expect.life(2, 17);
    g.expect.invariants();
  });
});

// ---- Adarkar Valkyrie: "{T}: When target creature other than ~ dies this turn, return that card to the battlefield under your control." (CR 115.1, 603.7c, 603.7d, 603.10a, 400.7, 111.7;
// ruling: a token can be targeted, but it ceases to exist and is not returned).

const VALKYRIE = parsed(
  'SYNTHETIC Parsed Valkyrie',
  'Snow Creature — Angel',
  'Flying, vigilance\n{T}: When target creature other than ~ dies this turn, return that card to the battlefield under your control.',
  { manaCost: '{4}{W}{W}', colors: ['W'], power: '4', toughness: '5' },
);

describe('Adarkar Valkyrie: the creature that dies this turn comes back under your control', () => {
  const start = () =>
    scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(VALKYRIE)
      .define(BEAR)
      .battlefield(VALKYRIE.name)
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .library('Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains')
      .seat(2)
      .life(20)
      .battlefield(BEAR.name)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();

  test("an opponent's creature that dies this turn returns under the Valkyrie's controller", () => {
    const g = start();
    g.act(0).activate(VALKYRIE.name, { targets: [BEAR.name] });
    g.passAll();
    g.expect.tapped(VALKYRIE.name);
    g.act(0).cast('Lightning Bolt', { targets: [BEAR.name], pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0 });
    g.expect.noObject(BEAR.name, { zone: 'graveyard' });
    g.expect.invariants();
  });

  test('it cannot target itself', () => {
    const g = start();
    expect(() => g.act(0).activate(VALKYRIE.name, { targets: [VALKYRIE.name] })).toThrow();
  });

  test('a creature that dies on a later turn stays in the graveyard', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(VALKYRIE)
      .define(BEAR)
      .battlefield(VALKYRIE.name)
      .library('Plains', 'Plains')
      .seat(1)
      .life(20)
      .battlefield('Mountain')
      .hand('Lightning Bolt')
      .library('Plains', 'Plains')
      .seat(2)
      .life(20)
      .battlefield(BEAR.name)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();
    g.act(0).activate(VALKYRIE.name, { targets: [BEAR.name] });
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next' });
    g.act(1).cast('Lightning Bolt', { targets: [BEAR.name], pay: true });
    g.passAll();
    // The delayed ability lasted only for the turn it was made (CR 603.7c).
    g.expect.zone(BEAR.name, 'graveyard', { seat: 2 });
    g.expect.invariants();
  });
});

// ---- Sower of Discord: "As ~ enters, choose two players." and "Whenever damage is dealt to one of the chosen players, the other chosen player also loses that much life." (CR 614.12a,
// 607.2d, 120.3, 603.2c; rulings: two different players, the controller may be one; the other player loses life, which is not damage).

const SOWER = parsed(
  'SYNTHETIC Parsed Sower',
  'Creature — Demon',
  'Flying\nAs ~ enters, choose two players.\nWhenever damage is dealt to one of the chosen players, the other chosen player also loses that much life.',
  { manaCost: '{4}{B}{B}', colors: ['B'], power: '6', toughness: '6' },
);

describe('Sower of Discord: damage to one chosen player drains the other', () => {
  const start = (seats = 3) => {
    let b = scenario({ seats })
      .seat(0)
      .life(20)
      .define(SOWER)
      .hand(SOWER.name, 'Lightning Bolt')
      .battlefield('Swamp', { count: 6 })
      .battlefield('Mountain')
      .library('Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains');
    if (seats > 2) b = b.seat(2).life(20).library('Plains', 'Plains');
    if (seats > 3) b = b.seat(3).life(20).library('Plains', 'Plains');
    return b.at('precombatMain', { active: 0, turn: 2 }).build();
  };

  test('with four seats every pair of different players is offered', () => {
    const g = start(4);
    g.act(0).cast(SOWER.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    const pending = g.state.pending;
    expect(pending?.kind === 'chooseOption' ? pending.options : []).toEqual([
      'seat:0,seat:1',
      'seat:0,seat:2',
      'seat:0,seat:3',
      'seat:1,seat:2',
      'seat:1,seat:3',
      'seat:2,seat:3',
    ]);
  });

  test('two opponents chosen: damage to one makes the other lose that much life', () => {
    const g = start();
    g.act(0).cast(SOWER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:1,seat:2');
    g.expect.chosen(SOWER.name, { players: [1, 2] });
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.life(2, 17);
    g.expect.life(0, 20);
    g.expect.invariants();
  });

  test('damage to a player who was not chosen triggers nothing', () => {
    const g = start();
    g.act(0).cast(SOWER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:0,seat:2');
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 17);
    g.expect.life(0, 20);
    g.expect.life(2, 20);
  });

  test('the drain still happens when the Sower has left the battlefield before its ability resolves', () => {
    const g = scenario({ seats: 3 })
      .seat(0)
      .life(20)
      .define(SOWER)
      .hand(SOWER.name, 'Lightning Bolt', 'Murder')
      .battlefield('Swamp', { count: 9 })
      .battlefield('Mountain')
      .library('Plains', 'Plains')
      .seat(1)
      .life(20)
      .library('Plains', 'Plains')
      .seat(2)
      .life(20)
      .library('Plains', 'Plains')
      .at('precombatMain', { active: 0, turn: 2 })
      .build();
    g.act(0).cast(SOWER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:1,seat:2');
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 1 }], pay: true });
    g.act(0).pass();
    g.act(1).pass();
    g.act(2).pass();
    // The trigger waits on the stack; the Sower dies in response (CR 113.7a: the ability reads the players it chose from its last-known information).
    g.act(0).cast('Murder', { targets: [SOWER.name], pay: true });
    g.passAll();
    g.expect.zone(SOWER.name, 'graveyard', { seat: 0 });
    g.expect.life(1, 17);
    g.expect.life(2, 17);
  });

  test('the controller may be chosen: damage to the opponent makes the controller lose life', () => {
    const g = start();
    g.act(0).cast(SOWER.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:0,seat:2');
    g.act(0).cast('Lightning Bolt', { targets: [{ player: 2 }], pay: true });
    g.passAll();
    g.expect.life(2, 17);
    g.expect.life(0, 17);
    g.expect.life(1, 20);
  });
});
