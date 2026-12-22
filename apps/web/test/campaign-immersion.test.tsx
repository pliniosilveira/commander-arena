/**
 * The story's ties to the cards and the games (issue 1175): card names in the narration, the story's cards offered to the
 * enemy deck, and campaigns saved before either existed. SYNTHETIC narration; real card names only as names.
 */
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test } from 'vitest';
import { specMessage } from '../src/builder/headless';
import { DM_SYSTEM } from '../src/campaign/prompt';
import { campaignStateSchema, newCampaignState } from '../src/campaign/schema';
import { sceneRecordOf } from '../src/campaign/world';
import { namesCard, splitMentions } from '../src/ui/campaign/mentions';
import { Paragraphs } from '../src/ui/campaign/Paragraphs';
import { scene } from './campaign-fakes';

describe('card names in the story', () => {
  test('the journal keeps only the mentions whose words stand in the narration', () => {
    const record = sceneRecordOf(
      scene({
        narration: 'Your Sol Ring hums.',
        mentions: [
          { phrase: 'Sol Ring', card: 'Sol Ring' },
          { phrase: 'Mind Stone', card: 'Mind Stone' },
        ],
      }),
      null,
    );
    expect(record.mentions).toEqual([{ phrase: 'Sol Ring', card: 'Sol Ring' }]);
  });

  test('a paragraph is cut at the first place of each phrase, longest first, never overlapping', () => {
    const text = 'The Sol Ring of Atla glows; a Sol Ring is a Sol Ring.';
    expect(
      splitMentions(text, [
        { phrase: 'Sol Ring', card: 'Sol Ring' },
        { phrase: 'Sol Ring of Atla', card: 'Atla Palani, Nest Tender' },
        { phrase: 'missing', card: 'Mind Stone' },
      ]),
    ).toEqual([
      { text: 'The ' },
      { text: 'Sol Ring of Atla', card: 'Atla Palani, Nest Tender' },
      { text: ' glows; a ' },
      { text: 'Sol Ring', card: 'Sol Ring' },
      { text: ' is a Sol Ring.' },
    ]);
  });

  test.each([
    ['Sol Ring', 'Sol Ring', true],
    ['the old dragon Atla Palani', 'Atla Palani, Nest Tender', true],
    ["Atla Palani's", 'Atla Palani, Nest Tender', true],
    ['Rowan', 'Rowan Kenrith', true],
    ['Great Henge', 'The Great Henge', true],
    ['Cast Off', 'Realm-Cloaked Giant // Cast Off', true],
    ['Eldraine', 'Realm-Cloaked Giant', false],
    ['Giant', 'Realm-Cloaked Giant', false],
    ['rowan', 'Rowan Kenrith', false],
    ['the', 'The Great Henge', false],
  ])('the words "%s" name the card %s: %s', (phrase, card, named) => {
    expect(namesCard({ phrase, card })).toBe(named);
  });

  test('before a card is found (or with no card lookup) its words stay plain text', () => {
    const out = renderToStaticMarkup(
      <Paragraphs
        text="Your Sol Ring hums."
        mentions={[{ phrase: 'Sol Ring', card: 'Sol Ring' }]}
      />,
    );
    expect(out).toBe('<div><p>Your Sol Ring hums.</p></div>');
  });
});

describe('the DM and the games', () => {
  test('the DM is told to keep turns and life totals out of the story', () => {
    expect(DM_SYSTEM).toContain('never appear in the narration, since the story has no turns');
    expect(DM_SYSTEM).toContain('storyCards');
    expect(DM_SYSTEM).toContain('mentions');
  });

  test('the deck builder gets the story cards as a wish, never as a must', () => {
    const message = specMessage({ description: 'Elves.', storyCards: ['Elvish Mystic'] });
    expect(message).toContain('Cards from the story: Elvish Mystic.');
    expect(message).toContain('leave out any that does not');
    expect(message).not.toContain('must_include');
    expect(specMessage({ description: 'Elves.' })).not.toContain('Cards from the story');
  });

  test('a campaign saved before story cards and moments still opens', () => {
    const saved = {
      ...newCampaignState('short', 'A sea story.'),
      pending: {
        spec: { title: 'Ambush', boss: false, enemy: 'Raiders.', commander: null },
        scene: 3,
        deck: null,
        result: {
          outcome: 'lose',
          reason: null,
          turn: 5,
          playerLife: 0,
          enemyLife: 9,
          claude: false,
        },
        losses: 0,
        fighting: null,
      },
    };
    const read = campaignStateSchema.parse(saved);
    expect(read.pending?.spec.storyCards).toEqual([]);
    expect(read.pending?.result?.moments).toEqual([]);
  });
});
