// Fallout deck keywords (group "keywords"): the REAL Oracle text of Elder Arthur Maxson, Colonel Autumn, Aradesh, the Founder, Ruthless Radrat and Thrill-Kill Disciple goes
// through the grammar as a card with no override, is defined in an engine scenario and played through applyAction. Pins: CR 702.149a-b (Training), CR 702.110a-b (Exploit),
// CR 702.154 (Enlist), CR 702.157a (Squad), CR 613.1f (granting abilities).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const BEARS = 'Grizzly Bears'; // 2/2
const FILLER = Array.from({ length: 12 }, () => 'Plains');

const ARTHUR = parsed(
  'Elder Arthur Maxson',
  'Legendary Creature — Human Knight',
  'Creature tokens you control have training. (Whenever a creature token you control attacks with another creature with greater power, put a +1/+1 counter on that token.)\nBlind Betrayal — Sacrifice another creature: ~ gains indestructible until end of turn.',
  { manaCost: '{1}{W}{B}', colors: ['W', 'B'], power: '4', toughness: '2' },
);
const MAKER = parsed(
  'SYNTHETIC Fallout Token Maker',
  'Creature — Human',
  'When ~ enters, create a 1/1 white Soldier creature token with haste.',
  { manaCost: '{W}', colors: ['W'], power: '1', toughness: '1' },
);

describe('Elder Arthur Maxson: "Creature tokens you control have training."', () => {
  test('is valid', () => {
    expect(validateCard(ARTHUR)).toEqual([]);
  });

  const play = (attackers: readonly string[]) => {
    const g = scenario()
      .define(ARTHUR)
      .define(MAKER)
      .seat(0)
      .hand(MAKER.name)
      .battlefield(ARTHUR.name, BEARS, 'Llanowar Elves', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast(MAKER.name, { pay: true });
    g.passAll();
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack(attackers.map((name) => ({ name, zone: 'battlefield' as const })));
    return g;
  };
  const tokenCounters = (g: ReturnType<typeof play>) =>
    g.find({ name: 'Soldier', zone: 'battlefield', seat: 0 })[0]?.counters['+1/+1'] ?? 0;

  test('a token attacking with a creature of greater power gets a +1/+1 counter (CR 702.149a)', () => {
    const g = play(['Soldier', BEARS]);
    g.passAll();
    expect(tokenCounters(g)).toBe(1);
  });

  test('a token attacking alone, or with a creature of no greater power, gets none', () => {
    const alone = play(['Soldier']);
    alone.passAll();
    expect(tokenCounters(alone)).toBe(0);
    const g = play(['Soldier', 'Llanowar Elves']);
    g.passAll();
    expect(tokenCounters(g)).toBe(0);
  });

  test('a nontoken creature gets no training from it', () => {
    const g = play([BEARS, ARTHUR.name]);
    g.passAll();
    expect(g.find({ name: BEARS, zone: 'battlefield', seat: 0 })[0]?.counters['+1/+1'] ?? 0).toBe(
      0,
    );
  });
});

const AUTUMN = parsed(
  'Colonel Autumn',
  'Legendary Creature — Human Soldier',
  'Lifelink\nExploit (When this creature enters, you may sacrifice a creature.)\nOther legendary creatures you control have exploit.\nWhenever a creature you control exploits a creature, put a +1/+1 counter on each creature you control.',
  { manaCost: '{1}{W}{B}', colors: ['W', 'B'], power: '2', toughness: '3' },
);
const LEGEND = parsed('SYNTHETIC Fallout Legend', 'Legendary Creature — Human', 'Vigilance', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});

const PLAIN = parsed('SYNTHETIC Fallout Plain', 'Creature — Human', 'Vigilance', {
  manaCost: '{W}',
  colors: ['W'],
  power: '1',
  toughness: '1',
});

describe('Colonel Autumn: exploit given to other legendary creatures, and a counter on each creature when one of yours exploits', () => {
  test('is valid', () => {
    expect(validateCard(AUTUMN)).toEqual([]);
  });

  const play = (hand: string, ...battlefield: string[]) =>
    scenario({ seats: 3 })
      .define(AUTUMN)
      .define(LEGEND)
      .define(PLAIN)
      .seat(0)
      .hand(hand)
      .battlefield(...battlefield, 'Plains', 'Swamp', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  const counters = (g: ReturnType<typeof play>, name: string) =>
    g.find({ name, zone: 'battlefield', seat: 0 })[0]?.counters['+1/+1'] ?? 0;

  test('another legendary creature has exploit: it may sacrifice a creature as it enters, and each creature of the controller gets a counter', () => {
    const g = play(LEGEND.name, AUTUMN.name, BEARS);
    g.act(0).cast(LEGEND.name, { pay: true });
    g.passAll(); // the spell resolves; the granted exploit triggers
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents(BEARS);
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.passAll(); // Colonel Autumn's trigger
    expect(counters(g, AUTUMN.name)).toBe(1);
    expect(counters(g, LEGEND.name)).toBe(1);
    g.expect.invariants();
  });

  test('declining the sacrifice exploits nothing: no counters', () => {
    const g = play(LEGEND.name, AUTUMN.name, BEARS);
    g.act(0).cast(LEGEND.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).decline();
    g.passAll();
    expect(counters(g, AUTUMN.name)).toBe(0);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
  });

  test('a nonlegendary creature is given no exploit', () => {
    const g = play(PLAIN.name, AUTUMN.name, BEARS);
    g.act(0).cast(PLAIN.name, { pay: true });
    g.passAll();
    g.expect.stack([]);
    g.expect.pending('priority', 0);
  });

  test("Colonel Autumn's own exploit counts: the counter goes on her too", () => {
    const g = play(AUTUMN.name, BEARS);
    g.act(0).cast(AUTUMN.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).accept();
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    expect(counters(g, AUTUMN.name)).toBe(1);
  });
});

const RADRAT = parsed(
  'Ruthless Radrat',
  'Creature — Rat Mutant',
  "Squad—Exile four cards from your graveyard. (As an additional cost to cast this spell, you may pay its squad cost any number of times. When this creature enters, create that many tokens that are copies of it.)\nMenace (This creature can't be blocked except by two or more creatures.)",
  { manaCost: '{1}{B}{B}', colors: ['B'], power: '2', toughness: '2' },
);
const DISCIPLE = parsed(
  'Thrill-Kill Disciple',
  'Creature — Human Mercenary',
  'Squad—{1}, Discard a card. (As an additional cost to cast this spell, you may pay its squad cost any number of times. When this creature enters, create that many tokens that are copies of it.)\nWhen this creature dies, create a Junk token.',
  { manaCost: '{2}{R}', colors: ['R'], power: '3', toughness: '2' },
);

describe('Ruthless Radrat: "Squad—Exile four cards from your graveyard."', () => {
  test('is valid', () => {
    expect(validateCard(RADRAT)).toEqual([]);
  });

  const play = (graveyard: number) => {
    return scenario({ seats: 3 })
      .define(RADRAT)
      .seat(0)
      .hand(RADRAT.name)
      .battlefield('Swamp', { count: 3 })
      .graveyard(...Array.from({ length: graveyard }, () => BEARS))
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
  };
  const rats = (g: ReturnType<typeof play>) =>
    g.find({ name: RADRAT.name, zone: 'battlefield', seat: 0 });

  test('the question is capped by the cards of the graveyard: eight cards allow two payments', () => {
    const g = play(9);
    g.act(0).cast(RADRAT.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`pending ${d?.kind}`);
    expect(d.purpose).toBe('squad');
    expect(d.max).toBe(2);
  });

  test('with a card to spare the caster chooses which eight to exile', () => {
    const g = play(9);
    g.act(0).cast(RADRAT.name, { squads: 2 });
    g.act(0).payAuto();
    const ask = g.state.pending;
    if (ask?.kind !== 'chooseCards') throw new Error(`pending ${ask?.kind}`);
    expect(ask.min).toBe(8);
  });

  test('paying it twice exiles eight cards and makes two token copies', () => {
    const g = play(8);
    g.act(0).cast(RADRAT.name, { squads: 2 });
    g.act(0).payAuto();
    expect(g.find({ name: BEARS, zone: 'graveyard', seat: 0 })).toHaveLength(0);
    expect(g.find({ name: BEARS, zone: 'exile' })).toHaveLength(8);
    g.passAll();
    g.passAll();
    expect(rats(g)).toHaveLength(3);
    expect(rats(g).filter((o) => o.token !== null)).toHaveLength(2);
    g.expect.invariants();
  });

  test('with fewer than four cards in the graveyard it is not asked and casts normally', () => {
    const g = play(3);
    g.act(0).cast(RADRAT.name, { pay: true });
    g.passAll();
    expect(rats(g)).toHaveLength(1);
    expect(g.find({ name: BEARS, zone: 'graveyard', seat: 0 })).toHaveLength(3);
  });
});

describe('Thrill-Kill Disciple: "Squad—{1}, Discard a card."', () => {
  test('is valid', () => {
    expect(validateCard(DISCIPLE)).toEqual([]);
  });

  const play = () =>
    scenario({ seats: 3 })
      .define(DISCIPLE)
      .seat(0)
      .hand(DISCIPLE.name, BEARS, 'Llanowar Elves', 'Typhoid Rats')
      .battlefield('Mountain', { count: 5 })
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();

  test('the question allows as many payments as mana ({1} each) and cards allow', () => {
    const g = play();
    g.act(0).cast(DISCIPLE.name);
    const d = g.state.pending;
    if (d?.kind !== 'chooseX') throw new Error(`pending ${d?.kind}`);
    // {2}{R} plus {1} each time: 5 lands pay it twice; three other cards would pay three discards.
    expect(d.max).toBe(2);
  });

  test('paying it twice costs {1} and a discarded card each time, and makes two token copies', () => {
    const g = play();
    g.act(0).cast(DISCIPLE.name, { squads: 2 });
    g.act(0).payAuto();
    // The two discards are chosen from the three other cards of the hand.
    const ask = g.state.pending;
    if (ask?.kind !== 'chooseCards') throw new Error(`pending ${ask?.kind}`);
    expect(ask.min).toBe(2);
    g.act(0).chooseCards(BEARS, 'Llanowar Elves');
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 0 });
    g.passAll();
    g.passAll();
    const all = g.find({ name: DISCIPLE.name, zone: 'battlefield', seat: 0 });
    expect(all).toHaveLength(3);
    expect(all.filter((o) => o.token !== null)).toHaveLength(2);
    g.expect.invariants();
  });

  test('when it dies it creates a Junk token', () => {
    const g = scenario({ seats: 3 })
      .define(DISCIPLE)
      .seat(0)
      .hand('Lightning Bolt')
      .battlefield(DISCIPLE.name, 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain')
      .build();
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [DISCIPLE.name] });
    g.passAll();
    g.passAll();
    g.expect.zone(DISCIPLE.name, 'graveyard', { seat: 0 });
    expect(g.find({ name: 'Junk', zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });
});

const ARADESH = parsed(
  'Aradesh, the Founder',
  'Legendary Creature — Human Soldier',
  "Enlist (As this creature attacks, you may tap a nonattacking creature you control without summoning sickness. When you do, add its power to this creature's until end of turn.)\nWhenever a creature you control attacks, if it enlisted a creature this combat, the creature that attacked gains double strike until end of turn. If that creature's power is 4 or greater, draw a card.",
  { manaCost: '{2}{W}', colors: ['W'], power: '1', toughness: '4' },
);
const ANGEL = 'Serra Angel'; // 4/4

describe('Aradesh, the Founder: Enlist and "if it enlisted a creature this combat"', () => {
  test('is valid', () => {
    expect(validateCard(ARADESH)).toEqual([]);
  });

  const play = (seats: 2 | 3 = 2) => {
    const b = scenario({ seats })
      .define(ARADESH)
      .seat(0)
      .battlefield(ARADESH.name, BEARS, ANGEL)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER);
    if (seats === 3) b.seat(2).library(...FILLER);
    const g = b.at('precombatMain', { active: 0 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    return g;
  };
  const legalOf = (g: ReturnType<typeof play>) => {
    const d = g.state.pending;
    return d?.kind === 'choosePermanent' && d.purpose === 'enlist' ? d.legal : null;
  };

  // Both abilities trigger as the attack is declared (the linked "when you do" of Enlist and Aradesh's own): Aradesh's goes on the stack first, so Enlist's +X/+0 resolves first
  // and the power it reads for "4 or greater" includes it (CR 603.3b).
  const resolveTriggers = (g: ReturnType<typeof play>) => {
    const d = g.state.pending;
    if (d?.kind === 'orderTriggers') {
      const own = d.triggers.findIndex((t) => t.abilityIndex === 1);
      g.act(0).orderTriggers(own, own === 0 ? 1 : 0);
    }
    g.passAll();
    g.passAll();
  };

  test('attacking asks which creature to enlist: only untapped creatures not attacking are offered (CR 702.154a)', () => {
    const g = play();
    g.act(0).attack([ARADESH.name, BEARS]);
    g.expect.pending('choosePermanent', 0);
    expect(legalOf(g)).toEqual([g.id(ANGEL)]);
    g.expect.combat(null);
  });

  test('enlisting the Angel: it is tapped, Aradesh gets +4/+0 and double strike, and its controller draws (power 5)', () => {
    const g = play();
    g.act(0).attack(ARADESH.name);
    expect(legalOf(g)).toEqual(expect.arrayContaining([g.id(BEARS), g.id(ANGEL)]));
    g.act(0).choosePermanents(ANGEL);
    g.expect.tapped(ANGEL, true);
    resolveTriggers(g);
    g.expect.pt(ARADESH.name, 5, 4);
    g.expect.derived(ARADESH.name, { keywords: ['enlist', 'doubleStrike'] });
    g.expect.handSize(0, 1);
    g.expect.invariants();
  });

  test('enlisting the Bears: +2/+0 and double strike, but power 3 draws nothing', () => {
    const g = play();
    g.act(0).attack(ARADESH.name);
    g.act(0).choosePermanents(BEARS);
    resolveTriggers(g);
    g.expect.pt(ARADESH.name, 3, 4);
    g.expect.derived(ARADESH.name, { keywords: ['enlist', 'doubleStrike'] });
    g.expect.handSize(0, 0);
  });

  test('choosing none attacks as usual: no enlist, no double strike, no card', () => {
    const g = play();
    g.act(0).attack(ARADESH.name);
    g.act(0).choosePermanents();
    g.passAll();
    g.expect.pt(ARADESH.name, 1, 4);
    g.expect.derived(ARADESH.name, { keywords: ['enlist'] });
    g.expect.handSize(0, 0);
    g.expect.noEvent({ kind: 'enlisted' });
  });

  test('another attacker that did not enlist does not make Aradesh trigger (CR 603.4)', () => {
    const g = play(3);
    g.act(0).attack([ARADESH.name, BEARS], { player: 1 });
    g.act(0).choosePermanents();
    g.passAll();
    g.expect.derived(BEARS, { keywords: [] });
    g.expect.handSize(0, 0);
  });
});
