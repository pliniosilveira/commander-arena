// Vampiric Bloodlust deck, group C: Kheru Mind-Eater, Kindred Charge and Mathas, Fiend Seeker. The wordings are the cards' own; the cards defined here are SYNTHETIC copies (a SYNTHETIC
// name, the words the grammar reads). The engine runs what is lowered, through applyAction. Rules cited are those the repository's own code already cites (CR 406.3, 607.2a, 611.2b).
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const EATER = parsed(
  'SYNTHETIC Parsed Mind Eater',
  'Creature — Vampire',
  'Menace\nWhenever this creature deals combat damage to a player, that player exiles a card from their hand face down.\nYou may look at cards exiled with this creature, and you may play lands and cast spells from among those cards.',
  { manaCost: '{2}{B}', colors: ['B'], power: '1', toughness: '3' },
);
const BLIND = parsed(
  'SYNTHETIC Parsed Blind Eater',
  'Creature — Vampire',
  'Whenever this creature deals combat damage to a player, that player exiles a card from their hand face down.',
  { manaCost: '{2}{B}', colors: ['B'], power: '1', toughness: '3' },
);
const LINKED = parsed(
  'SYNTHETIC Parsed Unseeing Eater',
  'Creature — Vampire',
  'Whenever this creature deals combat damage to a player, that player exiles a card from their hand face down.\nYou may play lands from among cards exiled with this creature.',
  { manaCost: '{2}{B}', colors: ['B'], power: '1', toughness: '3' },
);
const SCOUR = parsed(
  'SYNTHETIC Parsed Scour',
  'Instant',
  'Remove all counters from target creature.',
  {
    manaCost: '{U}',
    colors: ['U'],
  },
);
const STEAL = parsed('SYNTHETIC Parsed Steal', 'Instant', 'Gain control of target creature.', {
  manaCost: '{U}',
  colors: ['U'],
});
const KILL = parsed('SYNTHETIC Parsed Kill', 'Instant', 'Destroy target creature.', {
  manaCost: '{B}',
  colors: ['B'],
});
const CHARGE = parsed(
  'SYNTHETIC Parsed Kindred Charge',
  'Sorcery',
  "Choose a creature type. For each creature you control of the chosen type, create a token that's a copy of that creature. Those tokens gain haste. Exile them at the beginning of the next end step.",
  { manaCost: '{4}{R}{R}', colors: ['R'] },
);
const MATHAS = parsed(
  'SYNTHETIC Parsed Fiend Seeker',
  'Legendary Creature — Vampire',
  'Menace\nAt the beginning of your end step, put a bounty counter on target creature an opponent controls. For as long as that creature has a bounty counter on it, it has "When this creature dies, each opponent draws a card and gains 2 life."',
  { manaCost: '{R}{W}{B}', colors: ['B', 'R', 'W'], power: '3', toughness: '3' },
);
const FILLER = Array.from({ length: 12 }, () => 'Plains');

/** Seat 0 has the Mind Eater, seat 2 has `hand`; three seats. */
function eaterBoard(hand: readonly string[] = ['Grizzly Bears', 'Forest']): ScenarioGame {
  const b = scenario({ seats: 3 }).define(EATER).define(STEAL).define(KILL);
  for (let seat = 0; seat < 3; seat += 1)
    b.seat(seat)
      .library(...FILLER)
      .life(20);
  b.seat(0)
    .battlefield(EATER.name, 'Forest', 'Forest', 'Swamp')
    .seat(1)
    .battlefield('Island', 'Swamp')
    .hand(STEAL.name, KILL.name)
    .seat(2)
    .hand(...hand);
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

function hit(g: ScenarioGame): void {
  g.advanceTo('declareAttackers', { attack: false });
  g.act(0).declareAttackers([{ attacker: EATER.name, target: { player: 2 } }]);
  g.advanceTo('combatDamage');
  g.passAll();
}

const exiledName = (g: ScenarioGame, seat: number): string[] =>
  g.view(seat).exile.map((o) => o.name);

const BEAR = { name: 'Grizzly Bears', zone: 'exile' as const, seat: 2 };

describe('Kheru Mind-Eater', () => {
  test('three seats: the damaged player exiles a card face down that only the controller may look at', () => {
    const g = eaterBoard();
    hit(g);
    g.act(2).chooseCards('Grizzly Bears');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'exile');
    expect(exiledName(g, 0)).toEqual(['Grizzly Bears']);
    expect(exiledName(g, 1)).toEqual(['Face-down card']);
    expect(exiledName(g, 2)).toEqual(['Face-down card']);
  });

  test('the controller casts it and pays for it, on their own turn; nobody else may', () => {
    const g = eaterBoard();
    hit(g);
    g.act(2).chooseCards('Grizzly Bears');
    g.passAll();
    g.advanceTo('postcombatMain');
    g.expect.illegal(1, { cast: BEAR });
    g.act(0).cast(BEAR, { pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0 });
  });

  test('a land exiled with it is played as the land drop', () => {
    const g = eaterBoard();
    hit(g);
    g.act(2).chooseCards('Forest');
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).playLand({ name: 'Forest', zone: 'exile', seat: 2 });
    g.expect.zone('Forest', 'exile', { count: 0 });
  });

  test('the permission is gone with the creature, and the card stays face down', () => {
    const g = eaterBoard();
    hit(g);
    g.act(2).chooseCards('Grizzly Bears');
    g.passAll();
    g.advanceTo('postcombatMain');
    g.act(0).pass();
    g.act(1).cast(KILL.name, { pay: true, targets: [EATER.name] });
    g.passAll();
    g.expect.illegal(0, { cast: BEAR });
    expect(exiledName(g, 1)).toEqual(['Face-down card']);
  });

  test('a player who takes control of it may look and play; the old controller may still look, not play (CR 406.3)', () => {
    const g = eaterBoard();
    hit(g);
    g.act(2).chooseCards('Grizzly Bears');
    g.passAll();
    g.advanceTo('precombatMain', { turn: 'next', attack: false });
    g.act(1).cast(STEAL.name, { pay: true, targets: [EATER.name] });
    g.passAll();
    expect(exiledName(g, 1)).toEqual(['Grizzly Bears']);
    expect(exiledName(g, 0)).toEqual(['Grizzly Bears']);
  });

  test('with no words that let anyone look, nobody may look, the controller included (CR 406.3)', () => {
    const b = scenario({ seats: 3 }).define(BLIND);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(BLIND.name).seat(2).hand('Grizzly Bears', 'Forest');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: BLIND.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(2).chooseCards('Grizzly Bears');
    g.passAll();
    for (const seat of [0, 1, 2]) expect(exiledName(g, seat)).toEqual(['Face-down card']);
  });

  test('a permission to play that lets nobody look keeps the card unseen (CR 406.3)', () => {
    const b = scenario({ seats: 3 }).define(LINKED);
    for (let seat = 0; seat < 3; seat += 1) b.seat(seat).library(...FILLER);
    b.seat(0).battlefield(LINKED.name).seat(2).hand('Grizzly Bears', 'Forest');
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: LINKED.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.passAll();
    g.act(2).chooseCards('Grizzly Bears');
    g.passAll();
    for (const seat of [0, 1, 2]) expect(exiledName(g, seat)).toEqual(['Face-down card']);
  });

  test('a creature that has left before its trigger resolves links nothing and nobody may look or play', () => {
    const g = eaterBoard();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: EATER.name, target: { player: 2 } }]);
    g.advanceTo('combatDamage');
    g.act(0).pass();
    g.act(1).cast(KILL.name, { pay: true, targets: [EATER.name] });
    g.passAll();
    g.act(2).chooseCards('Grizzly Bears');
    g.passAll();
    for (const seat of [0, 1, 2]) expect(exiledName(g, seat)).toEqual(['Face-down card']);
    g.advanceTo('postcombatMain');
    g.expect.illegal(0, { cast: BEAR });
  });

  test('an empty hand exiles nothing', () => {
    const g = eaterBoard([]);
    hit(g);
    g.expect.life(2, 19);
    expect(exiledName(g, 0)).toEqual([]);
  });
});

/** Seat 0 has two Elves, one Bear and Charge. */
function chargeBoard(): ScenarioGame {
  const b = scenario({ seats: 3 }).define(CHARGE);
  for (let seat = 0; seat < 3; seat += 1)
    b.seat(seat)
      .library(...FILLER)
      .life(20);
  b.seat(0)
    .hand(CHARGE.name)
    .battlefield('Llanowar Elves', 'Llanowar Elves', 'Grizzly Bears')
    .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
    .seat(1)
    .battlefield('Llanowar Elves');
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

describe('Kindred Charge', () => {
  test('copies each creature you control of the chosen type, with haste, and exiles the copies at the next end step', () => {
    const g = chargeBoard();
    g.act(0).cast(CHARGE.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Elf');
    g.passAll();
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0, count: 4 });
    g.expect.zone('Grizzly Bears', 'battlefield', { seat: 0, count: 1 });
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 1, count: 1 });
    const tokens = g.view(0).battlefield.filter((o) => o.isToken);
    expect(tokens.map((t) => t.keywords.includes('haste'))).toEqual([true, true]);
    g.advanceTo('end');
    g.passAll();
    g.expect.zone('Llanowar Elves', 'battlefield', { seat: 0, count: 2 });
    g.expect.invariants();
  });
});

/** Seat 0 has Mathas; seats 1 and 2 have an Elf each, seat 0 a Bear and Kill. */
function mathasBoard(): ScenarioGame {
  const b = scenario({ seats: 3 }).define(MATHAS).define(KILL).define(STEAL).define(SCOUR);
  for (let seat = 0; seat < 3; seat += 1)
    b.seat(seat)
      .library(...FILLER)
      .life(20);
  b.seat(0)
    .hand(KILL.name, KILL.name, STEAL.name, SCOUR.name)
    .battlefield(MATHAS.name, 'Swamp', 'Swamp', 'Island')
    .seat(1)
    .battlefield('Grizzly Bears', 'Llanowar Elves')
    .seat(2)
    .battlefield('Llanowar Elves');
  return b.at('precombatMain', { active: 0, turn: 3 }).build();
}

function endStepBounty(g: ScenarioGame, seat: number, name: string): void {
  g.advanceTo('end');
  g.act(0).chooseTargets({ name, zone: 'battlefield', seat });
  g.passAll();
}

describe('Mathas, Fiend Seeker', () => {
  test('three seats: the creature with the counter gives each opponent of its controller a card and 2 life when it dies', () => {
    const g = mathasBoard();
    endStepBounty(g, 1, 'Grizzly Bears');
    g.expect.counters({ name: 'Grizzly Bears', zone: 'battlefield', seat: 1 }, { bounty: 1 });
    g.act(0).cast(`${KILL.name}[1]`, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    g.expect.life(0, 22);
    g.expect.life(2, 22);
    g.expect.life(1, 20);
  });

  test('the ability stays when Mathas has left the battlefield', () => {
    const g = mathasBoard();
    endStepBounty(g, 1, 'Grizzly Bears');
    g.act(0).cast(`${KILL.name}[1]`, { pay: true, targets: [MATHAS.name] });
    g.passAll();
    g.act(0).cast(KILL.name, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    g.expect.life(0, 22);
    g.expect.life(2, 22);
    g.expect.life(1, 20);
  });

  test('once the counter is gone the ability is gone for good', () => {
    const g = mathasBoard();
    endStepBounty(g, 1, 'Grizzly Bears');
    g.act(0).cast(SCOUR.name, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    g.act(0).cast(`${KILL.name}[1]`, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    for (const seat of [0, 1, 2]) g.expect.life(seat, 20);
  });

  test('a creature with no bounty counter gives nothing', () => {
    const g = mathasBoard();
    endStepBounty(g, 1, 'Grizzly Bears');
    g.act(0).cast(`${KILL.name}[1]`, {
      pay: true,
      targets: [{ name: 'Llanowar Elves', zone: 'battlefield', seat: 2 }],
    });
    g.passAll();
    for (const seat of [0, 1, 2]) g.expect.life(seat, 20);
  });

  test('the opponents are those of the controller as it died, not as it got the counter', () => {
    const g = mathasBoard();
    endStepBounty(g, 1, 'Grizzly Bears');
    g.act(0).cast(STEAL.name, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    g.act(0).cast(`${KILL.name}[1]`, { pay: true, targets: ['Grizzly Bears'] });
    g.passAll();
    g.expect.life(0, 20);
    g.expect.life(1, 22);
    g.expect.life(2, 22);
  });
});
