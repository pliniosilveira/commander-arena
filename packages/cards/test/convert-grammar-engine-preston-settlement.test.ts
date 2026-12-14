// Preston Garvey, Minuteman: "At the beginning of combat on your turn, create a green Aura enchantment token named Settlement attached to up to one target land you control. It has enchant
// land and \"Enchanted land has '{T}: Add one mana of any color.'\"" and "Whenever ~ attacks, untap each enchanted permanent you control." The Oracle lines are the real ones; the other
// fields are the printed ones. Goes through the grammar (NO_OVERRIDES) and is played through applyAction.
// Pins: CR 303.4f, 303.4g (an Aura token enters attached to the object the effect names, or is not created), CR 113.7a, 605.1a (the land the Aura enchants has the mana ability), CR 115.1b
// ("up to one": no target, no token), CR 701.26b (untap).
import { validateCard } from '@commander-arena/engine';
import { scenario } from '@commander-arena/engine/testing';
import { describe, expect, test } from 'vitest';
import { parsed } from './convert-grammar-helpers';

const LIBRARY = Array.from({ length: 12 }, () => 'Plains');

const PRESTON = parsed(
  'Preston Garvey, Minuteman',
  'Legendary Creature — Human Soldier',
  'At the beginning of combat on your turn, create a green Aura enchantment token named Settlement attached to up to one target land you control. It has enchant land and "Enchanted land has \'{T}: Add one mana of any color.\'"\nWhenever ~ attacks, untap each enchanted permanent you control.',
  { manaCost: '{2}{R}{G}{W}', power: '4', toughness: '4', colors: ['R', 'G', 'W'] },
);

const settlements = (g: ReturnType<typeof board>) =>
  Object.values(g.state.objects).filter(
    (o) => o.zone === 'battlefield' && o.token?.characteristics.name === 'Settlement',
  );

const board = () =>
  scenario()
    .define(PRESTON)
    .seat(0)
    .library(...LIBRARY)
    .battlefield(PRESTON.name, 'Mountain')
    .seat(1)
    .library(...LIBRARY)
    .battlefield('Forest')
    .at('precombatMain', { active: 0 })
    .build();

describe('Preston Garvey, Minuteman: the lowering', () => {
  test('is valid; the token is an Aura that enchants a land and gives it a mana ability', () => {
    expect(validateCard(PRESTON)).toEqual([]);
    expect(PRESTON.faces[0]?.abilities[0]).toMatchObject({
      kind: 'triggered',
      trigger: { kind: 'step', step: 'beginCombat', whose: 'you' },
      targets: [{ id: 't1', min: 0, max: 1 }],
      effect: {
        kind: 'createToken',
        count: 1,
        attachTo: { kind: 'target', id: 't1' },
        token: {
          kind: 'custom',
          definition: {
            name: 'Settlement',
            types: ['enchantment'],
            subtypes: ['Aura'],
            colors: ['G'],
            abilities: [
              { kind: 'keyword', keyword: { kind: 'enchant', filter: { types: ['land'] } } },
              {
                kind: 'static',
                static: {
                  kind: 'grantAbility',
                  subject: { kind: 'attached', types: ['land'] },
                  ability: { kind: 'mana', production: { kind: 'anyColor' } },
                },
              },
            ],
          },
        },
      },
    });
  });
});

describe('Preston Garvey, Minuteman: the Settlement (CR 303.4f, 605.1a)', () => {
  test('the token enters attached to the chosen land, which can then tap for mana of any color', () => {
    const g = board();
    g.advanceTo('beginningOfCombat');
    g.act(0).chooseTargets({ name: 'Mountain', seat: 0 });
    g.passAll();
    const [token] = settlements(g);
    expect(token).toBeDefined();
    const host =
      token?.attachedTo === null || token === undefined
        ? undefined
        : g.state.objects[token.attachedTo];
    expect(host).toMatchObject({ zone: 'battlefield', owner: 0, token: null });
    g.act(0).tapForMana('Mountain', { ability: 1, color: 'U' });
    g.expect.pool(0, 'U');
  });

  test('attacking untaps the enchanted land (CR 701.26b), which can tap again for mana', () => {
    const g = board();
    g.advanceTo('beginningOfCombat');
    g.act(0).chooseTargets({ name: 'Mountain', seat: 0 });
    g.passAll();
    g.act(0).tapForMana('Mountain', { ability: 1, color: 'G' });
    g.expect.tapped('Mountain');
    g.advanceTo('declareAttackers', { attack: false });
    g.act(0).declareAttackers([{ attacker: PRESTON.name, target: { player: 1 } }]);
    g.passAll();
    g.expect.tapped('Mountain', false);
  });

  test('"up to one": with no target chosen, no token is created', () => {
    const g = board();
    g.advanceTo('beginningOfCombat');
    g.act(0).chooseTargets();
    g.passAll();
    expect(settlements(g)).toEqual([]);
  });
});
