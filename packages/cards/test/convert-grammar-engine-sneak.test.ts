// Sneak {U} (Donatello's Technique, the Bard Sneak deck), read through the grammar only from SYNTHETIC card data with the Oracle text of the card as the owner's research gave it
// (the card is not in the golden corpus), then played through applyAction. The sneak rule number is UNVERIFIED (the CR text is not in the repository).
import { getLegalActions, validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { importCard } from '../src/index';
import { NO_OVERRIDES, parsed } from './convert-grammar-helpers';
import { syntheticCard } from './convert-helpers';

const NAME = 'SYNTHETIC Sneak Technique';
const TEXT =
  'Sneak {U} (You may cast this spell for {U} if you also return an unblocked attacker you control to hand during the declare blockers step.)\nDraw two cards.';
const CARD = parsed(NAME, 'Sorcery', TEXT, { manaCost: '{2}{U}', colors: ['U'] });
const FILLER = Array.from({ length: 30 }, () => 'Island');

describe('Sneak {U} through the grammar', () => {
  test('the line lowers to the sneak alternative cost and the card is supported and valid', () => {
    expect(CARD.faces[0]?.alternativeCosts).toEqual([
      { kind: 'sneak', cost: [{ kind: 'mana', symbols: ['U'] }] },
    ]);
    expect(validateCard(CARD)).toEqual([]);
  });

  test('on a creature the card is not supported (the creature that enters attacking is not built)', () => {
    const imported = importCard(
      syntheticCard({
        name: 'SYNTHETIC Sneak Beast',
        typeLine: 'Creature — Turtle',
        oracleText: 'Sneak {U}',
        manaCost: '{2}{U}',
        power: '2',
        toughness: '2',
      }),
      undefined,
      NO_OVERRIDES,
    );
    expect(imported.support.status).toBe('unsupported');
  });

  test('cast with sneak in the declare blockers step, an attacker returned, two cards drawn', () => {
    const g = scenario()
      .define(CARD)
      .seat(0)
      .battlefield('Grizzly Bears', 'Island')
      .hand(NAME)
      .library(...FILLER)
      .seat(1)
      .library(...FILLER)
      .at('precombatMain', { active: 0 })
      .build();
    g.advanceTo('declareAttackers');
    g.act(0).attack('Grizzly Bears');
    g.advanceTo('declareBlockers');
    expect(
      getLegalActions(g.state, 0).filter(
        (a) => a.kind === 'castSpell' && a.alternative === 'sneak',
      ),
    ).toHaveLength(1);
    g.act(0).cast(NAME, { alternative: 'sneak', pay: true });
    g.passAll();
    g.expect.zone('Grizzly Bears', 'hand', { seat: 0 });
    g.expect.handSize(0, 3);
  });
});
