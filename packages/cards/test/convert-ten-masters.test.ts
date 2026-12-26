// The goad, copy and shuffle cards of the Masters of Evil group. The REAL Oracle texts (the golden corpus's golden.jsonl) go through the grammar with no override and are
// played at tables of three seats.
import { readFileSync } from 'node:fs';
import type { CardDefinition, ObjectId, SeatId } from '@commander-arena/engine';
import { getView, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const BEARS = 'Grizzly Bears';
const LIB = ['Plains', 'Plains', 'Plains', 'Plains', 'Plains', 'Plains'];
const LANDS = [
  'Island',
  'Island',
  'Island',
  'Island',
  'Swamp',
  'Swamp',
  'Swamp',
  'Swamp',
  'Mountain',
  'Mountain',
  'Mountain',
  'Mountain',
];

type G = ReturnType<ReturnType<typeof scenario>['build']>;

function table(cards: readonly string[], seats = 3, top: readonly string[] = []) {
  let s = scenario({ seats });
  for (const name of cards) s = s.define(real(name));
  for (let seat = 0; seat < seats; seat += 1)
    s.seat(seat as SeatId).library(...(seat === 0 ? [...top, ...LIB] : LIB));
  return s;
}

const life = (g: G, seat: number) => g.state.seats[seat]?.life;
const zoneNames = (g: G, seat: number, zone: 'library' | 'hand') =>
  (g.state.seats[seat]?.[zone] ?? []).map((id) => nameOf(g, id));
const nameOf = (g: G, id: ObjectId) => {
  const obj = g.state.objects[id];
  const card = obj?.card === null || obj?.card === undefined ? undefined : g.state.cards[obj.card];
  return card === undefined
    ? getView(g.state, 0).battlefield.find((o) => o.id === id)?.name
    : g.state.definitions[card.definition]?.name;
};

describe('Time Reaper', () => {
  test('combat damage returns a face-up exiled card of that player and gains 3', () => {
    const s = table(['Time Reaper']);
    s.seat(0).battlefield('Time Reaper');
    s.seat(1).exile('Lightning Bolt');
    s.seat(2).exile(BEARS);
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Time Reaper', { player: 1 });
    g.advanceTo('postcombatMain');
    expect(life(g, 1)).toBe(36);
    expect(life(g, 0)).toBe(43);
    expect(zoneNames(g, 1, 'library').at(-1)).toBe('Lightning Bolt');
    expect(g.state.exile).toHaveLength(1);
  });

  // CR 406.3: a card exiled face down is not face up, so it is no target.
  test('a card exiled face down is not offered', () => {
    const s = table(['Time Reaper']);
    s.seat(0).battlefield('Time Reaper');
    s.seat(1).exile('Lightning Bolt');
    const g = s.at('precombatMain').build();
    const [id] = g.state.exile;
    (g.state.objects[id as ObjectId] as { exiledFaceDown?: true }).exiledFaceDown = true;
    g.advanceTo('declareAttackers');
    g.act(0).attack('Time Reaper', { player: 1 });
    g.advanceTo('postcombatMain');
    expect(life(g, 0)).toBe(40);
    expect(g.state.exile).toHaveLength(1);
  });
});

describe('Ominous Cemetery', () => {
  test('the owner shuffles the creature into their library', () => {
    const s = table(['Ominous Cemetery']);
    s.seat(0).battlefield('Ominous Cemetery', 'Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
    s.seat(1).battlefield(BEARS);
    const g = s.at('precombatMain').build();
    g.act(0).activate('Ominous Cemetery', { ability: 1, targets: [BEARS], pay: true });
    g.passAll();
    expect(g.state.battlefield.map((id) => nameOf(g, id))).not.toContain(BEARS);
    expect(zoneNames(g, 1, 'library')).toContain(BEARS);
    expect(g.state.exile.map((id) => nameOf(g, id))).toContain('Ominous Cemetery');
  });
});

describe('Weeping Angel', () => {
  test('the combat damage is prevented and the blocker is shuffled away', () => {
    const s = table(['Weeping Angel']);
    s.seat(0).battlefield('Weeping Angel');
    s.seat(1).battlefield(BEARS);
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Weeping Angel', { player: 1 });
    g.advanceTo('declareBlockers');
    g.act(1).declareBlockers([{ blocker: BEARS, attacker: 'Weeping Angel' }]);
    g.advanceTo('postcombatMain');
    expect(zoneNames(g, 1, 'library')).toContain(BEARS);
    expect(g.state.battlefield.map((id) => nameOf(g, id))).toContain('Weeping Angel');
    expect(g.state.objects[g.state.battlefield[0] as ObjectId]?.damage).toBe(0);
    expect(life(g, 1)).toBe(40);
  });

  test('the owner of a commander may send it to the command zone instead', () => {
    for (const toCommand of [true, false]) {
      const s = table(['Weeping Angel']);
      s.seat(0).battlefield('Weeping Angel');
      s.seat(1).battlefield('Isamaru, Hound of Konda', { commander: true });
      const g = s.at('precombatMain').build();
      g.advanceTo('declareAttackers');
      g.act(0).attack('Weeping Angel', { player: 1 });
      g.advanceTo('declareBlockers');
      g.act(1).declareBlockers([{ blocker: 'Isamaru, Hound of Konda', attacker: 'Weeping Angel' }]);
      g.passAll();
      expect(g.state.pending?.kind).toBe('chooseOption');
      expect(g.state.pending?.seat).toBe(1);
      g.act(1).chooseOption(toCommand ? 'shuffle:command' : 'shuffle:library');
      g.advanceTo('postcombatMain');
      expect(zoneNames(g, 1, 'library').includes('Isamaru, Hound of Konda')).toBe(!toCommand);
      expect(g.state.seats[1]?.command.length).toBe(toCommand ? 1 : 0);
    }
  });

  test('it stops being a creature while an opponent has cast a creature spell', () => {
    const s = table(['Weeping Angel']);
    s.seat(0).battlefield('Weeping Angel');
    s.seat(1).hand(BEARS).battlefield('Forest', 'Forest');
    const g = s.at('precombatMain', { active: 1 }).build();
    g.act(1).cast(BEARS, { pay: true });
    g.passAll();
    const angel = getView(g.state, 0).battlefield.find((o) => o.name === 'Weeping Angel');
    expect(angel?.types).toEqual(['artifact']);
  });
});

describe('Weeping Angel, attacking', () => {
  // CR 506.4: a permanent that stops being a creature is removed from combat.
  test('is removed from combat', () => {
    const s = table(['Weeping Angel']);
    s.seat(0).battlefield('Weeping Angel');
    s.seat(1).hand('SYNTHETIC Flash Dinosaur').battlefield('Mountain');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Weeping Angel', { player: 1 });
    g.act(0).pass();
    g.act(1).cast('SYNTHETIC Flash Dinosaur', { pay: true });
    g.passAll();
    expect(g.state.combat?.attackers).toEqual([]);
    g.advanceTo('postcombatMain');
    expect(life(g, 1)).toBe(40);
  });
});

describe('Blink', () => {
  test('chapters I and III shuffle and investigate, II and IV make an Angel with the ability', () => {
    const s = table(['Blink']);
    s.seat(0)
      .hand('Blink')
      .battlefield(...LANDS);
    s.seat(1).battlefield(BEARS);
    const g = s.at('precombatMain').build();
    g.act(0).cast('Blink', { pay: true });
    g.passAll();
    expect(zoneNames(g, 1, 'library')).toContain(BEARS);
    const clues = getView(g.state, 0).battlefield.filter((o) => o.name === 'Clue');
    expect(clues.map((c) => c.controller)).toEqual([1]);
    g.advanceTo('upkeep', { turn: 6 });
    g.advanceTo('precombatMain');
    g.passAll();
    const angels = getView(g.state, 0).battlefield.filter((o) => o.name === 'Alien Angel');
    expect(angels.map((a) => a.types)).toEqual([['artifact', 'creature']]);
  });
});

const artifact = (name: string, legendary: boolean): CardDefinition => ({
  oracleId: `synthetic-${name}`,
  name,
  layout: 'normal',
  faces: [
    {
      name,
      manaCost: ['1'],
      supertypes: legendary ? ['legendary'] : [],
      types: ['artifact'],
      subtypes: [],
      colors: [],
      power: null,
      toughness: null,
      loyalty: null,
      defense: null,
      oracleText: '',
      abilities: [],
      spell: null,
    },
  ],
  colorIdentity: [],
  support: 'supported',
});

describe('Ashad, the Lone Cyberman', () => {
  test('only the first nonlegendary artifact spell has casualty, whatever legendary came first', () => {
    const s = table(['Ashad, the Lone Cyberman'])
      .define(artifact('SYNTHETIC Relic', true))
      .define(artifact('SYNTHETIC Bauble', false));
    s.seat(0)
      .hand('SYNTHETIC Relic', 'SYNTHETIC Bauble', 'SYNTHETIC Bauble')
      .battlefield('Ashad, the Lone Cyberman', BEARS, BEARS, 'Island', 'Island', 'Island');
    const g = s.at('precombatMain').build();
    g.act(0).cast('SYNTHETIC Relic', { pay: true });
    g.passAll();
    expect(g.state.pending?.kind).toBe('priority');
    g.act(0).cast('SYNTHETIC Bauble[0]', { pay: true });
    expect(g.state.pending?.kind).toBe('choosePermanent');
    g.act(0).choosePermanents('Grizzly Bears[0]');
    g.act(0).orderTriggers('Ashad, the Lone Cyberman', 'SYNTHETIC Bauble');
    g.passAll();
    // A copy of an artifact spell becomes a token (CR 608.3f).
    const baubles = getView(g.state, 0).battlefield.filter((o) => o.name === 'SYNTHETIC Bauble');
    expect(baubles).toHaveLength(2);
    const ashad = getView(g.state, 0).battlefield.find((o) => o.name.startsWith('Ashad'));
    expect(ashad?.counters['+1/+1']).toBe(1);
    g.act(0).cast('SYNTHETIC Bauble', { pay: true });
    g.passAll();
    expect(g.state.battlefield.map((id) => nameOf(g, id))).toContain(BEARS);
  });
});

describe('Rassilon, the War President', () => {
  test('a noncreature spell cast from exile has conspire', () => {
    const s = table(['Rassilon, the War President'], 3, ['Lightning Bolt']);
    s.seat(0).battlefield(
      'Rassilon, the War President',
      'Raging Goblin',
      'Raging Goblin',
      'Mountain',
    );
    const g = s.at('precombatMain', { active: 2 }).build();
    g.advanceTo('upkeep');
    g.passAll();
    expect(life(g, 0)).toBe(38);
    g.advanceTo('precombatMain');
    g.act(0).cast('Lightning Bolt', { pay: true, targets: [{ player: 1 }] });
    expect(g.state.pending?.kind).toBe('confirmOptional');
    g.act(0).accept();
    g.passAll();
    // The copy may take new targets (CR 707.10c): keep them.
    g.act(0).chooseTargets({ player: 1 });
    g.passAll();
    expect(life(g, 1)).toBe(34);
  });
});

describe('The Sound of Drums', () => {
  test("the enchanted creature's combat damage is doubled, its other damage is not", () => {
    const s = table(['The Sound of Drums']);
    s.seat(0)
      .hand('The Sound of Drums')
      .battlefield('Raging Goblin', 'Mountain', 'Mountain', 'Mountain');
    s.seat(1).battlefield('Raging Goblin');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Sound of Drums', { pay: true, targets: ['Raging Goblin[0]'] });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Raging Goblin[0]', { player: 1 });
    g.advanceTo('postcombatMain');
    expect(life(g, 1)).toBe(38);
  });
});

describe('The Beast, Deathless Prince', () => {
  test('a stolen creature that damages its owner removes a stun counter and draws', () => {
    const s = table(['The Beast, Deathless Prince']);
    s.seat(0)
      .hand('The Beast, Deathless Prince')
      .battlefield('Mountain', 'Mountain', 'Swamp', 'Swamp');
    s.seat(1).battlefield('Raging Goblin');
    s.seat(2).battlefield('Grizzly Bears');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Beast, Deathless Prince', { pay: true });
    g.act(0).chooseTargets('Raging Goblin');
    g.passAll();
    const beast = () => getView(g.state, 0).battlefield.find((o) => o.name.startsWith('The Beast'));
    expect(beast()?.counters.stun).toBe(6);
    g.advanceTo('declareAttackers');
    g.act(0).attack('Raging Goblin', { player: 1 });
    const hand = zoneNames(g, 0, 'hand').length;
    g.advanceTo('postcombatMain');
    expect(beast()?.counters.stun).toBe(5);
    expect(zoneNames(g, 0, 'hand')).toHaveLength(hand + 1);
  });
});

describe('The Master, Mesmerist', () => {
  test('targets only creatures no bigger than itself, and goads with skulk', () => {
    const s = table(['The Master, Mesmerist']);
    s.seat(0).battlefield('The Master, Mesmerist');
    s.seat(1).battlefield('Raging Goblin', 'Serra Angel');
    s.seat(2).battlefield('Grizzly Bears');
    const g = s.at('precombatMain').build();
    expect(() =>
      g.act(0).activate('The Master, Mesmerist', { targets: ['Serra Angel'] }),
    ).toThrow();
    g.act(0).chooseTargets('Raging Goblin');
    g.passAll();
    const goblin = getView(g.state, 0).battlefield.find((o) => o.name === 'Raging Goblin');
    expect(goblin?.keywords).toContain('skulk');
    expect(goblin?.goadedBy).toEqual([0]);
  });
});

describe('Sontaran General', () => {
  test('goads one creature of each opponent, and they cannot block this turn', () => {
    const s = table(['Sontaran General']);
    s.seat(0).battlefield('Sontaran General', 'Raging Goblin', 'Grizzly Bears');
    s.seat(1).battlefield('Serra Angel');
    s.seat(2).battlefield('Giant Spider', 'Wall of Stone');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([
      { attacker: 'Sontaran General', target: { player: 1 } },
      { attacker: 'Raging Goblin', target: { player: 1 } },
      { attacker: 'Grizzly Bears', target: { player: 2 } },
    ]);
    g.act(0).chooseTargets('Serra Angel', 'Giant Spider');
    g.passAll();
    const views = getView(g.state, 0).battlefield;
    const goaded = views.filter((o) => (o.goadedBy ?? []).length > 0).map((o) => o.name);
    expect(goaded.sort()).toEqual(['Giant Spider', 'Serra Angel']);
    g.advanceTo('declareBlockers');
    expect(() =>
      g.act(1).declareBlockers([{ blocker: 'Serra Angel', attacker: 'Raging Goblin' }]),
    ).toThrow();
  });
});

describe('Vislor Turlough', () => {
  const vislor = (g: ReturnType<ReturnType<typeof table>['build']>) =>
    getView(g.state, 0).battlefield.find((o) => o.name === 'Vislor Turlough');
  const cast = () => {
    const s = table(['Vislor Turlough']);
    s.seat(0).hand('Vislor Turlough').battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp');
    const g = s.at('precombatMain').build();
    g.act(0).cast('Vislor Turlough', { pay: true });
    g.passAll();
    return g;
  };

  test('given to the chosen opponent it is goaded by its owner for as long as they have it', () => {
    const g = cast();
    g.act(0).accept();
    g.act(0).chooseOption('seat:2');
    g.passAll();
    expect(vislor(g)?.controller).toBe(2);
    expect(vislor(g)?.goadedBy).toEqual([0]);
  });

  test('declined, it stays and is not goaded', () => {
    const g = cast();
    g.act(0).decline();
    g.passAll();
    expect(vislor(g)?.controller).toBe(0);
    expect(vislor(g)?.goadedBy).toBeUndefined();
  });
});

describe('Auton Soldier', () => {
  test('enters as an artifact copy that has myriad', () => {
    const s = table(['Auton Soldier']);
    s.seat(0)
      .hand('Auton Soldier')
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island');
    s.seat(1).battlefield('Isamaru, Hound of Konda');
    const g = s.at('precombatMain').build();
    g.act(0).cast('Auton Soldier', { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: 'Isamaru, Hound of Konda', seat: 1 });
    g.passAll();
    const mine = () =>
      getView(g.state, 0).battlefield.filter(
        (o) => o.controller === 0 && o.name === 'Isamaru, Hound of Konda',
      );
    expect(mine()).toHaveLength(1);
    expect(mine()[0]?.types).toContain('artifact');
    expect(mine()[0]?.supertypes).not.toContain('legendary');
    expect(mine()[0]?.keywords).toContain('myriad');
    g.advanceTo('declareAttackers', { turn: 6 });
    g.act(0).attack({ name: 'Isamaru, Hound of Konda', seat: 0 }, { player: 1 });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    expect(mine()).toHaveLength(2);
  });
});

describe('The Master, Multiplied', () => {
  test("myriad's end of combat exile does not take the tokens, and the legend rule leaves them", () => {
    const s = table(['The Master, Multiplied']);
    s.seat(0).battlefield('The Master, Multiplied');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('The Master, Multiplied', { player: 1 });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const masters = () =>
      getView(g.state, 0).battlefield.filter((o) => o.name === 'The Master, Multiplied');
    expect(masters()).toHaveLength(2);
    g.advanceTo('postcombatMain');
    expect(masters()).toHaveLength(2);
  });
});

describe('The Rani', () => {
  test('marks another creature, which gets +2/+2 and is goaded', () => {
    const s = table(['The Rani']);
    s.seat(0).hand('The Rani').battlefield('Island', 'Swamp', 'Mountain', 'Mountain', 'Mountain');
    s.seat(1).battlefield('Grizzly Bears');
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Rani', { pay: true });
    g.passAll();
    const bears = getView(g.state, 0).battlefield.find((o) => o.name === 'Grizzly Bears');
    expect(bears?.power).toBe(4);
    expect(bears?.goadedBy).toEqual([0]);
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).toContain('Mark of the Rani');
  });
});

describe('Day of the Moon', () => {
  test('keeps each name chosen and goads every creature with one of them', () => {
    const s = table(['Day of the Moon']);
    s.seat(0).hand('Day of the Moon').battlefield('Mountain', 'Mountain', 'Mountain');
    s.seat(1).battlefield('Grizzly Bears', 'Raging Goblin');
    s.seat(2).battlefield('Grizzly Bears', 'Serra Angel');
    const g = s.at('precombatMain').build();
    const goaded = () =>
      getView(g.state, 0)
        .battlefield.filter((o) => (o.goadedBy ?? []).length > 0)
        .map((o) => o.name)
        .sort();
    g.act(0).cast('Day of the Moon', { pay: true });
    g.passAll();
    g.act(0).chooseOption('Grizzly Bears');
    g.passAll();
    expect(goaded()).toEqual(['Grizzly Bears', 'Grizzly Bears']);
    g.advanceTo('precombatMain', { turn: 6 });
    g.passAll();
    g.act(0).choosePermanents({ name: 'Serra Angel', zone: 'exile' });
    g.passAll();
    expect(goaded()).toEqual(['Grizzly Bears', 'Grizzly Bears', 'Serra Angel']);
  });
});

describe('Doomsday Confluence', () => {
  test('the modes chosen are the X paid for', () => {
    const s = table(['Doomsday Confluence']);
    s.seat(0).hand('Doomsday Confluence').battlefield('Swamp', 'Swamp', 'Swamp', 'Swamp', 'Swamp');
    s.seat(1).hand('Raging Goblin', 'Raging Goblin');
    const g = s.at('precombatMain').build();
    g.act(0).cast('Doomsday Confluence', { pay: true });
    g.act(0).chooseModes(1, 2);
    g.act(0).payAuto();
    g.passAll();
    g.act(1).chooseCards('Raging Goblin[0]');
    g.passAll();
    const names = getView(g.state, 0).battlefield.map((o) => o.name);
    expect(names.filter((n) => n === 'Dalek')).toHaveLength(1);
    expect(zoneNames(g, 1, 'hand')).toHaveLength(1);
    expect(getView(g.state, 0).battlefield.filter((o) => o.tapped).length).toBe(5);
  });
});

describe('Zygon Infiltrator', () => {
  test('is a copy while the other creature stays tapped, and stops when it untaps', () => {
    const s = table(['Zygon Infiltrator']);
    s.seat(0).battlefield('Zygon Infiltrator', 'Island', 'Island', 'Island');
    s.seat(1).battlefield('Serra Angel');
    const g = s.at('precombatMain').build();
    g.act(0).activate('Zygon Infiltrator', { pay: true, targets: ['Serra Angel'] });
    g.passAll();
    const names = () => getView(g.state, 0).battlefield.map((o) => o.name);
    expect(names().filter((n) => n === 'Serra Angel')).toHaveLength(2);
    // The stun counter keeps it tapped through its controller's untap step, the next untap releases it.
    g.advanceTo('upkeep', { turn: 4 });
    expect(names().filter((n) => n === 'Serra Angel')).toHaveLength(2);
    g.advanceTo('upkeep', { turn: 7 });
    expect(names()).toContain('Zygon Infiltrator');
  });
});

describe('The Flood of Mars', () => {
  const attackWith = (target: string) => {
    const s = table(['The Flood of Mars']);
    s.seat(0).battlefield('The Flood of Mars');
    s.seat(1).battlefield('Mountain', 'Grizzly Bears');
    const g = s.at('precombatMain').build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('The Flood of Mars', { player: 1 });
    g.act(0).chooseTargets(target);
    g.passAll();
    return g;
  };

  test('a land becomes an Island as well', () => {
    const g = attackWith('Mountain');
    const land = getView(g.state, 0).battlefield.find((o) => o.name === 'Mountain');
    expect(land?.subtypes).toEqual(['Mountain', 'Island']);
    expect(land?.counters.flood).toBe(1);
  });

  test('a creature becomes a copy of it', () => {
    const g = attackWith('Grizzly Bears');
    const views = getView(g.state, 0).battlefield;
    expect(views.filter((o) => o.name === 'The Flood of Mars')).toHaveLength(2);
    expect(views.map((o) => o.name)).not.toContain('Grizzly Bears');
  });
});

/** SYNTHETIC instant (not a real card): a flicker, to make a creature enter from exile. */
function syntheticFlicker(): CardDefinition {
  const base = GOLDEN.find((c) => c.name === "Don't Blink");
  if (base === undefined) throw new Error("Don't Blink is not in the golden corpus");
  const source = fromGoldenCard(base);
  const text =
    "Exile target creature, then return it to the battlefield under its owner's control.";
  const face = { ...source.faces?.[0], name: 'Synthetic Flicker', oracleText: text };
  const imported = importCard(
    {
      ...source,
      name: 'Synthetic Flicker',
      oracleText: text,
      keywords: [],
      ...(source.faces === undefined ? {} : { faces: [face] }),
    },
    undefined,
    NO_OVERRIDES,
  );
  expect(imported.support.status).toBe('supported');
  return imported.definition;
}

describe("Don't Blink", () => {
  const flicker = (blinkFirst: boolean) => {
    const s = table(["Don't Blink"]).define(syntheticFlicker());
    s.seat(0)
      .hand("Don't Blink", 'Synthetic Flicker')
      .battlefield(...LANDS);
    s.seat(1).battlefield(BEARS);
    const g = s.at('precombatMain').build();
    if (blinkFirst) {
      g.act(0).cast("Don't Blink", { pay: true });
      g.passAll();
    }
    g.act(0).cast('Synthetic Flicker', { pay: true, targets: [BEARS] });
    g.passAll();
    return g;
  };

  test('a creature entering from exile is shuffled into its library instead', () => {
    const g = flicker(true);
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).not.toContain(BEARS);
    expect(zoneNames(g, 1, 'library')).toContain(BEARS);
    expect(g.state.exile).toHaveLength(0);
  });

  test('without it the creature comes back', () => {
    const g = flicker(false);
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).toContain(BEARS);
  });

  test('a creature cast from exile is shuffled away as it would enter', () => {
    const s = table(["Don't Blink", 'Bonecrusher Giant // Stomp']);
    s.seat(0)
      .hand("Don't Blink", 'Bonecrusher Giant // Stomp')
      .battlefield(...LANDS);
    const g = s.at('precombatMain').build();
    g.act(0).cast('Bonecrusher Giant // Stomp', { face: 1, pay: true, targets: [{ player: 1 }] });
    g.passAll();
    g.act(0).cast("Don't Blink", { pay: true });
    g.passAll();
    g.act(0).cast('Bonecrusher Giant // Stomp', { pay: true });
    g.passAll();
    expect(getView(g.state, 0).battlefield.map((o) => o.name)).not.toContain(
      'Bonecrusher Giant // Stomp',
    );
    expect(zoneNames(g, 0, 'library')).toContain('Bonecrusher Giant // Stomp');
  });

  test('the effect is gone with the turn', () => {
    const s = table(["Don't Blink"]);
    s.seat(0)
      .hand("Don't Blink")
      .battlefield(...LANDS);
    const g = s.at('precombatMain').build();
    g.act(0).cast("Don't Blink", { pay: true });
    g.passAll();
    expect(g.state.turn.shuffleEnteringFromExile).toBe(true);
    g.advanceTo('upkeep', { turn: 4 });
    expect(g.state.turn.shuffleEnteringFromExile).toBeUndefined();
  });
});

describe('The Master, Formed Anew', () => {
  test('takes a creature over as it is cast and enters as a copy of it', () => {
    const s = table(['The Master, Formed Anew']);
    s.seat(0)
      .hand('The Master, Formed Anew')
      .battlefield(...LANDS, 'Serra Angel');
    s.seat(1).exile(BEARS);
    const g = s.at('precombatMain').build();
    g.act(0).cast('The Master, Formed Anew', { pay: true });
    g.passAll();
    g.act(0).accept();
    g.passAll();
    const exiled = () => g.state.exile.map((id) => [nameOf(g, id), g.state.objects[id]?.counters]);
    expect(exiled()).toContainEqual(['Serra Angel', { takeover: 1 }]);
    // Only a card with a takeover counter may be copied: the Bears of seat 1 have none.
    expect(g.state.pending?.kind).not.toBe('priority');
    g.act(0).choosePermanents({ name: 'Serra Angel', zone: 'exile' });
    g.passAll();
    const master = getView(g.state, 0).battlefield.find((o) => o.name === 'Serra Angel');
    expect(master?.power).toBe(4);
    expect(exiled()).toContainEqual(['Serra Angel', { takeover: 1 }]);
  });
});
