// Firemind's Foresight, Gigantoplasm, Mizzix of the Izmagnus, Seal of the Guildpact and Steam Augury (issue 229, Seize Control). The REAL Oracle texts (the golden corpus's golden.jsonl)
// go through the grammar with no override and are played at tables of 3. Pins: CR 105.2, 122.1, 202.3, 601.2f, 607.2d, 613.4b, 700.3, 701.23, 701.24, 707.9a; the spells cast are SYNTHETIC.
import { readFileSync } from 'node:fs';
import type { CardDefinition } from '@commander-arena/engine';
import { validateCard } from '@commander-arena/engine';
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
  return imported.definition;
}

const FORESIGHT = real("Firemind's Foresight");
const PLASM = real('Gigantoplasm');
const MIZZIX = real('Mizzix of the Izmagnus');
const SEAL = real('Seal of the Guildpact');
const AUGURY = real('Steam Augury');

const spell = (name: string, manaCost: string[], colors: ('U' | 'R' | 'G')[]): CardDefinition => ({
  ...AUGURY,
  oracleId: `synthetic-${name}`,
  name,
  faces: [
    {
      ...(AUGURY.faces[0] as CardDefinition['faces'][number]),
      name,
      manaCost,
      colors,
      oracleText: '',
      abilities: [],
      spell: { effect: { kind: 'gainLife', player: { kind: 'you' }, amount: 1 } },
    },
  ],
  colorIdentity: colors,
});

const IZZET = spell('SYNTHETIC Izzet Spell', ['3', 'U', 'R'], ['U', 'R']);
const THREE = spell('SYNTHETIC Three', ['2', 'U'], ['U']);
const ONE = spell('SYNTHETIC One', ['R'], ['R']);

const LIBRARY = Array.from({ length: 8 }, () => 'Island');

const base = (experience = 0) => {
  let s = scenario({ seats: 3 });
  for (const card of [FORESIGHT, PLASM, MIZZIX, SEAL, AUGURY, IZZET, THREE, ONE])
    s = s.define(card);
  return s
    .seat(1)
    .library(...LIBRARY)
    .seat(2)
    .library(...LIBRARY)
    .seat(0)
    .experience(experience);
};

describe('the Seize Control cards', () => {
  test('are valid', () => {
    for (const card of [FORESIGHT, PLASM, MIZZIX, SEAL, AUGURY]) {
      expect(validateCard(card), card.name).toEqual([]);
    }
  });

  test('Seal of the Guildpact reduces by each chosen color of the spell', () => {
    const g = base()
      .hand(SEAL.name, IZZET.name)
      .library(...LIBRARY)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Mountain', 'Island')
      .build();
    g.act(0).cast(SEAL.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('U+R');
    g.act(0).cast(IZZET.name, { pay: true });
    g.passAll();
    g.expect.zone(IZZET.name, 'graveyard', { seat: 0 });
  });

  test('Mizzix gets a counter for a larger spell and reduces by its counters', () => {
    const g = base(2)
      .hand(THREE.name)
      .library(...LIBRARY)
      .battlefield(MIZZIX.name)
      .battlefield('Island')
      .build();
    // {2}{U} less {2}; mana value 3 is greater than 2.
    g.act(0).cast(THREE.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.experience).toBe(3);
  });

  test('Mizzix gets no counter for a spell whose mana value only equals its counters', () => {
    const g = base(3)
      .hand(THREE.name)
      .library(...LIBRARY)
      .battlefield(MIZZIX.name)
      .battlefield('Island')
      .build();
    g.act(0).cast(THREE.name, { pay: true });
    g.passAll();
    expect(g.state.seats[0]?.experience).toBe(3);
  });

  test('Gigantoplasm copies a creature and sets its base power and toughness', () => {
    const g = base()
      .hand(PLASM.name)
      .library(...LIBRARY)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Island')
      .seat(1)
      .battlefield('Grizzly Bears')
      .build();
    g.act(0).cast(PLASM.name, { pay: true });
    g.passAll();
    g.act(0).choosePermanents({ name: 'Grizzly Bears', seat: 1 });
    const copy = { name: 'Grizzly Bears', seat: 0 } as const;
    g.act(0).activate(copy, { x: 3, pay: true });
    g.passAll();
    g.expect.pt(copy, 3, 3);
  });

  test("Firemind's Foresight finds one instant of each mana value, then shuffles", () => {
    const g = base()
      .hand(FORESIGHT.name)
      .library(THREE.name, ONE.name, ...LIBRARY)
      .battlefield('Island', 'Island', 'Island', 'Island', 'Island', 'Island', 'Mountain')
      .build();
    g.act(0).cast(FORESIGHT.name, { pay: true });
    g.passAll();
    // The effects are those of three searches, in this order, and a shuffle.
    g.act(0).chooseCards(THREE.name);
    if (g.state.pending?.kind === 'chooseCards' && g.state.pending.legal.length === 0) {
      g.act(0).chooseCards();
    }
    g.act(0).chooseCards(ONE.name);
    g.passAll();
    g.expect.zone(THREE.name, 'hand', { seat: 0 });
    g.expect.zone(ONE.name, 'hand', { seat: 0 });
  });

  test('Steam Augury: you separate, the opponent you chose picks the pile you get', () => {
    const g = base()
      .hand(AUGURY.name)
      .library('Grizzly Bears', 'Mountain', 'Forest', 'Plains', 'Swamp', ...LIBRARY)
      .battlefield('Island', 'Island', 'Mountain', 'Mountain')
      .build();
    g.act(0).cast(AUGURY.name, { pay: true });
    g.passAll();
    // Which of the two opponents is yours to say (the 2013 ruling).
    g.act(0).chooseOption('seat:2');
    g.act(0).chooseCards('Grizzly Bears', 'Mountain');
    const d = g.state.pending;
    expect(d?.seat).toBe(2);
    g.act(2).chooseOption('pile1');
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.zone('Mountain', 'hand', { seat: 0 });
    g.expect.zone('Forest', 'graveyard', { seat: 0 });
  });
});
