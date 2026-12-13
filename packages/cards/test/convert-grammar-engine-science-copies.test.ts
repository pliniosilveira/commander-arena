// Deck "Science! (Fallout)", group B: the REAL cards of the golden corpus (Synth Infiltrator, Curie Emergent Intelligence, Shaun Father of Synths, The Prydwen Steel Flagship, Paladin Danse
// Steel Maverick, Open the Vaults, Nick Valentine Private Eye), read through the grammar only and played through applyAction on 3 seat tables. The CR text was not available in this
// session (`pnpm rule` has no file), so rule numbers are only those the repository already cites for the same mechanics (707.2, 707.9b copy exceptions; 608.2h and 400.7 last known information).
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const real = (name: string) => {
  const card = cards.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  return imported;
};
const def = (name: string): CardDefinition => real(name).definition;

const INFILTRATOR = def('Synth Infiltrator');
const CURIE = def('Curie, Emergent Intelligence');
const SHAUN = def('Shaun, Father of Synths');
const PRYDWEN = def('The Prydwen, Steel Flagship');
const DANSE = def('Paladin Danse, Steel Maverick');
const VAULTS = def('Open the Vaults');
const NICK = def('Nick Valentine, Private Eye');

const BEAR = parsed('SYNTHETIC Bear', 'Creature — Bear', '', { power: '2', toughness: '2' });
const BIG = parsed('SYNTHETIC Big Robot', 'Artifact Creature — Robot', 'Flying', {
  manaCost: '{3}',
  power: '4',
  toughness: '3',
});
const HUMAN = parsed('SYNTHETIC Human', 'Creature — Human Soldier', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
});
const ROCK = parsed('SYNTHETIC Rock', 'Artifact', '', { manaCost: '{1}' });
const WALL = parsed('SYNTHETIC Wall', 'Creature — Wall', '', { power: '0', toughness: '4' });
const GRIZZLY = parsed('SYNTHETIC Plain Bear', 'Artifact Creature — Bear', '', {
  power: '3',
  toughness: '3',
});
const LEGEND = parsed('SYNTHETIC Legend', 'Legendary Creature — Elf Warrior', '', {
  power: '3',
  toughness: '2',
});
const RING = parsed('SYNTHETIC Ring', 'Enchantment', '', { manaCost: '{1}' });
const AURA = parsed('SYNTHETIC Aura', 'Enchantment — Aura', 'Enchant creature', {
  manaCost: '{1}',
});
const SPELLS = [BEAR, BIG, HUMAN, ROCK, WALL, GRIZZLY, LEGEND, RING, AURA];

const FILLER = Array.from({ length: 30 }, () => 'Island');

const base = (seats: 3 | 4 = 3) => {
  let b = scenario({ seats });
  for (const c of [INFILTRATOR, CURIE, SHAUN, PRYDWEN, DANSE, VAULTS, NICK, ...SPELLS])
    b = b.define(c);
  for (let s = 0; s < seats; s++) b = b.seat(s as 0 | 1 | 2 | 3).library(...FILLER);
  return b;
};

describe('support', () => {
  test.each([
    'Synth Infiltrator',
    'Curie, Emergent Intelligence',
    'Shaun, Father of Synths',
    'The Prydwen, Steel Flagship',
    'Paladin Danse, Steel Maverick',
    'Open the Vaults',
    'Nick Valentine, Private Eye',
  ])('%s is supported', (name) => {
    expect(real(name).support.status).toBe('supported');
  });
});

describe('Synth Infiltrator', () => {
  test('enters as a copy of any creature, and is a Synth artifact creature too', () => {
    const g = base()
      .seat(0)
      .hand(INFILTRATOR.name)
      .battlefield('Island', { count: 5 })
      .seat(1)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(INFILTRATOR.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: BEAR.name, seat: 1, zone: 'battlefield' });
    g.expect.pt(INFILTRATOR.name, 2, 2);
    g.expect.derived(INFILTRATOR.name, {
      types: ['creature', 'artifact'],
      subtypes: ['Bear', 'Synth'],
    });
    g.expect.invariants();
  });
});

describe('Synth Infiltrator: the choice is optional', () => {
  test('declining leaves a 0/0 that dies', () => {
    const g = base()
      .seat(0)
      .hand(INFILTRATOR.name)
      .battlefield('Island', { count: 5 })
      .seat(1)
      .battlefield(BEAR.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(INFILTRATOR.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents();
    g.expect.zone(INFILTRATOR.name, 'graveyard');
  });
});

describe('Paladin Danse', () => {
  test('exiling it gives each artifact or Human creature of its controller indestructible, and only those', () => {
    const g = base()
      .seat(0)
      .battlefield(DANSE.name, GRIZZLY.name, HUMAN.name, BEAR.name)
      .seat(1)
      .battlefield(BIG.name, HUMAN.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(DANSE.name);
    g.passAll();
    g.expect.zone(DANSE.name, 'exile');
    g.expect.derived(GRIZZLY.name, { keywords: ['indestructible'] });
    g.expect.derived(
      { name: HUMAN.name, seat: 0, zone: 'battlefield' },
      { keywords: ['indestructible'] },
    );
    g.expect.derived(BEAR.name, { keywords: [] });
    g.expect.derived(BIG.name, { keywords: ['flying'] });
    g.expect.derived({ name: HUMAN.name, seat: 1, zone: 'battlefield' }, { keywords: [] });
    g.expect.invariants();
  });

  test('the set is fixed when the ability resolves: a creature that arrives later is not protected', () => {
    const g = base()
      .seat(0)
      .battlefield(DANSE.name, GRIZZLY.name)
      .hand(HUMAN.name)
      .battlefield('Island', { count: 3 })
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).activate(DANSE.name);
    g.passAll();
    g.act(0).cast(HUMAN.name, { pay: true });
    g.passAll();
    g.expect.derived(GRIZZLY.name, { keywords: ['indestructible'] });
    g.expect.derived(HUMAN.name, { keywords: [] });
  });
});

describe('Nick Valentine', () => {
  test('only artifact creatures can block it', () => {
    const g = base()
      .seat(0)
      .battlefield(NICK.name)
      .seat(1)
      .battlefield(BEAR.name, GRIZZLY.name)
      .seat(2)
      .battlefield(WALL.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack(NICK.name, { player: 1 });
    g.advanceTo('declareBlockers');
    const block = (name: string) => ({
      declareBlockers: [
        { blocker: { name, seat: 1 as const, zone: 'battlefield' as const }, attacker: NICK.name },
      ],
    });
    g.expect.legal(1, block(GRIZZLY.name));
    g.expect.illegal(1, block(BEAR.name));
  });
});

describe('Open the Vaults', () => {
  test('returns artifact and enchantment cards from every graveyard under their owners control', () => {
    const g = base(4)
      .seat(0)
      .hand(VAULTS.name)
      .battlefield('Plains', { count: 6 })
      .graveyard(ROCK.name, BEAR.name)
      .seat(1)
      .graveyard(RING.name, GRIZZLY.name, WALL.name)
      .seat(3)
      .graveyard(BIG.name, AURA.name)
      .at('precombatMain', { active: 0, turn: 1 })
      .build();
    g.act(0).cast(VAULTS.name, { pay: true });
    g.passAll();
    g.expect.zone(ROCK.name, 'battlefield', { seat: 0 });
    g.expect.zone(RING.name, 'battlefield', { seat: 1 });
    g.expect.zone(GRIZZLY.name, 'battlefield', { seat: 1 });
    g.expect.zone(BIG.name, 'battlefield', { seat: 3 });
    g.expect.zone(BEAR.name, 'graveyard', { seat: 0 });
    g.expect.zone(WALL.name, 'graveyard', { seat: 1 });
    // An Aura with nothing to enchant stays in the graveyard; with a creature around it is not placed unattached by this effect either.
    g.expect.invariants();
  });
});

const drawn = (
  g: ReturnType<typeof base>['build'] extends () => infer R ? R : never,
  seat: 0 | 1 | 2,
) => g.state.seats[seat]?.hand.length ?? -1;

describe('Curie, Emergent Intelligence', () => {
  const curieTable = () =>
    base()
      .seat(0)
      .battlefield(CURIE.name, GRIZZLY.name, BIG.name, 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('draws cards equal to its base power on combat damage to a player', () => {
    const g = curieTable();
    g.advanceTo('declareAttackers');
    g.act(0).attack(CURIE.name, { player: 1 });
    g.advanceTo('endOfCombat');
    expect(drawn(g, 0)).toBe(1);
  });

  test('exiling another nontoken artifact creature turns it into a copy with the same ability, base power 3', () => {
    const g = curieTable();
    g.act(0).activate(CURIE.name, { ability: 1, pay: true });
    g.act(0).choosePermanents(GRIZZLY.name);
    g.passAll();
    g.expect.zone(GRIZZLY.name, 'exile');
    g.expect.pt(CURIE.name, 3, 3);
    g.advanceTo('declareAttackers');
    g.act(0).attack(CURIE.name, { player: 1 });
    g.advanceTo('endOfCombat');
    expect(drawn(g, 0)).toBe(3);
    g.expect.invariants();
  });

  test('Curie itself is not a choice for the cost ("another")', () => {
    const g = base()
      .seat(0)
      .battlefield(CURIE.name, 'Island', 'Island')
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { activate: CURIE.name, ability: 1 });
  });

  test('a creature of another player or a token cannot be exiled for it', () => {
    const g = base()
      .seat(0)
      .battlefield(CURIE.name, 'Island', 'Island')
      .seat(1)
      .battlefield(GRIZZLY.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.expect.illegal(0, { activate: CURIE.name, ability: 1 });
  });
});

describe('Curie copying a copy', () => {
  test('exiling a Synth Infiltrator that copied a 3/3 makes Curie a 3/3 (base power 3, not 0) with the Synth types', () => {
    const g = base()
      .seat(0)
      .hand(INFILTRATOR.name)
      .battlefield(CURIE.name)
      .battlefield('Island', { count: 7 })
      .seat(1)
      .battlefield(GRIZZLY.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.act(0).cast(INFILTRATOR.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: GRIZZLY.name, seat: 1, zone: 'battlefield' });
    g.act(0).activate(CURIE.name, { ability: 1, pay: true });
    g.passAll();
    g.expect.pt(CURIE.name, 3, 3);
    g.expect.derived(CURIE.name, { subtypes: ['Bear', 'Synth'] });
    g.expect.invariants();
  });
});

describe('Shaun, Father of Synths', () => {
  const shaunTable = () =>
    base()
      .seat(0)
      .battlefield(SHAUN.name, LEGEND.name, BEAR.name)
      .seat(1)
      .battlefield(WALL.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
  type G = ReturnType<typeof shaunTable>;
  const tokensOf = (g: G, name: string) =>
    g.state.battlefield.filter((id) => {
      const o = g.state.objects[id];
      return o?.token?.characteristics.name === name;
    });
  /** Attacks with Shaun and the Legend, and lets the trigger make its copy. */
  const attack = (g: G) => {
    g.advanceTo('declareAttackers');
    g.act(0).attack([SHAUN.name, LEGEND.name], { player: 1 });
    g.passAll();
    g.act(0).accept();
    // Three seats: the controller chooses which player the token attacks.
    g.act(0).chooseOption('player:2');
    g.passAll();
  };

  test('a tapped and attacking copy of another attacking legendary creature, not legendary and a Synth artifact', () => {
    const g = shaunTable();
    attack(g);
    expect(tokensOf(g, LEGEND.name)).toHaveLength(1);
    const token = tokensOf(g, LEGEND.name)[0] ?? '';
    g.expect.derived(token, {
      types: ['creature', 'artifact'],
      supertypes: [],
      subtypes: ['Elf', 'Warrior', 'Synth'],
    });
    g.expect.pt(token, 3, 2);
    g.expect.tapped(token);
    const entry = g.state.combat?.attackers.find((a) => a.object === token);
    expect(entry?.target).toEqual({ kind: 'player', seat: 2 });
    g.expect.invariants();
  });

  test('declining the may makes no token', () => {
    const g = shaunTable();
    g.advanceTo('declareAttackers');
    g.act(0).attack([SHAUN.name, LEGEND.name], { player: 1 });
    g.passAll();
    g.act(0).decline();
    expect(tokensOf(g, LEGEND.name)).toHaveLength(0);
  });

  test('Shaun itself is not a legal target: attacking with Shaun alone does not even ask', () => {
    const g = shaunTable();
    g.advanceTo('declareAttackers');
    g.act(0).attack(SHAUN.name, { player: 1 });
    g.passAll();
    g.expect.noObject(LEGEND.name, { zone: 'graveyard' });
    expect(g.state.pending?.kind).not.toBe('confirmOptional');
  });

  test('when Shaun leaves the battlefield, every Synth token its controller has is exiled, and no other token', () => {
    const forge = parsed(
      'SYNTHETIC Forge',
      'Instant',
      'Create a 1/1 colorless Synth artifact creature token.',
      { manaCost: '{1}' },
    );
    const soldiers = parsed(
      'SYNTHETIC Muster',
      'Instant',
      'Create a 1/1 white Soldier creature token.',
      { manaCost: '{1}' },
    );
    const doom = parsed('SYNTHETIC Doom', 'Instant', 'Destroy target creature.', {
      manaCost: '{1}',
    });
    const g = base()
      .define(forge)
      .define(soldiers)
      .define(doom)
      .seat(0)
      .battlefield(SHAUN.name, LEGEND.name)
      .battlefield('Island', { count: 3 })
      .hand(forge.name, soldiers.name, doom.name)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack([SHAUN.name, LEGEND.name], { player: 1 });
    g.passAll();
    g.act(0).accept();
    g.act(0).chooseOption('player:2');
    g.passAll();
    g.act(0).cast(forge.name, { pay: true });
    g.passAll();
    g.act(0).cast(soldiers.name, { pay: true });
    g.passAll();
    const count = (seat: number, name: string) =>
      g.state.battlefield.filter((id) => {
        const o = g.state.objects[id];
        return o?.owner === seat && o.token?.characteristics.name === name;
      }).length;
    expect(count(0, 'SYNTHETIC Legend')).toBe(1);
    g.act(0).cast(doom.name, { targets: [SHAUN.name], pay: true });
    g.passAll();
    g.expect.zone(SHAUN.name, 'graveyard');
    // The copy Shaun made and the Synth token of the Forge are both exiled; the Soldier and the original Legend stay.
    expect(count(0, 'SYNTHETIC Legend')).toBe(0);
    g.expect.zone(LEGEND.name, 'battlefield', { count: 1 });
    expect(g.state.battlefield.filter((id) => g.state.objects[id]?.token !== null)).toHaveLength(1);
    g.expect.invariants();
  });
});

describe('The Prydwen, Steel Flagship', () => {
  const knights = (g: { state: import('@commander-arena/engine').GameState }) =>
    g.state.battlefield.filter(
      (id) => g.state.objects[id]?.token?.characteristics.name === 'Human Knight',
    );
  const table = () =>
    base()
      .seat(0)
      .battlefield(PRYDWEN.name)
      .hand(ROCK.name)
      .battlefield('Island', { count: 2 })
      .seat(1)
      .hand(ROCK.name)
      .battlefield('Island', { count: 2 })
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('another nontoken artifact makes a Knight that is 4/4 on the turn an artifact entered, and 2/2 afterwards', () => {
    const g = table();
    g.act(0).cast(ROCK.name, { pay: true });
    g.passAll();
    g.passAll();
    const [knight = ''] = knights(g);
    expect(knights(g)).toHaveLength(1);
    g.expect.pt(knight, 4, 4);
    g.expect.derived(knight, { types: ['creature'], subtypes: ['Human', 'Knight'], colors: ['W'] });
    g.advanceTo('upkeep', { turn: 4 });
    g.expect.pt(knight, 2, 2);
    g.expect.invariants();
  });

  test('an artifact entering under another players control does not pump it', () => {
    const g = table();
    g.act(0).cast(ROCK.name, { pay: true });
    g.passAll();
    g.passAll();
    const [knight = ''] = knights(g);
    g.advanceTo('upkeep', { turn: 4 });
    g.advanceTo('precombatMain');
    g.act(1).cast(ROCK.name, { pay: true });
    g.passAll();
    g.expect.pt(knight, 2, 2);
  });
});
