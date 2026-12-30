// Overstock page. Draws the products the shop service has for sale, keeps a bag on this device, and hands the bag to the
// service, which checks prices and stock again and opens Stripe's payment page. With no service set, it shows samples.
(() => {
  const configEl = document.getElementById('overstock-config');
  if (!configEl) return;
  const { service, samples, sample_delivery, sample_sales, regular, root, thanks, thanks_direct } = JSON.parse(configEl.textContent);
  const $ = sel => document.querySelector(sel);
  const shelf = $('#overstock-items'), message = $('.overstock-message'), list = $('.bag-list'), empty = $('.bag-empty'),
        total = $('.bag-open .bag-total'), ways = $('.bag-delivery:not(.bag-pay)'), pay = $('.bag-checkout'), status = $('.bag-status'), jump = $('.shop-jump'), picker = $('.bag-picker'),
        methods = $('.bag-pay'), form = $('.bag-buyer'), bagBox = $('.bag-open'), owed = $('.bag-owed');
  const KEY = 'gho-overstock-bag', ORDER = 'gho-overstock-order', OWED = 'gho-overstock-owed';
  const WAY = { venmo: 'Venmo', zelle: 'Zelle', paypal: 'PayPal' };
  const money = cents => '$' + (cents / 100).toFixed(2);
  const thank = text => { const box = $('.bag-thanks'); $('#thanks-text').textContent = text; if (!box.open) box.showModal(); };
  const say = text => { message.textContent = text; message.hidden = !text; };
  // textContent, never innerHTML: names and descriptions are typed in by people.
  const make = (tag, className, text) => {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined) el.textContent = text;
    return el;
  };
  let items = [], bag = new Map();   // item id -> how many. A BOGO pair is one entry, 'id paid for|id that comes free'
  let sales = [];                    // the sales running now; an item's sale_id says which one it's in
  let offers = {}, method = 'stripe', owing = null;   // ways to pay besides Stripe, the one chosen, and one of those orders not finished
  let delivery = {}, way = '';       // what the shop offers, and 'pickup' or 'ship' once chosen
  // Buy some, get some: in every full group of one sale's pieces, the cheapest are free. The shop service works this out
  // again (start_shop_order in gho-suite), so change both together.
  const parts = key => key.split('|').map(id => find(id));
  const lines = () => [...bag].flatMap(([key, qty]) => parts(key).map((item, n) => ({ ...item, qty, free: n === 1 })));
  const sum = (list, f) => list.reduce((n, i) => n + f(i) * i.qty, 0);
  const savedIn = sale => {
    if (sale.bogo) return sum(lines().filter(l => l.free && l.sale_id === sale.id), l => l.price_cents);
    if (!sale.buy_qty) return 0;
    const pieces = [...bag].filter(([id]) => find(id).sale_id === sale.id).flatMap(([id, qty]) => Array(qty).fill(id)).sort((a, b) => find(a).price_cents - find(b).price_cents || (a < b ? -1 : 1));
    const n = Math.floor(pieces.length / (sale.buy_qty + sale.get_qty)) * sale.get_qty;
    return pieces.slice(0, n).reduce((sum, id) => sum + find(id).price_cents, 0);
  };
  const saved = () => sales.reduce((sum, s) => sum + savedIn(s), 0);
  const saleOf = item => sales.find(s => s.id === item.sale_id);
  // The highest cost once, then each other item's own "extra item" amount. The shop service charges its own sum
  // (private.order_shipping in gho-suite), so change both together.
  const shipping = () => {
    const all = lines();
    if (delivery.ship_free_cents && sum(all, i => i.price_cents) - saved() >= delivery.ship_free_cents) return 0;
    const extra = i => Math.min(i.ship_cents, i.ship_extra_cents), together = all.filter(i => !i.ship_alone);
    const [first] = [...together].sort((a, b) => b.ship_cents - a.ship_cents || extra(b) - extra(a));
    return sum(all.filter(i => i.ship_alone), i => i.ship_cents) + sum(together, extra) + (first ? first.ship_cents - extra(first) : 0);
  };
  try { if (service) bag = new Map(JSON.parse(localStorage.getItem(KEY)) || []); } catch { /* private browsing */ }
  const save = () => { try { if (service) localStorage.setItem(KEY, JSON.stringify([...bag])); } catch { /* same */ } };
  const keepOrder = (id, key = ORDER) => { try { if (id) localStorage.setItem(key, id); else localStorage.removeItem(key); } catch { /* same */ } };
  const lastOrder = (key = ORDER) => { try { return localStorage.getItem(key); } catch { return null; } };
  const send = (path, body) => fetch(service + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  const most = item => item.preorder ? 99 : item.available;   // a pre-order isn't limited by what's on the shelf
  const find = id => items.find(i => i.id === id);
  const used = id => sum(lines().filter(l => l.id === id), () => 1);
  /** How many more of this entry there is room for. A pair needs one of each, or two when both are the same. */
  const room = key => { const ids = key.split('|'); return Math.min(...ids.map(id => Math.floor((most(find(id)) - used(id)) / ids.filter(x => x === id).length))); };
  const named = key => parts(key).map(i => i.title).join(' and ');
  const put = key => {
    if (room(key) < 1) { status.textContent = `That's all I have of ${named(key)}.`; return; }
    bag.set(key, (bag.get(key) || 0) + 1); drawBag();
    status.textContent = `${named(key)} added to your bag.`;
  };
  const pairsOf = sale => (sale.bogo === 'pairs' ? sale.pairs : []).filter(p => find(p.buy_id) && find(p.free_id)).map(p => `${p.buy_id}|${p.free_id}`);

  // "Client picks" BOGO: after the first item, ask for the second. The higher-priced one is paid for, and the other is free.
  const choose = first => {
    const button = (label, cls, act) => { const b = make('button', cls, label); b.type = 'button'; b.addEventListener('click', act); return b; };
    const title = text => { const h = make('h2', '', text); h.id = 'picker-title'; h.tabIndex = -1; return h; };
    const draw = (...all) => { picker.replaceChildren(...all); picker.querySelector('h2').focus(); picker.scrollTop = 0; };
    const add = key => { picker.close(); put(key); };
    const ask = () => {
      const list = make('ul', 'picker-list');
      for (const item of items.filter(i => i.sale_id === first.sale_id).sort((a, b) => a.price_cents - b.price_cents)) {
        const more = item.price_cents > first.price_cents, key = more ? `${item.id}|${first.id}` : `${first.id}|${item.id}`;
        if (room(key) < 1) continue;
        const li = make('li'), b = button(item.title, '', () => more ? warn(item, key) : add(key));
        b.append(make('small', '', more ? `${money(item.price_cents)}, costs more than your first item` : `${money(item.price_cents)}, free with your first item`));
        li.append(b); list.append(li);
      }
      draw(title('Choose Your Second Item'), make('p', '', `Your first item is ${first.title}, ${money(first.price_cents)}.`),
        ...(list.children.length ? [list] : [make('p', '', "There's nothing left to pair it with right now.")]),
        ...(room(first.id) > 0 ? [button(`Just ${first.title}, for ${money(first.price_cents)}`, 'gho-link', () => add(first.id))] : []), button('Cancel', 'gho-link', () => picker.close()));
    };
    const warn = (item, key) => draw(title('This One Costs More'),
      make('p', '', `${item.title} is ${money(item.price_cents)}, and ${first.title} is ${money(first.price_cents)}. You'll be charged for ${item.title} and get ${first.title} free.`),
      button('Yes, Add Both', 'btn', () => add(key)), button('Choose something else', 'gho-link', ask));
    picker.showModal(); ask();
  };

  const price = item => {
    const p = make('p', 'card-price', money(item.price_cents));
    if (item.full_cents > item.price_cents) {
      const was = make('s', 'was', money(item.full_cents)); was.prepend(make('span', 'visually-hidden', 'Regular price '));
      p.prepend(was, ' ', make('span', 'visually-hidden', 'Sale price '));
    }
    return p;
  };
  const card = (item, level) => {
    const el = make('article', 'product overstock-item searchable'), img = make('img', item.photo ? '' : 'no-photo');
    el.dataset.keywords = `${item.category} ${item.keywords} ${saleOf(item)?.name || ''}`;
    img.src = item.photo ? (service ? item.photo : root + item.photo) : root + 'assets/img/brand/mark.webp';
    img.alt = item.photo ? item.title : ''; img.loading = 'lazy';
    el.append(img);
    if (!most(item)) el.append(make('span', 'ribbon', 'SOLD OUT'));
    el.append(make(level, '', item.title), price(item));
    if (item.description && item.description.length < 160) el.append(make('p', '', item.description));
    else if (item.description) {
      const more = make('details', 'item-more'), label = make('summary', '', 'Read more');
      label.append(make('span', 'visually-hidden', ` about ${item.title}`));
      more.append(label, make('p', '', item.description)); el.append(more);
    }
    el.append(make('p', 'card-avail', `${service ? '' : 'Sample · '}${item.preorder || (item.available ? `${item.available} available` : 'None left')}`));
    if (most(item)) {
      const buttons = make('div', 'product-btns'), add = make('button', 'btn btn-small bag-add');
      const pick = saleOf(item)?.bogo === 'choice';
      add.type = 'button'; add.dataset.id = item.id; if (pick) add.dataset.pick = '1';
      add.addEventListener('click', () => {
        if (!pick) put(item.id);
        else if (most(item) > used(item.id)) choose(item);
        else status.textContent = `That's all I have of ${item.title}.`;
      });
      buttons.append(add); el.append(buttons);
    }
    return el;
  };

  const pairCard = key => {
    const [buy, free] = parts(key), el = make('article', 'product overstock-item pair-item searchable'), pics = make('div', 'pair-pics');
    el.dataset.keywords = [buy, free].map(i => `${i.category} ${i.keywords}`).join(' ') + ` ${saleOf(buy).name}`;
    for (const item of [buy, free]) {
      const img = make('img', item.photo ? '' : 'no-photo');
      img.src = item.photo ? (service ? item.photo : root + item.photo) : root + 'assets/img/brand/mark.webp'; img.alt = item.photo ? item.title : ''; img.loading = 'lazy';
      pics.append(img);
    }
    const left = buy === free ? Math.floor(most(buy) / 2) : Math.min(most(buy), most(free));
    el.append(pics);
    if (left < 1) el.append(make('span', 'ribbon', 'SOLD OUT'));
    el.append(make('h3', '', `Buy ${buy.title}, get ${free.title} free`), make('p', 'card-price', `${money(buy.price_cents)} for both`),
      make('p', 'card-avail', `${service ? '' : 'Sample · '}${left < 1 ? 'None left' : buy.preorder || free.preorder || `${left} available`}`));
    if (left > 0) {
      const buttons = make('div', 'product-btns'), add = make('button', 'btn btn-small bag-add');
      add.type = 'button'; add.dataset.id = key; add.addEventListener('click', () => put(key));
      buttons.append(add); el.append(buttons);
    }
    return el;
  };

  const drawShelf = () => {
    // Each kind of product with its own heading, the ones without a kind last.
    const kinds = (list, heading, level, cls, none) => [...new Set(list.map(i => i.category))].sort((a, b) => !a - !b).map((name, _, names) => {
      const section = make('section', cls), grid = make('div', 'grid grid-4');
      grid.append(...list.filter(i => i.category === name).map(i => card(i, level)));
      section.append(...(heading === 'h2' || names.length > 1 ? [make(heading, 'shop-cat', name || (names.length > 1 ? 'More Good Things' : none))] : []), grid);
      return section;
    });
    const rest = items.filter(i => !saleOf(i)), many = list => new Set(list.map(i => i.category)).size > 1;
    const group = (id, title, extra, list) => {
      const section = make('section', 'wrap shop-sec sale-sec search-section'); section.id = id;
      section.append(make('h2', '', title), ...extra, ...kinds(list, 'h3', many(list) ? 'h4' : 'h3', 'search-section'));
      return section;
    };
    const groups = sales.map((s, n) => [s, `sale-${n + 1}`, items.filter(i => i.sale_id === s.id)]).filter(([, , list]) => list.length).map(([s, id, list]) => {
      const last = s.ends_on && new Date(`${s.ends_on}T12:00`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric' });
      const offer = [s.percent_off ? `${s.percent_off}% off everything in this section` : s.buy_qty ? `Buy ${s.buy_qty}, get ${s.get_qty} free. The lowest-priced items from this section are the free ones` : s.bogo === 'choice' ? 'Buy one, get one free. Choose any two, and the higher-priced one is the one you pay for' : s.bogo ? 'Buy one, get one free' : '', last && `Ends ${last}`].filter(Boolean).join('. ');
      const pairs = pairsOf(s), grid = make('div', 'grid grid-3'), alone = list.filter(i => !pairs.some(p => p.split('|').includes(i.id)));   // paired items show only as pairs
      grid.append(...pairs.map(pairCard));
      return group(id, s.name, [...(offer ? [make('p', 'shop-offer', offer)] : []), ...(s.note ? [make('p', '', s.note)] : []), ...(pairs.length ? [grid] : [])], alone);
    });
    if (groups.length && rest.length) groups.push(group('overstock-shelf', regular, [], rest));
    shelf.replaceChildren(...(groups.length ? groups : kinds(rest, 'h2', 'h3', 'wrap shop-sec search-section', 'On the Shelf')));
    jump.hidden = groups.length < 2;
    jump.replaceChildren(...(jump.hidden ? [] : groups.map(g => { const a = make('a', 'btn btn-small', g.querySelector('h2').textContent); a.href = `#${g.id}`; return a; })));
    document.dispatchEvent(new Event('cards-changed'));
  };

  const drawBag = () => {
    save();
    list.replaceChildren(...[...bag].map(([id, qty]) => {
      const [item, free] = parts(id), li = make('li'), remove = make('button', 'gho-link', 'Remove');
      remove.type = 'button'; remove.setAttribute('aria-label', `Remove ${named(id)}`);
      remove.addEventListener('click', () => {
        bag.delete(id); drawBag();
        status.textContent = `${named(id)} removed from your bag.`;
        (document.querySelector(`.bag-add[data-id="${id}"]`) || document.querySelector(`.bag-add[data-id="${item.id}"]`))?.focus();
      });
      const line = make('span', '', `${item.title} × ${qty} - ${money(item.price_cents * qty)}`), from = saleOf(item);
      if (free) line.append(make('small', '', `With ${free.title}${qty > 1 ? ` × ${qty}` : ''}, free`));
      if (from) line.append(make('small', '', from.name));
      li.append(line, remove);
      return li;
    }));
    empty.hidden = bag.size > 0;
    list.hidden = total.hidden = ways.hidden = !bag.size;
    const stuck = lines().filter(i => !i.can_ship), can = { pickup: delivery.pickup, ship: delivery.ship && !stuck.length };
    if (!can[way]) way = '';
    if (!way && can.pickup !== can.ship) way = can.pickup ? 'pickup' : 'ship';   // only one choice
    ways.querySelectorAll('input').forEach(i => {
      i.checked = i.value === way; i.disabled = !can[i.value];
      i.closest('label').hidden = !delivery[i.value];
    });
    ways.querySelector('.pickup-note').textContent = delivery.pickup_note || '';
    ways.querySelector('.ship-note').textContent = !bag.size ? '' : stuck.length ? `Pickup only: ${[...new Set(stuck.map(i => i.title))].join(', ')}` : (c => c ? money(c) : 'Free')(shipping());
    const items_cents = sum(lines(), i => i.price_cents), row = (a, b) => { const div = make('div'); div.append(make('dt', '', a), make('dd', '', b)); return div; };
    const ship_cents = way === 'ship' ? shipping() : 0;
    const off = saved();
    total.replaceChildren(row('Items', money(items_cents)), ...sales.filter(savedIn).map(s => row(s.bogo ? `${s.name} (free items)` : `${s.name} (${s.get_qty} free with ${s.buy_qty})`, `-${money(savedIn(s))}`)), ...(way === 'ship' ? [row('Shipping', ship_cents ? money(ship_cents) : 'Free')] : []), row('Total', money(items_cents - off + ship_cents)));
    methods.hidden = !bag.size || !Object.keys(WAY).some(w => offers[w]);
    if (method !== 'stripe' && !offers[method]) method = 'stripe';
    methods.querySelectorAll('input').forEach(i => { i.checked = i.value === method; i.closest('label').hidden = i.value !== 'stripe' && !offers[i.value]; });
    form.hidden = !bag.size || method === 'stripe';
    form.disabled = form.hidden;
    form.querySelector('.buyer-address').hidden = form.querySelector('.buyer-address').disabled = way !== 'ship';
    pay.textContent = method === 'stripe' ? pay.dataset.stripe : 'Place Order';
    pay.disabled = !service || !bag.size || !way;
    document.querySelectorAll('.bag-add').forEach(b => {
      const pick = b.dataset.pick, qty = (pick ? used(b.dataset.id) : bag.get(b.dataset.id)) || 0, first = pick ? 'Choose This' : 'Add to Bag';
      b.textContent = qty ? `In Bag (${qty})` : first;
      b.setAttribute('aria-label', `${qty ? `In Bag (${qty}), add another` : first}: ${named(b.dataset.id)}`);
    });
  };

  // A Venmo, Zelle or PayPal order: who to pay, how much, and "I've paid".
  const drawOwed = () => {
    bagBox.hidden = !!owing; owed.hidden = !owing;
    if (!owing) return;
    const name = WAY[owing.method], done = owing.status === 'paid' || owing.status === 'fulfilled', gone = !done && (owing.status !== 'pending' || (!owing.says_paid && new Date(owing.held_until) < new Date()));
    const button = (label, cls, act) => { const b = make('button', cls, label); b.type = 'button'; b.addEventListener('click', act); return b; };
    const ask = (path, body, after) => async () => {
      owed.querySelectorAll('button').forEach(b => { b.disabled = true; });
      try { const res = await send(path, { order: owing.order, ...body }); if (!res.ok) throw 0; await after(await res.json()); }
      catch { say("That didn't go through. Please check your connection and try again."); drawOwed(); }
    };
    const close = async () => { keepOrder(null, OWED); owing = null; drawOwed(); await load(); };
    if (done || gone) {
      owed.replaceChildren(make('h2', '', done ? 'Payment Received' : 'This Order Has Ended'),
        make('p', '', done ? "Thank you! I have your payment, and I'll be in touch about your order." : "The time to pay ran out, so the items went back on the shelf. If you already paid, please send me a message."), button('Back to the Shelf', 'btn', () => close().catch(() => {})));
    } else {
      const until = new Date(owing.held_until).toLocaleString('en-US', { weekday: 'long', hour: 'numeric', minute: '2-digit' });
      const facts = make('dl', 'bag-total');
      for (const [a, b] of [['Send', money(owing.total_cents)], [`${name} to`, owing.pay_to], ['Put in the note', owing.code]]) { const d = make('div'); d.append(make('dt', '', a), make('dd', '', b)); facts.append(d); }
      owed.replaceChildren(make('h2', '', owing.says_paid ? 'Thank You!' : `Pay with ${name}`),
        ...(owing.says_paid ? [make('p', '', "I'll check for your payment and be in touch about your order.")]
          : [make('p', '', `Your order is saved. I'm holding your items until ${until}.`), facts,
            make('p', 'fine', `Open ${name}, send the payment, then come back and tap the button.`),
            button("I've Paid", 'btn', ask('/order', { says_paid: true }, fresh => { owing = fresh; drawOwed(); owed.focus(); thank(thanks_direct); })),
            button('Cancel this order', 'gho-link', ask('/cancel', {}, close))]));
      if (owing.says_paid) owed.append(facts, button('Shop for more', 'btn', () => close().catch(() => {})));
    }
  };

  // Shows what's for sale now, and trims the bag to match.
  const show = (fresh, offer, now) => {
    items = fresh; delivery = offer; sales = now;
    const before = [...bag];
    bag = new Map();
    if (picker.open) picker.close();
    for (let [key, qty] of before) {
      const [item, free] = parts(key);
      if (!item || (key.includes('|') && !free)) continue;
      if (free) {
        const bogo = saleOf(item)?.bogo;
        if (!bogo || (bogo === 'pairs' && !pairsOf(saleOf(item)).includes(key))) continue;
        if (bogo === 'choice' && free.price_cents > item.price_cents) key = `${free.id}|${item.id}`;   // a price changed
      }
      const n = Math.min(qty, room(key));
      if (n > 0) bag.set(key, (bag.get(key) || 0) + n);
    }
    drawShelf(); drawBag();
  };
  const load = async () => {
    const unpaid = lastOrder(OWED);
    if (unpaid && !owing) {
      const res = await send('/order', { order: unpaid });
      if (res.ok) { owing = await res.json(); drawOwed(); } else if (res.status === 404) keepOrder(null, OWED);
    }
    // Back from Stripe without paying: let go of what this bag was holding, or it would look sold out.
    const order = lastOrder();
    if (order && (await send('/cancel', { order })).ok) keepOrder(null);
    const res = await fetch(`${service}/items`, { cache: 'no-store' });
    if (!res.ok) throw new Error(`items ${res.status}`);
    const data = await res.json();
    offers = data.pay;
    show(data.items, data.delivery, data.sales);
    if (data.closed) say(data.closed);
  };

  pay.addEventListener('click', async () => {
    const buyer = {}, address = {};
    if (method !== 'stripe') {
      const fields = [...form.querySelectorAll('input')].filter(i => way === 'ship' || !i.closest('.buyer-address'));
      const wrong = fields.find(i => !i.reportValidity());
      if (wrong) { wrong.focus(); return; }
      for (const i of fields) (i.closest('.buyer-address') ? address : buyer)[i.name] = i.value;
    }
    pay.disabled = true; say('');
    try {
      const res = await send('/checkout', { items: [...bag].map(([key, qty]) => { const [listing_id, free_id] = key.split('|'); return { listing_id, qty, ...(free_id && { free_id }) }; }), delivery: way,
        ...(method !== 'stripe' && { method, buyer: { ...buyer, address } }) });
      const data = await res.json();
      if (res.ok && method !== 'stripe') {
        keepOrder(data.order, OWED); owing = data; bag.clear(); drawBag(); drawOwed();
        owed.scrollIntoView({ block: 'center' }); owed.focus();
        return;
      }
      if (res.ok) { keepOrder(data.order); location.href = data.url; return; }
      say(data.error);
      if (res.status === 409) await load();   // someone else got there first
    } catch { say("That didn't go through. Please check your connection and try again."); }
    pay.disabled = !bag.size || !way;
    message.scrollIntoView({ block: 'center' });
  });

  methods.addEventListener('change', e => { method = e.target.value; drawBag(); });
  ways.addEventListener('change', e => { way = e.target.value; drawBag(); });

  if (!service) { offers = { venmo: true, zelle: true, paypal: true }; show(samples.map(i => ({ can_ship: true, ship_cents: sample_delivery.ship_cents, ship_extra_cents: sample_delivery.ship_extra_cents, ...i })), sample_delivery, sample_sales); return; }
  // Coming back from Stripe with the browser's Back button can show an old copy of this page.
  window.addEventListener('pageshow', e => { if (e.persisted) load().catch(() => {}); });
  if (new URLSearchParams(location.search).get('order') === 'thanks') {
    bag.clear(); save(); keepOrder(null);
    thank(thanks);
    history.replaceState(null, '', location.pathname);
  }
  load().then(() => { if (!items.length) say(message.textContent || 'The shelf is empty right now. Please check back soon!'); })
    .catch(() => say("I couldn't load the shelf just now. Please try again in a few minutes."));
})();
