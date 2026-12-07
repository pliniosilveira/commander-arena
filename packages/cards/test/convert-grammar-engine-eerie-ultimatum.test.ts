// Issue 140 (20 Ways to Win), Eerie Ultimatum: "Return any number of permanent cards with different names from your graveyard to the battlefield." goes through the grammar as a card with no
// override (NO_OVERRIDES), with the Oracle text of the golden corpus, and is played through applyAction, so the nodes the parser writes are what the engine runs.
// Pins: CR 608.2d (the controller chooses as the spell resolves, nothing is targeted), CR 201.2b (no two cards chosen share a name), CR 110.4a (only permanent cards are offered), CR 110.2a
// (they enter under the controller's control, together), CR 303.4f (an Aura returned this way chooses what it enchants as it enters).
import { readFileSync } from 'node:fs';
import { applyAction, getLegalActions, type ObjectId } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { type GoldenCard, parseGolden } from '../src/index';
import { parsed } from './convert-grammar-helpers';

const CORPUS = new URL('./fixtures/corpus/golden.jsonl', import.meta.url);
const real = (name: string): GoldenCard => {
  const card = parseGolden(readFileSync(CORPUS, 'utf8')).find((c) => c.name === name);
  if (card === undefined) throw new Error(`the golden corpus has no ${name}`);
  return card;
};

const GOLDEN = real('Eerie Ultimatum');
const face = GOLDEN.faces[0];
if (face === undefined) throw new Error('Eerie Ultimatum has no face');

const ULTIMATUM = parsed(GOLDEN.name, face.typeLine, face.oracleText, {
  manaCost: face.manaCost,
  colors: [...face.colors],
});
const AURA = parsed('SYNTHETIC Test Aura', 'Enchantment — Aura', 'Enchant creature', {
  manaCost: '{1}{W}',
  colors: ['W'],
});
const BEARS = 'Grizzly Bears';
const OTHER = 'Llanowar Elves';
const BOLT = 'Lightning Bolt';
const LIBRARY = Array.from({ length: 12 }, () => 'Swamp');

const board = (...yard: readonly string[]) => {
  let b = scenario()
    .define(ULTIMATUM)
    .define(AURA)
    .seat(0)
    .library(...LIBRARY)
    .hand(ULTIMATUM.name)
    .battlefield('Plains', { count: 2 })
    .battlefield('Swamp', { count: 3 })
    .battlefield('Forest', { count: 2 });
  for (const name of yard) b = b.graveyard(name);
  return b
    .seat(1)
    .library(...LIBRARY)
    .at('precombatMain', { active: 0 })
    .build();
};

const cast = (g: ReturnType<typeof board>) => {
  g.act(0).cast(ULTIMATUM.name, { pay: true });
  g.passAll();
};

describe('Eerie Ultimatum: the lowering', () => {
  test('a move onto the battlefield of any number of permanent cards of the graveyard with different names', () => {
    expect(ULTIMATUM.faces[0]?.spell?.effect).toEqual({
      kind: 'moveToZone',
      objects: {
        kind: 'choose',
        filter: {
          zone: 'graveyard',
          controller: 'you',
          anyOf: ['artifact', 'creature', 'enchantment', 'land', 'planeswalker', 'battle'].map(
            (t) => ({ types: [t] }),
          ),
        },
        anyNumber: true,
        optional: true,
        differentNames: true,
      },
      to: 'battlefield',
      controller: 'you',
    });
  });
});

describe('Eerie Ultimatum: played', () => {
  test('cards with different names return together, a nonpermanent card is not offered', () => {
    const g = board(BEARS, OTHER, 'Island', BOLT);
    cast(g);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected chooseCards');
    expect(d.legal).toHaveLength(3);
    g.act(0).chooseCards(BEARS, OTHER, 'Island');
    for (const name of [BEARS, OTHER, 'Island']) g.expect.zone(name, 'battlefield', { seat: 0 });
    g.expect.zone(BOLT, 'graveyard', { seat: 0 });
    g.expect.pending('priority', 0);
    g.expect.invariants();
  });

  test('two cards with the same name cannot both be chosen, one of them can', () => {
    const g = board(BEARS, BEARS, OTHER);
    cast(g);
    const d = g.state.pending;
    if (d?.kind !== 'chooseCards') throw new Error('expected chooseCards');
    const twins = d.legal.filter((id) => d.distinctNames?.[id] === BEARS);
    expect(twins).toHaveLength(2);
    const both = twins as ObjectId[];
    expect(applyAction(g.state, 0, { kind: 'chooseCards', objects: both }).ok).toBe(false);
    const listed = getLegalActions(g.state, 0).filter((a) => a.kind === 'chooseCards');
    for (const a of listed) {
      if (a.kind !== 'chooseCards') continue;
      expect(new Set(a.objects.map((id) => d.distinctNames?.[id])).size).toBe(a.objects.length);
    }
    expect(listed.some((a) => a.kind === 'chooseCards' && a.objects.length === 2)).toBe(true);
    g.act(0).chooseCards(`${BEARS}[1]`, OTHER);
    g.expect.zone(BEARS, 'battlefield', { seat: 0 });
    g.expect.zone(OTHER, 'battlefield', { seat: 0 });
    // The other Bears stays in the graveyard.
    expect(
      Object.values(g.state.objects).filter(
        (o) =>
          o.zone === 'graveyard' &&
          o.owner === 0 &&
          o.card !== null &&
          g.state.definitions[g.state.cards[o.card]?.definition ?? -1]?.name === BEARS,
      ),
    ).toHaveLength(1);
  });

  test('choosing none returns nothing', () => {
    const g = board(BEARS, OTHER);
    cast(g);
    g.act(0).chooseCards();
    g.expect.zone(BEARS, 'graveyard', { seat: 0 });
    g.expect.zone(OTHER, 'graveyard', { seat: 0 });
    g.expect.pending('priority', 0);
  });

  test('only the graveyard of the controller is read', () => {
    const g = scenario()
      .define(ULTIMATUM)
      .seat(0)
      .library(...LIBRARY)
      .hand(ULTIMATUM.name)
      .battlefield('Plains', { count: 2 })
      .battlefield('Swamp', { count: 3 })
      .battlefield('Forest', { count: 2 })
      .seat(1)
      .library(...LIBRARY)
      .graveyard(BEARS)
      .at('precombatMain', { active: 0 })
      .build();
    cast(g);
    g.expect.pending('priority', 0);
    g.expect.zone(BEARS, 'graveyard', { seat: 1 });
  });

  test('an Aura returned this way chooses what it enchants as it enters (CR 303.4f)', () => {
    const g = scenario()
      .define(ULTIMATUM)
      .define(AURA)
      .seat(0)
      .library(...LIBRARY)
      .hand(ULTIMATUM.name)
      .battlefield('Plains', { count: 2 })
      .battlefield('Swamp', { count: 3 })
      .battlefield('Forest', { count: 2 })
      .battlefield(BEARS)
      .graveyard(AURA.name)
      .graveyard(OTHER)
      .seat(1)
      .library(...LIBRARY)
      .at('precombatMain', { active: 0 })
      .build();
    cast(g);
    g.act(0).chooseCards(AURA.name, OTHER);
    // The creature returned with it is not on the battlefield yet when the Aura chooses, so the one creature already there is the only host: nothing is asked.
    g.expect.pending('priority', 0);
    const aura = Object.values(g.state.objects).find(
      (o) => o.zone === 'battlefield' && o.attachedTo !== null,
    );
    expect(aura).toBeDefined();
    expect(aura?.attachedTo == null ? undefined : g.state.objects[aura.attachedTo]?.zone).toBe(
      'battlefield',
    );
    g.expect.zone(AURA.name, 'battlefield', { seat: 0 });
    g.expect.zone(OTHER, 'battlefield', { seat: 0 });
    g.expect.invariants();
  });
});
