// Klingon Fury deck (issue 77): the engine plays what the grammar reads. The texts are the real wording under SYNTHETIC names.
// Pins: CR 611.3a (continuous effects from a static ability), CR 613.4c, CR 702.11 (Hexproof), CR 302.6.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const FILLER = ['Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest', 'Forest'] as const;

describe('K\'Vort-Class Raider: "During your turn, ~ and creatures you control have hexproof."', () => {
  const RAIDER = parsed(
    'SYNTHETIC Raid Ship',
    'Artifact Creature — Spacecraft',
    'During your turn, ~ and creatures you control have hexproof.',
    { manaCost: '{1}{R}', power: '2', toughness: '2', colors: ['R'] },
  );
  const build = (active: 0 | 1) =>
    scenario()
      .define(RAIDER)
      .seat(0)
      .battlefield(RAIDER.name, 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves')
      .library(...FILLER)
      .at('precombatMain', { active })
      .build();

  test("the source and the creatures its controller controls have hexproof on that player's turn only", () => {
    const mine = build(0);
    mine.expect.derived(RAIDER.name, { keywords: ['hexproof'] });
    mine.expect.derived('Grizzly Bears', { keywords: ['hexproof'] });
    mine.expect.derived('Llanowar Elves', { keywords: [] });
    const theirs = build(1);
    theirs.expect.derived(RAIDER.name, { keywords: [] });
    theirs.expect.derived('Grizzly Bears', { keywords: [] });
  });
});

describe('Own the Day: "Untap all creatures that attacked this turn." (CR 508.1, 508.4, 608.2c)', () => {
  const DAY = parsed(
    'SYNTHETIC Seize Dawn',
    'Sorcery',
    'Untap all creatures that attacked this turn.',
    {
      manaCost: '{R}',
      colors: ['R'],
    },
  );
  const build = () =>
    scenario()
      .define(DAY)
      .seat(0)
      .battlefield('Grizzly Bears', 'Mountain')
      .hand(DAY.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves', { tapped: true })
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('untaps the creatures that attacked, not the ones that did not, whoever controls them', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Grizzly Bears');
    g.advanceTo('postcombatMain');
    g.expect.tapped('Grizzly Bears', true);
    g.act(0).cast(DAY.name, { pay: true });
    g.passAll();
    g.expect.tapped('Grizzly Bears', false);
    g.expect.tapped('Llanowar Elves', true);
  });

  test('before any attack it untaps nothing', () => {
    const g = build();
    g.act(0).cast(DAY.name, { pay: true });
    g.passAll();
    g.expect.tapped('Llanowar Elves', true);
  });
});

describe('Own the Day: "~ costs {1} less to cast for each opponent you attacked this turn." (CR 508.1b, 508.6, 601.2f)', () => {
  const DAY = parsed(
    'SYNTHETIC Dawn Rush',
    'Sorcery',
    '~ costs {1} less to cast for each opponent you attacked this turn.\nUntap all creatures that attacked this turn.',
    { manaCost: '{2}{R}', colors: ['R'] },
  );
  const build = () =>
    scenario()
      .define(DAY)
      .seat(0)
      .battlefield('Grizzly Bears', 'Mountain', 'Mountain')
      .hand(DAY.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const canCast = (g: ReturnType<typeof build>) =>
    g.legalActions(0).some((a) => a.kind === 'castSpell' && a.object === g.id(DAY.name));

  test('two lands do not pay for it before attacking, and do after attacking the opponent', () => {
    const g = build();
    expect(canCast(g)).toBe(false);
    g.advanceTo('declareAttackers');
    g.act(0).attack('Grizzly Bears');
    g.advanceTo('postcombatMain');
    g.act(0).cast(DAY.name, { pay: true });
    g.passAll();
    g.expect.tapped('Mountain[0]', true);
    g.expect.tapped('Mountain[0]', true);
  });
});

describe('World at War: "After the second main phase this turn, there\'s an additional combat phase followed by an additional main phase." (CR 500.8, 505.1a)', () => {
  const WAR = parsed(
    'SYNTHETIC Second Charge',
    'Sorcery',
    "After the second main phase this turn, there's an additional combat phase followed by an additional main phase. At the beginning of that combat, untap all creatures that attacked this turn.",
    { manaCost: '{2}{R}', colors: ['R'] },
  );
  const build = () =>
    scenario()
      .define(WAR)
      .seat(0)
      .battlefield('Grizzly Bears', 'Mountain', 'Mountain', 'Mountain')
      .hand(WAR.name)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('cast in the first main phase, the added combat and main phase come after the second main phase, and the attackers untap as it begins', () => {
    const g = build();
    g.act(0).cast(WAR.name, { pay: true });
    g.passAll();
    const steps: string[] = [];
    let attacks = 0;
    for (let i = 0; i < 60 && g.state.turn.step !== 'end'; i += 1) {
      const last = steps[steps.length - 1];
      if (last !== g.state.turn.step) steps.push(g.state.turn.step);
      if (g.state.pending?.kind === 'declareAttackers') {
        attacks += 1;
        if (attacks === 1) g.act(0).attack('Grizzly Bears');
        else {
          g.expect.tapped('Grizzly Bears', false);
          g.act(0).attack([]);
        }
      } else g.passAll();
    }
    expect(attacks).toBe(2);
    // the turn's own combat, then its second main phase, and only then the added combat and main phase
    expect(steps.filter((s) => s === 'beginningOfCombat')).toHaveLength(2);
    expect(steps.filter((s) => s === 'postcombatMain')).toHaveLength(2);
    expect(steps.indexOf('postcombatMain')).toBeLessThan(steps.lastIndexOf('beginningOfCombat'));
    g.expect.invariants();
  });

  test('cast in the second main phase, the added combat and main phase follow it at once', () => {
    const g = build();
    g.advanceTo('postcombatMain');
    g.act(0).cast(WAR.name, { pay: true });
    g.passAll();
    const steps: string[] = [];
    for (let i = 0; i < 60 && g.state.turn.step !== 'end'; i += 1) {
      const last = steps[steps.length - 1];
      if (last !== g.state.turn.step) steps.push(g.state.turn.step);
      if (g.state.pending?.kind === 'declareAttackers') g.act(0).attack([]);
      else g.passAll();
    }
    expect(steps).toEqual([
      'postcombatMain',
      'beginningOfCombat',
      'declareAttackers',
      'endOfCombat',
      'postcombatMain',
    ]);
  });
});

describe('Kang: goaded "for as long as you control ~" and "one or more goaded creatures attack" (CR 701.15, 611.2b, 603.2c)', () => {
  const KANG = parsed(
    'SYNTHETIC Suspicious Captain',
    'Legendary Creature — Alien Officer',
    [
      'When ~ enters, choose target creature an opponent controls. ~ and that creature are goaded for as long as you control ~.',
      'Whenever one or more goaded creatures attack, put a +1/+1 counter on target creature you control.',
    ].join('\n'),
    { manaCost: '{3}{R}', power: '4', toughness: '4', colors: ['R'] },
  );
  const build = () =>
    scenario()
      .define(KANG)
      .seat(0)
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain')
      .hand(KANG.name)
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves')
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const goads = (g: ReturnType<typeof build>) =>
    g.state.continuousEffects.filter((e) => e.change.kind === 'goaded');

  test('Kang and the chosen creature are goaded by their controller for as long as they control Kang', () => {
    const g = build();
    g.act(0).cast(KANG.name, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.passAll();
    const made = goads(g);
    expect(made.length).toBe(2);
    expect(
      made.every((e) => typeof e.until === 'object' && e.until.kind === 'whileControlling'),
    ).toBe(true);
    g.expect.invariants();
  });

  test("a goaded creature attacking puts a +1/+1 counter on a creature Kang's controller controls", () => {
    const g = build();
    g.act(0).cast(KANG.name, { pay: true });
    g.passAll();
    g.act(0).pass();
    g.passAll();
    g.advanceTo('declareAttackers', { turn: 'next', attack: false });
    const d = g.state.pending;
    if (d?.kind !== 'declareAttackers') throw new Error('expected a declare attackers decision');
    expect(d.mustAttack.length).toBe(1);
    g.act(1).attack('Llanowar Elves');
    g.passAll();
    g.expect.counters(KANG.name, { '+1/+1': 1 });
  });
});

describe('Sword of Light and Shadow: "you gain 3 life and you may return up to one target creature card from your graveyard to your hand." (CR 608.2d, 603.5)', () => {
  const SWORD = parsed(
    'SYNTHETIC Light Blade',
    'Artifact — Equipment',
    [
      'Equipped creature gets +2/+2 and has protection from white and from black.',
      'Whenever equipped creature deals combat damage to a player, you gain 3 life and you may return up to one target creature card from your graveyard to your hand.',
      'Equip {2}',
    ].join('\n'),
    { manaCost: '{3}' },
  );
  const build = () =>
    scenario()
      .define(SWORD)
      .seat(0)
      .battlefield(SWORD.name, 'Grizzly Bears', 'Mountain', 'Mountain')
      .graveyard('Llanowar Elves')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const swing = (g: ReturnType<typeof build>) => {
    const equip = g
      .legalActions(0)
      .find((a) => a.kind === 'activate' && a.object === g.id(SWORD.name));
    if (equip?.kind !== 'activate') throw new Error('expected an equip action');
    g.act(0).activate(SWORD.name, { ability: equip.abilityIndex }).targets(['Grizzly Bears']).pay();
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Grizzly Bears');
    for (let i = 0; i < 12 && g.state.pending?.kind !== 'targets'; i += 1) g.pass();
    g.act(0).chooseTargets({ name: 'Llanowar Elves' });
  };

  test('combat damage gains 3 life and the creature card can come back', () => {
    const g = build();
    swing(g);
    g.passAll();
    g.act(0).accept();
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone('Llanowar Elves', 'hand', { seat: 0 });
    g.expect.invariants();
  });

  test('declining the return still gains the life', () => {
    const g = build();
    swing(g);
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.life(0, 43);
    g.expect.zone('Llanowar Elves', 'graveyard', { seat: 0 });
  });
});

describe('The Beacon of Kahless: "Choose a color. Add an amount of mana of that color equal to the number of opponents you attacked this turn." (CR 605.3b, 508.1b, 508.6)', () => {
  const BEACON = parsed(
    'SYNTHETIC Beacon',
    'Legendary Artifact',
    '{T}: Add one mana of any color.\nBattlefront — {T}: Choose a color. Add an amount of mana of that color equal to the number of opponents you attacked this turn.',
    { manaCost: '{2}{R}', colors: ['R'] },
  );
  const build = () =>
    scenario()
      .define(BEACON)
      .seat(0)
      .battlefield(BEACON.name, 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('adds one mana of the chosen color for the opponent attacked', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Grizzly Bears');
    g.advanceTo('postcombatMain');
    g.act(0).tapForMana(BEACON.name, { ability: 1, color: 'R' });
    g.expect.pool(0, 'R');
  });

  test('offers no color before an opponent was attacked this turn (no mana would be made)', () => {
    const g = build();
    expect(() => g.act(0).tapForMana(BEACON.name, { ability: 1, color: 'R' })).toThrow(
      /cannot make R mana/,
    );
  });
});

describe('Rite of Ascension (shape): "Whenever you attack, for each opponent you attacked this turn, create a tapped and attacking 2/1 token." (CR 508.1b, 508.4, 111.4)', () => {
  // SYNTHETIC: Goblin Warrior stands in for Klingon Warrior, a creature type the Comprehensive Rules the project follows do not list yet.
  const RITE = parsed(
    'SYNTHETIC Rite',
    'Enchantment',
    'Whenever you attack, for each opponent you attacked this turn, create a tapped and attacking 2/1 red Goblin Warrior creature token with haste.',
    { manaCost: '{2}{R}{W}' },
  );
  const build = () =>
    scenario()
      .define(RITE)
      .seat(0)
      .battlefield(RITE.name, 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('one opponent attacked makes one token that is tapped and attacking', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Grizzly Bears');
    g.passAll();
    const tokens = Object.values(g.state.objects).filter(
      (o) => o.zone === 'battlefield' && o.token !== null && o.token !== undefined,
    );
    expect(tokens.length).toBe(1);
    expect(tokens[0]?.tapped).toBe(true);
    expect(g.state.combat?.attackers.length).toBe(2);
    g.expect.invariants();
  });
});

describe("Alexander, Ship's Fool: reveal, draw, then damage to a random opponent (CR 701.20a, 120.3, 202.3, 608.2c)", () => {
  const ALEX = parsed(
    'SYNTHETIC Alexander',
    'Legendary Creature — Human Child',
    '{T}: Each player reveals the top card of their library, then draws a card. ~ deals X damage to a random opponent, where X is the greatest mana value among cards revealed this way.',
    { manaCost: '{2}{R}', colors: ['R'], power: '2', toughness: '2' },
  );
  test('deals damage equal to the greatest mana value revealed, to the only opponent', () => {
    const g = scenario()
      .define(ALEX)
      .seat(0)
      .battlefield(ALEX.name)
      .library('Forest', 'Forest', 'Forest')
      .seat(1)
      .library('Grizzly Bears', 'Forest', 'Forest')
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate(ALEX.name);
    g.passAll();
    g.expect.life(1, 40 - 2);
  });
});

describe('Grilka, Widowed Warrior: the stolen creature gains haste and a combat damage trigger for the turn (CR 611.2a, 613.1f, 508.1, 510.2, 111.4)', () => {
  const GRILKA = parsed(
    'SYNTHETIC Grilka',
    'Legendary Creature — Human Warrior',
    'When ~ enters, gain control of target creature an opponent controls until end of turn. Untap it. Until end of turn, it gains trample, haste, and "Whenever ~ deals combat damage to a player, create that many tapped Treasure tokens."',
    { manaCost: '{1}{R}', colors: ['R'], power: '2', toughness: '2' },
  );
  test('the creature attacks at once and makes tapped Treasure tokens for the damage it deals', () => {
    const g = scenario()
      .define(GRILKA)
      .seat(0)
      .hand(GRILKA.name)
      .battlefield('Mountain', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield('Grizzly Bears')
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(GRILKA.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Grizzly Bears');
    g.advanceTo('combatDamage');
    g.passAll();
    g.expect.life(1, 40 - 2);
    g.expect.zone('Treasure', 'battlefield', { seat: 0, count: 2 });
    g.expect.tapped('Treasure[0]');
  });
});

describe('Concerted Effort: creatures you control gain the keywords one of them has until end of turn (CR 702.9, 702.14, 702.16, 611.2a, 611.2c)', () => {
  const EFFORT = parsed(
    'SYNTHETIC Effort',
    'Enchantment',
    'At the beginning of each upkeep, creatures you control gain flying until end of turn if a creature you control has flying. The same is true for fear, first strike, double strike, landwalk, protection, trample, and vigilance.',
    { manaCost: '{2}{W}{W}', colors: ['W'] },
  );
  const SWAMPWALKER = parsed(
    'SYNTHETIC Swampwalker',
    'Creature — Zombie',
    'Swampwalk\nProtection from red',
    { manaCost: '{1}{B}', colors: ['B'], power: '1', toughness: '1' },
  );
  test('a creature without flying gains it when another creature you control has it, and not otherwise', () => {
    const g = scenario()
      .define(EFFORT)
      .seat(0)
      .battlefield(EFFORT.name, 'Serra Angel', 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .battlefield('Llanowar Elves')
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['flying', 'vigilance'] });
    g.expect.derived('Llanowar Elves', { keywords: [] });
  });

  test('a landwalk and a protection are shared as the same land type and quality, and only what one of them has', () => {
    const g = scenario()
      .define(EFFORT)
      .define(SWAMPWALKER)
      .seat(0)
      .battlefield(EFFORT.name, SWAMPWALKER.name, 'Grizzly Bears')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('upkeep', { turn: 'next' });
    g.passAll();
    g.expect.derived('Grizzly Bears', { keywords: ['landwalk', 'protection'] });
  });
});

describe('Merciful Mandate: "If it\'s a combat phase, you may end the combat phase." (CR 724.2)', () => {
  const MANDATE = parsed(
    'SYNTHETIC Mandate',
    'Instant',
    "Untap all creatures you control. If it's a combat phase, you may end the combat phase.",
    { manaCost: '{1}{W}', colors: ['W'] },
  );
  const build = () =>
    scenario()
      .define(MANDATE)
      .seat(0)
      .hand(MANDATE.name)
      .battlefield('Grizzly Bears', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('ends the combat phase: the attacker leaves combat and the game goes to the second main phase', () => {
    const g = build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Grizzly Bears');
    g.act(0).cast(MANDATE.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.step('postcombatMain');
    g.expect.zone(MANDATE.name, 'exile', { seat: 0 });
  });

  test('exiles every object on the stack, the spell it answers included (CR 724.2b)', () => {
    const g = scenario()
      .define(MANDATE)
      .seat(0)
      .hand(MANDATE.name, 'Lightning Bolt')
      .battlefield('Grizzly Bears', 'Plains', 'Plains', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).attack('Grizzly Bears');
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [{ player: 1 }] });
    g.act(0).cast(MANDATE.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.expect.zone('Lightning Bolt', 'exile', { seat: 0 });
    g.expect.life(1, 40);
    g.expect.step('postcombatMain');
  });

  test('does nothing outside a combat phase (CR 724.2g)', () => {
    const g = build();
    g.act(0).cast(MANDATE.name, { pay: true });
    g.passAll();
    g.expect.step('precombatMain');
    g.expect.zone(MANDATE.name, 'graveyard', { seat: 0 });
  });
});
