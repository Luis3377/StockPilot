import { Mic } from 'lucide-react';
import { useAppState } from '../../data/store';
import { Button } from '../../ui/Button';
import { useDialogs } from '../dialogs/DialogHub';

export function VoiceButton() {
  const dialogs = useDialogs();
  const practicing = useAppState(s => s.dataset === 'practice');
  if (practicing) return null;
  return <Button variant="soft" icon={<Mic className="size-4" aria-hidden />} onClick={dialogs.voice}>Talk to StockPilot</Button>;
}
