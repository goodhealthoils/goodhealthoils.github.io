// Mobile menu
document.querySelector('.menu-toggle')?.addEventListener('click', e => {
  const nav = document.getElementById('site-nav'); const open = nav.classList.toggle('open');
  e.currentTarget.setAttribute('aria-expanded', open);
});
// Hide dated promotions (BOGO week, holiday) outside their start/end dates.
(() => {
  const d = new Date(), today = [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
  document.querySelectorAll('[data-start],[data-end]').forEach(el => {
    const s = el.dataset.start, e = el.dataset.end;
    if ((s && today < s) || (e && today > e)) {
      el.hidden = true;
      const sec = el.closest('section');
      if (sec && !sec.querySelector('[data-start]:not([hidden]),[data-end]:not([hidden]),.card')) sec.hidden = true;
    }
  });
  // BOGO page: "coming <day>" before the sale, the deals during it, "have ended" after
  const live = document.querySelector('.bogo-live');
  if (live) {
    const s = live.dataset.saleStart, e = live.dataset.saleEnd;
    const state = s && today < s ? 'soon' : e && today > e ? 'ended' : 'live';
    if (state !== 'live') {
      live.hidden = true;
      const msg = document.querySelector('.bogo-' + state);
      if (msg) msg.hidden = false;
    }
  }
})();
// Learn page: play YouTube videos in place
document.querySelectorAll('.yt[data-yt]').forEach(a => a.addEventListener('click', e => {
  e.preventDefault();
  a.innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${a.dataset.yt}?autoplay=1" allow="autoplay; encrypted-media" allowfullscreen></iframe>`;
}));

// Learn and Shop pages: live search - filters cards as you type (text + data-keywords)
(() => {
  const q = document.querySelector('.page-search input');
  if (!q) return;
  const clear = document.querySelector('.learn-clear'), count = document.querySelector('.learn-count'),
        none = document.querySelector('.learn-none');
  let items, sections;
  const norm = t => t.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  const collect = () => {
    items = [...document.querySelectorAll('.searchable')]; sections = [...document.querySelectorAll('.search-section')];
    items.forEach(el => { el._text = norm(el.textContent + ' ' + (el.dataset.keywords || '')); });
    sections.forEach(s => { s._text = norm(s.querySelector('h2')?.textContent || ''); });
  };
  collect();
  const run = () => {
    const words = norm(q.value).trim().split(/\s+/).filter(Boolean);
    clear.hidden = !words.length;
    document.body.classList.toggle('searching', words.length > 0);
    let shown = 0;
    items.forEach(el => { const ok = words.every(w => el._text.includes(w)); el.hidden = !ok; if (ok) shown++; });
    sections.forEach(s => {
      const any = [...s.querySelectorAll('.searchable')].some(el => !el.hidden);
      s.hidden = words.length > 0 && !any;
    });
    none.hidden = !words.length || shown > 0;
    count.textContent = words.length ? (shown ? `${shown} result${shown === 1 ? '' : 's'} for "${q.value.trim()}"` : '') : '';
  };
  q.addEventListener('input', run);
  document.addEventListener('cards-changed', () => { collect(); run(); });   // the Overstock page draws its own cards
  q.addEventListener('keydown', e => { if (e.key === 'Escape') { q.value = ''; run(); } });
  clear.addEventListener('click', () => { q.value = ''; run(); q.focus(); });
  const pre = new URLSearchParams(location.search).get('q');
  if (pre) { q.value = pre; run(); }
})();

// Shop by Concern: open a section when linked to (#concern-sleep), and open matching sections while searching
(() => {
  const openHash = () => { const el = location.hash && document.querySelector(location.hash); if (el && el.tagName === 'DETAILS') { el.open = true; el.scrollIntoView(); } };
  window.addEventListener('hashchange', openHash); openHash();
  const q = document.querySelector('.page-search input');
  if (q) q.addEventListener('input', () => {
    const on = q.value.trim().length > 0;
    document.querySelectorAll('details.concern').forEach(d => { if (on) d.open = !d.hidden; else d.open = ('#' + d.id) === location.hash; });
    document.querySelectorAll('details.podcast').forEach(d => { d.open = on && [...d.querySelectorAll('.searchable')].some(el => !el.hidden); });
  });
})();
