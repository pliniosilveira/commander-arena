// "Creatures of the creature type of your choice get +2/+2 until end of turn." (Tribal Unity, Defensive Maneuvers, Witch's Vengeance, Karona, False God, Tribal Forcemage, Extinction),
// SYNTHETIC cards with the real wordings. A group (no target) has its creature type chosen as the effect resolves, which "Choose a creature type. Creatures of that type ..." says
// (CR 608.2d, 205.3m); a wording that targets chooses it with the targets (CR 601.2c) and stays unread.
import { type CardDefinition, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';
import { dropped } from './parser-p5-helpers';

const PUMP = parsed(
  'SYNTHETIC Chosen Pump',
  'Instant',
  'Creatures of the creature type of your choice get +2/+2 until end of turn.',
  { manaCost: '{1}{G}', colors: ['G'] },
);
const WIPE = parsed(
  'SYNTHETIC Chosen Wipe',
  'Sorcery',
  'Destroy all creatures of the creature type of your choice.',
  { manaCost: '{3}{B}{B}', colors: ['B'] },
);
const ATTACKER = parsed(
  'SYNTHETIC Chosen Attacker',
  'Creature — Avatar',
  'Whenever this creature attacks, creatures of the creature type of your choice get +3/+3 until end of turn.',
  { manaCost: '{4}{R}', colors: ['R'], power: '2', toughness: '2' },
);
const GOBLIN = parsed('SYNTHETIC Chosen Goblin', 'Creature — Goblin', '', {
  manaCost: '{1}{R}',
  colors: ['R'],
  power: '2',
  toughness: '2',
});
const ELF = parsed('SYNTHETIC Chosen Elf', 'Creature — Elf', '', {
  manaCost: '{1}{G}',
  colors: ['G'],
  power: '2',
  toughness: '2',
});
const FILLER = Array.from({ length: 6 }, () => 'Island');

describe('the cards are valid', () => {
  test.each([PUMP, WIPE, ATTACKER])('%#', (card) => {
    expect(validateCard(card as CardDefinition)).toEqual([]);
  });
});

describe('wordings that stay unread are dropped whole', () => {
  test.each([
    'Return X target creatures of the creature type of your choice to their owner’s hand.',
    'Return up to three target creature cards of the creature type of your choice from your graveyard to your hand.',
    'Creatures of the creature type of an opponent’s choice get +2/+2 until end of turn.',
    'Creatures of a creature type of your choice get +2/+2 until end of turn.',
  ])('%s', (text) => {
    expect(dropped(text, 'instant'), text).toBeDefined();
  });
});

describe('the creature type chosen as it resolves picks the creatures (CR 608.2d)', () => {
  const build = (spell: string) =>
    scenario()
      .define(PUMP)
      .define(WIPE)
      .define(GOBLIN)
      .define(ELF)
      .seat(0)
      .hand(spell)
      .battlefield('Forest', 'Forest', 'Swamp', 'Swamp', 'Swamp')
      .battlefield(GOBLIN.name, { label: 'mine' })
      .library(...FILLER)
      .seat(1)
      .battlefield(GOBLIN.name, { label: 'theirs' })
      .battlefield(ELF.name, { label: 'elf' })
      .library(...FILLER)
      .at('precombatMain', { active: 0, turn: 3 })
      .build();

  test('the Goblins of both players get +2/+2, the Elf does not', () => {
    const g = build(PUMP.name);
    g.act(0).cast(PUMP.name, { pay: true });
    g.passAll();
    g.expect.pending('chooseOption', 0);
    g.act(0).chooseOption('Goblin');
    g.passAll();
    g.expect.pt('mine', 4, 4);
    g.expect.pt('theirs', 4, 4);
    g.expect.pt('elf', 2, 2);
    g.expect.invariants();
  });

  test('every Goblin is destroyed, the Elf stays', () => {
    const g = build(WIPE.name);
    g.act(0).cast(WIPE.name, { pay: true });
    g.passAll();
    g.act(0).chooseOption('Goblin');
    g.passAll();
    g.expect.noObject(GOBLIN.name, { zone: 'battlefield' });
    g.expect.zone(ELF.name, 'battlefield');
    g.expect.invariants();
  });
});
