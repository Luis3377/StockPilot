import type { Page } from '@playwright/test';

export const OFFER = 'v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\nm=audio 9 UDP/TLS/RTP/SAVPF 111\r\na=mid:0\r\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\r\na=mid:1\r\n';
export const emit = (p: Page, ...messages: object[]) => p.evaluate(messages => {
  for (const msg of messages) window.sim.channel.onmessage({ data: JSON.stringify(msg) });
}, messages);
type Sim = {
  track: { enabled: boolean; stopped: boolean; stop(): void };
  channel: { onmessage: (e: { data: string }) => void; readyState: string; send: (data: string) => void; close: () => void };
  level?: number; sent: string[]; disconnect?: (state: string) => void;
};
declare global { interface Window { sim: Sim } }
export async function simulateMedia(page: Page) {
  await page.addInitScript(offer => {
    const sent: string[] = [];
    const sim = window.sim = {
      track: { enabled: true, stopped: false, stop() { window.sim.track.stopped = true; } },
      sent, channel: { readyState: 'open', onmessage: () => {}, send(data: string) { sent.push(data); }, close() {} },
    };
    Object.defineProperty(navigator, 'mediaDevices', { value: { getUserMedia: async () =>
      ({ getTracks: () => [sim.track], getAudioTracks: () => [sim.track] }) } });
    Object.defineProperty(window, 'RTCPeerConnection', { value: class {
      connectionState = 'connected';
      onconnectionstatechange = () => {};
      iceGatheringState = 'complete';
      localDescription = { sdp: offer };
      constructor() { window.sim.disconnect = state => { this.connectionState = state; this.onconnectionstatechange(); }; }
      async getStats() { return [{ type: 'inbound-rtp', kind: 'audio', audioLevel: window.sim.level }]; }
      addTrack() {}
      createDataChannel() { return sim.channel; }
      async createOffer() { return this.localDescription; }
      async setLocalDescription() {}
      async setRemoteDescription() { window.sim.channel.onmessage({ data: '{"type":"session.started"}' }); }
      close() {}
    } });
  }, OFFER);
}
