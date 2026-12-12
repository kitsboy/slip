/**
 * The bottom of the page.
 *
 * Two columns inside the same 1152px column the rest of the page sits in, then one closing line.
 * The first version of this footer ran the full width of a wide screen while the till above it was
 * centred, which made it look like it belonged to a different site — so every measurement here
 * comes from the page's own container rather than from the viewport.
 *
 *  - **Nothing phones home** — the live count of requests to other servers, counted by the reader's
 *    own browser. It is the strongest claim slip makes, so it stays on the visible summary line
 *    with its number: folding the proof away must not fold away the proof.
 *  - **This build** — the version, today's book seal, whether this copy is online, the clip that
 *    explains the strip, and the way onto the home screen.
 *  - **The closing line** — the word, the credit, and the promise.
 *
 * The two columns fold into one disclosure between the divider and the closing line. A shopkeeper
 * reaches this footer a hundred times a day and does not need the film clip and the install steps
 * every time; the measured claim travels with the fold, because a claim you cannot read without
 * clicking is not a claim a stranger can check.
 *
 * The words stay as honest as the rest of the page: the zero is measured, not asserted, and it
 * changes the moment the count is not zero.
 */

import BookSeal from './BookSeal';
import InfoVideo from './InfoVideo';
import Install from './Install';
import RequestCounter from './RequestCounter';
import Status from './Status';
import { buildLabel } from '../core/buildinfo';
import { loadSettings } from '../core/settings';
import { store as appStore } from '../core/storage';

export default function Footer() {
  const signature = loadSettings(appStore()).settings.signature.trim();

  return (
    <footer className="v2-foot" role="contentinfo">
      <details className="v2-foot-more" data-foot-more>
        <summary className="v2-foot-summary">
          <span className="v2-foot-summary-claim">
            <span className="v2-foot-kicker">Nothing phones home</span>
            <RequestCounter brief />
          </span>
          <span className="v2-foot-summary-tail">
            <span className="v2-foot-summary-ver">{buildLabel()}</span>
            <span className="v2-foot-cue">proof, build and install</span>
          </span>
        </summary>

        <div className="v2-foot-wrap">
          <section className="v2-foot-proof" aria-label="Nothing phones home">
            <p className="v2-foot-kicker">Nothing phones home</p>
            <RequestCounter hero />
            <p className="v2-foot-note">
              slip itself ships no analytics, no fonts from elsewhere, no CDN, no cookies and no
              account. Should a counter from the page&apos;s host ever appear here, this read-out
              shows it — your own browser&apos;s log, not our word for it.
            </p>
          </section>

          <section className="v2-foot-build" aria-label="This build">
            <p className="v2-foot-kicker">This build</p>
            <p className="v2-foot-stamp">
              <span className="v2-foot-ver">{buildLabel()}</span>
              <BookSeal />
            </p>
            <Status />
            <div className="v2-foot-film">
              <InfoVideo
                src="videos/03-status-strip.mp4"
                poster="videos/03-status-strip.jpg"
                title="Status, rails, networks, backend"
                seconds={17}
                label="What the strip means"
              />
            </div>
            <Install />
          </section>
        </div>
      </details>

      <div className="v2-foot-base">
        <img className="v2-foot-word" src="./slip-mark.png" alt="" aria-hidden />
        <p className="v2-foot-promise">
          Free and open source under MIT
          {signature && (
            <>
              {' · made by '}
              <a
                className="v2-foot-brand"
                href="https://giveabit.io"
                target="_blank"
                rel="noreferrer noopener"
                data-brand="giveabit"
              >
                {signature}
              </a>
            </>
          )}
          {' · no accounts · no telemetry of your shop'}
        </p>
        <p className="v2-foot-promise">
          <a className="v2-foot-link" href="#limits">
            What slip cannot do
          </a>
          {' · the limits, stated before you need them'}
        </p>
      </div>
    </footer>
  );
}
