// Overstock page (draft): a sample bag that lives only on this page. It is not saved, sent anywhere or paid for.
// In the finished shop the server must re-check price and stock at checkout; never trust the numbers in the page.
(() => {
  const list = document.querySelector('.bag-list');
  if (!list) return;
  const empty = document.querySelector('.bag-empty'), total = document.querySelector('.bag-total'),
        status = document.querySelector('.bag-status'), bag = new Map();
  const money = cents => '$' + (cents / 100).toFixed(2);

  const draw = () => {
    list.replaceChildren(...[...bag.values()].map(({ btn, qty }) => {
      const li = document.createElement('li'), text = document.createElement('span'), remove = document.createElement('button');
      text.textContent = `${btn.dataset.name} × ${qty} - ${money(btn.dataset.cents * qty)}`;
      remove.type = 'button'; remove.className = 'gho-link'; remove.textContent = 'Remove';
      remove.setAttribute('aria-label', `Remove ${btn.dataset.name}`);
      remove.addEventListener('click', () => {
        bag.delete(btn.dataset.id); draw();
        status.textContent = `${btn.dataset.name} removed from your bag.`; btn.focus();
      });
      li.append(text, remove);
      return li;
    }));
    const lines = [...bag.values()];
    empty.hidden = lines.length > 0;
    list.hidden = total.hidden = !lines.length;
    total.querySelector('span').textContent = money(lines.reduce((sum, l) => sum + l.btn.dataset.cents * l.qty, 0));
    document.querySelectorAll('.bag-add').forEach(b => {
      const qty = bag.get(b.dataset.id)?.qty || 0;
      b.textContent = qty ? `In Bag (${qty})` : 'Add to Bag';
      b.setAttribute('aria-label', `${qty ? `In Bag (${qty}), add another` : 'Add to Bag'}: ${b.dataset.name}`);
    });
  };

  document.querySelectorAll('.bag-add').forEach(btn => btn.addEventListener('click', () => {
    const qty = bag.get(btn.dataset.id)?.qty || 0;
    if (qty >= Number(btn.dataset.max)) { status.textContent = `That's all I have of ${btn.dataset.name}.`; return; }
    bag.set(btn.dataset.id, { btn, qty: qty + 1 }); draw();
    status.textContent = `${btn.dataset.name} added to your bag.`;
  }));
})();
