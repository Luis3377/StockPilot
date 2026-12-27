import { lazy, useEffect } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAppState } from './data/store';
import { ToastProvider } from './ui/Toast';
import { ConfirmProvider } from './ui/Confirm';
import { DialogHub } from './pages/dialogs/DialogHub';
import { Layout } from './pages/Layout';
import { Onboarding } from './pages/Onboarding';
import { OverviewPage } from './pages/overview/OverviewPage';
import { NotFound } from './pages/NotFound';
import { TourProvider } from './learn/TourProvider';
import { CrashProbe } from './ui/ErrorBoundary';

// Screens load on first visit (SP-005): the first load carries the app shell, Overview, the shared
// forms and the Learning Center; each other screen is a small file fetched when it's opened.
// Gate the import itself so production never emits the Ask chunk or its shared parser.
const AskPage = import.meta.env.VITE_CHANNEL === 'beta' || import.meta.env.MODE === 'askai'
  ? lazy(() => import('./pages/ask/AskPage').then(m => ({ default: m.AskPage })))
  : null;
const InventoryPage = lazy(() => import('./pages/InventoryPage').then((m) => ({ default: m.InventoryPage })));
const ItemDetailPage = lazy(() => import('./pages/ItemDetailPage').then((m) => ({ default: m.ItemDetailPage })));
const LotsPage = lazy(() => import('./pages/LotsPage').then((m) => ({ default: m.LotsPage })));
const LotDetailPage = lazy(() => import('./pages/LotDetailPage').then((m) => ({ default: m.LotDetailPage })));
const BidsPage = lazy(() => import('./pages/BidsPage').then((m) => ({ default: m.BidsPage })));
const BidPlanPage = lazy(() => import('./pages/BidPlanPage').then((m) => ({ default: m.BidPlanPage })));
const LotPerformancePage = lazy(() => import('./pages/performance/LotPerformancePage').then((m) => ({ default: m.LotPerformancePage })));
const HistoryPage = lazy(() => import('./pages/performance/HistoryPage').then((m) => ({ default: m.HistoryPage })));
const SourcingPage = lazy(() => import('./pages/sourcing/SourcingPage').then((m) => ({ default: m.SourcingPage })));
const SourceDetailPage = lazy(() => import('./pages/sourcing/SourceDetailPage').then((m) => ({ default: m.SourceDetailPage })));
const TripPage = lazy(() => import('./pages/sourcing/TripPage').then((m) => ({ default: m.TripPage })));
const MonthlyClosePage = lazy(() => import('./pages/close/MonthlyClosePage').then((m) => ({ default: m.MonthlyClosePage })));
const ReportPage = lazy(() => import('./pages/close/ReportPage').then((m) => ({ default: m.ReportPage })));
const CloseHistoryPage = lazy(() => import('./pages/close/CloseHistoryPage').then((m) => ({ default: m.CloseHistoryPage })));
const YearEndPage = lazy(() => import('./pages/yearEnd/YearEndPage').then((m) => ({ default: m.YearEndPage })));
const YearReportPage = lazy(() => import('./pages/yearEnd/YearReportPage').then((m) => ({ default: m.YearReportPage })));
const PlanningPage = lazy(() => import('./pages/planning/PlanningPage').then((m) => ({ default: m.PlanningPage })));
const PayoutsPage = lazy(() => import('./pages/payouts/PayoutsPage').then((m) => ({ default: m.PayoutsPage })));
const PayoutDetailPage = lazy(() => import('./pages/payouts/PayoutDetailPage').then((m) => ({ default: m.PayoutDetailPage })));
const SalesPage = lazy(() => import('./pages/SalesPage').then((m) => ({ default: m.SalesPage })));
const InsightsPage = lazy(() => import('./pages/InsightsPage').then((m) => ({ default: m.InsightsPage })));
const CountCheckPage = lazy(() => import('./pages/CountCheckPage').then((m) => ({ default: m.CountCheckPage })));
const SettingsPage = lazy(() => import('./pages/SettingsPage').then((m) => ({ default: m.SettingsPage })));
const LearnPage = lazy(() => import('./pages/LearnPage').then((m) => ({ default: m.LearnPage })));

function useTheme() {
  const theme = useAppState((s) => s.settings.theme);
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      const dark = theme === 'dark' || (theme === 'system' && media.matches);
      document.documentElement.classList.toggle('dark', dark);
      document.querySelector('meta[name="theme-color"]')?.setAttribute('content', dark ? '#0d0d0d' : '#f5f5f3');
    };
    apply();
    try {
      localStorage.setItem('stockpilot-theme', theme);
    } catch {
      // Storage blocked; the theme still applies for this session.
    }
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);
}

function LoadError({ message }: { message: string }) {
  return (
    <div className="mx-auto max-w-lg px-6 py-20 text-center">
      <h1 className="text-xl font-semibold">StockPilot couldn’t open your data</h1>
      <p className="mt-2 text-sm text-ink-2">{message}</p>
      <p className="mt-4 text-sm text-ink-2">Try reloading the page. If you have StockPilot open in another tab, close it first.</p>
      <button className="mt-6 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white" onClick={() => window.location.reload()}>
        Reload
      </button>
    </div>
  );
}

/**
 * Version guard: an older StockPilot tab still has your records open. This one waits (and opens by
 * itself) until that tab is closed, so the two can never save over each other.
 */
function WaitingForOldTab() {
  return (
    <main className="mx-auto max-w-lg px-6 py-20 text-center" data-testid="waiting-for-old-tab">
      <Loader2 className="mx-auto size-6 animate-spin text-ink-2" aria-hidden />
      <h1 className="mt-4 text-xl font-semibold">Close your other StockPilot tabs</h1>
      <p className="mt-2 text-sm text-ink-2" role="status">
        StockPilot has been updated, and an older copy is still open in another tab or window. Close it (or reload it), and this tab will open your records by
        itself. This keeps the two versions from saving over each other.
      </p>
      <p className="mt-2 text-sm text-ink-2">Your records are safe: nothing has been changed.</p>
    </main>
  );
}

/** Version guard: a newer StockPilot opened in another tab, so this older copy stopped using your records. */
function ReplacedByNewerTab() {
  return (
    <main className="mx-auto max-w-lg px-6 py-20 text-center" data-testid="replaced-by-newer-tab">
      <h1 className="text-xl font-semibold">StockPilot was updated in another tab</h1>
      <p className="mt-2 text-sm text-ink-2" role="status">
        This tab is running the older version, so it has stopped using your records. Reload to continue with the new version.
      </p>
      <button className="mt-6 rounded-xl bg-accent px-4 py-2 text-sm font-medium text-white" onClick={() => window.location.reload()}>
        Reload
      </button>
    </main>
  );
}

export function App() {
  const status = useAppState((s) => s.status);
  const loadError = useAppState((s) => s.loadError);
  const onboarded = useAppState((s) => s.settings.onboarded);
  useTheme();

  if (status === 'loading') {
    return (
      <div className="flex min-h-dvh items-center justify-center text-ink-2" aria-busy>
        <Loader2 className="size-6 animate-spin" aria-label="Loading" />
      </div>
    );
  }
  if (status === 'error') return <LoadError message={loadError ?? 'Unknown error'} />;
  if (status === 'waiting') return <WaitingForOldTab />;
  if (status === 'replaced') return <ReplacedByNewerTab />;

  return (
    <ToastProvider>
      <CrashProbe area="app" />
      <ConfirmProvider>
        {!onboarded ? (
          <Onboarding />
        ) : (
          <HashRouter>
            <DialogHub>
              <TourProvider>
                <Routes>
                  <Route element={<Layout />}>
                    <Route index element={<OverviewPage />} />
                    {AskPage && <Route path="ask" element={<AskPage />} />}
                    <Route path="inventory" element={<InventoryPage />} />
                    <Route path="inventory/lots" element={<LotsPage />} />
                    <Route path="inventory/lots/performance" element={<HistoryPage />} />
                    <Route path="inventory/lots/:id" element={<LotDetailPage />} />
                    <Route path="inventory/lots/:id/performance" element={<LotPerformancePage />} />
                    <Route path="inventory/bids" element={<BidsPage />} />
                    <Route path="inventory/bids/:id" element={<BidPlanPage />} />
                    <Route path="inventory/:id" element={<ItemDetailPage />} />
                    <Route path="sales" element={<SalesPage />} />
                    <Route path="sales/close" element={<MonthlyClosePage />} />
                    <Route path="sales/close/history" element={<CloseHistoryPage />} />
                    <Route path="sales/close/:month/report" element={<ReportPage />} />
                    <Route path="sales/year-end" element={<YearEndPage />} />
                    <Route path="sales/year-end/:year/report" element={<YearReportPage />} />
                    <Route path="sales/planning" element={<PlanningPage />} />
                    <Route path="sales/payouts" element={<PayoutsPage />} />
                    <Route path="sales/payouts/:ref" element={<PayoutDetailPage />} />
                    <Route path="insights" element={<InsightsPage />} />
                    <Route path="insights/sourcing" element={<SourcingPage />} />
                    <Route path="insights/sourcing/source/:key" element={<SourceDetailPage />} />
                    <Route path="insights/sourcing/trips/:id" element={<TripPage />} />
                    <Route path="count" element={<CountCheckPage />} />
                    <Route path="settings" element={<SettingsPage />} />
                    <Route path="learn" element={<LearnPage />} />
                    <Route path="*" element={<NotFound />} />
                  </Route>
                </Routes>
              </TourProvider>
            </DialogHub>
          </HashRouter>
        )}
      </ConfirmProvider>
    </ToastProvider>
  );
}
