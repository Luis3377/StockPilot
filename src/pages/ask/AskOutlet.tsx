import { useState } from 'react';
import { Outlet, useOutletContext } from 'react-router-dom';
import { useAppState } from '../../data/store';
import type { Card } from '../../ai/assistant/drafts';
import type { History } from '../../ai/assistant/gateway';
import type { Session } from '../../domain/conversation';
import { salesEnabled } from '../../lib/modes';

export type Turn = { id: number; text: string; reply: string; ai?: boolean; voice?: boolean };
type ChatState = { assistant?: { thread?: string; history: History; cards: Card[]; active: boolean }; session?: Session; turns: Turn[]; words: string };
type ChatContext = ChatState & { scope: string; update: (patch: Partial<ChatState>) => void };

// This outlet stays mounted across beta screens. Only one scope is retained, never
// a cache of past datasets. Microphone, picker and dialog state stay on the page.
export function AskOutlet() {
  const scope = useAppState(({ dataset, datasetRevision, settings }) =>
    [dataset, datasetRevision, settings.mode, settings.currency, salesEnabled(settings), !!settings.tutorial.active].join(':'));
  const [chat, setChat] = useState<ChatState & { scope: string }>({ scope, turns: [], words: '' });
  if (chat.scope !== scope) {
    // Reset before rendering any children, even if the change happened outside Ask.
    setChat({ scope, turns: [], words: '' });
  }
  function update(patch: Partial<ChatState>) {
    setChat(current => current.scope === scope ? { ...current, ...patch } : current);
  }
  return <Outlet context={{ ...chat, update } satisfies ChatContext} />;
}

export function useAskChat() {
  return useOutletContext<ChatContext>();
}
