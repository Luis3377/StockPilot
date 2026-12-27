import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { useAppState } from '../../data/store';
import { ItemFormDialog } from './ItemFormDialog';
import { SaleFormDialog, type SalePrefill } from './SaleFormDialog';
import { PayoutImportDialog } from './PayoutImportDialog';
import { StockDialog, type StockMode } from './StockDialog';
import { ImportDialog } from './ImportDialog';
import { RestoreDialog } from './RestoreDialog';
import { LotFormDialog, type BidLotPrefill } from './LotFormDialog';
import { LotEditDialog } from './LotEditDialog';
import { CrashProbe, ErrorBoundary } from '../../ui/ErrorBoundary';
import { FormError } from '../ErrorScreens';
import type { ItemDraft } from '../../domain/voice';

// Keep the entire conversation module graph (including CSS) behind the beta boundary.
const VoiceDialog = import.meta.env.VITE_CHANNEL === 'beta'
  ? lazy(() => import('../voice/VoiceDialog').then(m => ({ default: m.VoiceDialog })))
  : null;

interface DialogApi {
  voice(): void;
  reviewPurchase(draft: ItemDraft): void;
  addItem(): void;
  /** Add Item with the AI scanner highlighted (only offered when the scanner is enabled). */
  scanItem(): void;
  editItem(itemId: string, draft?: ItemDraft): void;
  recordSale(itemId?: string, prefill?: SalePrefill): void;
  /** Import an eBay transaction or payout report. */
  importPayouts(): void;
  editSale(saleId: string, prefill?: SalePrefill): void;
  stock(itemId: string, mode: StockMode): void;
  importCsv(): void;
  restoreBackup(): void;
  /** Read a backup file and report what's in it, without restoring. */
  checkBackup(): void;
  /** Add a bulk lot: several items bought for one price. */
  addLot(): void;
  /** Record a Max Bid plan's purchase as a bulk lot (the lot form, filled from the plan). */
  addLotFromBid(prefill: BidLotPrefill): void;
  editLot(lotId: string): void;
  /** Closes whichever shared form is open (e.g. a practice form in a tab that no longer runs the lesson). */
  closeAll(): void;
}

const Ctx = createContext<DialogApi | null>(null);

type Open =
  | { kind: 'voice' }
  | { kind: 'item'; itemId: string | null; scan?: boolean; draft?: ItemDraft }
  | { kind: 'sale'; itemId: string | null; saleId: string | null; prefill?: SalePrefill }
  | { kind: 'payouts' }
  | { kind: 'stock'; itemId: string; mode: StockMode }
  | { kind: 'import' }
  | { kind: 'restore' }
  | { kind: 'checkBackup' }
  | { kind: 'lot'; fromBid?: BidLotPrefill }
  | { kind: 'editLot'; lotId: string }
  | null;

/** Hosts the app's shared dialogs so any screen can open them. */
export function DialogHub({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState<Open>(null);
  const close = useCallback(() => setOpen(null), []);

  // A form opened on one set of records never saves into another: switching between your
  // records, the demo or a practice lesson closes any open form.
  const dataset = useAppState((s) => s.dataset);
  const shownFor = useRef(dataset);
  useEffect(() => {
    if (shownFor.current === dataset) return;
    shownFor.current = dataset;
    setOpen(null);
  }, [dataset]);

  const api = useMemo<DialogApi>(
    () => ({
      voice: () => setOpen({ kind: 'voice' }),
      reviewPurchase: draft => setOpen({ kind: 'item', itemId: null, draft }),
      addItem: () => setOpen({ kind: 'item', itemId: null }),
      scanItem: () => setOpen({ kind: 'item', itemId: null, scan: true }),
      editItem: (itemId, draft) => setOpen({ kind: 'item', itemId, draft }),
      recordSale: (itemId, prefill) => setOpen({ kind: 'sale', itemId: itemId ?? null, saleId: null, prefill }),
      importPayouts: () => setOpen({ kind: 'payouts' }),
      editSale: (saleId, prefill) => setOpen({ kind: 'sale', itemId: null, saleId, prefill }),
      stock: (itemId, mode) => setOpen({ kind: 'stock', itemId, mode }),
      importCsv: () => setOpen({ kind: 'import' }),
      restoreBackup: () => setOpen({ kind: 'restore' }),
      checkBackup: () => setOpen({ kind: 'checkBackup' }),
      addLot: () => setOpen({ kind: 'lot' }),
      addLotFromBid: (prefill) => setOpen({ kind: 'lot', fromBid: prefill }),
      editLot: (lotId) => setOpen({ kind: 'editLot', lotId }),
      closeAll: () => setOpen(null),
    }),
    [],
  );

  return (
    <Ctx.Provider value={api}>
      {children}
      {/* A form that fails to render is replaced by a message; closing it (or opening another) tries again. */}
      <ErrorBoundary area="form" resetKey={open} fallback={(error) => <FormError error={error} onClose={close} />}>
      {open && <CrashProbe area="dialog" />}
      {VoiceDialog && open?.kind === 'voice' && (
        <Suspense fallback={<p role="status">Opening voice…</p>}>
          <VoiceDialog onClose={close} />
        </Suspense>
      )}
      <ItemFormDialog
        draft={open?.kind === 'item' ? open.draft : undefined}
        open={open?.kind === 'item'}
        itemId={open?.kind === 'item' ? open.itemId : null}
        scan={open?.kind === 'item' && Boolean(open.scan)}
        onClose={close}
      />
      <SaleFormDialog
        open={open?.kind === 'sale'}
        itemId={open?.kind === 'sale' ? open.itemId : null}
        saleId={open?.kind === 'sale' ? open.saleId : null}
        prefill={open?.kind === 'sale' ? (open.prefill ?? null) : null}
        onClose={close}
        onAddItem={() => setOpen({ kind: 'item', itemId: null })}
      />
      <StockDialog open={open?.kind === 'stock'} itemId={open?.kind === 'stock' ? open.itemId : null} mode={open?.kind === 'stock' ? open.mode : 'restock'} onClose={close} />
      <ImportDialog open={open?.kind === 'import'} onClose={close} />
      <RestoreDialog open={open?.kind === 'restore'} onClose={close} />
      <RestoreDialog open={open?.kind === 'checkBackup'} onClose={close} checkOnly />
      <PayoutImportDialog open={open?.kind === 'payouts'} onClose={close} />
      <LotFormDialog open={open?.kind === 'lot'} fromBid={open?.kind === 'lot' ? (open.fromBid ?? null) : null} onClose={close} />
      <LotEditDialog open={open?.kind === 'editLot'} lotId={open?.kind === 'editLot' ? open.lotId : null} onClose={close} />
      </ErrorBoundary>
    </Ctx.Provider>
  );
}

export function useDialogs(): DialogApi {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useDialogs must be used inside DialogHub');
  return ctx;
}
