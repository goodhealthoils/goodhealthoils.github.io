// Overstock page. Draws the products the shop service has for sale, keeps a bag on this device, and hands the bag to the
// service, which checks prices and stock again and opens Stripe's payment page. With no service set, it shows samples.
(() => {
  const configEl = document.getElementById('overstock-config');
  if (!configEl) return;
  const { service, samples, root, thanks } = JSON.parse(configEl.textContent);
  const $ = sel => document.querySelector(sel);
  const shelf = $('#overstock-items'), message = $('.overstock-message'), list = $('.bag-list'), empty = $('.bag-empty'),
        total = $('.bag-total'), pay = $('.bag-checkout'), status = $('.bag-status');
  const KEY = 'gho-overstock-bag', ORDER = 'gho-overstock-order';
  const money = cents => '$' + (cents / 100).toFixed(2);
  const say = text => { message.textContent = text; message.hidden = !text; };
  // textContent, never innerHTML: names and descriptions are typed in by people.
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  let items = [], bag = new Map();   // item id -> how many
  try { if (service) bag = new Map(JSON.parse(localStorage.getItem(KEY)) || []); } catch { /* private browsing */ }
  const save = () => { try { if (service) localStorage.setItem(KEY, JSON.stringify([...bag])); } catch { /* same */ } };
  const keepOrder = id => { try { if (id) localStorage.setItem(ORDER, id); else localStorage.removeItem(ORDER); } catch { /* same */ } };
  const lastOrder = () => { try { return localStorage.getItem(ORDER); } catch { return null; } };
  const send = (path, body) => fetch(service + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const most = item => item.preorder ? 99 : item.available;   // a pre-order isn't limited by what's on the shelf
  const find = id => items.find(i => i.id === id);

  const card = item => {
    const el = make('article', 'product overstock-item searchable'), img = make('img', item.photo ? '' : 'no-photo');
    el.dataset.keywords = `${item.category} ${item.keywords}`;
    img.src = item.photo ? (service ? item.photo : root + item.photo) : root + 'assets/img/brand/mark.webp';
    img.alt = item.photo ? item.title : ''; img.loading = 'lazy';
    el.append(img);
    if (!most(item)) el.append(make('span', 'ribbon', 'SOLD OUT'));
    el.append(make('h3', '', item.title), make('p', 'card-price', money(item.price_cents)));
    if (item.description && item.description.length < 160) el.append(make('p', '', item.description));
    else if (item.description) {
      const more = make('details', 'item-more'), label = make('summary', '', 'Read more');
      label.append(make('span', 'visually-hidden', ` about ${item.title}`));
      more.append(label, make('p', '', item.description)); el.append(more);
    }
    el.append(make('p', 'card-avail', `${service ? '' : 'Sample · '}${item.preorder || (item.available ? `${item.available} available` : 'None left')}`));
    if (most(item)) {
      const buttons = make('div', 'product-btns'), add = make('button', 'btn btn-small bag-add');
      add.type = 'button'; add.dataset.id = item.id;
      add.addEventListener('click', () => {
        const qty = bag.get(item.id) || 0;
        if (qty >= most(item)) { status.textContent = `That's all I have of ${item.title}.`; return; }
        bag.set(item.id, qty + 1); drawBag();
        status.textContent = `${item.title} added to your bag.`;
      });
      buttons.append(add); el.append(buttons);
    }
    return el;
  };

  const drawShelf = () => {
    const names = [...new Set(items.map(i => i.category))].sort((a, b) => !a - !b);   // no section goes last
    shelf.replaceChildren(...names.map(name => {
      const section = make('section', 'wrap shop-sec search-section'), grid = make('div', 'grid grid-4');
      grid.append(...items.filter(i => i.category === name).map(card));
      section.append(make('h2', '', name || (names.length > 1 ? 'More Good Things' : 'On the Shelf')), grid);
      return section;
    }));
    document.dispatchEvent(new Event('cards-changed'));
  };

  const drawBag = () => {
    save();
    list.replaceChildren(...[...bag].map(([id, qty]) => {
      const item = find(id), li = make('li'), remove = make('button', 'gho-link', 'Remove');
      remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${item.title}`);
      remove.addEventListener('click', () => {
        bag.delete(id); drawBag();
        status.textContent = `${item.title} removed from your bag.`;
        document.querySelector(`.bag-add[data-id="${id}"]`)?.focus();
      });
      li.append(make('span', '', `${item.title} × ${qty} - ${money(item.price_cents * qty)}`), remove);
      return li;
    }));
    empty.hidden = bag.size > 0;
    list.hidden = total.hidden = !bag.size;
    total.querySelector('span').textContent = money([...bag].reduce((sum, [id, qty]) => sum + find(id).price_cents * qty, 0));
    pay.disabled = !service || !bag.size;
    document.querySelectorAll('.bag-add').forEach(b => {
      const qty = bag.get(b.dataset.id) || 0;
      b.textContent = qty ? `In Bag (${qty})` : 'Add to Bag';
      b.setAttribute('aria-label', `${qty ? `In Bag (${qty}), add another` : 'Add to Bag'}: ${find(b.dataset.id).title}`);
    });
  };

  // Shows what's for sale now, and trims the bag to match.
  const show = fresh => {
    items = fresh;
    for (const [id, qty] of bag) {
      const item = find(id), left = item ? most(item) : 0;
      if (!left) bag.delete(id); else if (qty > left) bag.set(id, left);
    }
    drawShelf(); drawBag();
  };
  const load = async () => {
    // Back from Stripe without paying: let go of what this bag was holding, or it would look sold out.
    const order = lastOrder();
    if (order && (await send('/cancel', { order })).ok) keepOrder(null);
    const res = await fetch(`${service}/items`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`items ${res.status}`);
    show((await res.json()).items);
  };

  pay.addEventListener('click', async () => {
    pay.disabled = true; say('');
    try {
      const res = await send('/checkout', { items: [...bag].map(([listing_id, qty]) => ({ listing_id, qty })) });
      const data = await res.json();
      if (res.ok) { keepOrder(data.order); location.href = data.url; return; }
      say(data.error);
      if (res.status === 409) await load();   // someone else got there first
    } catch { say("That didn't go through. Please check your connection and try again."); }
    pay.disabled = !bag.size;
    message.scrollIntoView({ block: 'center' });
  });

  if (!service) { show(samples); return; }
  // Coming back from Stripe with the browser's Back button can show an old copy of this page.
  window.addEventListener('pageshow', e => { if (e.persisted) load().catch(() => {}); });
  if (new URLSearchParams(location.search).get('order') === 'thanks') {
    bag.clear(); save(); keepOrder(null);
    say(thanks);
    history.replaceState(null, '', location.pathname);
  }
  load().then(() => { if (!items.length) say(message.textContent || 'The shelf is empty right now. Please check back soon!'); })
    .catch(() => say("I couldn't load the shelf just now. Please try again in a few minutes."));
})();
