import { useEffect } from 'react';
import { HashRouter, Route, Routes } from 'react-router-dom';
import { Loader2 } from 'lucide-react';
import { useAppState } from './data/store';
import { ToastProvider } from './ui/Toast';
import { ConfirmProvider } from './ui/Confirm';
import { DialogHub } from './pages/dialogs/DialogHub';
import { Layout } from './pages/Layout';
import { Onboarding } from './pages/Onboarding';
import { OverviewPage } from './pages/overview/OverviewPage';
import { InventoryPage } from './pages/InventoryPage';
import { ItemDetailPage } from './pages/ItemDetailPage';
import { LotsPage } from './pages/LotsPage';
import { LotDetailPage } from './pages/LotDetailPage';
import { BidsPage } from './pages/BidsPage';
import { BidPlanPage } from './pages/BidPlanPage';
import { LotPerformancePage } from './pages/performance/LotPerformancePage';
import { HistoryPage } from './pages/performance/HistoryPage';
import { SourcingPage } from './pages/sourcing/SourcingPage';
import { SourceDetailPage } from './pages/sourcing/SourceDetailPage';
import { TripPage } from './pages/sourcing/TripPage';
import { MonthlyClosePage } from './pages/close/MonthlyClosePage';
import { ReportPage } from './pages/close/ReportPage';
import { CloseHistoryPage } from './pages/close/CloseHistoryPage';
import { YearEndPage } from './pages/yearEnd/YearEndPage';
import { YearReportPage } from './pages/yearEnd/YearReportPage';
import { PlanningPage } from './pages/planning/PlanningPage';
import { PayoutsPage } from './pages/payouts/PayoutsPage';
import { PayoutDetailPage } from './pages/payouts/PayoutDetailPage';
import { SalesPage } from './pages/SalesPage';
import { InsightsPage } from './pages/InsightsPage';
import { CountCheckPage } from './pages/CountCheckPage';
import { SettingsPage } from './pages/SettingsPage';
import { NotFound } from './pages/NotFound';
import { LearnPage } from './pages/LearnPage';
import { TourProvider } from './learn/TourProvider';
import { CrashProbe } from './ui/ErrorBoundary';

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
