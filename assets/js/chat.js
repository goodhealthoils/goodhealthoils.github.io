// Chat bubble: AI answers (Cloudflare Worker, see worker/) plus a "Message Stephne" form (Web3Forms).
// Settings come from content/site.yml -> chat, written into the page by templates/base.html.
(() => {
  const cfgEl = document.getElementById('gho-chat-config');
  if (!cfgEl) return;
  const cfg = JSON.parse(cfgEl.textContent);
  const KEY = 'gho-chat-v1';
  const state = JSON.parse(sessionStorage.getItem(KEY) || '{}');
  state.messages = state.messages || [];
  const save = () => sessionStorage.setItem(KEY, JSON.stringify(state));
  const hasAI = !!cfg.ai_url;

  const esc = s => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
  // Safe mini-formatting for bot replies: **bold**, [text](https://link), bare links, line breaks.
  const format = text => {
    const links = [];
    const keep = (url, label) => { links.push(`<a href="${url}" target="_blank" rel="noopener">${label}<span class="visually-hidden"> (opens in new tab)</span></a>`); return `\u0000${links.length - 1}\u0000`; };
    let s = esc(text);
    s = s.replace(/\[([^\]]+)\]\(((?:https?:\/\/|\/)[^\s)]+)\)/g, (_, label, url) => keep(url.startsWith('/') ? location.origin + url : url, label));
    s = s.replace(/https?:\/\/[^\s<]+[^\s<.,;:!?)]/g, url => keep(url, url.replace(/^https?:\/\/(www\.)?/, '').replace(/\?.*$/, '')));
    s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>').replace(/\n/g, '<br>');
    return s.replace(/\u0000(\d+)\u0000/g, (_, i) => links[i]);
  };

  const root = document.createElement('div');
  root.className = 'gho-chat';
  root.innerHTML = `
    <button class="gho-chat-btn" type="button" aria-expanded="false" aria-controls="gho-chat-panel" aria-label="Chat with us">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3h11A2.5 2.5 0 0 1 20 5.5v8a2.5 2.5 0 0 1-2.5 2.5H10l-4.2 3.6c-.5.4-1.3.1-1.3-.6V16A2.5 2.5 0 0 1 4 13.5z"/></svg>
      <span class="gho-chat-x" aria-hidden="true">&times;</span>
    </button>
    <section id="gho-chat-panel" class="gho-chat-panel" role="dialog" aria-label="Questions? Chat with us" hidden>
      <header class="gho-chat-head">
        <img src="${document.querySelector('.brand img')?.getAttribute('src') || ''}" alt="" width="34" height="34">
        <div><strong>Good Health Oils</strong><span>${hasAI ? 'Quick answers, any time' : "We'd love to help"}</span></div>
        <button type="button" class="gho-chat-close" aria-label="Close chat">&times;</button>
      </header>
      ${hasAI ? `<nav class="gho-chat-tabs" role="tablist">
        <button type="button" role="tab" data-tab="ask" aria-controls="gho-view-ask" aria-selected="true">Ask a question</button>
        <button type="button" role="tab" data-tab="msg" aria-controls="gho-view-msg" aria-selected="false">Message Stephne</button>
      </nav>` : ''}
      <div class="gho-chat-view" data-view="ask" id="gho-view-ask" role="tabpanel" aria-label="Ask a question" ${hasAI ? '' : 'hidden'}>
        <div class="gho-chat-log" aria-live="polite"></div>
        <div class="gho-chat-chips"></div>
        <form class="gho-chat-ask">
          <label class="gho-sr" for="gho-q">Your question</label>
          <textarea id="gho-q" rows="1" maxlength="600" placeholder="Type your question..." required></textarea>
          <button type="submit" aria-label="Send">
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3.4 20.4 21 12 3.4 3.6 3.4 10l12.6 2-12.6 2z"/></svg>
          </button>
        </form>
        <p class="gho-chat-fine">Answers come from an AI helper and may not be perfect. Not medical advice.
          <button type="button" class="gho-link" data-go="msg">Message Stephne</button></p>
      </div>
      <div class="gho-chat-view" data-view="msg" id="gho-view-msg" role="tabpanel" aria-label="Message Stephne" ${hasAI ? 'hidden' : ''}></div>
    </section>`;
  document.body.appendChild(root);

  const $ = sel => root.querySelector(sel);
  const btn = $('.gho-chat-btn'), panel = $('.gho-chat-panel'), log = $('.gho-chat-log');
  const askForm = $('.gho-chat-ask'), input = $('#gho-q'), chips = $('.gho-chat-chips');

  // ---- open / close / tabs
  const setOpen = open => {
    panel.hidden = !open; btn.setAttribute('aria-expanded', open); root.classList.toggle('open', open);
    state.open = open; save();
    if (open) setTimeout(() => (hasAI && !$('[data-view="ask"]').hidden ? input : panel.querySelector('input,textarea,a'))?.focus(), 50);
  };
  const showTab = tab => {
    root.querySelectorAll('[data-view]').forEach(v => (v.hidden = v.dataset.view !== tab));
    root.querySelectorAll('[data-tab]').forEach(t => t.setAttribute('aria-selected', t.dataset.tab === tab));
    if (tab === 'msg') fillTranscript();
  };
  btn.addEventListener('click', () => setOpen(panel.hidden));
  $('.gho-chat-close').addEventListener('click', () => { setOpen(false); btn.focus(); });
  document.addEventListener('keydown', e => { if (e.key === 'Escape' && !panel.hidden) { setOpen(false); btn.focus(); } });
  root.addEventListener('click', e => {
    const t = e.target.closest('[data-tab],[data-go]');
    if (t) showTab(t.dataset.tab || t.dataset.go);
  });

  // ---- Ask (AI)
  const bubble = (role, html) => {
    const el = document.createElement('div');
    el.className = `gho-msg gho-${role}`; el.innerHTML = html; log.appendChild(el);
    log.scrollTop = log.scrollHeight; return el;
  };
  const drawLog = () => {
    log.innerHTML = '';
    bubble('bot', format(cfg.welcome || 'Hi! How can I help?'));
    state.messages.forEach(m => bubble(m.role === 'user' ? 'user' : 'bot', m.role === 'user' ? esc(m.content) : format(m.content)));
    chips.innerHTML = state.messages.length ? '' :
      (cfg.suggestions || []).map(s => `<button type="button">${esc(s)}</button>`).join('');
  };
  chips.addEventListener('click', e => { const b = e.target.closest('button'); if (b) ask(b.textContent); });

  const offerMessage = text => {
    const el = bubble('bot', format(text) + '<br><button type="button" class="gho-link" data-go="msg">Send Stephne a message</button>');
    return el;
  };

  let busy = false;
  async function ask(q) {
    q = q.trim(); if (!q || busy) return;
    busy = true; chips.innerHTML = '';
    state.messages.push({ role: 'user', content: q }); save();
    bubble('user', esc(q));
    const typing = bubble('bot', '<span class="gho-dots"><i></i><i></i><i></i></span>');
    try {
      const res = await fetch(cfg.ai_url, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ messages: state.messages.slice(-10), page: location.pathname }),
      });
      const data = await res.json().catch(() => ({}));
      typing.remove();
      if (res.ok && data.reply) {
        state.messages.push({ role: 'assistant', content: data.reply }); save();
        bubble('bot', format(data.reply));
      } else {
        offerMessage(data.message || "I'm taking a little break right now, but Stephne would love to help you personally!");
      }
    } catch {
      typing.remove();
      offerMessage("Hmm, I couldn't connect just now. You can always send Stephne a message instead!");
    }
    busy = false;
  }
  askForm.addEventListener('submit', e => { e.preventDefault(); const q = input.value; input.value = ''; input.style.height = ''; ask(q); });
  input.addEventListener('keydown', e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); askForm.requestSubmit(); } });
  input.addEventListener('input', () => { input.style.height = ''; input.style.height = Math.min(input.scrollHeight, 110) + 'px'; });

  // ---- Message Stephne
  const msgView = $('[data-view="msg"]');
  if (cfg.form_key) {
    msgView.innerHTML = `
      <form class="gho-chat-msg">
        <p>Didn't find what you were looking for? Send me a note and I'll get back to you soon.</p>
        <label>Name<input name="name" autocomplete="name" required maxlength="100"></label>
        <label>Email<input name="email" type="email" autocomplete="email" required maxlength="150"></label>
        <label>Message<textarea name="message" rows="4" required maxlength="3000"></textarea></label>
        <label class="gho-check" hidden><input type="checkbox" name="include" checked> Include my chat with the helper</label>
        <input type="checkbox" name="botcheck" hidden>
        <button type="submit" class="btn btn-small">Send message</button>
        <p class="gho-chat-status" role="status"></p>
      </form>`;
    const f = msgView.querySelector('form'), status = f.querySelector('.gho-chat-status');
    f.addEventListener('submit', async e => {
      e.preventDefault();
      const d = Object.fromEntries(new FormData(f));
      if (d.botcheck) return;
      const transcript = d.include && state.messages.length
        ? '\n\n--- Chat with the helper ---\n' + state.messages.map(m => `${m.role === 'user' ? 'Visitor' : 'Helper'}: ${m.content}`).join('\n')
        : '';
      const sendBtn = f.querySelector('button[type=submit]');
      sendBtn.disabled = true; status.textContent = 'Sending...';
      try {
        const res = await fetch('https://api.web3forms.com/submit', {
          method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: JSON.stringify({
            access_key: cfg.form_key, subject: `Website message from ${d.name}`, from_name: 'Good Health Oils website',
            name: d.name, email: d.email, message: d.message + transcript, page: location.href,
          }),
        });
        const out = await res.json().catch(() => ({}));
        if (!res.ok || out.success === false) throw new Error(out.message);
        f.innerHTML = `<p class="gho-chat-thanks"><strong>Thank you, ${esc(d.name)}!</strong><br>Your message is on its way. I'll be in touch soon.</p>`;
      } catch {
        sendBtn.disabled = false;
        status.innerHTML = `Sorry, that didn't go through. Please try again or use <a href="${esc(cfg.ask_url)}" target="_blank" rel="noopener">this form</a>.`;
      }
    });
  } else {
    msgView.innerHTML = `
      <div class="gho-chat-msg">
        <p>Didn't find what you were looking for? I'd love to hear from you.</p>
        <a class="btn btn-small" href="${esc(cfg.ask_url)}" target="_blank" rel="noopener">Ask Stephne a question</a>
        <a class="btn btn-small btn-outline" href="${esc(cfg.consult_url)}" target="_blank" rel="noopener">Schedule a free consult</a>
      </div>`;
  }
  function fillTranscript() {
    const c = msgView.querySelector('.gho-check');
    if (c) c.hidden = !state.messages.length;
  }

  if (hasAI) drawLog();
  if (state.open && matchMedia('(min-width: 521px)').matches) setOpen(true); // keep it open between pages (not on phones)
})();
