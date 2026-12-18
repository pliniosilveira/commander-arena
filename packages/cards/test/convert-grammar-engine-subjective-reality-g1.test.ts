// The Subjective Reality deck (issue 209), the manifest group: the REAL Oracle text of Cloudform, Lightform and Yuriko, the Tiger's Shadow (the corpus's golden.jsonl) goes through
// the grammar with no override, is defined in an engine scenario and is played through applyAction, so the nodes the parser writes for the real text are what the engine runs.
// Pins: CR 303.4 and 702.5a (an enchantment that becomes an Aura with enchant creature), CR 701.40a and 701.40f (manifest, and an empty library), CR 701.3 (attach), CR 704.5m (an Aura
// attached to nothing goes to the graveyard), CR 708.8 (an Aura stays on a permanent turned face up), CR 702.49d (Commander ninjutsu), CR 903.8 (no tax for an activation).
// Scryfall rulings followed: the Form manifests even when it is no longer on the battlefield; with an empty library it goes to its owner's graveyard; it stays on the creature turned face up;
// Commander ninjutsu works from the command zone and changes no commander tax.
import { readFileSync } from 'node:fs';
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);

/** The real card of the golden corpus, imported through the grammar only; it must read as supported. */
function real(name: string): CardDefinition {
  const card = GOLDEN.find((c) => c.name === name);
  if (card === undefined) throw new Error(`${name} is not in the golden corpus`);
  const imported = importCard(fromGoldenCard(card), undefined, NO_OVERRIDES);
  expect(imported.support.reasons, name).toEqual([]);
  expect(imported.support.unparsed, name).toEqual([]);
  expect(imported.support.status, name).toBe('supported');
  expect(validateCard(imported.definition), name).toEqual([]);
  return imported.definition;
}

const FILLER = Array.from({ length: 8 }, () => 'Island');
const SHATTER = parsed('Test Shatter', 'Instant', 'Destroy target enchantment.', {
  manaCost: '{W}',
  colors: ['W'],
});
const faceDownOf = (g: { state: { objects: Record<string, unknown> } }, seat: number) =>
  Object.values(
    g.state.objects as Record<
      string,
      { zone: string; controller: number; faceDown?: unknown; id: string }
    >,
  ).filter((o) => o.zone === 'battlefield' && o.controller === seat && o.faceDown !== undefined);

describe('Cloudform and Lightform', () => {
  const cloudform = real('Cloudform');
  const lightform = real('Lightform');

  test('the lowering: the enters ability makes it an Aura, manifests and attaches it to the manifested creature', () => {
    expect(cloudform.faces[0]?.abilities[0]).toEqual({
      kind: 'triggered',
      trigger: { kind: 'entersBattlefield', what: { kind: 'this' } },
      effect: {
        kind: 'sequence',
        effects: [
          {
            kind: 'becomeAura',
            objects: { kind: 'this' },
            enchant: { kind: 'enchant', filter: { types: ['creature'] } },
          },
          { kind: 'manifest', player: { kind: 'you' } },
          { kind: 'attach', object: { kind: 'this' }, to: { kind: 'moved' } },
        ],
      },
    });
  });

  /** Seat 0 holds the Form and three lands; the top of its library is `top`. Three seats. */
  const build = (form: CardDefinition, land: string, top: readonly string[]) =>
    scenario({ seats: 3 })
      .define(form)
      .define(SHATTER)
      .seat(0)
      .library(...top)
      .hand(form.name)
      .battlefield(land, { count: 3 })
      .battlefield('Forest', { count: 4 })
      .seat(1)
      .library(...FILLER)
      .hand(SHATTER.name)
      .battlefield('Plains')
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0, priority: 0 })
      .build();

  test('it becomes an Aura attached to a face-down 2/2 that has flying and hexproof (CR 303.4, 701.40a)', () => {
    const g = build(cloudform, 'Island', ['Grizzly Bears', ...FILLER]);
    g.act(0).cast(cloudform.name, { pay: true });
    g.passAll();
    g.passAll();
    const down = faceDownOf(g, 0);
    expect(down).toHaveLength(1);
    g.expect.librarySize(0, FILLER.length);
    g.expect.attached(cloudform.name, 'Grizzly Bears');
    g.expect.derived(cloudform.name, { types: ['enchantment'], subtypes: ['Aura'] });
    g.expect.derived('Grizzly Bears', { types: ['creature'], keywords: ['flying', 'hexproof'] });
    g.expect.pt('Grizzly Bears', 2, 2);
    g.expect.invariants();
  });

  test('Lightform gives flying and lifelink', () => {
    const g = build(lightform, 'Plains', ['Grizzly Bears', ...FILLER]);
    g.act(0).cast(lightform.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.attached(lightform.name, 'Grizzly Bears');
    g.expect.derived('Grizzly Bears', { keywords: ['flying', 'lifelink'] });
  });

  test('turned face up, the creature keeps the Form and its keywords (CR 708.8)', () => {
    const g = build(cloudform, 'Island', ['Grizzly Bears', ...FILLER]);
    g.act(0).cast(cloudform.name, { pay: true });
    g.passAll();
    g.passAll();
    g.act(0).turnFaceUp('Grizzly Bears', { pay: true });
    expect(faceDownOf(g, 0)).toHaveLength(0);
    g.expect.attached(cloudform.name, 'Grizzly Bears');
    g.expect.derived('Grizzly Bears', { keywords: ['flying', 'hexproof'] });
    g.expect.invariants();
  });

  test('with an empty library nothing is manifested and the Form goes to the graveyard (CR 701.40f, 704.5m)', () => {
    const g = build(cloudform, 'Island', []);
    g.act(0).cast(cloudform.name, { pay: true });
    g.passAll();
    g.passAll();
    expect(faceDownOf(g, 0)).toHaveLength(0);
    g.expect.zone(cloudform.name, 'graveyard', { seat: 0 });
  });

  test('destroyed in response, the Form still manifests the top card (CR 608.2b)', () => {
    const g = build(cloudform, 'Island', ['Grizzly Bears', ...FILLER]);
    g.act(0).cast(cloudform.name, { pay: true });
    g.passAll();
    // The enters ability is on the stack: seat 1 destroys the enchantment first.
    g.act(0).pass();
    g.act(1).cast(SHATTER.name, { targets: [cloudform.name], pay: true });
    g.passAll();
    g.expect.zone(cloudform.name, 'graveyard', { seat: 0 });
    g.passAll();
    expect(faceDownOf(g, 0)).toHaveLength(1);
    g.expect.librarySize(0, FILLER.length);
    g.expect.invariants();
  });
});

describe("Yuriko, the Tiger's Shadow", () => {
  const yuriko = real("Yuriko, the Tiger's Shadow");
  const YURIKO = yuriko.name;

  test('the lowering: Commander ninjutsu {U}{B}', () => {
    expect(yuriko.faces[0]?.abilities[0]).toEqual({
      kind: 'keyword',
      keyword: { kind: 'ninjutsu', cost: [{ kind: 'mana', symbols: ['U', 'B'] }], commander: true },
    });
  });

  /** Seat 0 attacks with the Bears; Yuriko is its commander in the command zone; three seats; the top card of its library is a mana value 4 card. */
  const build = () =>
    scenario({ seats: 3 })
      .define(yuriko)
      .seat(0)
      .library('Serra Angel', ...FILLER)
      .commander(YURIKO)
      .battlefield('Grizzly Bears', 'Island', 'Swamp')
      .seat(1)
      .library(...FILLER)
      .seat(2)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();

  test('from the command zone it enters attacking, then its trigger reveals a card and drains each opponent (CR 702.49d)', () => {
    const g = build();
    g.advanceTo('declareAttackers');
    g.act(0).declareAttackers([{ attacker: 'Grizzly Bears', target: { player: 2 } }]);
    g.advanceTo('declareBlockers');
    g.act(0).activate({ name: YURIKO, zone: 'command' }, { pay: true });
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.passAll();
    g.expect.zone(YURIKO, 'battlefield', { seat: 0 });
    g.expect.combat({ targets: [{ attacker: YURIKO, target: { player: 2 } }] });
    expect(Object.values(g.state.commanderCasts)).toEqual([]);
    g.advanceTo('endOfCombat');
    g.expect.zone('Serra Angel', 'hand', { seat: 0 });
    // Seat 2 took 1 combat damage and lost 5 (Serra Angel's mana value); seat 1 lost 5.
    g.expect.life(2, 34);
    g.expect.life(1, 35);
    g.expect.life(0, 40);
    g.expect.invariants();
  });
});
