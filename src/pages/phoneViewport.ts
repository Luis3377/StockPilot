// iOS can pan its visual viewport without resizing the layout viewport.
// These React ref callbacks follow both events, without moving the chat log.
function followViewport(el: HTMLDivElement | null, resetPage: boolean) {
  const view = window.visualViewport;
  if (!el || !view) return;
  const phone = window.matchMedia('(max-width: 1023px)');
  const update = () => {
    const fit = phone.matches && view.scale === 1;
    const keyboard = fit && window.innerHeight - view.height > 100;
    if (resetPage && keyboard !== el.hasAttribute('data-keyboard')) window.scrollTo(0, 0);
    el.toggleAttribute('data-keyboard', keyboard);
    el.style.top = fit ? view.offsetTop + 'px' : '';
    el.style.height = fit ? view.height + 'px' : '';
  };
  update();
  view.addEventListener('resize', update);
  view.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  return () => {
    view.removeEventListener('resize', update);
    view.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
    el.removeAttribute('data-keyboard');
    el.style.top = el.style.height = '';
  };
}

export const askViewport = (el: HTMLDivElement | null) => followViewport(el, true);
// A dialog must preserve the scroll position of the inventory behind it.
export const talkViewport = (el: HTMLDivElement | null) => followViewport(el, false);
