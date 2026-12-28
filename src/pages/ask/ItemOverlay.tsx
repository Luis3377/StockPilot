import { useAppState } from '../../data/store';
import { useMoney } from '../../lib/hooks';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';
import { ItemThumb } from '../../ui/Photo';
import { useDialogs } from '../dialogs/DialogHub';

// Open an existing record without navigating away from Ask. Only local record
// IDs are accepted, so an old draft can't supply stale item details.
export function ItemOverlay({ id, close }: { id: string; close: () => void }) {
  const item = useAppState(s => s.data.items.find(i => i.id === id));
  const { money } = useMoney();
  const dialogs = useDialogs();
  return <Dialog open title={item?.name ?? 'Item unavailable'} onClose={close} confirmDiscard={false}
    footer={<><Button onClick={close}>Back to chat</Button>
      {item && <Button onClick={() => { close(); dialogs.editItem(item.id); }}>Edit item</Button>}</>}>
    {item ? <div className="space-y-2">
      <ItemThumb name={item.name} photoId={item.photoIds[0]} className="size-20" />
      <p>{item.sku} · {item.quantity} in stock</p>
      <p>Unit cost {money(item.unitCost)}</p>
      <p>{[item.category, item.condition, item.location].filter(Boolean).join(' · ')}</p>
    </div> : <p>This item is no longer in your inventory.</p>}
  </Dialog>;
}
