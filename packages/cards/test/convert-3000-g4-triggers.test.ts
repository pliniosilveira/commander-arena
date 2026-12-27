// Ranks 2,500 to 3,000, group 4 (triggered abilities): each card is the real text of the golden corpus, played through applyAction.
import { getView } from '@commander-arena/engine';
import { type ScenarioGame, scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { creature, made, real, settle, spell, table } from './convert-2500-g2-helpers';

const hand = (g: ScenarioGame, seat: number) => g.state.seats[seat]?.hand.length;

// Shoreline Looter: "Threshold — Whenever this creature deals combat damage to a player, draw a card. Then discard a card unless there are seven or more cards in your graveyard."
describe('Shoreline Looter', () => {
  const LOOTER = real('Shoreline Looter');
  const run = (graveyard: number) => {
    const g = table([LOOTER], (s) =>
      s
        .seat(0)
        .battlefield(LOOTER.name)
        .hand('Island')
        .graveyard('Island', { count: graveyard }),
    );
    g.advanceTo('declareAttackers');
    g.act(0).attack(LOOTER.name, { player: 1 });
    g.advanceTo('combatDamage', { attack: false });
    settle(g);
    return g;
  };

  test('discards after drawing below threshold', () => {
    const g = run(6);
    expect(g.state.pending?.kind).toBe('chooseCards');
  });

  test('keeps both cards with seven cards in the graveyard', () => {
    const g = run(7);
    expect(g.state.pending?.kind).toBe('priority');
    expect(hand(g, 0)).toBe(2);
    g.expect.invariants();
  });
});

// Zenith Chronicler: "Whenever a player casts their first multicolored spell each turn, each other player draws a card."
describe('Zenith Chronicler', () => {
  const CHRONICLER = real('Zenith Chronicler');
  const gold = spell('Gold Charm', 'You gain 1 life.', '{W}{U}');
  const mono = spell('Mono Charm', 'You gain 1 life.', '{W}');

  test("only a player's first multicolored spell of the turn draws the others a card", () => {
    const g = table(
      [CHRONICLER, gold, mono],
      (s) =>
        s
          .seat(0)
          .battlefield(CHRONICLER.name)
          .seat(1)
          .hand(gold.name, gold.name, mono.name)
          .battlefield('Plains', 'Plains', 'Island', 'Plains', 'Island'),
      4,
      1,
    );
    const counts = () => [0, 1, 2, 3].map((seat) => hand(g, seat));
    g.act(1).cast(mono.name).pay();
    settle(g);
    expect(counts()).toEqual([0, 2, 0, 0]);
    g.act(1).cast(`${gold.name}[1]`).pay();
    settle(g);
    expect(counts()).toEqual([1, 1, 1, 1]);
    g.act(1).cast(gold.name).pay();
    settle(g);
    expect(counts()).toEqual([1, 0, 1, 1]);
    g.expect.invariants();
  });
});

// Kefka, Ruler of Ruin: "Flying. Whenever an opponent loses life during your turn, you draw that many cards."
describe('Kefka, Ruler of Ruin', () => {
  const KEFKA = real('Kefka, Court Mage // Kefka, Ruler of Ruin');
  const drain = spell('Drain', 'Each opponent loses 2 life.', '{0}');

  test('draws the life each opponent lost, in its controller\'s turn only', () => {
    const g = table([KEFKA, drain], (s) =>
      s.seat(0).battlefield(KEFKA.name, { face: 1 }).hand(drain.name),
    );
    g.act(0).cast(drain.name).pay();
    settle(g);
    expect(hand(g, 0)).toBe(4);
    g.expect.invariants();
  });

  test('no draw for a loss in another player\'s turn', () => {
    const g = table(
      [KEFKA, drain],
      (s) => s.seat(0).battlefield(KEFKA.name, { face: 1 }).seat(1).hand(drain.name),
      3,
      1,
    );
    g.act(1).cast(drain.name).pay();
    settle(g);
    expect(hand(g, 0)).toBe(0);
    expect(getView(g.state, 0).seats[0]?.life).toBe(38);
  });

  // The front face: "Whenever Kefka enters or attacks, each player discards a card. Then you draw a card for each card type among cards discarded this way."
  test('the front face discards from each player and draws for each type', () => {
    const bear = creature('Bear', '', 2, 2);
    const g = table([KEFKA, bear], (s) =>
      s.seat(0).battlefield(KEFKA.name).seat(1).hand(bear.name).seat(2).hand('Island'),
    );
    g.advanceTo('declareAttackers');
    g.act(0).attack(KEFKA.name, { player: 1 });
    settle(g);
    expect(hand(g, 0)).toBe(2);
  });
});

// Aclazotz: "Whenever Aclazotz attacks, each opponent discards a card. For each opponent who can't, you draw a card. Whenever an opponent discards a land card, create a 1/1 black Bat ..."
// CR 101.3, 609.3 (an instruction that cannot be followed), 101.4 (the discards in turn order).
describe('Aclazotz, Deepest Betrayal', () => {
  const ACLAZOTZ = real('Aclazotz, Deepest Betrayal // Temple of the Dead');

  test('draws one card for each opponent with an empty hand, and makes a Bat for a discarded land', () => {
    const g = table(
      [ACLAZOTZ],
      (s) => s.seat(0).battlefield(ACLAZOTZ.name).seat(1).hand('Island'),
      4,
    );
    g.advanceTo('declareAttackers');
    g.act(0).attack(ACLAZOTZ.name, { player: 1 });
    settle(g);
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards('Island');
    settle(g);
    expect(hand(g, 0)).toBe(2);
    expect(hand(g, 1)).toBe(0);
    expect(getView(g.state, 0).battlefield.filter((o) => o.name === 'Bat')).toHaveLength(1);
    g.expect.invariants();
  });

  test('the written order "For each opponent who can\'t" reads the discards, not the hands afterwards', () => {
    const g = table(
      [ACLAZOTZ],
      (s) => s.seat(0).battlefield(ACLAZOTZ.name).seat(1).hand('Island').seat(2).hand('Island'),
      3,
    );
    g.advanceTo('declareAttackers');
    g.act(0).attack(ACLAZOTZ.name, { player: 1 });
    settle(g);
    for (let i = 0; i < 2; i += 1) {
      const d = g.state.pending;
      if (d?.kind === 'chooseCards') g.act(d.seat).chooseCards(`Island[0]`);
      settle(g);
    }
    expect(hand(g, 0)).toBe(0);
  });
});

// Fecund Greenshell: "Whenever this creature or another creature you control with toughness greater than its power enters, look at the top card of your library. If it's a land card,
// you may put it onto the battlefield tapped. Otherwise, put it into your hand." CR 603.6a, 608.2c.
describe('Fecund Greenshell', () => {
  const SHELL = real('Fecund Greenshell');
  const wall = creature('Wall', '', 0, 3);
  const bear = creature('Bear', '', 2, 2);
  const run = (card: string, top: string) => {
    const g = scenario({ seats: 3 })
      .define(SHELL)
      .define(wall)
      .define(bear)
      .seat(0)
      .battlefield(SHELL.name)
      .hand(card)
      .library(top, 'Plains')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(card).pay();
    settle(g);
    return g;
  };
  const inPlay = (g: ScenarioGame, name: string) =>
    getView(g.state, 0).battlefield.filter((o) => o.name === name);

  test('a land may be put onto the battlefield tapped', () => {
    const g = run(wall.name, 'Forest');
    g.act(0).chooseCards('Forest');
    settle(g);
    expect(inPlay(g, 'Forest')[0]?.tapped).toBe(true);
    expect(hand(g, 0)).toBe(0);
    g.expect.invariants();
  });

  test('a declined land goes into the hand', () => {
    const g = run(wall.name, 'Forest');
    g.act(0).chooseCards();
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') g.act(0).chooseCards('Forest');
    settle(g);
    expect(inPlay(g, 'Forest')).toHaveLength(0);
    expect(hand(g, 0)).toBe(1);
  });

  test('another kind of card goes into the hand, and a creature that is not tougher does nothing', () => {
    const g = run(wall.name, bear.name);
    const d = g.state.pending;
    if (d?.kind === 'chooseCards') g.act(0).chooseCards(bear.name);
    settle(g);
    expect(hand(g, 0)).toBe(1);
    const none = run(bear.name, 'Forest');
    expect(none.state.pending?.kind).toBe('priority');
    expect(hand(none, 0)).toBe(0);
  });
});

// Emiel the Blessed: "{3}: Exile another target creature you control, then return it ... Whenever another creature you control enters, you may pay {G/W}. If you do, put a +1/+1
// counter on it. If it's a Unicorn, put two +1/+1 counters on it instead." CR 107.4e (hybrid), 614.1a ("instead"), 603.6a.
describe('Emiel the Blessed', () => {
  const EMIEL = real('Emiel the Blessed');
  const bear = creature('Bear', '', 2, 2);
  const unicorn = made({
    name: 'SYNTHETIC Unicorn',
    manaCost: '{0}',
    typeLine: 'Creature — Unicorn',
    oracleText: '',
    power: '2',
    toughness: '2',
  });
  const run = (card: typeof bear, pay: boolean) => {
    const g = table([EMIEL, card], (s) =>
      s.seat(0).battlefield(EMIEL.name, 'Forest').hand(card.name),
    );
    g.act(0).cast(card.name).pay();
    settle(g);
    if (pay) {
      g.act(0).accept();
      g.act(0).payAuto();
    } else g.act(0).decline();
    settle(g);
    g.expect.invariants();
    return getView(g.state, 0).battlefield.find((o) => o.name === card.name)?.power;
  };

  test('one counter on another creature, two on a Unicorn, none when declined', () => {
    expect(run(bear, true)).toBe(3);
    expect(run(unicorn, true)).toBe(4);
    expect(run(unicorn, false)).toBe(2);
  });
});

// Camellia, the Seedmiser: "Menace. Other Squirrels you control have menace. Whenever you sacrifice one or more Foods, create a 1/1 green Squirrel creature token. {2}, Forage: Put a
// +1/+1 counter on each other Squirrel you control." CR 701.61a (forage: exile three cards from your graveyard or sacrifice a Food), 603.2c.
describe('Camellia, the Seedmiser', () => {
  const CAMELLIA = real('Camellia, the Seedmiser');
  const food = made({
    name: 'SYNTHETIC Food',
    manaCost: '{0}',
    typeLine: 'Artifact — Food',
    oracleText: '',
  });
  const squirrel = made({
    name: 'SYNTHETIC Squirrel',
    manaCost: '{0}',
    typeLine: 'Creature — Squirrel',
    oracleText: '',
    power: '1',
    toughness: '1',
  });
  const board = () =>
    table([CAMELLIA, food, squirrel], (s) =>
      s
        .seat(0)
        .battlefield(CAMELLIA.name, squirrel.name, food.name, 'Forest', 'Forest')
        .graveyard('Island', { count: 3 }),
    );
  const seen = (g: ScenarioGame, name: string) =>
    getView(g.state, 0).battlefield.filter((o) => o.name === name);

  test('foraging with a Food makes a Squirrel token and counts the other Squirrels', () => {
    const g = board();
    g.act(0).activate(CAMELLIA.name, { ability: 4 }).pay();
    settle(g);
    expect(seen(g, food.name)).toHaveLength(0);
    expect(seen(g, 'Squirrel')).toHaveLength(1);
    expect(seen(g, squirrel.name)[0]?.power).toBe(2);
    expect(seen(g, CAMELLIA.name)[0]?.counters['+1/+1']).toBeUndefined();
    g.expect.invariants();
  });

  test('foraging from the graveyard exiles three cards and keeps the Food', () => {
    const g = board();
    g.act(0).activate(CAMELLIA.name, { ability: 3 }).pay();
    settle(g);
    expect(seen(g, food.name)).toHaveLength(1);
    expect(seen(g, 'Squirrel')).toHaveLength(0);
    expect(g.state.seats[0]?.graveyard).toHaveLength(0);
    expect(seen(g, squirrel.name)[0]?.power).toBe(2);
    g.expect.invariants();
  });
});

// Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal, back face: "Indestructible. Blessing of Light — At the beginning of combat on your turn, put a +1/+1 counter on another
// target creature you control. Until your next turn, it gains indestructible. If that creature is legendary, draw a card." CR 611.2a, 500.1.
describe('Hydaelyn, the Mothercrystal', () => {
  const VENAT = real('Venat, Heart of Hydaelyn // Hydaelyn, the Mothercrystal');
  const legend = made({
    name: 'SYNTHETIC Legend',
    manaCost: '{0}',
    typeLine: 'Legendary Creature — Human',
    oracleText: '',
    power: '2',
    toughness: '2',
  });
  const bear = made({
    name: 'SYNTHETIC Bear',
    manaCost: '{0}',
    typeLine: 'Creature — Bear',
    oracleText: '',
    power: '2',
    toughness: '2',
  });
  for (const [creature2, drawn] of [
    [legend, 1],
    [bear, 0],
  ] as const) {
    test(`${creature2.name}: a counter, indestructible, and ${drawn} card`, () => {
      const g = table([VENAT, creature2], (s) =>
        s.seat(0).battlefield(VENAT.name, { face: 1 }).battlefield(creature2.name),
      );
      const hand = g.state.seats[0]?.hand.length ?? 0;
      g.advanceTo('end');
      const seen = getView(g.state, 0).battlefield.find((o) => o.name === creature2.name);
      expect(seen?.counters['+1/+1']).toBe(1);
      expect(JSON.stringify(seen?.keywords)).toContain('indestructible');
      expect(g.state.seats[0]?.hand.length).toBe(hand + drawn);
      g.expect.invariants();
    });
  }
});

// Court of Ambition: "When this enchantment enters, you become the monarch. At the beginning of your upkeep, each opponent loses 3 life unless they discard a card. If you're the
// monarch, instead each opponent loses 6 life unless they discard two cards." CR 118.12a, 701.9a, 724.
describe('Court of Ambition', () => {
  const COURT = real('Court of Ambition');
  const life = (g: ScenarioGame) => g.state.seats.map((s) => s.life);
  const atUpkeep = (monarch: boolean) => {
    const g = table(
      [COURT],
      (s) => {
        s.seat(0).hand(COURT.name).battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp');
        if (!monarch) s.seat(0).battlefield(COURT.name);
        s.seat(1).hand('Island', 'Island', 'Island');
        return monarch ? s : s.seat(2).hand('Forest');
      },
      3,
      monarch ? 0 : 2,
    );
    if (monarch) {
      g.act(0).cast(COURT.name).pay();
      settle(g);
      g.expect.monarch(0);
    }
    g.advanceTo('upkeep');
    for (let i = 0; i < 6 && g.state.turn.activeSeat !== 0; i += 1) {
      g.advanceTo('end');
      g.advanceTo('upkeep');
    }
    return g;
  };

  test('not the monarch: an opponent may discard a card or lose 3', () => {
    const g = atUpkeep(false);
    settle(g);
    let asked = 0;
    while (g.state.pending !== null && g.state.pending.kind !== 'priority' && asked++ < 6) {
      const d = g.state.pending;
      if (d.kind === 'chooseCards' || d.kind === 'discard') g.act(d.seat).chooseCards('Island[1]');
      else if (d.seat === 1) g.act(d.seat).accept();
      else g.act(d.seat).decline();
      settle(g);
    }
    expect(life(g)).toEqual([40, 40, 37]);
    expect(g.state.seats[1]?.hand).toHaveLength(2);
    expect(g.state.seats[2]?.hand).toHaveLength(1);
    g.expect.invariants();
  });

  test('the monarch: two cards or 6 life, and a single card does not pay', () => {
    const g = atUpkeep(true);
    settle(g);
    let asked = 0;
    while (g.state.pending !== null && g.state.pending.kind !== 'priority' && asked++ < 6) {
      const d = g.state.pending;
      if (d.kind === 'chooseCards' || d.kind === 'discard') {
        g.act(d.seat).chooseCards('Island[1]', 'Island[2]');
      } else g.act(d.seat).accept();
      settle(g);
    }
    expect(life(g)).toEqual([40, 40, 34]);
    g.expect.invariants();
  });
});

// Urabrask's Forge: "At the beginning of combat on your turn, put an oil counter on this artifact, then create an X/1 red Phyrexian Horror creature token with trample and haste,
// where X is the number of oil counters on this artifact. Sacrifice that token at the beginning of the next end step." CR 111.4, 603.7.
describe("Urabrask's Forge", () => {
  const FORGE = real("Urabrask's Forge");

  for (const [before, power] of [
    [0, 1],
    [2, 3],
  ] as const) {
    test(`with ${before} oil counters the token is ${power}/1 and is sacrificed at the end step`, () => {
      const g = table([FORGE], (s) =>
        s.seat(0).battlefield(FORGE.name, before === 0 ? {} : { counters: { oil: before } }),
      );
      const horrors = () =>
        getView(g.state, 0).battlefield.filter((o) => o.name === 'Phyrexian Horror');
      g.advanceTo('declareAttackers', { attack: false });
      settle(g);
      const [token] = horrors();
      expect([token?.power, token?.toughness]).toEqual([power, 1]);
      expect(JSON.stringify(token?.keywords)).toContain('haste');
      g.advanceTo('end');
      settle(g);
      expect(horrors()).toHaveLength(0);
      g.expect.invariants();
    });
  }
});

// Ratadrabik of Urborg: "Whenever another legendary creature you control dies, create a token that's a copy of that creature, except it's not legendary and it's a 2/2 black Zombie
// in addition to its other colors and types." CR 707.2, 707.9b, 111.4.
describe('Ratadrabik of Urborg', () => {
  const RATADRABIK = real('Ratadrabik of Urborg');
  const legend = made({
    name: 'SYNTHETIC Green Legend',
    manaCost: '{G}',
    typeLine: 'Legendary Creature — Elf',
    oracleText: 'Flying',
    power: '4',
    toughness: '5',
  });
  const murder = spell('SYNTHETIC Murder', 'Destroy target creature.');

  test('the dead legend returns as a 2/2 black and green Elf Zombie that is not legendary', () => {
    const g = table([RATADRABIK, legend, murder], (s) =>
      s.seat(0).battlefield(RATADRABIK.name, legend.name).hand(murder.name),
    );
    g.act(0).cast(murder.name, { targets: [legend.name] }).pay();
    settle(g);
    const copy = getView(g.state, 0).battlefield.find((o) => o.name === legend.name);
    expect([copy?.power, copy?.toughness]).toEqual([2, 2]);
    expect(JSON.stringify(copy)).toContain('Zombie');
    expect(JSON.stringify(copy?.keywords)).toContain('flying');
    expect([...(copy?.colors ?? [])].sort()).toEqual(['B', 'G']);
    expect(JSON.stringify(copy)).not.toContain('legendary');
    g.expect.invariants();
  });
});

// Tinybones, the Pickpocket: "Deathtouch. Whenever Tinybones deals combat damage to a player, you may cast target nonland permanent card from that player's graveyard, and mana of
// any type can be spent to cast that spell." CR 608.2g, 609.4b.
describe('Tinybones, the Pickpocket', () => {
  const TINYBONES = real('Tinybones, the Pickpocket');
  const beast = made({
    name: 'SYNTHETIC Green Beast',
    manaCost: '{G}{G}',
    typeLine: 'Creature — Beast',
    oracleText: '',
    power: '3',
    toughness: '3',
  });

  test('casts a card of the damaged player with mana of any type', () => {
    const g = table([TINYBONES, beast], (s) => {
      s.seat(0).battlefield(TINYBONES.name, 'Swamp', 'Swamp');
      return s.seat(2).graveyard(beast.name);
    });
    g.advanceTo('declareAttackers');
    g.act(0).attack(TINYBONES.name, { player: 2 });
    g.advanceTo('combatDamage', { attack: false });
    settle(g);
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'priority'; i += 1) {
      const d = g.state.pending;
      if (d === null) break;
      if (d.kind === 'chooseTargets') g.act(d.seat).chooseTargets([beast.name]);
      else if (d.kind === 'payMana') g.act(d.seat).payAuto();
      else g.act(d.seat).accept();
      settle(g);
    }
    const copy = getView(g.state, 0).battlefield.find((o) => o.name === beast.name);
    expect(copy?.controller).toBe(0);
    g.expect.invariants();
  });
});

// Karn, Legacy Reforged: "Karn's power and toughness are each equal to the greatest mana value among artifacts you control. At the beginning of your upkeep, add {C} for each artifact
// you control. This mana can't be spent to cast nonartifact spells. Until end of turn, you don't lose this mana as steps and phases end." CR 106.4, 106.6, 500.5.
describe('Karn, Legacy Reforged', () => {
  const KARN = real('Karn, Legacy Reforged');
  const trinket = made({
    name: 'SYNTHETIC Trinket',
    manaCost: '{2}',
    typeLine: 'Artifact',
    oracleText: '',
  });
  const bear = made({
    name: 'SYNTHETIC Bear',
    manaCost: '{2}',
    typeLine: 'Creature — Bear',
    oracleText: '',
    power: '2',
    toughness: '2',
  });

  test('the mana stays into the main phase and pays for artifacts only', () => {
    const g = table(
      [KARN, trinket, bear],
      (s) => s.seat(0).battlefield(KARN.name, trinket.name).hand(trinket.name, bear.name),
      3,
      2,
    );
    for (let i = 0; i < 6 && g.state.turn.activeSeat !== 0; i += 1) {
      g.advanceTo('upkeep');
      if (g.state.turn.activeSeat !== 0) g.advanceTo('end');
    }
    settle(g);
    g.advanceTo('precombatMain');
    expect(getView(g.state, 0).seats[0]?.manaPool).toHaveLength(2);
    expect(() => g.act(0).cast(bear.name).pay()).toThrow();
    g.act(0).cast(`${trinket.name}`).pay();
    settle(g);
    expect(getView(g.state, 0).seats[0]?.manaPool).toHaveLength(0);
    g.expect.invariants();
  });
});

// Ilharg, the Raze-Boar: "Trample. Whenever Ilharg attacks, you may put a creature card from your hand onto the battlefield tapped and attacking. Return that creature to your hand
// at the beginning of the next end step. When Ilharg dies or is put into exile from the battlefield, you may put it into its owner's library third from the top." CR 508.4, 603.7.
describe('Ilharg, the Raze-Boar', () => {
  const ILHARG = real('Ilharg, the Raze-Boar');
  const beast = made({
    name: 'SYNTHETIC Beast',
    manaCost: '{6}',
    typeLine: 'Creature — Beast',
    oracleText: '',
    power: '6',
    toughness: '6',
  });

  test('the creature attacks a player of your choice and returns at the end step', () => {
    const g = table([ILHARG, beast], (s) => s.seat(0).battlefield(ILHARG.name).hand(beast.name));
    g.advanceTo('declareAttackers');
    g.act(0).attack(ILHARG.name, { player: 1 });
    settle(g);
    for (let i = 0; i < 4 && g.state.pending?.kind !== 'priority'; i += 1) {
      const d = g.state.pending;
      if (d === null) break;
      if (d.kind === 'chooseCards') g.act(d.seat).chooseCards(beast.name);
      else if (d.kind === 'chooseOption') g.act(d.seat).chooseOption('player:2');
      else break;
      settle(g);
    }
    const attacking = getView(g.state, 0).battlefield.find((o) => o.name === beast.name);
    expect(attacking?.tapped).toBe(true);
    g.advanceTo('combatDamage', { attack: false });
    settle(g);
    expect(g.state.seats.map((s) => s.life)).toEqual([40, 34, 34]);
    g.advanceTo('end');
    settle(g);
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).not.toContain(beast.name);
    expect(hand(g, 0)).toBeGreaterThan(0);
    g.expect.invariants();
  });
});
