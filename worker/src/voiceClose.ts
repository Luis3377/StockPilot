// Attach only at the deadline. A sideband may replay audio and transcript events.
// Inspect only the close acknowledgement. Never log, store or forward the replay.
type Sideband = WebSocket & { accept(): void };
type Upgrade = Response & { webSocket?: Sideband | null };

export async function closeVoice(id: string, key: string, send = fetch): Promise<boolean> {
  const response: Upgrade = await send('https://api.openai.com/v1/live/sessions/' + encodeURIComponent(id) + '/attach', {
    headers: { Upgrade: 'websocket', Authorization: 'Bearer ' + key },
    redirect: 'manual', signal: AbortSignal.timeout(5000),
  });
  const socket = response.webSocket;
  if (response.status !== 101 || !socket) return false;
  return new Promise<boolean>(resolve => {
    let done = false;
    const timer = setTimeout(() => finish(false), 8000);
    function finish(confirmed: boolean) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      try { socket!.close(); } catch { /* The peer already disconnected. */ }
      resolve(confirmed);
    }
    socket.addEventListener('message', e => {
      if (typeof e.data !== 'string') return;
      try {
        if (JSON.parse(e.data).type === 'session.closed') finish(true);
      } catch { /* Ignore non-event frames. */ }
    });
    socket.addEventListener('error', () => finish(false));
    socket.addEventListener('close', () => finish(false));
    try {
      socket.accept();
      socket.send(JSON.stringify({ type: 'session.close' }));
    } catch { finish(false); }
  });
}
