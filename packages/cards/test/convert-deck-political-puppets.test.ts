// Political Puppets deck: Court Hussar, Martyr's Bond, Insurrection, Crescendo of War, Goblin Cadets, Spurnmage Advocate, Murmurs from Beyond, Whirlpool Whelm, Pollen Lullaby,
// Scattering Stroke, Gomazoa, Trade Secrets and Jötun Grunt. SYNTHETIC cards with the Oracle wording of those, read by the grammar and played by the engine.
// CR 101.4, 205.2a, 401.4, 603.10a, 701.21a, 701.24, 701.30, 702.24a.
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const HUSSAR = parsed(
  'SYNTHETIC Parsed Hussar',
  'Creature — Vedalken Knight',
  'Vigilance\nWhen ~ enters, look at the top three cards of your library, then put one of them into your hand and the rest on the bottom of your library in any order.\nWhen ~ enters, sacrifice it unless {W} was spent to cast it.',
  { manaCost: '{2}{U}', power: '1', toughness: '3' },
);
const BOND = parsed(
  'SYNTHETIC Parsed Bond',
  'Enchantment',
  'Whenever ~ or another nonland permanent you control is put into a graveyard from the battlefield, each opponent sacrifices a permanent of their choice that shares a card type with it.',
  { manaCost: '{4}{W}{W}' },
);
const BEAR = parsed('SYNTHETIC Parsed Bear', 'Creature — Bear', '', {
  manaCost: '{1}{G}',
  power: '2',
  toughness: '2',
});
const RELIC = parsed('SYNTHETIC Parsed Relic', 'Artifact', '', { manaCost: '{4}' });
const ARTIFACT_BEAR = parsed('SYNTHETIC Parsed Golem', 'Artifact Creature — Golem', '', {
  manaCost: '{3}',
  power: '2',
  toughness: '2',
});
const AURA = parsed('SYNTHETIC Parsed Shrine', 'Enchantment', '', { manaCost: '{2}' });
const SLAY = parsed('SYNTHETIC Parsed Slay', 'Sorcery', 'Destroy target creature.', {
  manaCost: '{B}',
});
const WIPE = parsed('SYNTHETIC Parsed Wipe', 'Sorcery', 'Destroy target enchantment.', {
  manaCost: '{B}',
});

const INSURRECT = parsed(
  'SYNTHETIC Parsed Insurrection',
  'Sorcery',
  'Untap all creatures and gain control of them until end of turn. They gain haste until end of turn.',
  { manaCost: '{R}' },
);

const CRESCENDO = parsed(
  'SYNTHETIC Parsed Crescendo',
  'Enchantment',
  'At the beginning of each upkeep, put a strife counter on ~.\nAttacking creatures get +1/+0 for each strife counter on ~.\nBlocking creatures you control get +1/+0 for each strife counter on ~.',
  { manaCost: '{3}{W}' },
);

const CADETS = parsed(
  'SYNTHETIC Parsed Cadets',
  'Creature — Goblin',
  'Whenever ~ blocks or becomes blocked, target opponent gains control of it.',
  { manaCost: '{R}', power: '2', toughness: '1' },
);

const ADVOCATE = parsed(
  'SYNTHETIC Parsed Advocate',
  'Creature — Human Nomad',
  "{T}: Return two target cards from an opponent's graveyard to their hand. Destroy target attacking creature.",
  { manaCost: '{W}', power: '1', toughness: '1' },
);

const MURMURS = parsed(
  'SYNTHETIC Parsed Murmurs',
  'Instant',
  'Reveal the top three cards of your library. An opponent chooses one of them. Put that card into your graveyard and the rest into your hand.',
  { manaCost: '{U}' },
);

const WHELM = parsed(
  'SYNTHETIC Parsed Whelm',
  'Sorcery',
  "Clash with an opponent, then return target creature to its owner's hand. If you win, you may put that creature on top of its owner's library instead.",
  { manaCost: '{U}' },
);

const LULLABY = parsed(
  'SYNTHETIC Parsed Lullaby',
  'Instant',
  "Prevent all combat damage that would be dealt this turn. Clash with an opponent. If you win, creatures that player controls don't untap during the player's next untap step.",
  { manaCost: '{W}' },
);

const STROKE = parsed(
  'SYNTHETIC Parsed Stroke',
  'Instant',
  "Counter target spell. Clash with an opponent. If you win, at the beginning of your next main phase, you may add an amount of {C} equal to that spell's mana value.",
  { manaCost: '{U}' },
);
const BURST = parsed('SYNTHETIC Parsed Burst', 'Sorcery', 'Draw X cards.', { manaCost: '{X}{U}' });

const GOMAZOA = parsed(
  'SYNTHETIC Parsed Jelly',
  'Creature — Jellyfish',
  "Defender, flying\n{T}: Put this creature and each creature it's blocking on top of their owners' libraries, then those players shuffle.",
  { manaCost: '{2}{U}', power: '0', toughness: '7' },
);

const SECRETS = parsed(
  'SYNTHETIC Parsed Secrets',
  'Sorcery',
  'Target opponent draws two cards, then you draw up to four cards. That opponent may repeat this process as many times as they choose.',
  { manaCost: '{U}' },
);

const GRUNT = parsed(
  'SYNTHETIC Parsed Grunt',
  'Creature — Giant Soldier',
  "Cumulative upkeep—Put two cards from a single graveyard on the bottom of their owner's library.",
  { manaCost: '{1}{W}', power: '4', toughness: '4' },
);

const DEFINED = [
  GRUNT,
  SECRETS,
  GOMAZOA,
  STROKE,
  BURST,
  LULLABY,
  WHELM,
  MURMURS,
  ADVOCATE,
  CADETS,
  CRESCENDO,
  INSURRECT,
  HUSSAR,
  BOND,
  BEAR,
  RELIC,
  ARTIFACT_BEAR,
  AURA,
  SLAY,
  WIPE,
];
const LIBRARY = ['Island', 'Forest', 'Plains', 'Swamp', 'Mountain'] as const;

/**
 * The cards of the "Political Puppets" deck support: Court Hussar, Martyr's Bond, Insurrection, Crescendo of War, Goblin Cadets, Spurnmage Advocate, Murmurs from Beyond, Whirlpool Whelm,
 * Pollen Lullaby, Scattering Stroke, Gomazoa, Trade Secrets and Jötun Grunt. Every card here is SYNTHETIC: the wording is the real card's, the name, cost and stats are made up.
 */
const inGraveyard = (g: ScenarioGame, seat: 0 | 1 | 2) =>
  (g.state.seats[seat]?.graveyard ?? []).map((id) => {
    const card = g.state.objects[id]?.card;
    const def = card === null || card === undefined ? undefined : g.state.cards[card]?.definition;
    return g.state.definitions[def ?? -1]?.name;
  });

const game = (seats = 2) => {
  let b = scenario({ seats });
  for (const def of DEFINED) b = b.define(def);
  for (let s = 0; s < seats; s += 1) b = b.seat(s as 0).library(...LIBRARY);
  return b;
};

describe('Court Hussar', () => {
  const cast = (lands: string[]) => {
    const g = game()
      .seat(0)
      .hand(HUSSAR.name)
      .battlefield(...lands)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(HUSSAR.name, { pay: true });
    g.passAll();
    return g;
  };

  test('one of the top three goes to the hand, the others to the bottom; kept with {W} spent', () => {
    const g = cast(['Plains', 'Island', 'Island']);
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'priority'; i += 1) {
      if (g.state.pending?.kind === 'orderTriggers') g.act(0).orderTriggers(0, 1);
      else if (g.state.pending?.kind === 'chooseCards') g.act(0).chooseCards('Forest');
      else break;
      g.passAll();
    }
    g.expect.zone('Forest', 'hand');
    g.expect.zone(HUSSAR.name, 'battlefield');
  });
});

describe("Martyr's Bond", () => {
  const kill = (seats: number, spell: string, target: string) => {
    let b = game(seats).seat(0).hand(spell).battlefield(BOND.name, BEAR.name, 'Swamp');
    for (let s = 1; s < seats; s += 1) {
      b = b.seat(s as 0).battlefield(BEAR.name, RELIC.name, AURA.name, 'Forest');
    }
    const g = b.at('precombatMain', { active: 0 }).build();
    g.act(0).cast(spell, { targets: [{ name: target, seat: 0 }], pay: true });
    g.passAll();
    return g;
  };

  test('each opponent sacrifices a permanent that shares a type with the creature that died', () => {
    const g = kill(3, SLAY.name, BEAR.name);
    for (const seat of [1, 2] as const) {
      expect(inGraveyard(g, seat)).toEqual([BEAR.name]);
    }
  });

  test('its own death makes each opponent sacrifice an enchantment', () => {
    const g = kill(3, WIPE.name, BOND.name);
    for (const seat of [1, 2] as const) {
      expect(inGraveyard(g, seat)).toEqual([AURA.name]);
    }
  });

  test('an artifact creature asks for either type, and only one permanent', () => {
    const g = game()
      .seat(0)
      .hand(SLAY.name)
      .battlefield(BOND.name, ARTIFACT_BEAR.name, 'Swamp')
      .seat(1)
      .battlefield(BEAR.name, RELIC.name, AURA.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SLAY.name, { targets: [ARTIFACT_BEAR.name], pay: true });
    g.passAll();
    g.expect.pending('choosePermanent', 1);
    const d = g.state.pending;
    expect(d?.kind === 'choosePermanent' ? d.legal.length : 0).toBe(2);
    g.act(1).choosePermanents(RELIC.name);
    g.passAll();
    expect(inGraveyard(g, 1)).toEqual([RELIC.name]);
  });

  test('a land of yours going to the graveyard is not one of its events', () => {
    expect(JSON.stringify(BOND.faces[0]?.abilities)).toContain('"notTypes":["land"]');
  });
});

describe('Insurrection', () => {
  test('all creatures are untapped, taken and given haste until end of turn, with three seats', () => {
    const g = game(3)
      .seat(0)
      .hand(INSURRECT.name)
      .battlefield(BEAR.name, 'Mountain')
      .seat(1)
      .battlefield(BEAR.name, { tapped: true })
      .seat(2)
      .battlefield(ARTIFACT_BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(INSURRECT.name, { pay: true });
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 0, count: 2 });
    g.expect.zone(ARTIFACT_BEAR.name, 'battlefield', { seat: 0 });
    for (const card of [`${BEAR.name}[0]`, `${BEAR.name}[1]`, ARTIFACT_BEAR.name]) {
      g.expect.tapped(card, false);
      g.expect.derived(card, { keywords: ['haste'] });
    }
  });
});

describe('Crescendo of War', () => {
  const game3 = () =>
    game(3)
      .seat(0)
      .battlefield(CRESCENDO.name, { counters: { strife: 2 } })
      .battlefield(BEAR.name, { label: 'mine' })
      .seat(1)
      .battlefield(BEAR.name, { label: 'theirs' })
      .seat(2)
      .battlefield(BEAR.name);

  test('every upkeep puts a counter on it, whoever the turn belongs to', () => {
    const g = game3().at('end', { active: 0 }).build();
    g.advanceTo('upkeep');
    g.passAll();
    g.expect.counters(CRESCENDO.name, { strife: 3 });
  });

  test('attackers of any player get the bonus', () => {
    const g = game3().at('precombatMain', { active: 1 }).build();
    g.playCombat({
      attack: [{ attacker: 'theirs', target: { player: 2 } }],
      until: 'declareBlockers',
    });
    g.expect.pt('theirs', 4, 2);
    g.expect.pt('mine', 2, 2);
  });

  test('only the creatures you control get the bonus as blockers', () => {
    const g = game3().at('precombatMain', { active: 1 }).build();
    g.playCombat({
      attack: [{ attacker: 'theirs', target: { player: 0 } }],
      block: [{ blocker: 'mine', attacker: 'theirs' }],
      until: 'declareBlockers',
    });
    g.expect.pt('mine', 4, 2);

    const other = game3().at('precombatMain', { active: 0 }).build();
    other.playCombat({
      attack: [{ attacker: 'mine', target: { player: 1 } }],
      block: [{ blocker: 'theirs', attacker: 'mine' }],
      until: 'declareBlockers',
    });
    other.expect.pt('theirs', 2, 2);
    other.expect.pt('mine', 4, 2);
  });
});

describe('Goblin Cadets', () => {
  test('once blocked, the chosen opponent of three seats gains control of it and it leaves combat', () => {
    const g = game(3)
      .seat(0)
      .battlefield(CADETS.name)
      .seat(1)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack(CADETS.name, { player: 1 });
    g.passAll();
    g.act(1).declareBlockers([{ blocker: BEAR.name, attacker: CADETS.name }]);
    g.act(0).chooseTargets({ player: 2 });
    g.passAll();
    g.expect.zone(CADETS.name, 'battlefield', { seat: 2 });
    g.expect.combat({ attackers: [] });
    g.expect.life(1, 40);
  });
});

describe('Spurnmage Advocate', () => {
  const game3 = (graves: readonly string[][]) => {
    let b = game(3).seat(0).battlefield(ADVOCATE.name).seat(1).battlefield(BEAR.name);
    for (const [i, cards] of graves.entries()) b = b.seat((i + 1) as 1).graveyard(...cards);
    const g = b.at('precombatMain', { active: 1 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(1).attack(BEAR.name, { player: 0 });
    g.act(1).pass();
    g.act(2).pass();
    return g;
  };

  test('two cards of one opponent go back to their hand and the attacker is destroyed', () => {
    const g = game3([[RELIC.name, AURA.name], []]);
    g.act(0).activate(ADVOCATE.name, { targets: [RELIC.name, AURA.name, BEAR.name] });
    g.passAll();
    g.expect.zone(RELIC.name, 'hand', { seat: 1 });
    g.expect.zone(AURA.name, 'hand', { seat: 1 });
    expect(inGraveyard(g, 1)).toEqual([BEAR.name]);
  });

  test('cards of two different opponents are not a legal pair', () => {
    const g = game3([[RELIC.name], [AURA.name]]);
    expect(g.act(0).try.activate(ADVOCATE.name).ok).toBe(false);
  });
});

describe('Murmurs from Beyond', () => {
  test('the opponent the caster picks chooses one for the graveyard; the other two go to the hand', () => {
    const g = game(3)
      .seat(0)
      .hand(MURMURS.name)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(MURMURS.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('seat:2');
    g.passAll();
    g.expect.pending('chooseCards', 2);
    g.act(2).chooseCards({ name: 'Forest', seat: 0 });
    g.passAll();
    g.expect.handSize(0, 2);
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
    g.expect.librarySize(0, 2);
  });
});

describe('Whirlpool Whelm', () => {
  // The clash compares the top cards: the Bear has a mana value, a Forest none.
  const clash = (mine: string, theirs: string) => {
    // No default library: the card named first is the one the clash reveals.
    let b = scenario({ seats: 3 });
    for (const def of DEFINED) b = b.define(def);
    const g = b
      .seat(0)
      .library(mine, 'Island')
      .hand(WHELM.name)
      .battlefield('Island')
      .seat(1)
      .library(theirs, 'Island')
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(WHELM.name, { pay: true, targets: [{ name: BEAR.name, seat: 1 }] });
    g.passAll();
    g.act(0).chooseOption('seat:1');
    g.passAll();
    g.act(0).decline();
    g.act(1).decline();
    g.passAll();
    return g;
  };

  test('a lost clash returns the creature to the hand', () => {
    const g = clash('Forest', RELIC.name);
    g.expect.zone(BEAR.name, 'hand', { seat: 1, count: 1 });
  });

  test('a won clash lets the caster put it on top of the library instead', () => {
    const g = clash(RELIC.name, 'Forest');
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption("the top of its owner's library");
    g.passAll();
    g.expect.zone(BEAR.name, 'battlefield', { seat: 1, count: 0 });
    g.expect.zone(BEAR.name, 'hand', { seat: 1, count: 0 });
    g.expect.librarySize(1, 3);
  });
});

describe('Pollen Lullaby', () => {
  const lullaby = (mine: string) => {
    let b = scenario({ seats: 3 });
    for (const def of DEFINED) b = b.define(def);
    const g = b
      .seat(0)
      .library(mine, 'Island', 'Island')
      .hand(LULLABY.name)
      .battlefield('Plains')
      .seat(1)
      .library('Forest', 'Island', 'Island')
      .battlefield(BEAR.name, { tapped: true })
      .seat(2)
      .library('Forest', 'Island', 'Island')
      .battlefield(BEAR.name, { tapped: true })
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(LULLABY.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('seat:1');
    g.passAll();
    g.act(0).decline();
    g.act(1).decline();
    g.passAll();
    g.advanceTo('upkeep', { attack: false });
    return g;
  };

  test("a won clash keeps the clashed opponent's creatures tapped through their untap step", () => {
    const g = lullaby(RELIC.name);
    g.expect.tapped({ name: BEAR.name, seat: 1 }, true);
  });

  test('a lost clash does not', () => {
    const g = lullaby('Island');
    g.expect.tapped({ name: BEAR.name, seat: 1 }, false);
  });
});

describe('Scattering Stroke', () => {
  test("a won clash adds {C} for the countered spell's mana value, its X counted, at the caster's next main phase", () => {
    let b = scenario({ seats: 3 });
    for (const def of DEFINED) b = b.define(def);
    const g = b
      .seat(0)
      .library(RELIC.name, ...LIBRARY)
      .hand(STROKE.name)
      .battlefield('Island')
      .seat(1)
      .library(...LIBRARY)
      .hand(BURST.name)
      .battlefield('Island', 'Island', 'Island', 'Island')
      .seat(2)
      .library(...LIBRARY)
      .at('precombatMain', { active: 1 })
      .build();
    g.act(1).cast(BURST.name, { x: 3, pay: true });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).cast(STROKE.name, { pay: true, targets: [BURST.name] });
    g.passAll();
    g.act(0).chooseOption('seat:1');
    g.passAll();
    g.act(1).decline();
    g.act(0).decline();
    g.passAll();
    g.expect.zone(BURST.name, 'graveyard', { seat: 1 });
    // Seat 2's turn comes first; the mana is added in seat 0's own precombat main phase.
    g.advanceTo('end', { attack: false });
    g.advanceTo('upkeep', { attack: false });
    g.advanceTo('end', { attack: false });
    g.advanceTo('upkeep', { attack: false });
    g.advanceTo('precombatMain', { attack: false });
    g.passAll();
    g.expect.pending('confirmOptional', 0);
    g.act(0).accept();
    g.expect.pool(0, { C: 4 });
  });
});

describe('Gomazoa', () => {
  test('it and the creature it blocks go into their owners libraries', () => {
    const g = game(3)
      .seat(0)
      .battlefield(GOMAZOA.name)
      .seat(1)
      .battlefield(BEAR.name)
      .at('beginningOfCombat', { active: 1 })
      .build();
    g.playCombat({
      attack: [{ attacker: BEAR.name, target: { player: 0 } }],
      block: [{ blocker: GOMAZOA.name, attacker: BEAR.name }],
      until: 'declareBlockers',
    });
    g.act(1).pass();
    g.act(2).pass();
    g.act(0).activate(GOMAZOA.name);
    g.passAll();
    g.expect.zone(GOMAZOA.name, 'battlefield', { seat: 0, count: 0 });
    g.expect.zone(BEAR.name, 'battlefield', { seat: 1, count: 0 });
    g.expect.librarySize(0, 6);
    g.expect.librarySize(1, 6);
    g.expect.librarySize(2, 5);
  });

  test('with no block only the creature itself goes', () => {
    const g = game(3)
      .seat(0)
      .battlefield(GOMAZOA.name)
      .seat(1)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(GOMAZOA.name);
    g.passAll();
    g.expect.librarySize(0, 6);
    g.expect.zone(BEAR.name, 'battlefield', { seat: 1, count: 1 });
  });
});

describe('Trade Secrets', () => {
  test('the targeted opponent decides whether the draws happen again', () => {
    const g = game(3)
      .seat(0)
      .hand(SECRETS.name)
      .battlefield('Island')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SECRETS.name, { pay: true, targets: [{ player: 2 }] });
    g.passAll();
    g.act(0).chooseX(1);
    g.passAll();
    g.expect.handSize(2, 2);
    g.expect.handSize(0, 1);
    g.expect.pending('confirmOptional', 2);
    g.act(2).accept();
    g.passAll();
    g.act(0).chooseX(0);
    g.passAll();
    g.expect.handSize(2, 4);
    g.act(2).decline();
    g.passAll();
    g.expect.handSize(2, 4);
    g.expect.handSize(0, 1);
  });
});

describe('Jötun Grunt', () => {
  const upkeep = (mine: readonly string[], theirs: readonly string[]) => {
    let b = game(3).seat(0).battlefield(GRUNT.name);
    for (const card of mine) b = b.graveyard(card);
    b = b.seat(1);
    for (const card of theirs) b = b.graveyard(card);
    const g = b.at('end', { active: 2 }).build();
    g.advanceTo('upkeep');
    g.passAll();
    return g;
  };

  test('two cards of one graveyard go to the bottom of their owner library', () => {
    const g = upkeep(['Forest'], ['Swamp', 'Plains', 'Island']);
    g.expect.pending('chooseCards', 0);
    // A graveyard with one card holds no pair, so its card is not offered.
    const asked = g.state.pending;
    expect(asked?.kind === 'chooseCards' ? asked.legal.length : 0).toBe(3);
    g.act(0).chooseCards({ name: 'Swamp', seat: 1, zone: 'graveyard' });
    // The second card is of the same graveyard.
    g.act(0).chooseCards({ name: 'Plains', seat: 1, zone: 'graveyard' });
    g.passAll();
    g.expect.librarySize(1, 7);
    g.expect.zone('Island', 'graveyard', { seat: 1, count: 1 });
    g.expect.zone(GRUNT.name, 'battlefield', { seat: 0, count: 1 });
    g.expect.counters(GRUNT.name, { age: 1 });
  });

  test('naming no card declines and it is sacrificed', () => {
    const g = upkeep([], ['Swamp', 'Plains']);
    g.act(0).chooseCards();
    g.passAll();
    g.expect.zone(GRUNT.name, 'graveyard', { seat: 0, count: 1 });
    g.expect.librarySize(1, 5);
  });

  test('one card in each graveyard is no pair: it is sacrificed without a question', () => {
    const g = upkeep(['Forest'], ['Swamp']);
    g.expect.zone(GRUNT.name, 'graveyard', { seat: 0, count: 1 });
  });
});
