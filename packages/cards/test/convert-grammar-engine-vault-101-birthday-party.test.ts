// Vault 101: Birthday Party: "I — Create a 1/1 white Human Soldier creature token and a Food token." and "II, III — You may put an Aura or Equipment card from your hand or graveyard onto
// the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control." The Oracle lines are the real ones (SYNTHETIC stored card: the golden
// corpus does not hold it yet). Goes through the grammar (NO_OVERRIDES) and is played through applyAction.
// Pins: CR 714.2b (chapters), CR 608.2d (the player chooses the card as the instruction runs, from the hand or the graveyard), CR 303.4f, 303.4g (an Aura put onto the battlefield enters
// attached to what the player chooses; one that cannot be attached stays), CR 301.5, 701.3 (an Equipment may be attached to a creature the player controls).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parseOnly } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const SAGA = 'SYNTHETIC Vault 101: Birthday Party';
const AURA = 'SYNTHETIC Might Aura';
const BLADE = 'SYNTHETIC Blade';
const BEARS = 'Grizzly Bears';
const LIBRARY = Array.from({ length: 14 }, () => 'Plains');

const imported = parseOnly(
  syntheticCard(
    {
      name: SAGA,
      manaCost: '{3}{W}',
      typeLine: 'Enchantment — Saga',
      oracleText:
        '(As this Saga enters and after your draw step, add a lore counter. Sacrifice after III.)\nI — Create a 1/1 white Human Soldier creature token and a Food token. (A Food token is an artifact with "{2}, {T}, Sacrifice this token: You gain 3 life.")\nII, III — You may put an Aura or Equipment card from your hand or graveyard onto the battlefield. If an Equipment is put onto the battlefield this way, you may attach it to a creature you control.',
      colors: ['W'],
    },
    { layout: 'saga', colorIdentity: ['W'], cmc: 4 },
  ),
);
const DEFINITION = imported.definition;

/** The Saga is on the battlefield with `lore` lore counters; it is seat 0's turn, before the lore counter is added (the draw step). */
const board = (lore: number, hand: string[], graveyard: string[], creature = true) =>
  scenario()
    .define(DEFINITION)
    .seat(0)
    .library(...LIBRARY)
    .hand(...hand)
    .graveyard(...graveyard)
    .battlefield(SAGA, { counters: { lore } })
    .battlefield(...(creature ? [BEARS] : []))
    .seat(1)
    .library(...LIBRARY)
    .at('upkeep', { active: 0, turn: 3 })
    .build();

describe('Vault 101: Birthday Party: the lowering', () => {
  test('is supported and valid', () => {
    expect(imported.support.unparsed).toEqual([]);
    expect(imported.support.reasons).toEqual([]);
    expect(imported.support.status).toBe('supported');
    expect(validateCard(DEFINITION)).toEqual([]);
  });

  test('chapters II and III put a card with either subtype from the hand or the graveyard, then may attach an Equipment', () => {
    const [, second] = (DEFINITION.faces[0]?.abilities ?? []).filter((a) => a.kind === 'triggered');
    expect(second).toMatchObject({
      trigger: { kind: 'chapter' },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'moveToZone',
            objects: {
              kind: 'choose',
              filter: {
                zone: 'hand',
                anyOf: [{ subtypes: ['Aura'] }, { subtypes: ['Equipment'] }],
              },
              optional: true,
              alsoGraveyard: true,
            },
            to: 'battlefield',
          },
          {
            kind: 'conditional',
            condition: { kind: 'objectMatches', of: { kind: 'moved' } },
            effect: { kind: 'sequence' },
          },
        ],
      },
    });
  });
});

describe('Vault 101: Birthday Party: chapter I (CR 111.4, 111.10)', () => {
  test('creates a 1/1 white Human Soldier creature token and a Food token', () => {
    const g = board(0, [], []);
    g.advanceTo('precombatMain');
    g.passAll();
    g.expect.derived('Human Soldier', { types: ['creature'], colors: ['W'] });
    g.expect.pt('Human Soldier', 1, 1);
    g.expect.zone('Food', 'battlefield', { seat: 0, count: 1 });
  });
});

describe('Vault 101: Birthday Party: chapter II (CR 608.2d, 303.4f, 701.3)', () => {
  test('an Equipment of the graveyard is put onto the battlefield and may be attached to a creature', () => {
    const g = board(1, [], [BLADE]);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).chooseCards({ name: BLADE, zone: 'graveyard' });
    g.act(0).choosePermanents(BEARS);
    g.passAll();
    g.expect.zone(BLADE, 'battlefield', { seat: 0, count: 1 });
    g.expect.attached(BLADE, BEARS);
    g.expect.pt(BEARS, 4, 2);
  });

  test('an Aura of the hand is put onto the battlefield attached to what the player chooses', () => {
    const g = board(1, [AURA], []);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).chooseCards(AURA);
    g.expect.zone(AURA, 'battlefield', { seat: 0, count: 1 });
    g.expect.attached(AURA, BEARS);
    g.expect.pt(BEARS, 4, 4);
  });

  test('an Aura that cannot enchant anything does not enter the battlefield (CR 303.4g)', () => {
    const g = board(1, [AURA], [], false);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).chooseCards(AURA);
    g.expect.zone(AURA, 'hand', { seat: 0, count: 1 });
    g.expect.noObject(AURA, { zone: 'battlefield' });
  });

  test('declining puts nothing onto the battlefield', () => {
    const g = board(1, [AURA], [BLADE]);
    g.advanceTo('precombatMain');
    g.passAll();
    g.act(0).chooseCards();
    g.expect.zone(AURA, 'hand', { seat: 0, count: 1 });
    g.expect.zone(BLADE, 'graveyard', { seat: 0, count: 1 });
  });
});
