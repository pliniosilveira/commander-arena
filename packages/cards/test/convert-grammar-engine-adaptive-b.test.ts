// Deck support issue 206, group B: the REAL Oracle text of Dawn's Reflection, Righteous Authority, Kestia, the Cultivator and Elderwood Scion (the corpus's golden.jsonl) goes
// through the grammar as a card with no override, reads as supported, and is played through the engine. Three seats, so every opponent is tested.
import { readFileSync } from 'node:fs';
import { scenario } from '@commander-arena/engine/testing';
import { expect, test } from 'vitest';
import { fromGoldenCard, type GoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES } from './convert-grammar-helpers';

const cards: readonly GoldenCard[] = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const load = (name: string) => {
  const found = cards.find((c) => c.name === name);
  if (found === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(found), undefined, NO_OVERRIDES);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, JSON.stringify(imported.support)).toBe('supported');
  return imported.definition;
};

const dawn = load("Dawn's Reflection");

test("Dawn's Reflection: the land's controller (not the Aura's) adds two mana of colors they choose", () => {
  const b = scenario({ seats: 3 }).define(dawn);
  b.seat(2).battlefield('Forest');
  b.seat(0).battlefield(dawn.name, { attachedTo: 'Forest' });
  const g = b.at('precombatMain', { active: 2, turn: 3 }).build();
  g.act(2).tapForMana('Forest', { extraColors: ['U', 'R'] });
  g.expect.pool(2, 'GUR');
  g.expect.pool(0, '');
  g.expect.pool(1, '');
});

const authority = load('Righteous Authority');
const filler = (n: number) => Array.from({ length: n }, () => 'Plains');

test("Righteous Authority: the bonus is the cards in the hand of the creature's controller, not the Aura's", () => {
  const b = scenario({ seats: 3 }).define(authority);
  b.seat(0)
    .hand('Island', 'Island', 'Island', 'Island')
    .library(...filler(3));
  b.seat(1).library(...filler(3));
  b.seat(2)
    .hand('Plains', 'Plains')
    .battlefield('Grizzly Bears')
    .library(...filler(3));
  b.seat(0).battlefield(authority.name, { attachedTo: 'Grizzly Bears' });
  const g = b.at('precombatMain', { active: 2, turn: 3 }).build();
  // Grizzly Bears is 2/2 and seat 2 holds two cards.
  g.expect.pt('Grizzly Bears', 4, 4);
  g.act(2).playLand('Plains[0]');
  g.expect.pt('Grizzly Bears', 3, 3);
});

test("Righteous Authority: its controller's creature's controller draws the additional card in their own draw step only", () => {
  const b = scenario({ seats: 3 }).define(authority);
  b.seat(0).library(...filler(5));
  b.seat(1).library(...filler(5));
  b.seat(2)
    .battlefield('Grizzly Bears')
    .library(...filler(5));
  b.seat(0).battlefield(authority.name, { attachedTo: 'Grizzly Bears' });
  const g = b.at('upkeep', { active: 2, turn: 3 }).build();
  g.advanceTo('draw');
  g.advanceTo('precombatMain');
  // One card for the turn, one from the Aura: the hand of seat 2 is 2 (the controller of the Aura draws nothing).
  g.expect.handSize(2, 2);
  g.expect.handSize(0, 0);
  g.expect.handSize(1, 0);
});

test('Righteous Authority: on the turn of another player it draws nothing', () => {
  const b = scenario({ seats: 3 }).define(authority);
  b.seat(0).library(...filler(5));
  b.seat(1).library(...filler(5));
  b.seat(2)
    .battlefield('Grizzly Bears')
    .library(...filler(5));
  b.seat(0).battlefield(authority.name, { attachedTo: 'Grizzly Bears' });
  const g = b.at('upkeep', { active: 1, turn: 2 }).build();
  g.advanceTo('draw');
  g.advanceTo('precombatMain');
  g.expect.handSize(1, 1);
  g.expect.handSize(2, 0);
  g.expect.handSize(0, 0);
});

const kestia = load('Kestia, the Cultivator');

/** Seat 0 attacks with `attacker` in the declare attackers step of turn 3; seat 1 and 2 are opponents. */
function attackWith(setup: (b: ReturnType<typeof scenario>) => void, attacker: string) {
  const b = scenario({ seats: 3 }).define(kestia).define(authority);
  b.seat(0).library(...filler(5));
  b.seat(1).library(...filler(5));
  b.seat(2).library(...filler(5));
  setup(b);
  const g = b.at('precombatMain', { active: 0, turn: 3 }).build();
  g.advanceTo('declareAttackers');
  g.act(0).attack(attacker, { player: 1 });
  g.passAll();
  return g;
}

test('Kestia: an enchantment creature you control that attacks draws a card (Kestia is one)', () => {
  const g = attackWith((b) => {
    b.seat(0).battlefield(kestia.name);
  }, kestia.name);
  g.expect.handSize(0, 1);
});

test('Kestia: an enchanted creature you control that attacks draws a card, a plain one does not', () => {
  // Kestia stays home: she is the one with the ability.
  const enchanted = attackWith((b) => {
    b.seat(0)
      .battlefield(kestia.name, 'Grizzly Bears')
      .battlefield(authority.name, { attachedTo: 'Grizzly Bears' });
  }, 'Grizzly Bears');
  enchanted.expect.handSize(0, 1);
  const plain = attackWith((b) => {
    b.seat(0).battlefield(kestia.name, 'Grizzly Bears');
  }, 'Grizzly Bears');
  plain.expect.handSize(0, 0);
});

test('Kestia: an enchanted enchantment creature draws only one card for its attack', () => {
  const g = attackWith((b) => {
    b.seat(0).battlefield(kestia.name).battlefield(authority.name, { attachedTo: kestia.name });
  }, kestia.name);
  g.expect.handSize(0, 1);
});

test("Kestia: it is about creatures you control: an opponent's enchanted creature draws nothing for you", () => {
  const b = scenario({ seats: 3 }).define(kestia).define(authority);
  b.seat(0)
    .battlefield(kestia.name)
    .library(...filler(5));
  b.seat(1)
    .battlefield('Grizzly Bears')
    .battlefield(authority.name, { attachedTo: 'Grizzly Bears' })
    .library(...filler(5));
  b.seat(2).library(...filler(5));
  const g = b.at('precombatMain', { active: 1, turn: 2 }).build();
  g.advanceTo('declareAttackers');
  g.act(1).attack('Grizzly Bears', { player: 2 });
  g.passAll();
  g.expect.handSize(0, 0);
  g.expect.handSize(1, 0);
});

const scion = load('Elderwood Scion');

/** Seat `caster` holds Murder ({1}{B}{B}) with `swamps` Swamps; seat 0 controls the Scion and a Grizzly Bears; the game is in the caster's first main phase. */
function murderGame(caster: number, swamps: number) {
  const b = scenario({ seats: 3 }).define(scion);
  b.seat(0)
    .battlefield(scion.name, 'Grizzly Bears')
    .library(...filler(3));
  b.seat(1).library(...filler(3));
  b.seat(2).library(...filler(3));
  b.seat(caster).hand('Murder').battlefield('Swamp', { count: swamps });
  return b.at('precombatMain', { active: caster, turn: caster + 1 }).build();
}

test('Elderwood Scion: its controller pays {2} less for a spell that targets it (generic mana only)', () => {
  // Murder is {1}{B}{B}: two Swamps pay {B}{B}.
  const g = murderGame(0, 2);
  g.act(0).cast('Murder', { targets: [scion.name], pay: true });
  g.expect.stack(['Murder']);
});

test('Elderwood Scion: its controller pays the full cost for a spell that targets another creature', () => {
  const g = murderGame(0, 2);
  // Whether the spell may be cast at all assumes the most favourable target (D-424): the payment with the real target is what fails.
  expect(() => g.act(0).cast('Murder', { targets: ['Grizzly Bears'], pay: true })).toThrow();
});

test.each([1, 2])(
  'Elderwood Scion: opponent seat %i pays {2} more for a spell that targets it',
  (seat) => {
    const short = murderGame(seat, 4);
    expect(() => short.act(seat).cast('Murder', { targets: [scion.name], pay: true })).toThrow();
    const g = murderGame(seat, 5);
    g.act(seat).cast('Murder', { targets: [scion.name], pay: true });
    g.expect.stack(['Murder']);
  },
);

test.each([1, 2])(
  'Elderwood Scion: opponent seat %i pays the normal cost to target another creature',
  (seat) => {
    const g = murderGame(seat, 3);
    g.act(seat).cast('Murder', { targets: ['Grizzly Bears'], pay: true });
    g.expect.stack(['Murder']);
  },
);
