// Several independent "up to one target <type> card" targets of one graveyard in one list (Reconstruct History, CR 601.2c, 115.1): the Oracle text of the card read by the grammar, the
// nodes the lowering produces, and the engine running what was lowered. The card text is real (the golden corpus); every card of the scenarios is SYNTHETIC.
import { type CardDefinition, syntheticCard, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { dropped, readAll } from './parser-p5-helpers';

const TEXT =
  'Return up to one target artifact card, up to one target enchantment card, up to one target instant card, up to one target sorcery card, and up to one target planeswalker card from your graveyard to your hand.\nExile ~.';

const slot = (id: string, type: string) => ({
  id,
  what: { kind: 'object', filter: { zone: 'graveyard', types: [type], controller: 'you' } },
  min: 0,
  max: 1,
});

/** A card with the given types (a SYNTHETIC copy of a party member, with the type line changed). */
function typed(name: string, types: string[]): CardDefinition {
  const card = syntheticCard('SYNTHETIC Party Cleric');
  const [face] = card.faces;
  if (face === undefined) throw new Error('no face');
  const planeswalker = types.includes('planeswalker');
  const made = {
    ...card,
    name,
    faces: [
      {
        ...face,
        name,
        types,
        subtypes: [],
        power: types.includes('creature') ? 1 : null,
        toughness: types.includes('creature') ? 1 : null,
        ...(planeswalker ? { loyalty: 3 } : {}),
        // An instant or a sorcery needs a spell: a card that draws one.
        ...(types.includes('instant') || types.includes('sorcery')
          ? { spell: readAll('Draw a card.', 'instant').spell }
          : {}),
      },
    ],
  } as unknown as CardDefinition;
  return made;
}

function lowered(name: string, text: string, type: 'sorcery' | 'instant') {
  const base = syntheticCard('SYNTHETIC Party Cleric');
  const [baseFace] = base.faces;
  if (baseFace === undefined) throw new Error('no face');
  const spell = readAll(text, type).spell;
  if (spell === null || spell === undefined) throw new Error('no spell');
  const card = {
    ...base,
    name,
    faces: [
      {
        ...baseFace,
        name,
        types: [type],
        subtypes: [],
        power: null,
        toughness: null,
        abilities: [],
        spell,
      },
    ],
  } as unknown as CardDefinition;
  expect(validateCard(card)).toEqual([]);
  return card;
}

const REC = 'SYNTHETIC Rebuild History';
const CARDS = {
  art: typed('SYNTHETIC Grave Artifact', ['artifact']),
  ench: typed('SYNTHETIC Grave Enchantment', ['enchantment']),
  inst: typed('SYNTHETIC Grave Instant', ['instant']),
  sorc: typed('SYNTHETIC Grave Sorcery', ['sorcery']),
  walker: typed('SYNTHETIC Grave Walker', ['planeswalker']),
  both: typed('SYNTHETIC Grave Artifact Enchantment', ['artifact', 'enchantment']),
  other: typed('SYNTHETIC Grave Creature', ['creature']),
};

/** Casts `name` and answers its targets decision with the card of each given label for the slot of that number (1-based), the slots left out empty (CR 601.2c, "up to one"). */
function castSlots(g: ReturnType<typeof build>, name: string, picks: Record<number, string>) {
  g.act(0).cast(name);
  const d = g.state.pending;
  if (d?.kind !== 'targets') throw new Error('expected a targets decision');
  const targets = d.specs.flatMap((spec, i) => {
    const label = picks[i + 1];
    return label === undefined
      ? []
      : [{ kind: 'object' as const, id: g.id(label), specId: spec.specId }];
  });
  g.act(0).try.action({ kind: 'chooseTargets', targets });
  g.act(0).payAuto();
}

function build(extra?: { opponentGrave?: boolean; exiler?: boolean }) {
  const rec = lowered(REC, TEXT, 'sorcery');
  const b = scenario()
    .seat(0)
    .define(rec)
    .define(CARDS.art)
    .define(CARDS.ench)
    .define(CARDS.inst)
    .define(CARDS.sorc)
    .define(CARDS.walker)
    .define(CARDS.both)
    .define(CARDS.other)
    .hand(REC)
    .battlefield('Island', { count: 6 })
    .graveyard(CARDS.art.name, { label: 'art' })
    .graveyard(CARDS.ench.name, { label: 'ench' })
    .graveyard(CARDS.inst.name, { label: 'inst' })
    .graveyard(CARDS.sorc.name, { label: 'sorc' })
    .graveyard(CARDS.walker.name, { label: 'walker' })
    .graveyard(CARDS.both.name, { label: 'both' })
    .graveyard(CARDS.other.name, { label: 'other' })
    .seat(1)
    .library('Island', { count: 4 });
  if (extra?.opponentGrave === true) {
    b.define(CARDS.art).graveyard(CARDS.art.name, { label: 'theirs' });
  }
  if (extra?.exiler === true) {
    const exile = lowered('SYNTHETIC Grave Hate', 'Exile target card from a graveyard.', 'instant');
    b.define(exile).hand('SYNTHETIC Grave Hate').battlefield('Island', { count: 2 });
  }
  return b.at('precombatMain', { active: 0 }).build();
}

describe('"up to one target ... card, ..., and up to one target ... card from your graveyard to your hand"', () => {
  test('each card is its own optional target of your graveyard, each its own return, then the spell exiles itself', () => {
    const face = readAll(TEXT, 'sorcery');
    expect(face.spell?.targets).toEqual([
      slot('t1', 'artifact'),
      slot('t2', 'enchantment'),
      slot('t3', 'instant'),
      slot('t4', 'sorcery'),
      slot('t5', 'planeswalker'),
    ]);
    expect(face.spell?.effect).toEqual({
      kind: 'sequence',
      effects: [
        ...['t1', 't2', 't3', 't4', 't5'].map((id) => ({
          kind: 'moveToZone',
          objects: { kind: 'target', id },
          to: 'hand',
        })),
        { kind: 'exile', objects: { kind: 'thisSpell' } },
      ],
    });
  });

  test('is not read from another graveyard, with no zone, with a plural, or with a missing separator', () => {
    for (const text of [
      "Return up to one target artifact card, up to one target enchantment card, and up to one target instant card from an opponent's graveyard to your hand.",
      'Return up to one target artifact card, up to one target enchantment card, and up to one target instant card to your hand.',
      'Return up to one target artifact card, up to one target enchantment card, and up to one target instant card from a graveyard to your hand.',
      'Return up to one target artifact card up to one target enchantment card and up to one target instant card from your graveyard to your hand.',
      'Return up to one target artifact card, up to two target enchantment cards, and up to one target instant card from your graveyard to your hand.',
    ]) {
      expect(dropped(text, 'sorcery').reason, text).toBeDefined();
    }
  });

  test('all five chosen: all return to the hand, and the spell is exiled, not in the graveyard', () => {
    const g = build();
    g.act(0).cast(REC, {
      targets: ['art', 'ench', 'inst', 'sorc', 'walker'],
      pay: true,
    });
    g.passAll();
    for (const c of [CARDS.art, CARDS.ench, CARDS.inst, CARDS.sorc, CARDS.walker]) {
      g.expect.zone(c.name, 'hand', { seat: 0 });
    }
    g.expect.zone(CARDS.other.name, 'graveyard', { seat: 0 });
    g.expect.zone(CARDS.both.name, 'graveyard', { seat: 0 });
    g.expect.zone(REC, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('none chosen: nothing returns, and the spell is still exiled', () => {
    const g = build();
    g.act(0).cast(REC, { targets: [], pay: true });
    g.passAll();
    g.expect.zone(CARDS.art.name, 'graveyard', { seat: 0 });
    g.expect.zone(CARDS.walker.name, 'graveyard', { seat: 0 });
    g.expect.zone(REC, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('one chosen for the second slot only: just that card returns', () => {
    const g = build();
    castSlots(g, REC, { 2: 'ench' });
    g.passAll();
    g.expect.zone(CARDS.ench.name, 'hand', { seat: 0 });
    g.expect.zone(CARDS.art.name, 'graveyard', { seat: 0 });
    g.expect.zone(REC, 'exile', { seat: 0 });
  });

  test('a card of two of the types is a legal target of either slot, and returns once', () => {
    // CR 115.1: each "target" is its own instance of the word, so an artifact enchantment card may be chosen for the artifact slot and the enchantment slot; it moves to the hand once.
    const g = build();
    castSlots(g, REC, { 1: 'both', 2: 'both', 3: 'inst' });
    g.passAll();
    g.expect.zone(CARDS.both.name, 'hand', { seat: 0 });
    g.expect.zone(CARDS.inst.name, 'hand', { seat: 0 });
    g.expect.zone(CARDS.ench.name, 'graveyard', { seat: 0 });
    g.expect.zone(CARDS.art.name, 'graveyard', { seat: 0 });
    g.expect.zone(REC, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('a card of two types is not a legal target of a slot of neither type', () => {
    const g = build();
    g.act(0).cast(REC);
    const d = g.state.pending;
    if (d?.kind !== 'targets') throw new Error('expected a targets decision');
    const sorcerySlot = d.specs[3];
    if (sorcerySlot === undefined) throw new Error('no slot');
    expect(
      g.act(0).try.action({
        kind: 'chooseTargets',
        targets: [{ kind: 'object', id: g.id('both'), specId: sorcerySlot.specId }],
      }).ok,
    ).toBe(false);
  });

  test('a target that left the graveyard is skipped; the others still return, and the spell is exiled', () => {
    const g = build({ exiler: true });
    castSlots(g, REC, { 1: 'art', 3: 'inst', 5: 'walker' });
    g.act(0).pass();
    g.act(1).cast('SYNTHETIC Grave Hate', { targets: ['inst'], pay: true });
    g.passAll();
    g.expect.zone(CARDS.inst.name, 'exile');
    g.expect.zone(CARDS.art.name, 'hand', { seat: 0 });
    g.expect.zone(CARDS.walker.name, 'hand', { seat: 0 });
    g.expect.zone(REC, 'exile', { seat: 0 });
    g.expect.invariants();
  });

  test('every target gone: the spell does not resolve and goes to the graveyard, not exile', () => {
    const g = build({ exiler: true });
    castSlots(g, REC, { 1: 'art' });
    g.act(0).pass();
    g.act(1).cast('SYNTHETIC Grave Hate', { targets: ['art'], pay: true });
    g.passAll();
    g.expect.zone(CARDS.art.name, 'exile');
    g.expect.zone(REC, 'graveyard', { seat: 0 });
  });

  test('a card in an opponent graveyard is not a legal target', () => {
    const g = build({ opponentGrave: true });
    expect(() => g.act(0).cast(REC, { targets: ['theirs'], pay: true })).toThrow();
  });
});
