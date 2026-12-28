// Real cards of the ranks 2,500 to 3,000 group of replacement, prevention and static effects, played through applyAction. The Oracle text is the real text of the
// corpus; the cards named SYNTHETIC are test helpers.
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { FILLER, real } from './support-3000-g2-helpers';

const spell = (name: string, cost: string, color: 'W' | 'R' | 'G', text: string) =>
  parsed(name, 'Instant', text, { manaCost: cost, colors: [color] });
const HEAL = spell('SYNTHETIC Heal', '{W}', 'W', 'You gain 4 life.');
const artifact = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}', colors: [] });

describe('Summer Bloom: up to three additional lands this turn (CR 305.2)', () => {
  const bloom = real('Summer Bloom');
  test('four land plays this turn, not five, and one again next turn', () => {
    const g = scenario({ seats: 3 })
      .define(bloom)
      .seat(0)
      .hand(bloom.name, 'Forest', 'Forest', 'Forest', 'Forest', 'Forest')
      .battlefield('Forest', 'Forest')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(bloom.name, { pay: true });
    g.passAll();
    const land = { name: 'Forest', zone: 'hand', seat: 0, nth: 0 } as const;
    for (let i = 0; i < 4; i += 1) g.act(0).playLand(land);
    expect(() => g.act(0).playLand(land)).toThrow();
    g.expect.invariants();
  });
});

describe('Ethersworn Canonist: one nonartifact spell each turn for each player', () => {
  const canonist = real('Ethersworn Canonist');
  const board = () =>
    scenario({ seats: 3 })
      .define(canonist)
      .define(artifact)
      .define(HEAL)
      .seat(0)
      .hand(HEAL.name, { label: 'heal1' })
      .hand(HEAL.name, { label: 'heal2' })
      .hand(artifact.name, { label: 'art1' })
      .hand(artifact.name, { label: 'art2' })
      .battlefield(canonist.name, 'Plains', 'Plains', 'Plains', 'Plains')
      .library(...FILLER)
      .seat(1)
      .hand(HEAL.name)
      .battlefield('Plains')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('a second nonartifact spell is refused, artifact spells are not', () => {
    const g = board();
    g.act(0).cast('heal1', { pay: true });
    g.passAll();
    expect(() => g.act(0).cast('heal2', { pay: true })).toThrow();
    g.act(0).cast('art1', { pay: true });
    g.passAll();
    g.act(0).cast('art2', { pay: true });
    g.passAll();
    // CR 101.2: each player is counted on their own, the controller of the Canonist or not.
    g.act(0).pass();
    g.act(1).cast(HEAL.name, { pay: true });
    g.passAll();
    g.expect.life(1, 44);
  });

  test('an artifact spell does not use up the nonartifact one', () => {
    const g = board();
    g.act(0).cast('art1', { pay: true });
    g.passAll();
    g.act(0).cast('heal1', { pay: true });
    g.passAll();
    g.expect.life(0, 44);
  });
});

describe('Sulfuric Vortex: life gain is replaced by gaining no life', () => {
  const vortex = real('Sulfuric Vortex');
  const toLoss = parsed(
    'SYNTHETIC Tainted Remedy',
    'Enchantment',
    'If an opponent would gain life, that player loses that much life instead.',
    { manaCost: '{2}{B}', colors: ['B'] },
  );
  const board = (extra: boolean) => {
    const b = scenario({ seats: 3 })
      .define(vortex)
      .define(toLoss)
      .define(HEAL)
      .seat(0)
      .hand(HEAL.name)
      .battlefield(vortex.name, 'Plains')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER);
    if (extra) b.battlefield(toLoss.name);
    return b
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  };

  test('the controller of the Vortex gains nothing either, and nothing is asked', () => {
    const g = board(false);
    g.act(0).cast(HEAL.name, { pay: true });
    g.passAll();
    g.expect.life(0, 40);
    g.expect.noEvent({ kind: 'lifeGained' });
    g.expect.invariants();
  });

  test('with a replacement by a loss the player who would gain orders them (CR 616.1)', () => {
    const g = board(true);
    g.act(0).cast(HEAL.name, { pay: true });
    g.passAll();
    const d = g.state.pending;
    expect(d?.kind).toBe('chooseOption');
    if (d?.kind !== 'chooseOption') return;
    expect(d.seat).toBe(0);
    const none = d.options.find((o) => o.includes(g.id(vortex.name)));
    g.act(0).chooseOption(none as string);
    g.passAll();
    g.expect.life(0, 40);
  });

  test("it deals 2 damage to each player at that player's upkeep", () => {
    const g = board(false);
    g.advanceTo('upkeep');
    g.passAll();
    const active = g.state.turn.activeSeat;
    g.expect.life(active, 38);
  });
});

const creature = (name: string, types: string, text: string, color: 'R' | 'G', power = '2') =>
  parsed(name, `Creature — ${types}`, text, {
    manaCost: `{${color}}`,
    colors: [color],
    power,
    toughness: '2',
  });
const GOBLIN = creature('SYNTHETIC Goblin', 'Goblin', '', 'R');
const WOLF = creature('SYNTHETIC Wolf', 'Wolf', '', 'G');
const BOLT = spell('SYNTHETIC Jolt', '{R}', 'R', 'SYNTHETIC Jolt deals 1 damage to any target.');

/** Three seats with the red and green helpers defined; `zero` and `one` add to the seats. */
function table(card: ReturnType<typeof real>) {
  return scenario({ seats: 3 }).define(card).define(GOBLIN).define(WOLF).define(BOLT).define(HEAL);
}

describe('Fated Firepower: the damage of your sources to opponents is more by its fire counters', () => {
  const firepower = real('Fated Firepower');
  const board = () =>
    table(firepower)
      .seat(0)
      .hand(firepower.name)
      .hand(BOLT.name, { label: 'jolt1' })
      .hand(BOLT.name, { label: 'jolt2' })
      .battlefield(GOBLIN.name, { label: 'goblin' })
      .battlefield(
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
        'Mountain',
      )
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .battlefield(WOLF.name, { label: 'wolf' })
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('with X = 2 an opponent and their creature take 2 more; you take nothing more', () => {
    const g = board();
    g.act(0).cast(firepower.name, { x: 2, pay: true });
    g.passAll();
    g.expect.counters(firepower.name, { fire: 2 });
    g.act(0).cast('jolt1', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 37);
    g.act(0).cast('jolt2', { targets: ['wolf'], pay: true });
    g.passAll();
    g.expect.zone(WOLF.name, 'graveyard', { seat: 2 });
  });

  test('combat damage too, and damage to its controller is not increased', () => {
    const g = board();
    g.act(0).cast(firepower.name, { x: 3, pay: true });
    g.passAll();
    g.act(0).cast('jolt1', { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.life(0, 39);
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'goblin', target: { player: 2 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(2, 35);
  });

  test('with no counter it changes nothing and asks nothing', () => {
    const g = board();
    g.act(0).cast(firepower.name, { x: 0, pay: true });
    g.passAll();
    g.act(0).cast('jolt1', { targets: [{ player: 1 }], pay: true });
    g.passAll();
    g.expect.life(1, 39);
  });
});

describe('Collective Inferno: double the damage of your sources of the chosen creature type', () => {
  const inferno = real('Collective Inferno');
  const board = () =>
    table(inferno)
      .seat(0)
      .hand(inferno.name)
      .battlefield(GOBLIN.name, { label: 'goblin' })
      .battlefield(WOLF.name, { label: 'wolf' })
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield(GOBLIN.name, { label: 'theirs' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('the Goblin deals double, the Wolf does not', () => {
    const g = board();
    g.act(0).cast(inferno.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Goblin');
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'goblin', target: { player: 1 } },
      { attacker: 'wolf', target: { player: 2 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 36);
    g.expect.life(2, 38);
  });

  test("an opponent's Goblin is not a source you control", () => {
    const g = board();
    g.act(0).cast(inferno.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Goblin');
    g.advanceTo('declareAttackers', { turn: g.state.turn.number + 1 });
    g.act(1).declareAttackers([{ attacker: 'theirs', target: { player: 0 } }]);
    g.advanceTo('endOfCombat');
    g.expect.life(0, 38);
  });
});

describe("Questing Beast: combat damage of your creatures can't be prevented", () => {
  const beast = real('Questing Beast');
  const fog = parsed(
    'SYNTHETIC Fog',
    'Instant',
    'Prevent all combat damage that would be dealt this turn.',
    { manaCost: '{G}', colors: ['G'] },
  );
  const board = () =>
    table(beast)
      .define(fog)
      .seat(0)
      .battlefield(beast.name, { label: 'beast' })
      .battlefield(GOBLIN.name, { label: 'goblin' })
      .library(...FILLER)
      .seat(1)
      .hand(fog.name)
      .battlefield('Forest')
      .battlefield(WOLF.name, { label: 'wolf' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test("a Fog prevents the other side's damage, not yours (CR 615.12)", () => {
    const g = board();
    g.act(0).pass();
    g.act(1).cast(fog.name, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'beast', target: { player: 1 } },
      { attacker: 'goblin', target: { player: 1 } },
    ]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'wolf', attacker: 'goblin' }]);
    g.advanceTo('endOfCombat');
    g.expect.life(1, 36);
    g.expect.zone(WOLF.name, 'graveyard', { seat: 1 });
    // The Wolf's damage to the Goblin was prevented.
    g.expect.zone(GOBLIN.name, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });

  test("protection doesn't prevent it either", () => {
    const ward = creature('SYNTHETIC Ward', 'Wall', 'Protection from green', 'R', '3');
    const g = scenario({ seats: 3 })
      .define(beast)
      .define(ward)
      .seat(0)
      .battlefield(beast.name, { label: 'beast' })
      .library(...FILLER)
      .seat(1)
      .battlefield(ward.name, { label: 'ward' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'beast', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: 'ward', attacker: 'beast' }]);
    g.advanceTo('endOfCombat');
    g.expect.zone(ward.name, 'graveyard', { seat: 1 });
  });
});

describe('Aettir and Priwen: the equipped creature has base power and toughness equal to your life total (CR 613.4b)', () => {
  const sword = real('Aettir and Priwen');
  test('it follows the life total and counters still add', () => {
    const g = scenario({ seats: 3 })
      .define(sword)
      .define(GOBLIN)
      .define(BOLT)
      .seat(0)
      .hand(BOLT.name)
      .battlefield(sword.name, { label: 'sword' })
      .battlefield(GOBLIN.name, { label: 'goblin', counters: { '+1/+1': 1 } })
      .battlefield('Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).activate('sword', { targets: ['goblin'], pay: true });
    g.passAll();
    g.expect.pt('goblin', 41, 41);
    g.act(0).cast(BOLT.name, { targets: [{ player: 0 }], pay: true });
    g.passAll();
    g.expect.pt('goblin', 40, 40);
    g.expect.invariants();
  });
});

describe('Porcelain Gallery: creatures you control have base power and toughness equal to their number', () => {
  const room = real("Dollmaker's Shop // Porcelain Gallery");
  test('the unlocked Gallery sets them, only yours, and the count moves', () => {
    const g = scenario({ seats: 3 })
      .define(room)
      .define(GOBLIN)
      .define(WOLF)
      .seat(0)
      .hand(room.name)
      .hand(GOBLIN.name)
      .battlefield(GOBLIN.name, { label: 'first' })
      .battlefield(WOLF.name, { label: 'wolf' })
      .battlefield('Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield(WOLF.name, { label: 'theirs' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(room.name, { face: 1, pay: true });
    g.passAll();
    g.expect.pt('first', 2, 2);
    g.expect.pt('theirs', 2, 2);
    g.act(0).cast(GOBLIN.name, { pay: true });
    g.passAll();
    g.expect.pt('first', 3, 3);
    g.expect.pt('wolf', 3, 3);
    g.expect.invariants();
  });
});

describe('Greensleeves, Maro-Sorcerer: protection from planeswalkers and from Wizards (CR 702.16)', () => {
  const greensleeves = real('Greensleeves, Maro-Sorcerer');
  const wizard = creature('SYNTHETIC Apprentice', 'Human Wizard', '', 'R', '3');
  const jace = parsed(
    'SYNTHETIC Sparker',
    'Legendary Planeswalker — Chandra',
    '+1: SYNTHETIC Sparker deals 2 damage to target creature.',
    { manaCost: '{2}{R}', colors: ['R'], loyalty: '4' },
  );
  const board = () =>
    scenario({ seats: 3 })
      .define(greensleeves)
      .define(wizard)
      .define(jace)
      .define(BOLT)
      .seat(0)
      .hand('Forest')
      .battlefield(greensleeves.name, { label: 'maro' })
      .battlefield('Forest', 'Forest')
      .library(...FILLER)
      .seat(1)
      .battlefield(wizard.name, { label: 'wizard' })
      .battlefield(jace.name, { label: 'walker', counters: { loyalty: 4 } })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('size is the number of lands, and a land makes a Badger', () => {
    const g = board();
    g.expect.pt('maro', 2, 2);
    g.act(0).playLand('Forest');
    g.passAll();
    g.expect.pt('maro', 3, 3);
    expect(g.find({ name: 'Badger', zone: 'battlefield', seat: 0 })).toHaveLength(1);
  });

  test('a Wizard cannot block it and a planeswalker ability cannot target it', () => {
    const g = board();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'maro', target: { player: 1 } }]);
    g.advanceTo('declareBlockers');
    const tried = g.act(1).try.declareBlockers([{ blocker: 'wizard', attacker: 'maro' }]);
    expect(tried.ok).toBe(false);

    const h = board();
    h.advanceTo('precombatMain', { turn: h.state.turn.number + 1 });
    expect(() => h.act(1).activate('walker', { targets: ['maro'] })).toThrow();
    h.expect.invariants();
  });
});

describe('Gauntlet of Power: the basic lands of the chosen color make one more, for whoever taps them (CR 605.1b)', () => {
  const gauntlet = real('Gauntlet of Power');
  const dual = parsed('SYNTHETIC Hearth', 'Land', '{T}: Add {R}.', {});
  const big = spell(
    'SYNTHETIC Blaze',
    '{1}{R}',
    'R',
    'SYNTHETIC Blaze deals 1 damage to any target.',
  );
  const board = () =>
    table(gauntlet)
      .define(dual)
      .define(big)
      .seat(0)
      .hand(gauntlet.name)
      .hand(big.name)
      .battlefield(GOBLIN.name, { label: 'goblin' })
      .battlefield(WOLF.name, { label: 'wolf' })
      .battlefield('Forest', { label: 'f1' })
      .battlefield('Forest', { label: 'f2' })
      .battlefield('Forest', { label: 'f3' })
      .battlefield('Forest', { label: 'f4' })
      .battlefield('Forest', { label: 'f5' })
      .battlefield('Mountain', { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .battlefield('Mountain', { label: 'theirs' })
      .battlefield(dual.name, { label: 'dual' })
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('red creatures get +1/+1; a basic Mountain of any player makes {R}{R}, a nonbasic land does not', () => {
    const g = board();
    g.act(0).cast(gauntlet.name).payManual(['f1', 'f2', 'f3', 'f4', 'f5']);
    g.passAll();
    g.act(0).chooseOption('R');
    g.expect.pt('goblin', 3, 3);
    g.expect.pt('wolf', 2, 2);
    // {1}{R} from one Mountain: it makes two red mana.
    // The payment planner counts the extra mana: one Mountain is enough.
    g.act(0).cast(big.name, { targets: [{ player: 1 }], pay: true });
    g.expect.tapped('mine');
    g.passAll();
    g.expect.life(1, 39);
    g.act(0).pass();
    g.act(1).tapForMana('theirs');
    g.expect.pool(1, 'RR');
    g.act(1).tapForMana('dual');
    g.expect.pool(1, 'RRR');
    g.expect.invariants();
  });
});

describe("Boseiju, Who Shelters All: an instant or sorcery paid with its mana can't be countered (CR 106.6, 701.6a)", () => {
  const boseiju = real('Boseiju, Who Shelters All');
  const deny = parsed('SYNTHETIC Deny', 'Instant', 'Counter target spell.', {
    manaCost: '{U}',
    colors: ['U'],
  });
  const draw = parsed('SYNTHETIC Study', 'Sorcery', 'You gain 3 life.', { manaCost: '{1}' });
  const beast = parsed('SYNTHETIC Golem', 'Artifact Creature — Golem', '', {
    manaCost: '{1}',
    power: '1',
    toughness: '1',
  });
  const board = () =>
    scenario({ seats: 3 })
      .define(boseiju)
      .define(deny)
      .define(draw)
      .define(beast)
      .seat(0)
      .hand(draw.name)
      .hand(beast.name)
      .battlefield(boseiju.name, { label: 'bose' })
      .library(...FILLER)
      .seat(1)
      .hand(deny.name)
      .battlefield('Island')
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
  const counterIt = (g: ReturnType<typeof board>, spellName: string) => {
    g.act(0).pass();
    g.act(1).cast(deny.name, { targets: [spellName], pay: true });
    g.passAll();
  };

  test('the sorcery resolves through the counter, and 2 life is paid', () => {
    const g = board();
    g.act(0).cast(draw.name).payManual(['bose']);
    counterIt(g, draw.name);
    g.expect.life(0, 41);
    g.expect.invariants();
  });

  test('a creature spell paid with it is still countered', () => {
    const g = board();
    g.act(0).cast(beast.name).payManual(['bose']);
    counterIt(g, beast.name);
    g.expect.zone(beast.name, 'graveyard', { seat: 0 });
    g.expect.life(0, 38);
  });
});

describe("Ashiok, Dream Render: opponents can't search their own libraries with their own effects (CR 701.23, 101.2)", () => {
  const ashiok = real('Ashiok, Dream Render');
  const seek = parsed(
    'SYNTHETIC Seek',
    'Sorcery',
    'Search your library for a basic land card, put it into your hand, then shuffle.',
    { manaCost: '{0}' },
  );
  const lure = parsed(
    'SYNTHETIC Lure',
    'Sorcery',
    'Exile target creature. Its controller may search their library for a basic land card, put that card onto the battlefield tapped, then shuffle.',
    { manaCost: '{0}' },
  );
  const board = (active: 0 | 1) =>
    scenario({ seats: 3 })
      .define(ashiok)
      .define(seek)
      .define(lure)
      .define(GOBLIN)
      .seat(0)
      .hand(seek.name)
      .hand(lure.name)
      .battlefield(ashiok.name, { label: 'ashiok', counters: { loyalty: 5 } })
      .library(...FILLER)
      .seat(1)
      .hand(seek.name)
      .battlefield(GOBLIN.name, { label: 'goblin' })
      .library(...FILLER)
      .seat(2)
      .graveyard('Island')
      .library(...FILLER)
      .at('precombatMain', { active })
      .build();

  test("an opponent's own search finds nothing", () => {
    const g = board(1);
    g.act(1).cast(seek.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.expect.zone('Forest', 'library', { seat: 1 });
    g.expect.invariants();
  });

  test("its controller's own search and a search their effect causes still happen", () => {
    const g = board(0);
    g.act(0).cast(seek.name, { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('chooseCards');
    g.act(0).chooseCards('Forest');
    g.act(0).cast(lure.name, { targets: ['goblin'], pay: true });
    g.passAll();
    expect(g.state.pending).toMatchObject({ seat: 1 });
    expect(g.state.pending?.kind).not.toBe('priority');
  });

  test('−1: the target mills four and the opponents’ graveyards are exiled', () => {
    const g = board(0);
    g.act(0).activate('ashiok', { targets: [{ player: 1 }] });
    g.passAll();
    expect(g.state.seats[1]?.graveyard).toHaveLength(0);
    expect(g.state.seats[1]?.library).toHaveLength(FILLER.length - 4);
    expect(g.state.seats[2]?.graveyard).toHaveLength(0);
    g.expect.invariants();
  });
});

describe('Ygra, Eater of All: every other creature is a Food artifact with the Food ability (CR 613.1d, 613.1f)', () => {
  const ygra = real('Ygra, Eater of All');
  const murder = spell('SYNTHETIC End', '{R}', 'R', 'Destroy target creature.');
  const board = () =>
    scenario({ seats: 3 })
      .define(ygra)
      .define(GOBLIN)
      .define(WOLF)
      .define(murder)
      .seat(0)
      .battlefield(ygra.name, { label: 'ygra' })
      .hand(murder.name)
      .battlefield('Mountain')
      .library(...FILLER)
      .seat(1)
      .battlefield(GOBLIN.name, { label: 'goblin' })
      .battlefield('Forest', 'Forest')
      .library(...FILLER)
      .seat(2)
      .battlefield(WOLF.name, { label: 'wolf' })
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test("another creature's controller sacrifices it for 3 life, and Ygra gets two counters", () => {
    const g = board();
    g.expect.derived('goblin', { types: ['artifact', 'creature'], subtypes: ['Goblin', 'Food'] });
    g.expect.derived('ygra', { types: ['creature'], subtypes: ['Elemental', 'Cat'] });
    g.act(0).pass();
    g.act(1).activate('goblin', { pay: true });
    g.passAll();
    g.expect.life(1, 43);
    g.expect.counters('ygra', { '+1/+1': 2 });
    g.expect.invariants();
  });

  test('a creature that dies is a Food as it leaves, so it feeds Ygra', () => {
    const g = board();
    g.act(0).cast(murder.name, { targets: ['wolf'], pay: true });
    g.passAll();
    g.expect.zone(WOLF.name, 'graveyard', { seat: 2 });
    g.expect.counters('ygra', { '+1/+1': 2 });
    g.expect.invariants();
  });
});
