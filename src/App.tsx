import { useEffect, useState } from 'react';
import About from './ui/About';
import Backup from './ui/Backup';
import AddressCheck from './ui/AddressCheck';
import Counters from './ui/Counters';
import KeyCheck from './ui/KeyCheck';
import PriceCheck from './ui/PriceCheck';
import Services from './ui/Services';
import Requests from './ui/Requests';
import Settings from './ui/Settings';
import Till from './ui/Till';
import MarketBar from './ui/MarketBar';
import Lightning from './ui/Lightning';
import FediCard from './ui/FediCard';
import { FEDI_CARD_ENABLED } from './core/fedi';
import AnchorPanel from './ui/AnchorPanel';
import Pair from './ui/Pair';
import Verify from './ui/Verify';
import Watchlist from './ui/Watchlist';
import History from './ui/History';
import SilentPay from './ui/SilentPay';
import InfoVideo from './ui/InfoVideo';
import HowItWorks from './ui/HowItWorks';
import Cannot from './ui/Cannot';
import Limits from './ui/Limits';
import LearnSearch from './ui/LearnSearch';
import NextStep from './ui/NextStep';
import Tech, { Advanced } from './ui/Tech';
import Glossary from './ui/Glossary';
import Manual from './ui/Manual';
import SelfTest from './ui/SelfTest';
import WallClock from './ui/WallClock';
import WeeklyLetter from './ui/WeeklyLetter';
import LiveTest from './ui/LiveTest';
import { createRepository } from './core/accounts';
import { createLedger } from './core/ledger';
import TabIcon from './ui/TabIcon';
import { loadSettings } from './core/settings';
import { LOCK_NOW_EVENT } from './core/lock';
import Lock from './ui/Lock';
import { applyTheme, loadTheme, saveTheme, systemTheme, type Theme } from './core/theme';
import Readiness from './ui/Readiness';
import Wizard from './ui/Wizard';
import DemoBanner from './ui/DemoBanner';
import Footer from './ui/Footer';
import Watcher from './ui/Watcher';
import SaveWarning from './ui/SaveWarning';
import { buildLabel } from './core/buildinfo';
import { formatSats } from './core/money';
import { isOnboarded } from './core/settings';
import { isDemo, store as appStore } from './core/storage';
import { ensurePersistentStorage } from './core/persist';
import { TABS, resolveHash, type Section, type Tab } from './core/tabs.router';

/**
 * slip — the shell.
 *
 * A working till and its surrounding instruments, organised by intent per Nova's NAV-MAP:
 * five tabs (Sell · Money in · Books · Setup · More) plus Learn behind the header "?". Every
 * section stays in the DOM and the inactive ones are hidden — never unmounted — so an
 * in-progress sale survives a peek at Books, and every `data-panel` id / deep link keeps
 * working. The hash is the single source of truth: tabs are plain anchors, back/forward is
 * free, and a panel alias (e.g. `#verify`) resolves to its section then scrolls to the panel.
 */

export const BUILD_STAGE = 'working till — sell, close the day, prove it';

const TRUST: ReadonlyArray<readonly [string, string]> = [
  ['watch-only', 'no key can be pasted'],
  ['offline', 'works with the network off'],
  ['0 requests', 'measured, not promised'],
];

const TAB_LABELS: Readonly<Record<Tab, string>> = {
  sell: 'Sell',
  money: 'Money in',
  books: 'Books',
  setup: 'Setup',
  more: 'More',
};

function TabBadge({
  tab,
  counts,
  floating,
}: {
  readonly tab: string;
  readonly counts: { waiting: number; wallets: number };
  readonly floating?: boolean;
}) {
  const label =
    tab === 'sell' && counts.waiting > 0
      ? String(counts.waiting)
      : tab === 'setup' && counts.wallets === 0
        ? '!'
        : null;
  if (!label) return null;
  const name = tab === 'sell' ? `${counts.waiting} waiting` : 'No wallet yet';
  if (floating) {
    // In a 52px tab the count would crowd the word, so the phone gets a dot on the corner.
    return (
      <span
        className="absolute right-[22%] top-1 h-2 w-2 rounded-full bg-accent ring-2 ring-bg"
        aria-label={name}
      />
    );
  }
  return (
    <span
      className="ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full bg-accent px-1 text-[10px] font-bold text-bg"
      aria-label={name}
    >
      {label}
    </span>
  );
}

export default function App() {
  // Shop settings are held in state and reloaded on `slip:settings-changed` (dispatched by
  // Settings when a toggle flips) so assistance panels — wall clock, live test, weekly
  // letter — mount and unmount live rather than waiting for a reload.
  const [shop, setShop] = useState(() => loadSettings(appStore()));
  useEffect(() => {
    const reload = () => setShop(loadSettings(appStore()));
    window.addEventListener('slip:settings-changed', reload);
    // Ask the browser once to keep this shop's data. Never awaited: the request must not gate
    // first paint, and a browser that needs a user gesture simply records "unknown/not asked".
    void ensurePersistentStorage(appStore());
    return () => window.removeEventListener('slip:settings-changed', reload);
  }, []);
  const assist = shop.settings.assist;

  // The till lock. A shop with a PIN starts locked every time the page opens, because a lock that
  // only engages when asked is a lock nobody asks for.
  const [locked, setLocked] = useState(() => Boolean(loadSettings(appStore()).settings.pinHash));
  useEffect(() => {
    const onLockNow = () => setLocked(true);
    window.addEventListener(LOCK_NOW_EVENT, onLockNow);
    return () => window.removeEventListener(LOCK_NOW_EVENT, onLockNow);
  }, []);
  useEffect(() => {
    const { settings } = shop;
    if (!settings.pinHash) {
      setLocked(false);
      return;
    }
    const minutes = settings.lockAfterMinutes;
    if (!locked || minutes <= 0) return;
    let timer = 0;
    const reset = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setLocked(true), minutes * 60_000);
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'wheel', 'touchstart'];
    events.forEach((e) => window.addEventListener(e, reset, { passive: true }));
    reset();
    return () => {
      window.clearTimeout(timer);
      events.forEach((e) => window.removeEventListener(e, reset));
    };
  }, [locked, shop]);
  // The wizard is a guided path, not a gate: a shop owner gets walked through it, a
  // visitor evaluating slip still sees what it is. Never force a stranger through five
  // screens before they can read the page.
  const [wizardOpen, setWizardOpen] = useState(false);
  useEffect(() => {
    const open = () => setWizardOpen(true);
    window.addEventListener('slip:open-wizard', open);
    return () => window.removeEventListener('slip:open-wizard', open);
  }, []);
  const [menuOpen, setMenuOpen] = useState(false);
  // Live, device-read counts for the tab bar. Not decoration: each one is something to do.
  const [shellCounts, setShellCounts] = useState<{
    waiting: number;
    wallets: number;
    openAtoms: bigint | null;
    openAt: string | null;
    sold: boolean;
  }>({
    waiting: 0,
    wallets: 0,
    openAtoms: null,
    openAt: null,
    sold: false,
  });
  const [theme, setTheme] = useState<Theme>(() => {
    try {
      const store = appStore();
      const prefersLight =
        typeof window.matchMedia === 'function'
          ? window.matchMedia('(prefers-color-scheme: light)').matches
          : false;
      return loadTheme(store) ?? systemTheme(prefersLight);
    } catch {
      return 'dark';
    }
  });
  const [activeSection, setActiveSection] = useState<Section>(
    () => resolveHash(window.location.hash).section,
  );
  const [navTick, setNavTick] = useState(0);

  useEffect(() => {
    const read = () => {
      try {
        const store = appStore();
        const { invoices } = createLedger(store).load();
        const { accounts } = createRepository(store).load();
        const open = invoices
          .filter((invoice) => invoice.status === 'awaiting' || invoice.status === 'seen')
          .sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
        setShellCounts({
          waiting: invoices.filter(
            (invoice) => invoice.status !== 'complete' && invoice.status !== 'expired',
          ).length,
          wallets: accounts.length,
          sold: invoices.some((invoice) => invoice.status === 'complete'),
          // A sale that is still waiting is a customer standing there. It stays reachable.
          openAtoms: open ? open.amountAtoms : null,
          openAt: open ? open.createdAt : null,
        });
      } catch {
        setShellCounts({ waiting: 0, wallets: 0, openAtoms: null, openAt: null, sold: false });
      }
    };
    read();
    window.addEventListener('slip:data-changed', read);
    return () => window.removeEventListener('slip:data-changed', read);
  }, []);

  // Type size and spacing are whole-page attributes, set once here so every panel obeys them
  // without knowing the setting exists.
  useEffect(() => {
    const apply = () => {
      try {
        const { settings } = loadSettings(appStore());
        document.documentElement.dataset.size = settings.textSize;
        document.documentElement.dataset.density = settings.density;
      } catch {
        /* a broken settings blob falls back to the stylesheet defaults */
      }
    };
    apply();
    window.addEventListener('slip:settings-changed', apply);
    return () => window.removeEventListener('slip:settings-changed', apply);
  }, []);

  useEffect(() => {
    applyTheme(theme, document.documentElement);
    if (document.documentElement.dataset.skin === 'v2') {
      const light = theme === 'light';
      document
        .querySelector('meta[name="theme-color"]')
        ?.setAttribute('content', light ? '#24201c' : '#17130f');
    }
    try {
      saveTheme(appStore(), theme);
    } catch {
      /* private mode: the choice simply does not persist */
    }
  }, [theme]);

  useEffect(() => {
    const onHash = () => {
      const { section } = resolveHash(window.location.hash);
      setActiveSection(section);
      setWizardOpen(false);
      // Bump on every hashchange, even one that lands on the current section, so panel-only
      // changes inside one section (#verify → #pair) still scroll.
      setNavTick((n) => n + 1);
    };
    window.addEventListener('hashchange', onHash);
    // A deep link on first paint (#books, #verify) may land before the browser re-anchors, or
    // point at a panel with no element id; scroll once after the first commit.
    if (window.location.hash) setNavTick(1);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Scroll after React has committed the section change — never inside the hashchange handler,
  // where the target section is still hidden. Keyed on navTick (not the section name) so a
  // panel-only change still moves the page. A panel alias without a matching `[data-panel]`
  // (e.g. the folded `#proof`) falls back to its section. `?.` guards scrollIntoView, which
  // jsdom does not implement.
  useEffect(() => {
    if (navTick === 0) return;
    const { section, panel } = resolveHash(window.location.hash);
    const el = panel
      ? (document.querySelector(`[data-panel="${panel}"]`) ?? document.getElementById(section))
      : document.getElementById(section);
    el?.scrollIntoView?.({ block: 'start' });
  }, [navTick]);

  const onboarded = (() => {
    try {
      return isOnboarded(appStore());
    } catch {
      return false;
    }
  })();

  useEffect(() => {
    const header = document.querySelector('header');
    if (!header || typeof ResizeObserver === 'undefined') return;
    const measure = () => document.documentElement.style.setProperty('--shell-head', `${header.getBoundingClientRect().height}px`);
    const observer = new ResizeObserver(measure);
    observer.observe(header);
    measure();
    return () => observer.disconnect();
  }, [locked]);

  const v2 = document.documentElement.dataset.skin === 'v2';
  const tabClass = (t: Tab) =>
    v2
      ? activeSection === t
        ? 'v2-tab v2-tab-on'
        : 'v2-tab'
      : activeSection === t
        ? 'border-accent bg-accent/10 text-accent'
        : 'border-line text-muted hover:border-accent hover:text-accent';

  // Locked is a whole-app state: no header, no tabs, no books. A curtain that leaves the window
  // open is not a curtain.
  if (locked && shop.settings.pinHash && shop.settings.pinSalt) {
    return (
      <Lock
        shopName={shop.settings.businessName}
        salt={shop.settings.pinSalt}
        hash={shop.settings.pinHash}
        onUnlock={() => setLocked(false)}
      />
    );
  }

  return (
    <div className="flex min-h-full flex-col" data-section={activeSection}>
      <Watcher />
      <SaveWarning />
      <header
        className="v2-head sticky top-0 z-20"
        data-sale-complete={!isDemo && shellCounts.sold ? 'on' : 'off'}
      >
        {isDemo && <DemoBanner />}
        {
          <div className="v2-head-row">
            <div className="v2-head-tools">
              <a href="#learn" className="chip hover:text-ink" aria-label="Help and the manual">
                <span aria-hidden>?</span>
              </a>
              <button
                type="button"
                onClick={() => setWizardOpen(true)}
                className="chip hover:text-ink"
              >
                {onboarded ? 'run setup again' : 'start setup'}
              </button>
              <button
                type="button"
                onClick={() => setMenuOpen((open) => !open)}
                className="chip hover:text-ink"
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                aria-label="More: appearance, demo, version"
              >
                <span aria-hidden>⋯</span>
              </button>
            </div>
            <div className="v2-head-title">
              <h1 className="sr-only">slip</h1>
              <img className="v2-head-logo" src="./slip-mark.png" alt="" />
              <span className="v2-head-sub">by Give A Bit</span>
            </div>
          </div>
        }
        {menuOpen && (
          <div
            className="mx-auto w-full max-w-3xl px-5 pb-3"
            role="menu"
            aria-label="Appearance and about"
          >
            <div className="panel v2-menu p-3">
              <p className="eyebrow">Appearance</p>
              <div className="mt-2 grid gap-1">
                {(
                  [
                    ['dark', 'Dark', '◐'],
                    ['light', 'Light', '☀'],
                    ['contrast', 'High contrast', '◑'],
                  ] as const
                ).map(([value, label, glyph]) => (
                  <button
                    key={value}
                    type="button"
                    role="menuitemradio"
                    aria-checked={theme === value}
                    onClick={() => {
                      setTheme(value);
                      setMenuOpen(false);
                    }}
                    className="v2-menu-row"
                  >
                    <span aria-hidden className="w-4">
                      {glyph}
                    </span>
                    <span className="flex-1">{label}</span>
                    {theme === value && <span className="v2-menu-inuse">in use</span>}
                  </button>
                ))}
              </div>

              <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-line pt-2 text-xs text-muted">
                {!onboarded && (
                  <a
                    href="?demo=1"
                    target="_blank"
                    rel="noreferrer noopener"
                    className="underline decoration-dotted hover:text-ink"
                  >
                    Open the pretend shop
                  </a>
                )}
                <a
                  href="#learn"
                  className="underline decoration-dotted hover:text-ink"
                  onClick={() => setMenuOpen(false)}
                >
                  Help and the manual
                </a>
                <span className="figure ml-auto">{buildLabel()}</span>
              </div>
            </div>
          </div>
        )}

        {/* Slim top rail on tablet/desktop; phones get a bottom bar instead. */}
        <nav aria-label="Primary sections" className="hidden border-t border-line sm:block">
          <div className="mx-auto flex max-w-3xl gap-1 px-5 py-2 lg:max-w-6xl">
            {TABS.map((t) => (
              <a
                key={t}
                href={`#${t}`}
                data-tab={t}
                onClick={() => setWizardOpen(false)}
                aria-current={activeSection === t ? 'location' : undefined}
                className={`inline-flex min-h-10 items-center justify-center gap-1.5 rounded-full border px-3 text-xs transition-colors ${tabClass(t)}`}
              >
                <TabIcon tab={t} />
                {TAB_LABELS[t]}
                <TabBadge tab={t} counts={shellCounts} />
              </a>
            ))}
          </div>
        </nav>
      </header>

      {wizardOpen ? (
        <Wizard onDone={() => setWizardOpen(false)} />
      ) : (
        <>
          <a href="#sell" className="skip-link">
            Skip to the till
          </a>
          <main className="mx-auto w-full max-w-3xl px-5 pb-28 pt-6 sm:pb-16 lg:max-w-6xl">
            <section>
              {onboarded ? (
                /* A shop that has set up does not need to be sold the product again. The pitch
                   collapses to one line, and the till is the first thing on the screen. */
                <>
                  <div
                    className="flex flex-wrap items-end justify-between gap-3"
                    data-hero="compact"
                  >
                    <div className="min-w-0">
                      {/* No eyebrow here: a shop that is already trading does not need to be told
                        again what it is looking at. */}
                      {!shellCounts.sold && (
                        <h2 className="text-lg font-semibold tracking-tight sm:text-xl">
                          A till that pays you, not a bank.
                        </h2>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <InfoVideo
                        src="videos/01-intro.mp4"
                        poster="videos/01-intro.jpg"
                        title="What slip is"
                        seconds={12}
                        label="What is slip? — 12s"
                      />
                      <a href="#learn" className="chip hover:text-ink">
                        How it works
                      </a>
                    </div>
                  </div>
                  {/* Still there for the day a new member of staff starts — folded, not removed. */}
                  <details className="mt-2" data-hero-howto>
                    <summary className="cursor-pointer text-xs text-muted">
                      How it works, in three steps
                    </summary>
                    <HowItWorks onboarded={onboarded} onStart={() => setWizardOpen(true)} />
                  </details>
                </>
              ) : (
                <div className="v2-start">
                  <svg className="v2-scene" viewBox="0 0 400 260" aria-hidden fill="none"
                    stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="205" cy="139" r="114" strokeDasharray="1 7" />
                    <circle cx="205" cy="139" r="103" opacity=".4" />
                    <path d="M18 225h364M62 232h276M85 55v18m-9-9h18m224 21v12m-6-6h12" />
                    <g fill="var(--v2-card)">
                      <rect x="108" y="104" width="197" height="121" rx="15" />
                      <path d="M108 185h197M129 203h156M144 120h126" />
                      <rect x="126" y="137" width="72" height="32" rx="5" />
                      <path strokeWidth="7" strokeDasharray="1 14" d="M220 143h65m-65 10h65m-65 10h65" />
                      <path d="M40 165h83v23a37 37 0 0 1-37 37h-9a37 37 0 0 1-37-37ZM40 174c-37-9-22 30 3 29" />
                      <path d="M60 151c-15-15 13-18 0-34m20 34c-18-18 17-26 0-45" />
                      <circle cx="318" cy="181" r="44" />
                      <circle cx="318" cy="181" r="36" strokeDasharray="1 5" />
                    </g>
                    <path d="M155 120V20l10 6 10-6 10 6 10-6 10 6 10-6 10 6 10-6 10 6 10-6v100Z"
                      fill="var(--v2-paper)" stroke="var(--v2-paper-line)" />
                    <path d="M173 52h64m-64 13h38m14 0h12m-64 13h28m24 0h12m-64 17h64" stroke="var(--v2-paper-muted)" />
                    <path strokeWidth="4" d="M304 165h17c16 0 16 16 0 16h-12 13c17 0 17 17 0 17h-18m6-33v33m5-39v6m8-6v6m-8 33v6m8-6v6" />
                  </svg>
                  <p className="eyebrow">Bitcoin &amp; Litecoin · point of sale</p>
                  <h2 className="v2-start-title">A till that pays you, not a bank.</h2>
                  <p className="v2-start-line">
                    Your customer pays with Bitcoin. Every sale lands in your own wallet. slip
                    cannot hold or move a penny.
                  </p>
                  <div className="v2-start-actions">
                    <button
                      type="button"
                      onClick={() => setWizardOpen(true)}
                      className="btn btn-primary"
                    >
                      Set up my shop
                    </button>
                    <a
                      className="btn btn-secondary"
                      href="?demo=1"
                      target="_blank"
                      rel="noreferrer noopener"
                    >
                      See it with pretend sales
                    </a>
                  </div>
                  <div className="v2-start-quiet">
                    <InfoVideo
                      src="videos/01-intro.mp4"
                      poster="videos/01-intro.jpg"
                      title="What slip is"
                      seconds={12}
                      label="What is slip? — 12 seconds"
                    />
                    <InfoVideo
                      src="videos/quick-intro.mp4"
                      poster="videos/quick-intro.jpg"
                      title="Quick intro"
                      seconds={15}
                      label="Quick intro"
                      credit={null}
                    />
                    <details className="v2-start-more">
                      <summary>How it works</summary>
                      <HowItWorks onboarded={onboarded} onStart={() => setWizardOpen(true)} />
                    </details>
                  </div>
                </div>
              )}
            </section>

            {shellCounts.openAtoms !== null && activeSection !== 'sell' && (
              <a href="#till" data-open-sale className="v2-resume-sale">
                A sale is still waiting · {formatSats(shellCounts.openAtoms)}
                {shellCounts.openAt
                  ? (() => {
                      const mins = Math.max(0, Math.floor((Date.now() - Date.parse(shellCounts.openAt)) / 60000));
                      return mins < 1 ? ' · just now' : ` · ${mins} min ago`;
                    })()
                  : ''}
                {' '}· back to it
              </a>
            )}
            <Group
              id="sell"
              label="Sell"
              why="Ring up a customer"
              active={activeSection === 'sell'}
            >
              <MarketBar settings={shop.settings} />
              <NextStep />
              <Till />
              <Lightning />
            </Group>

            <Group
              id="money"
              label="Money in"
              why="Sales that arrive on a schedule"
              active={activeSection === 'money'}
            >
              <Requests />
            </Group>

            <Group
              id="books"
              label="Books"
              why="What you took, and the proof of it"
              active={activeSection === 'books'}
            >
              <History />
              {assist.weeklyLetter && <WeeklyLetter />}
              <AnchorPanel />
            </Group>

            <Group
              id="setup"
              label="Setup"
              why="Wallets, settings, backups, calculators"
              active={activeSection === 'setup'}
            >
              <Readiness />
              <Counters />
              <Settings />
              {FEDI_CARD_ENABLED ? <FediCard /> : null}
              <Backup />
              <Advanced>
                <KeyCheck />
              </Advanced>
              <div className="grid gap-3 lg:grid-cols-2 lg:items-start">
                <PriceCheck key={shop.settings.currency} />
                <AddressCheck />
              </div>
            </Group>

            <Group
              id="more"
              label="More"
              why="Watching, pairing, proving, a real test"
              active={activeSection === 'more'}
            >
              <Limits />
              <Verify />
              <Advanced>
                <SelfTest />
                <SilentPay />
                <Pair />
                <Watchlist />
                {assist.liveTest && <LiveTest />}
                {assist.wallClock && <WallClock />}
              </Advanced>
            </Group>

            <Group
              id="learn"
              label="Learn"
              why="The manual, what slip will offer, and why it is built this way"
              active={activeSection === 'learn'}
            >
              <LearnSearch />
              <Cannot />
              <Tech>
                <p className="mt-6 max-w-2xl text-xs leading-relaxed text-muted">
                  slip never holds money, never asks for a seed phrase, and has no server, account
                  or API key behind it. You paste public wallet material once — an xpub, a
                  descriptor, a Silent Payments address or a Lightning address — and every sale is
                  paid directly to you.
                </p>

                <ul className="mt-3 flex flex-wrap gap-2">
                  {TRUST.map(([label, detail]) => (
                    <li key={label} className="chip" title={detail}>
                      <span className="text-ink">{label}</span>
                      <span className="opacity-70">· {detail}</span>
                    </li>
                  ))}
                </ul>

                <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                  {[
                    ['Status', BUILD_STAGE],
                    ['Rails live', 'BTC · LTC · Lightning · Silent Payments (display)'],
                    ['Networks', 'mainnet · signet · testnet4 · LTC testnet'],
                    ['Backend', 'none — by construction'],
                  ].map(([k, v]) => (
                    <div key={k} className="panel">
                      <dt className="eyebrow">{k}</dt>
                      <dd className="mt-1 text-sm">{v}</dd>
                    </div>
                  ))}
                </dl>
              </Tech>

              <Glossary />
              <Manual />
              <Services />
              <About />
            </Group>

            <p className="mt-6 rounded-xl border border-line p-4 text-sm leading-relaxed text-muted">
              Everything on this page is live and covered by tests. slip cannot hold, move, refund
              or recover money: there is no key here to do it with. What it can do is show an
              address, watch it, and tell you honestly what it saw.
            </p>
          </main>
        </>
      )}

      {/* Bottom tab bar on phones — five equal targets inside thumb reach. */}

      <nav
        aria-label="Primary sections (phone)"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-5 border-t border-line bg-bg sm:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
      >
        {TABS.map((t) => (
          <a
            key={t}
            href={`#${t}`}
            data-tab={t}
            onClick={() => setWizardOpen(false)}
            aria-current={activeSection === t ? 'location' : undefined}
            aria-label={TAB_LABELS[t]}
            className={`relative flex min-h-[52px] flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
              document.documentElement.dataset.skin === 'v2'
                ? activeSection === t
                  ? 'v2-tab v2-tab-on'
                  : 'v2-tab'
                : activeSection === t
                  ? 'text-accent'
                  : 'text-muted'
            }`}
          >
            <TabIcon tab={t} />
            {t === 'money' ? 'Money' : TAB_LABELS[t]}
            <TabBadge tab={t} counts={shellCounts} floating />
          </a>
        ))}
      </nav>

      <Footer />
    </div>
  );
}

/**
 * A page section with a name and a reason.
 *
 * The reason is the point: a merchant scanning the page should be able to decide "not that one"
 * in a second, without reading every panel underneath. Sections are hidden rather than
 * unmounted, so deep links and in-progress state survive a tab switch.
 */
function Group({
  id,
  label,
  why,
  active,
  children,
}: {
  id: string;
  label: string;
  why: string;
  active: boolean;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      className={`mt-10 scroll-mt-16 sm:scroll-mt-24 ${document.documentElement.dataset.skin === 'v2' ? 'v2-section' : ''}`}
      hidden={!active}
      aria-labelledby={`${id}-title`}
    >
      <div className="v2-section-heading">
        <h2 id={`${id}-title`}>
          {label}
        </h2>
        <p>{why}</p>
      </div>
      {id === 'learn' && document.documentElement.dataset.skin === 'v2' ? (
        <details className="v2-learn" open>
          <summary>The manual</summary>
          {children}
        </details>
      ) : (
        children
      )}
    </section>
  );
}
