// Lorehold Legacies deck, Digsite Engineer: the REAL Oracle text (golden.jsonl) goes through the grammar as a card with no override and is played through applyAction.
// Pins: CR 111.4 (a token's characteristics and abilities come from the effect), 603.2 (cast trigger), 603.5 (optional cost paid as the ability resolves), 611.3a and 613.4c (a "+N/+N for each"
// effect of a permanent on itself follows the board, layer 7c). Ruling (unverified here, from the owner's brief): the token is created before the artifact spell resolves.
// The near misses of the phrase are the `rejects` of the rules (`parser-registry.test.ts`).
import { readFileSync } from 'node:fs';
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { fromGoldenCard, importCard, parseGolden } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';

const GOLDEN = parseGolden(
  readFileSync(new URL('./fixtures/corpus/golden.jsonl', import.meta.url), 'utf8'),
);
const golden = GOLDEN.find((c) => c.name === 'Digsite Engineer');
if (golden === undefined) throw new Error('Digsite Engineer is not in the golden corpus');
const ENGINEER = importCard(fromGoldenCard(golden), undefined, NO_OVERRIDES);
const NAME = golden.name;

// SYNTHETIC: an artifact spell, an artifact removal spell and a creature spell.
const TRINKET = parsed('SYNTHETIC Trinket', 'Artifact', '', { manaCost: '{1}' });
const SMASH = parsed('SYNTHETIC Smash', 'Instant', 'Destroy target artifact.', { manaCost: '{R}' });
const ELF = parsed('SYNTHETIC Elf', 'Creature — Elf', '', {
  manaCost: '{1}',
  power: '1',
  toughness: '1',
  colors: [],
});

const FILLER = ['Plains', 'Plains', 'Plains', 'Plains'] as const;

const board = (lands: number) =>
  scenario()
    .define(ENGINEER.definition)
    .define(TRINKET)
    .define(SMASH)
    .define(ELF)
    .seat(0)
    .library(...FILLER)
    .hand(TRINKET.name, ELF.name, SMASH.name)
    .battlefield(NAME, ...Array.from({ length: lands }, () => 'Mountain'))
    .seat(1)
    .library(...FILLER)
    .battlefield('Mountain', 'Mountain')
    .at('precombatMain', { active: 0, turn: 3 })
    .build();

describe('the card reads', () => {
  test('supported, nothing unparsed, validateCard is clean', () => {
    expect(ENGINEER.support.unparsed).toEqual([]);
    expect(ENGINEER.support.reasons).toEqual([]);
    expect(ENGINEER.support.status).toBe('supported');
    expect(validateCard(ENGINEER.definition)).toEqual([]);
  });
});

describe('Digsite Engineer', () => {
  test('paid: a Construct that counts itself (1/1 with the spell still on the stack), then grows when the artifact resolves', () => {
    const g = board(3);
    g.act(0).cast(TRINKET.name, { pay: true });
    g.expect.stack([`${NAME} (ability)`, TRINKET.name]);
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    // The token is made before the artifact spell resolves (it is still on the stack): only the token counts.
    g.expect.derived('Construct', {
      types: ['artifact', 'creature'],
      subtypes: ['Construct'],
      colors: [],
    });
    g.expect.pt('Construct', 1, 1);
    g.expect.zone(TRINKET.name, 'stack');
    g.passAll();
    g.expect.zone(TRINKET.name, 'battlefield', { seat: 0 });
    g.expect.pt('Construct', 2, 2);
  });

  test('it shrinks again when an artifact leaves the battlefield', () => {
    const g = board(4);
    g.act(0).cast(TRINKET.name, { pay: true });
    g.passAll();
    g.act(0).accept();
    g.act(0).payAuto();
    g.passAll();
    g.expect.pt('Construct', 2, 2);
    g.act(0).cast(SMASH.name, { targets: [`${TRINKET.name}[0]`], pay: true });
    g.passAll();
    g.expect.zone(TRINKET.name, 'graveyard', { seat: 0 });
    g.expect.pt('Construct', 1, 1);
  });

  test('declined: no token', () => {
    const g = board(3);
    g.act(0).cast(TRINKET.name, { pay: true });
    g.passAll();
    g.act(0).decline();
    g.passAll();
    g.expect.zone('Construct', 'battlefield', { count: 0 });
    g.expect.zone(TRINKET.name, 'battlefield', { seat: 0 });
  });

  test('cannot pay {2}: no token', () => {
    // Two lands: {1} for the artifact leaves one, and {2} cannot be paid, so the engine offers no payment (CR 118.3).
    const g = board(2);
    g.act(0).cast(TRINKET.name, { pay: true });
    g.passAll();
    g.passAll();
    g.expect.zone('Construct', 'battlefield', { count: 0 });
  });

  test('a non-artifact spell does not trigger it', () => {
    const g = board(3);
    g.act(0).cast(ELF.name, { pay: true });
    g.expect.stack([ELF.name]);
  });

  test('an opponent casting an artifact does not trigger it', () => {
    const g = scenario()
      .define(ENGINEER.definition)
      .define(TRINKET)
      .seat(0)
      .library(...FILLER)
      .battlefield(NAME, 'Mountain', 'Mountain', 'Mountain')
      .seat(1)
      .library(...FILLER)
      .hand(TRINKET.name)
      .battlefield('Mountain')
      .at('precombatMain', { active: 1, turn: 3 })
      .build();
    g.act(1).cast(TRINKET.name, { pay: true });
    g.expect.stack([TRINKET.name]);
  });
});
