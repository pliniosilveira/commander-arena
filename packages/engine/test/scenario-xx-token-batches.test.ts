// Tokens created together by one instruction, and creatures put onto the battlefield attacking together. Cards are SYNTHETIC (src/cards/fixtures/synthetic-enters-group.ts,
// synthetic-prismari-g1.ts, synthetic-combat.ts and the two written below) or real fixtures.
// Pins: CR 608.2f (an action on several objects is processed simultaneously), CR 614.12 (which replacement effects modify how a permanent enters is read from the effects that already exist
// before it enters, so tokens entering at the same time do not see each other's "enters with" effects, nor count each other as "already" controlled), CR 614.1c and 122.6 (the counters
// are there as it enters), CR 707.2 (a token copy has the copied ability), CR 508.4 (the controller of a creature put onto the battlefield attacking chooses, for each one, the player,
// planeswalker or battle it attacks; with one choice nothing is asked), CR 506.3 (a player or planeswalker can be attacked).
import { describe, expect, test } from 'vitest';
import { validateCard } from '../src/index';
import { type ScenarioGame, scenario } from '../src/testing/index';
import { singleFaceCard } from './dsl-helpers';

const CHIEF = 'SYNTHETIC Chief Angel'; // 2/2; each other Angel you control enters with a +1/+1 counter for each Angel you already control
const ELDER = 'SYNTHETIC Mutating Elder'; // 2/4; each other creature you control enters with counters equal to its power, and as a Mutant
const SHRINE = 'SYNTHETIC Withering Shrine'; // each creature your opponents control enters with a -1/-1 counter
const RITE = 'SYNTHETIC Replication Rite'; // sorcery {2}{U}{U}, kicker {5}: a token copy of target creature, five when kicked
const SINGER = 'SYNTHETIC Storm Singer'; // attacks: a tapped and attacking copy of each creature token that entered this turn
const SUMMONS = 'SYNTHETIC Angel Summons'; // {3}{W}: a 3/3 Angel token
const SOLDIER_CALL = 'SYNTHETIC Soldier Call'; // a 1/1 Soldier token
const BEAST_CALL = 'SYNTHETIC Beast Call'; // a Beast token
const PW = 'SYNTHETIC Vanilla Planeswalker'; // loyalty 4
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const ANGEL_TOKEN = {
  name: 'Angel',
  manaCost: null,
  types: ['creature'],
  supertypes: [],
  subtypes: ['Angel'],
  colors: ['W'],
  power: 3,
  toughness: 3,
  loyalty: null,
  defense: null,
  oracleText: 'Flying',
  abilities: [{ kind: 'keyword', keyword: { kind: 'flying' } }],
} as const;

const HOST = 'SYNTHETIC Angel Host';
const host = singleFaceCard({
  name: HOST,
  manaCost: ['2', 'W'],
  types: ['sorcery'],
  colors: ['W'],
  colorIdentity: ['W'],
  oracleText: 'Create three 3/3 white Angel creature tokens with flying.',
  spell: {
    effect: {
      kind: 'createToken',
      token: { kind: 'custom', definition: ANGEL_TOKEN },
      count: 3,
    },
  },
});

const BEARER = 'SYNTHETIC Banner Bearer';
const bearer = singleFaceCard({
  name: BEARER,
  manaCost: ['1', 'W'],
  types: ['creature'],
  subtypes: ['Human', 'Soldier'],
  colors: ['W'],
  colorIdentity: ['W'],
  power: 2,
  toughness: 2,
  oracleText: 'Each creature you control enters with an additional +1/+1 counter on it.',
  abilities: [
    {
      kind: 'replacement',
      replacement: {
        kind: 'othersEnterWithCounters',
        what: { types: ['creature'], controller: 'you' },
        counter: '+1/+1',
        count: 1,
      },
    },
  ],
});

const GOBLIN_TOKEN = {
  kind: 'custom',
  definition: {
    name: 'Goblin',
    manaCost: null,
    supertypes: [],
    types: ['creature'],
    subtypes: ['Goblin'],
    colors: ['R'],
    power: 1,
    toughness: 1,
    loyalty: null,
    defense: null,
    oracleText: '',
    abilities: [],
  },
} as const;

const HORDE = 'SYNTHETIC Horde Caller';
const horde = singleFaceCard({
  name: HORDE,
  manaCost: ['2', 'R'],
  types: ['creature'],
  subtypes: ['Goblin'],
  colors: ['R'],
  colorIdentity: ['R'],
  power: 2,
  toughness: 2,
  oracleText:
    'Whenever one or more Goblins you control attack, create three 1/1 red Goblin creature tokens that are tapped and attacking.',
  abilities: [
    {
      kind: 'triggered',
      trigger: { kind: 'attackBatch', who: 'you', atLeast: 1, what: { subtypes: ['Goblin'] } },
      effect: {
        kind: 'createToken',
        token: GOBLIN_TOKEN,
        count: 3,
        tapped: true,
        attacking: { at: { kind: 'triggerAttackedPlayer' }, controllerChooses: true },
      },
    },
  ],
});

describe('the cards are valid', () => {
  test.each([host, bearer, horde])('$name', (card) => {
    expect(validateCard(card)).toEqual([]);
  });
});

const counters = (g: ScenarioGame, name: string, seat = 0) =>
  g
    .find({ name, zone: 'battlefield', seat })
    .filter((o) => o.token !== null)
    .map((o) => o.counters['+1/+1'] ?? 0);

describe('tokens created together and the "enters with" effects of the battlefield (CR 614.12, 608.2f)', () => {
  const hostGame = (mine: readonly string[], theirs: readonly string[] = []) => {
    const g = scenario()
      .seat(0)
      .define(host)
      .library(...LIBRARY)
      .hand(HOST)
      .battlefield(...mine)
      .battlefield('Plains', { count: 3 })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...theirs)
      .build();
    g.act(0).cast(HOST, { pay: true });
    g.passAll();
    return g;
  };

  test('an effect already on the battlefield applies to each token, counted without the tokens entering with it', () => {
    // The Chief is the one Angel already controlled as the three enter together: one counter each, not 1, 2 and 3.
    const g = hostGame([CHIEF]);
    expect(counters(g, 'Angel')).toEqual([1, 1, 1]);
    g.expect.invariants();
  });

  test('an amount that does not read the battlefield, and a creature type, are the same for each token', () => {
    const g = hostGame([ELDER]);
    expect(counters(g, 'Angel')).toEqual([2, 2, 2]);
    for (const angel of g.find({ name: 'Angel', zone: 'battlefield' })) {
      g.expect.pt(angel.id, 5, 5);
      expect(g.view(0).battlefield.find((o) => o.id === angel.id)?.subtypes).toContain('Mutant');
    }
  });

  test("an opponent's effect applies to each token", () => {
    const g = hostGame([], [SHRINE]);
    const angels = g.find({ name: 'Angel', zone: 'battlefield', seat: 0 });
    expect(angels.map((o) => o.counters['-1/-1'] ?? 0)).toEqual([1, 1, 1]);
  });
});

describe('token copies that carry the effect do not apply it to each other (CR 614.12, 707.2)', () => {
  const rite = (chiefSeat: 0 | 1, copied = CHIEF) => {
    const g = scenario()
      .seat(0)
      .define(bearer)
      .library(...LIBRARY)
      .hand(RITE, SUMMONS)
      .battlefield('Island', { count: 9 })
      .battlefield('Plains', { count: 4 })
      .battlefield(...(chiefSeat === 0 ? [copied] : []))
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...(chiefSeat === 1 ? [copied] : []))
      .at('precombatMain', { active: 0 })
      .build();
    const chief = g.find({ name: copied, zone: 'battlefield', seat: chiefSeat })[0];
    if (chief === undefined) throw new Error('no creature to copy');
    g.act(0).cast(RITE, { kicked: true, pay: true, targets: [chief.id] });
    g.passAll();
    return g;
  };

  test("five copies of the opponent's Chief: none gets a counter from the others", () => {
    const g = rite(1);
    expect(counters(g, CHIEF)).toEqual([0, 0, 0, 0, 0]);
    g.expect.invariants();
  });

  test('five copies of my own Chief: each gets the one counter of the Chief already there', () => {
    const g = rite(0);
    expect(counters(g, CHIEF)).toEqual([1, 1, 1, 1, 1]);
  });

  test('an Angel made later, alone, sees all of them: six Chiefs, each counting the six Angels already there', () => {
    const g = rite(0);
    g.act(0).cast(SUMMONS, { pay: true });
    g.passAll();
    g.expect.counters('Angel', { '+1/+1': 36 });
  });

  test('an effect that does not say "other" applies to the token that has it (CR 614.12), and not to the tokens made with it', () => {
    // The Bearer already there gives each copy one counter, and each copy its own one: two each, not 2 to 6.
    const g = rite(0, BEARER);
    expect(counters(g, BEARER)).toEqual([2, 2, 2, 2, 2]);
    g.expect.invariants();
  });
});

describe('copies made by one instruction, one token for each creature it names, enter together (CR 608.2f, 614.12)', () => {
  test('each copy counts the Angels controlled before the copies, not the copies made before it', () => {
    const g = scenario()
      .seat(0)
      .define(host)
      .library(...LIBRARY)
      .hand(HOST)
      .battlefield(CHIEF, SINGER)
      .battlefield('Plains', { count: 3 })
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(HOST, { pay: true });
    g.passAll();
    expect(counters(g, 'Angel')).toEqual([1, 1, 1]);
    g.advanceTo('declareAttackers');
    g.act(0).attack(SINGER);
    g.passAll();
    // Three copies of the Angel tokens, attacking; the Chief and the three Angels were there before them: four counters each.
    expect(counters(g, 'Angel').sort()).toEqual([1, 1, 1, 4, 4, 4]);
    g.expect.invariants();
  });
});

describe('tokens created tapped and attacking choose what each attacks (CR 508.4)', () => {
  const attack = (seats: 2 | 3, planeswalker: boolean) => {
    let b = scenario({ seats })
      .seat(0)
      .define(horde)
      .library(...LIBRARY)
      .battlefield(HORDE, { label: 'horde' })
      .seat(1)
      .library(...LIBRARY)
      .battlefield(...(planeswalker ? [PW] : []));
    if (seats === 3) b = b.seat(2).library(...LIBRARY);
    const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: 'horde', target: { player: 1 } }]);
    g.passAll();
    return g;
  };
  const goblins = (g: ScenarioGame) =>
    g.find({ name: 'Goblin', zone: 'battlefield', seat: 0 }).map((o) => o.id);
  const targetOf = (g: ScenarioGame, id: string) =>
    g.state.combat?.attackers.find((a) => a.object === id)?.target;

  test('one player to attack: nothing is asked, each token attacks that player', () => {
    const g = attack(2, false);
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    const made = goblins(g);
    expect(made).toHaveLength(3);
    for (const id of made) expect(targetOf(g, id)).toEqual({ kind: 'player', seat: 1 });
    g.expect.invariants();
  });

  test('a planeswalker to attack too: each token is asked in turn, with the same two choices', () => {
    const g = attack(2, true);
    const pw = g.object(PW).id;
    const answers = [`permanent:${pw}`, 'player:1', `permanent:${pw}`];
    const asked: string[] = [];
    for (const answer of answers) {
      const d = g.state.pending;
      if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
        throw new Error('expected the choice of what to attack');
      }
      expect([...d.options].sort()).toEqual([`permanent:${pw}`, 'player:1'].sort());
      asked.push(d.attacker as string);
      g.act(0).chooseOption(answer);
    }
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    expect(new Set(asked).size).toBe(3);
    expect(asked.map((id) => targetOf(g, id))).toEqual([
      { kind: 'permanent', object: pw },
      { kind: 'player', seat: 1 },
      { kind: 'permanent', object: pw },
    ]);
    g.expect.invariants();
  });

  test('two opponents: each token is asked, with both players', () => {
    const g = attack(3, false);
    const answers = ['player:2', 'player:1', 'player:2'];
    const asked: string[] = [];
    for (const answer of answers) {
      const d = g.state.pending;
      if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
        throw new Error('expected the choice of what to attack');
      }
      expect([...d.options].sort()).toEqual(['player:1', 'player:2']);
      asked.push(d.attacker as string);
      g.act(0).chooseOption(answer);
    }
    expect(asked.map((id) => targetOf(g, id))).toEqual([
      { kind: 'player', seat: 2 },
      { kind: 'player', seat: 1 },
      { kind: 'player', seat: 2 },
    ]);
    g.expect.invariants();
  });
});

describe('copies of tokens put onto the battlefield attacking (CR 508.4, 707.2)', () => {
  const singer = (planeswalker: boolean) => {
    const g = scenario()
      .seat(0)
      .library(...LIBRARY)
      .battlefield(SINGER, { label: 'singer' })
      .battlefield('Plains', { count: 4 })
      .battlefield('Forest', { count: 3 })
      .hand(SOLDIER_CALL, BEAST_CALL)
      .seat(1)
      .library(...LIBRARY)
      .battlefield(BEARS)
      .battlefield(...(planeswalker ? [PW] : []))
      .at('precombatMain', { active: 0 })
      .build();
    g.act(0).cast(SOLDIER_CALL, { pay: true });
    g.passAll();
    g.act(0).cast(BEAST_CALL, { pay: true });
    g.passAll();
    g.advanceTo('declareAttackers');
    g.act(0).attack('singer');
    g.passAll();
    return g;
  };
  const fresh = (g: ScenarioGame) =>
    (g.state.combat?.attackers ?? []).filter((a) => g.state.objects[a.object]?.token !== null);

  test('one player to attack: both copies attack that player, nothing is asked', () => {
    const g = singer(false);
    expect(g.state.pending?.kind).not.toBe('chooseOption');
    const entered = fresh(g);
    expect(entered).toHaveLength(2);
    for (const a of entered) expect(a.target).toEqual({ kind: 'player', seat: 1 });
  });

  test('a planeswalker to attack too: each copy is asked', () => {
    const g = singer(true);
    const pw = g.object(PW).id;
    const asked: string[] = [];
    for (const answer of [`permanent:${pw}`, 'player:1']) {
      const d = g.state.pending;
      if (d?.kind !== 'chooseOption' || d.purpose !== 'attackTarget') {
        throw new Error('expected the choice of what to attack');
      }
      expect(d.options).toHaveLength(2);
      asked.push(d.attacker as string);
      g.act(0).chooseOption(answer);
    }
    const entered = fresh(g);
    expect(entered).toHaveLength(2);
    expect(entered.find((a) => a.object === asked[0])?.target).toEqual({
      kind: 'permanent',
      object: pw,
    });
    expect(entered.find((a) => a.object === asked[1])?.target).toEqual({
      kind: 'player',
      seat: 1,
    });
    g.expect.invariants();
  });
});
