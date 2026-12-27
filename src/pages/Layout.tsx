import { Suspense, useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import { CrashProbe, ErrorBoundary } from '../ui/ErrorBoundary';
import { ScreenError, ScreenLoading } from './ErrorScreens';
import { UpdateBanner } from './UpdateBanner';
import { useBackup } from '../lib/useBackup';
import { AskOutlet } from './ask/AskOutlet';
import { CHANNEL } from '../lib/buildInfo';
import {
  AlertTriangle,
  BarChart3,
  Boxes,
  Check,
  ChevronDown,
  ClipboardCheck,
  Ellipsis,
  MessageCircleMore,
  FlaskConical,
  GraduationCap,
  LayoutDashboard,
  Lightbulb,
  Settings as SettingsIcon,
} from 'lucide-react';
import { store, useAppState } from '../data/store';
import { MODES, modeInfo, modeSwitchMessage, salesEnabled, settingsForMode } from '../lib/modes';
import { useInsights } from '../lib/hooks';
import { useClickOutside } from '../lib/useClickOutside';
import type { UserMode } from '../domain/types';
import { cn } from '../ui/cn';
import { useToast } from '../ui/Toast';
import { pluralWord } from '../domain/format';
import { pauseLesson } from '../learn/progress';
import { resumeCandidate } from '../learn/lessons';
import { useTour } from '../learn/TourProvider';
import { scannerEnabled } from '../ai/config';

interface NavItem {
  to: string;
  label: string;
  short: string;
  icon: ReactNode;
  badge?: number;
}

export function useNavItems(): NavItem[] {
  const settings = useAppState((s) => s.settings);
  const report = useInsights();
  const alerts = report.lowStock.findings.length;
  const items: NavItem[] = [
    {
      to: '/',
      label: 'Overview',
      short: 'Overview',
      icon: <LayoutDashboard className="size-5" />,
    },
    {
      to: '/inventory',
      label: settings.mode === 'collector' ? 'Collection' : 'Inventory',
      short: settings.mode === 'collector' ? 'Collection' : 'Inventory',
      icon: <Boxes className="size-5" />,
    },
  ];
  // Keep lesson targets (including Count Check) directly reachable during a tour.
  if (CHANNEL === 'beta' && !settings.tutorial.active)
    items.push({ to: '/ask', label: 'Ask StockPilot', short: 'Ask', icon: <MessageCircleMore className="size-5" /> });
  if (salesEnabled(settings))
    items.push({
      to: '/sales',
      label: 'Sales & Profit',
      short: 'Sales',
      icon: <BarChart3 className="size-5" />,
    });
  items.push(
    {
      to: '/insights',
      label: 'Smart Insights',
      short: 'Insights',
      icon: <Lightbulb className="size-5" />,
      badge: alerts || undefined,
    },
    {
      to: '/count',
      label: 'Count Check',
      short: 'Count',
      icon: <ClipboardCheck className="size-5" />,
    },
    {
      to: '/settings',
      label: 'Settings',
      short: 'Settings',
      icon: <SettingsIcon className="size-5" />,
    },
  );
  return items;
}

function Logo({ compact = false }: { compact?: boolean }) {
  return (
    <div className={cn('flex items-center', compact ? 'min-w-0 gap-1.5' : 'gap-2.5')}>
      <img src="./icon.svg" alt="" className="size-8 shrink-0 rounded-[9px]" />
      {/* On the narrowest phones the name gives way (still read out), so the Beta label and the
          buttons fit without overlapping (SP-024). From 360 px it fits whole, with room to spare
          for wider fonts (GitHub's Linux runners draw it 18% wider than Inter). */}
      <span className={cn('text-[17px] font-semibold tracking-tight text-ink', compact && 'truncate max-[399px]:text-base max-[359px]:sr-only')}>StockPilot</span>
      {CHANNEL === 'beta' && (
        <span className={cn('shrink-0 rounded-md bg-accent-soft py-0.5 text-xs font-semibold text-accent-text', compact ? 'px-1' : 'px-1.5')} data-testid="beta-badge">
          Beta
        </span>
      )}
    </div>
  );
}

export function ModeSwitcher({ compact = false }: { compact?: boolean }) {
  const mode = useAppState((s) => s.settings.mode);
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  const toast = useToast();
  const navigate = useNavigate();
  const location = useLocation();

  useClickOutside(
    ref,
    open,
    useCallback(() => setOpen(false), []),
  );

  const choose = (m: UserMode) => {
    setOpen(false);
    if (m === mode) return;
    const patch = settingsForMode(store.getState().settings, m);
    store.updateSettings(patch);
    toast.success(modeSwitchMessage(m, patch));
    // Collectors without sales tracking don't have a Sales screen.
    if (location.pathname.startsWith('/sales') && m === 'collector' && !store.getState().settings.collectorSalesEnabled) navigate('/');
  };

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-haspopup="menu"
        aria-expanded={open}
        data-testid="mode-switcher"
        className={cn(
          'flex items-center rounded-xl border border-line bg-surface text-sm font-medium text-ink hover:bg-surface-2',
          compact ? 'h-9 min-w-0 gap-1 px-2' : 'h-10 w-full justify-between gap-1.5 px-3',
        )}
      >
        {compact ? (
          // A short label in the phone header ("Business"); the full name is still read out.
          <span className="truncate">
            <span aria-hidden>{modeInfo(mode).shortName}</span>
            <span className="sr-only">{modeInfo(mode).name}</span>
          </span>
        ) : (
          <span className="truncate">
            <span className="font-normal text-ink-2">Mode: </span>
            {modeInfo(mode).name}
          </span>
        )}
        <ChevronDown className="size-4 shrink-0 text-muted" />
      </button>
      {open && (
        <div
          role="menu"
          className={cn('animate-fade-in absolute z-40 w-72 rounded-2xl border border-line bg-surface p-1.5 shadow-pop', compact ? 'top-11 right-0' : 'bottom-12 left-0')}
        >
          {MODES.map((m) => (
            <button
              key={m.id}
              role="menuitemradio"
              aria-checked={m.id === mode}
              type="button"
              onClick={() => choose(m.id)}
              className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left hover:bg-surface-2"
            >
              <span className="mt-0.5 size-4 shrink-0 text-accent">{m.id === mode && <Check className="size-4" />}</span>
              <span>
                <span className="block text-sm font-medium text-ink">{m.name}</span>
                <span className="block text-xs text-ink-2">{m.tagline}</span>
              </span>
            </button>
          ))}
          <p className="px-3 pt-1 pb-2 text-xs text-muted">Switching modes changes your dashboard, not your data.</p>
        </div>
      )}
    </div>
  );
}

function DemoBanner() {
  const toast = useToast();
  return (
    <div className="flex items-center justify-center gap-3 bg-demo-strong px-4 py-2 text-center text-sm text-white" role="status" data-testid="demo-banner">
      <FlaskConical className="size-4 shrink-0" />
      <span>
        <strong>Demo mode</strong> — you’re viewing sample data. Your real inventory is kept separately.
      </span>
      <button
        type="button"
        className="shrink-0 rounded-lg bg-black/25 px-2.5 py-1 text-xs font-semibold hover:bg-black/35"
        onClick={async () => {
          await store.setDemoActive(false);
          toast.success('Left demo mode. Showing your real inventory.');
        }}
      >
        Exit demo
      </button>
    </div>
  );
}

function PracticeBanner() {
  const toast = useToast();
  return (
    <div className="flex items-center justify-center gap-3 bg-demo-strong px-4 py-2 text-center text-sm text-white" role="status" data-testid="practice-banner">
      <GraduationCap className="size-4 shrink-0" />
      <span>
        <strong>Practice mode</strong> — a Learning Center lesson is using sample records. Your own records aren’t changed.
      </span>
      <button
        type="button"
        className="shrink-0 rounded-lg bg-black/25 px-2.5 py-1 text-xs font-semibold hover:bg-black/35"
        data-testid="practice-leave"
        onClick={async () => {
          // Pause the lesson first, so it doesn't switch straight back to practice.
          const t = store.getState().settings.tutorial;
          if (t.active) store.updateSettings({ tutorial: pauseLesson(t) });
          await store.exitPractice();
          toast.success('Left practice mode. Showing your own records. Resume the lesson any time from the Learning Center.');
        }}
      >
        Leave practice
      </button>
    </div>
  );
}

/** The Learning Center: a sidebar link on large screens, an icon in the top bar on phones. */
function LearnLink({ compact = false }: { compact?: boolean }) {
  return (
    <NavLink
      to="/learn"
      data-tour="learn-link"
      aria-label={compact ? 'Learning Center: lessons and help' : undefined}
      title={compact ? 'Learning Center' : undefined}
      className={({ isActive }) =>
        cn(
          compact
            ? 'flex size-9 items-center justify-center rounded-xl border border-line bg-surface text-ink-2 hover:bg-surface-2'
            : 'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
          !compact && (isActive ? 'bg-accent-soft text-accent-text' : 'text-ink-2 hover:bg-surface-2 hover:text-ink'),
          compact && isActive && 'text-accent-text',
        )
      }
    >
      <GraduationCap className="size-5" aria-hidden />
      {!compact && <span className="flex-1">Learning Center</span>}
    </NavLink>
  );
}

/** On the Overview: an unfinished lesson, ready to resume (only when none is running). */
function ResumeTour() {
  const tutorial = useAppState((s) => s.settings.tutorial);
  const settings = useAppState((s) => s.settings);
  const { start } = useTour();
  // Only a lesson that can run in this mode right now, the most recently paused (see resumeCandidate).
  const lesson = resumeCandidate({ settings, scannerEnabled }, tutorial);
  if (tutorial.active || !lesson) return null;
  const id = lesson.id;
  return (
    <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-accent/40 bg-accent-soft/40 px-4 py-3 text-sm text-ink" data-testid="resume-tour">
      <span className="flex min-w-0 items-center gap-2">
        <GraduationCap className="size-4 shrink-0 text-accent" aria-hidden />
        <span>
          You have an unfinished lesson: <strong>{lesson.title}</strong>
        </span>
      </span>
      <button type="button" className="rounded-lg bg-accent px-3 py-1.5 text-xs font-semibold text-accent-ink hover:bg-accent-hover" onClick={() => void start(id, { resume: true })} data-testid="resume-tour-button">
        Resume tour
      </button>
    </div>
  );
}

function StorageWarnings() {
  const storageKind = useAppState((s) => s.storageKind);
  const saveError = useAppState((s) => s.saveError);
  if (saveError) return <SaveErrorBar message={saveError} />;
  if (storageKind === 'memory') {
    return (
      <div className="flex items-center justify-center gap-2 bg-warn px-4 py-2 text-sm text-black" role="alert">
        <AlertTriangle className="size-4 shrink-0" /> This browser is blocking storage (private browsing?). Changes will be lost when you close the tab.
      </div>
    );
  }
  return null;
}

/**
 * A change couldn't be written to storage (usually the device is full). The records on screen are
 * still in memory: save them again, or download a backup, before closing the tab.
 */
function SaveErrorBar({ message }: { message: string }) {
  const toast = useToast();
  const { backup, busy } = useBackup();
  const [retrying, setRetrying] = useState(false);
  const retry = async () => {
    setRetrying(true);
    const ok = await store.retrySave();
    setRetrying(false);
    if (ok) toast.success('Saved. Everything on screen is stored again.');
  };
  const btn = 'shrink-0 rounded-lg px-2.5 py-1 font-medium ring-1 ring-white hover:bg-black/20 disabled:opacity-70';
  return (
    <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1 bg-bad px-4 py-2 text-sm text-white" role="alert" data-testid="save-error">
      <span className="flex items-center gap-2">
        <AlertTriangle className="size-4 shrink-0" aria-hidden /> Your latest change couldn’t be saved ({message}). Free up device storage, then save again. Until then, don’t close this tab.
      </span>
      <span className="flex gap-2">
        <button type="button" className={btn} onClick={() => void retry()} disabled={retrying}>
          Save again
        </button>
        <button type="button" className={btn} onClick={() => void backup()} disabled={busy || store.practicing}>
          Download a backup
        </button>
      </span>
    </div>
  );
}

function MoreTabs({ items }: { items: NavItem[] }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const location = useLocation();
  useEffect(() => setOpen(false), [location]);
  useClickOutside(box, open, useCallback(() => setOpen(false), []));
  const active = items.some(n => location.pathname.startsWith(n.to));
  const badge = items.find(n => n.badge)?.badge;

  return (
    <div className="relative flex min-w-0 flex-1" ref={box}
      onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}
      onKeyDown={e => { if (e.key === 'Escape') button.current?.focus(); }}>
      <button ref={button} type="button" aria-expanded={open} onClick={() => setOpen(v => !v)}
        className={cn('relative flex w-full flex-col items-center gap-0.5 pt-2 pb-1.5 text-[10.5px] font-medium',
          active || open ? 'text-accent-text' : 'text-muted')}>
        <Ellipsis className="size-5" aria-hidden /> More
        {badge && <span className="absolute top-1 left-1/2 ml-2 size-2 rounded-full bg-warn"><span className="sr-only"> {badge} alerts</span></span>}
      </button>
      {open && <div className="absolute right-2 bottom-full mb-2 w-56 rounded-2xl border border-line bg-surface p-1.5 shadow-pop">
        {items.map(n => <NavLink key={n.to} to={n.to} onClick={() => setOpen(false)}
          className={({ isActive }) => cn('flex items-center gap-3 rounded-xl p-3 text-sm font-medium hover:bg-surface-2',
            isActive ? 'bg-accent-soft text-accent-text' : 'text-ink')}>
          {n.icon}{n.short}
          {n.badge && <span className="ml-auto text-xs">{n.badge} {pluralWord(n.badge, 'alert')}</span>}
        </NavLink>)}
      </div>}
    </div>
  );
}

export function Layout() {
  const nav = useNavItems();
  const split = CHANNEL === 'beta' && nav.some(n => n.to === '/ask')
    ? nav.findIndex(n => n.to === '/insights') : nav.length;
  const shell = useRef<HTMLDivElement>(null);
  const dataset = useAppState((s) => s.dataset);
  const location = useLocation();

  const asking = CHANNEL === 'beta' && location.pathname === '/ask';
  // On mobile Safari the keyboard can shrink the visual viewport without changing dvh.
  useLayoutEffect(() => {
    const viewport = window.visualViewport;
    const el = shell.current;
    if (!asking || !viewport || !el) return;
    const resize = () => {
      el.style.height = viewport.scale === 1 ? viewport.height + 'px' : '';
      // Safari leaves the layout viewport tall when its software keyboard opens.
      // Don't hide navigation merely because a hardware keyboard gave the field focus.
      el.toggleAttribute('data-ask-keyboard', viewport.scale === 1 && window.innerHeight - viewport.height > 100);
    };
    resize();
    viewport.addEventListener('resize', resize);
    return () => {
      viewport.removeEventListener('resize', resize);
      el.removeAttribute('data-ask-keyboard');
      el.style.height = '';
    };
  }, [asking]);

  useEffect(() => {
    // Links to a section (e.g. /settings#backup) scroll themselves; this parent effect runs
    // after the page's own, so it must not jump back to the top.
    if (!location.hash) window.scrollTo(0, 0);
  }, [location.pathname, location.hash]);

  return (
    <div ref={shell} className={asking ? 'flex h-dvh min-h-[22rem] flex-col' : 'min-h-dvh'}>
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-64 flex-col overflow-y-auto border-r border-line bg-surface px-3 py-5 lg:flex print:hidden" aria-label="Sidebar">
        <div className="px-2">
          <Logo />
        </div>
        <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="Main">
          {nav.map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                cn(
                  'flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-colors',
                  isActive ? 'bg-accent-soft text-accent-text' : 'text-ink-2 hover:bg-surface-2 hover:text-ink',
                )
              }
            >
              {n.icon}
              <span className="flex-1">{n.label}</span>
              {n.badge ? (
                <span className="rounded-full bg-warn px-1.5 text-xs font-semibold text-black">
                  {n.badge}
                  <span className="sr-only"> {pluralWord(n.badge, 'alert')}</span>
                </span>
              ) : null}
            </NavLink>
          ))}
        </nav>
        <div className="mb-2">
          <LearnLink />
        </div>
        <div className="px-1">
          <ModeSwitcher />
        </div>
      </aside>

      <div className={cn('lg:pl-64 print:pl-0', asking && 'flex min-h-0 flex-1 flex-col')}>
        <div className="sticky top-0 z-20 shrink-0 print:hidden">
          <div className="pt-safe bg-canvas lg:hidden" />
          {dataset === 'demo' && <DemoBanner />}
          {dataset === 'practice' && <PracticeBanner />}
          <StorageWarnings />
          <UpdateBanner />
          {/* Mobile top bar */}
          <header className="flex h-14 items-center justify-between gap-1.5 border-b border-line bg-canvas/90 px-4 backdrop-blur lg:hidden">
            <Logo compact />
            <div className="flex min-w-0 shrink-0 items-center gap-1.5">
              <LearnLink compact />
              <ModeSwitcher compact />
            </div>
          </header>
        </div>
        <main className={asking ? 'min-h-0 flex-1' : 'min-w-0 px-4 pt-5 pb-[calc(96px+env(safe-area-inset-bottom))] sm:px-6 lg:px-10 lg:pt-8 lg:pb-12 print:p-0'}>
          <div className={cn('mx-auto max-w-6xl', asking && 'h-full [container-type:size]')}>
            {location.pathname === '/' && <ResumeTour />}
            {/* A screen that fails to render shows an error in its place; the menus keep working. */}
            <ErrorBoundary area="screen" resetKey={location.pathname} fallback={(error, reset) => <ScreenError error={error} reset={reset} />}>
              <CrashProbe area="screen" />
              <Suspense fallback={<ScreenLoading />}>
                {import.meta.env.VITE_CHANNEL === 'beta' ? <AskOutlet /> : <Outlet />}
              </Suspense>
            </ErrorBoundary>
          </div>
        </main>
      </div>

      {/* Mobile bottom tabs */}
      <nav className={cn('pb-safe z-30 border-t border-line bg-surface/95 backdrop-blur lg:hidden print:hidden',
        asking ? 'shrink-0' : 'fixed inset-x-0 bottom-0')} aria-label="Main">
        <div className="mx-auto flex max-w-xl">
          {nav.slice(0, split).map((n) => (
            <NavLink
              key={n.to}
              to={n.to}
              end={n.to === '/'}
              className={({ isActive }) =>
                cn('relative flex min-w-0 flex-1 flex-col items-center gap-0.5 pt-2 pb-1.5 text-[10.5px] font-medium', isActive ? 'text-accent-text' : 'text-muted')
              }
            >
              {n.icon}
              <span className="max-w-full truncate px-0.5">{n.short}</span>
              {n.badge ? (
                <span className="absolute top-1 left-1/2 ml-2 rounded-full bg-warn px-1 text-[10px] leading-4 font-semibold text-black">
                  {n.badge}
                  <span className="sr-only"> {pluralWord(n.badge, 'alert')}</span>
                </span>
              ) : null}
            </NavLink>
          ))}
          {CHANNEL === 'beta' && split < nav.length && <MoreTabs items={nav.slice(split)} />}
        </div>
      </nav>
    </div>
  );
}
