import { useLayoutEffect, useRef, useState, type RefObject } from 'react';

// Follow the bottom only while the reader is there. A resize or a new delta
// must not move the document, the keyboard, or a reader inspecting old messages.
export function useFollowLog(log: RefObject<HTMLDivElement | null>, content: unknown, enabled: boolean) {
  const following = useRef(true);
  const [unread, setUnread] = useState(false);
  function jump() {
    const area = log.current;
    if (area) area.scrollTop = area.scrollHeight;
    following.current = true;
    setUnread(false);
  }
  useLayoutEffect(() => {
    const area = log.current;
    if (!area || !enabled) {
      following.current = true;
      setUnread(false);
      return;
    }
    const onScroll = () => {
      following.current = area.scrollHeight - area.scrollTop - area.clientHeight < 16;
      if (following.current) setUnread(false);
    };
    area.addEventListener('scroll', onScroll);
    const resize = new ResizeObserver(() => { if (following.current) jump(); });
    resize.observe(area);
    return () => { area.removeEventListener('scroll', onScroll); resize.disconnect(); };
  }, [enabled, log]);
  useLayoutEffect(() => {
    if (!enabled) return;
    if (following.current) jump();
    else setUnread(true);
  }, [content, enabled]);
  return {unread, jump};
}
