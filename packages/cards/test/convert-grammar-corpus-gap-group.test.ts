// Four wordings of the Spirits and Ghosts deck support request, each with the real Oracle text of its card (golden.jsonl, issue card data), the name replaced by ~: a search whose card goes
// onto the battlefield or into the hand with no choice (Stoic Farmer), "toughness X or less, where X is ..." (Spectral Deluge), "draws cards equal to the difference" for the players with
// fewer cards in hand (Tales of the Ancestors), and "then if it has eight or more night counters on it, remove all of them and create eight ... tokens" (Replicating Ring). The lines after
// the real ones are SYNTHETIC siblings and near misses. The kinds of expectation are those of convert-grammar-corpus.test.ts.
import { type Line, no, OK, runCorpus } from './convert-grammar-corpus-helpers';

const REAL: readonly Line[] = [
  {
    kind: 'creature',
    text: 'When ~ enters, search your library for a basic Plains card and reveal it. If an opponent controls more lands than you, put it onto the battlefield tapped. Otherwise, put it into your hand. Then shuffle.',
    expect: OK,
    note: 'Stoic Farmer',
  },
  {
    kind: 'sorcery',
    text: "Return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of Islands you control.",
    expect: OK,
    noX: true,
    note: 'Spectral Deluge',
  },
  {
    kind: 'sorcery',
    text: 'Each player with fewer cards in hand than the player with the most cards in hand draws cards equal to the difference.',
    expect: OK,
    note: 'Tales of the Ancestors',
  },
  {
    kind: 'artifact',
    text: 'At the beginning of your upkeep, put a night counter on ~. Then if it has eight or more night counters on it, remove all of them and create eight colorless snow artifact tokens named Replicated Ring with "{T}: Add one mana of any color."',
    expect: OK,
    note: 'Replicating Ring',
  },
];

const SIBLINGS: readonly Line[] = [
  {
    kind: 'creature',
    text: 'When ~ enters, search your library for a Forest card and reveal it. If an opponent controls more lands than you, put it onto the battlefield. Otherwise, put it into your hand. Then shuffle.',
    expect: OK,
    note: 'untapped, another land type',
  },
  {
    kind: 'sorcery',
    text: "Return each creature your opponents control with toughness X or less to its owner's hand, where X is the number of lands you control.",
    expect: OK,
    noX: true,
    note: 'another count',
  },
  {
    kind: 'artifact',
    text: 'At the beginning of your upkeep, put a charge counter on ~. Then if it has three or more charge counters on it, remove all of them and create two colorless artifact tokens named Gem with "{T}: Add {C}."',
    expect: OK,
    note: 'another counter kind, number and token',
  },
];

const UNREAD: readonly Line[] = [
  {
    kind: 'sorcery',
    text: "Return each creature your opponents control with toughness X or less to its owner's hand.",
    expect: no(
      "each creature your opponents control with toughness X or less to its owner's hand.",
      'noun.each-permanent',
      { reason: 'notRunnable' },
    ),
    noX: true,
    note: 'no "where X is" says what X is: nothing is guessed',
  },
  {
    kind: 'artifact',
    text: 'At the beginning of your upkeep, remove all of them.',
    expect: no('remove all of them.', 'effect.remove-all-of-them', { reason: 'notRunnable' }),
    note: 'no count before names what "them" is',
  },
];

runCorpus('the template corpus (gap group): the cards of the request', REAL);
runCorpus('the template corpus (gap group): the sibling wordings', SIBLINGS);
runCorpus('the template corpus (gap group): what stays unread', UNREAD);
