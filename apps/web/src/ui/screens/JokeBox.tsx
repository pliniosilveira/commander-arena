/**
 * Joke of the day: a short Magic joke at the foot of the start screen, picked at random from
 * `src/jokes/` each time the page loads. Nothing shows when there is no joke.
 */
import { useState } from 'react';
import { JOKES, pickJoke } from '../../jokes';
import './screens.css';

export function JokeBox() {
  const [joke] = useState(() => pickJoke(JOKES, Math.random()));
  if (joke === null) return null;
  return (
    <aside className="scr-joke" aria-labelledby="scr-joke-h" data-testid="joke-box">
      <h2 id="scr-joke-h" className="scr-joke-title">
        Joke of the day
      </h2>
      <p className="scr-joke-text">{joke}</p>
    </aside>
  );
}
