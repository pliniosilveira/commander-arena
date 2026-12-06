/**
 * The request for support, with the link to the owner's GitHub Sponsors page: a box on the start
 * screen and a line in the game-over dialog. Sponsoring unlocks nothing: the game is free for
 * everyone (Fan Content Policy).
 */
import './screens.css';

export const SPONSOR_URL = 'https://github.com/sponsors/pliniosilveira';

function SupportText() {
  return (
    <>
      Enjoying Commander Arena? I build it in my spare time and it is free for everyone. If it has
      earned a spot in your playgroup, please{' '}
      <a href={SPONSOR_URL} target="_blank" rel="noopener noreferrer">
        tap for a little mana for the project
      </a>
      .
    </>
  );
}

/** The box on the start screen, in the frame of the other boxes at its foot. */
export function SupportBox() {
  return (
    <aside className="scr-howto scr-support" data-testid="support-box">
      <SupportText />
    </aside>
  );
}

/** The same request inside the game-over dialog, under its buttons. */
export function SupportLine() {
  return (
    <p className="scr-over-support" data-testid="support-line">
      <SupportText />
    </p>
  );
}
