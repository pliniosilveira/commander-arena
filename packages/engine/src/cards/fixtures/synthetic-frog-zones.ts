/**
 * SYNTHETIC CARDS FOR PLAYING CARDS FROM THE TOP OF THE LIBRARY BY MANA VALUE AND FROM THE OWNER'S EXILE BY A COUNTER. NOT REAL MAGIC CARDS.
 *
 * Invented for the tests of two general pieces: the permissions "You may play lands and cast spells with mana value 4 or greater from the top of your library."
 * (`playLandsFromTopOfLibrary` and `castFromTopOfLibrary` with a mana-value filter, read with the X the spell is cast with) and "You may play lands and cast spells from
 * among cards you own in exile with croak counters on them." (`playFromExiledByYou` with `owned` and `anySpell`), with the trigger that puts those counters on the
 * cards ("Whenever a permanent card is put into your graveyard from your library, exile it with a croak counter on it."). Their names start with "SYNTHETIC "; oracleId
 * is null. The text describes what the AST does; it is not Oracle text, and it is not the definition of a real card (the cards package checks that the grammar lowers
 * the real Oracle text of the cards these pieces are for to the same nodes).
 */
import type { CardDefinition } from '../definition';
import { kw, singleFace } from './helpers';

export const SYNTHETIC_FROG_ZONES_LIST: readonly CardDefinition[] = [
  // "Deathtouch. You may look at the top card of your library any time. You may play lands and cast spells with mana value 4 or greater from the top of your library.
  //  {T}: Surveil 2."
  singleFace({
    name: 'SYNTHETIC Augur Frog',
    manaCost: ['B', 'G', 'U'],
    types: ['creature'],
    supertypes: ['legendary'],
    subtypes: ['Frog', 'Wizard', 'Noble'],
    colors: ['B', 'G', 'U'],
    colorIdentity: ['B', 'G', 'U'],
    power: 2,
    toughness: 4,
    oracleText:
      'Deathtouch\nYou may look at the top card of your library any time.\nYou may play lands and cast spells with mana value 4 or greater from the top of your library.\n{T}: Surveil 2.',
    abilities: [
      kw('deathtouch'),
      { kind: 'static', static: { kind: 'lookAtTopOfLibrary' } },
      { kind: 'static', static: { kind: 'playLandsFromTopOfLibrary' } },
      {
        kind: 'static',
        static: {
          kind: 'castFromTopOfLibrary',
          spells: { manaValue: { cmp: 'atLeast', value: 4 } },
        },
      },
      {
        kind: 'activated',
        cost: [{ kind: 'tap' }],
        effect: { kind: 'surveil', count: 2 },
      },
    ],
  }),
  // "Whenever a Frog you control attacks, mill three cards. Whenever a permanent card is put into your graveyard from your library, exile it with a croak counter on it.
  //  You may play lands and cast spells from among cards you own in exile with croak counters on them."
  singleFace({
    name: 'SYNTHETIC Omnivore Frog',
    manaCost: ['2', 'G', 'U'],
    types: ['creature'],
    supertypes: ['legendary'],
    subtypes: ['Frog'],
    colors: ['G', 'U'],
    colorIdentity: ['G', 'U'],
    power: 3,
    toughness: 3,
    oracleText:
      'Whenever a Frog you control attacks, mill three cards.\nWhenever a permanent card is put into your graveyard from your library, exile it with a croak counter on it.\nYou may play lands and cast spells from among cards you own in exile with croak counters on them.',
    abilities: [
      {
        kind: 'triggered',
        trigger: { kind: 'attacks', what: { subtypes: ['Frog'], controller: 'you' } },
        effect: { kind: 'mill', player: { kind: 'you' }, count: 3 },
      },
      {
        kind: 'triggered',
        trigger: {
          kind: 'putIntoGraveyard',
          who: 'you',
          from: 'library',
          filter: {
            anyOf: [
              { types: ['artifact'] },
              { types: ['creature'] },
              { types: ['enchantment'] },
              { types: ['land'] },
              { types: ['planeswalker'] },
              { types: ['battle'] },
            ],
          },
        },
        effect: {
          kind: 'sequence',
          effects: [
            { kind: 'exile', objects: { kind: 'triggerSubject' } },
            { kind: 'addCounters', objects: { kind: 'moved' }, counter: 'croak', count: 1 },
          ],
        },
      },
      {
        kind: 'static',
        static: { kind: 'playFromExiledByYou', counter: 'croak', owned: true, anySpell: true },
      },
    ],
  }),
  // "Each player mills three cards." (an instant, to be cast by any seat at any time)
  singleFace({
    name: 'SYNTHETIC Frog Mill Rain',
    manaCost: ['U'],
    types: ['instant'],
    colors: ['U'],
    colorIdentity: ['U'],
    oracleText: 'Each player mills three cards.',
    spell: { effect: { kind: 'mill', player: { kind: 'eachPlayer' }, count: 3 } },
  }),
];
