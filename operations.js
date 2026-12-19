export default async function mountOperations(root, request) {
  const select = selector => root.querySelector(selector);
  const money = new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' });
  const message = select('#operationsMessage');
  const settingsForm = select('#settingsForm');
  const backupMessage = select('#backupMessage');
  const statusOptions = ['pending', 'paid', 'refunded'];

  function escape(value) {
    return String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;');
  }

  async function load() {
    const [report, customers, orders, settings, discounts, audit] = await Promise.all(
      ['reports', 'customers', 'orders', 'settings', 'discounts', 'audit'].map(section => request('/api/admin/' + section))
    );
    const metrics = [
      ['Revenue', money.format(report.revenue)], ['Open orders', report.open],
      ['Customers', report.customers], ['Average order', money.format(report.average)], ['Paid', money.format(report.paid)]
    ];
    select('#metrics').innerHTML = metrics.map(([label, value]) =>
      `<div class="metric"><b>${escape(value)}</b><small>${label}</small></div>`
    ).join('');
    select('#lowStockList').innerHTML = report.lowStock.map(product =>
      `<div class="list-row"><strong>${escape(product.name)}</strong><span>${escape(product.category)}</span><span>${escape(product.stock)} left</span><span>${money.format(product.price)}</span><a href="#products">Update</a></div>`
    ).join('') || '<p>No low-stock products.</p>';
    const highestCategory = Math.max(1, ...Object.values(report.byCategory));
    select('#categoryReport').innerHTML = Object.entries(report.byCategory).map(([name, value]) =>
      `<div class="bar-row"><span>${escape(name)}</span><div class="bar"><i style="width:${Number(value) / highestCategory * 100}%"></i></div><b>${money.format(value)}</b></div>`
    ).join('') || '<p>No sales data yet.</p>';
    select('#customerList').innerHTML = customers.map(customer =>
      `<div class="list-row"><div><strong>${escape(customer.name)}</strong><br><small>${escape(customer.email)}</small></div><span>${escape(customer.phone)}</span><span>${escape(customer.orders)} orders</span><b>${money.format(customer.spent)}</b><small>${new Date(customer.lastOrder).toLocaleDateString()}</small></div>`
    ).join('') || '<p>No customers yet.</p>';
    select('#paymentList').innerHTML = orders.map(order => {
      const options = statusOptions.map(status => `<option ${status === order.paymentStatus ? 'selected' : ''}>${status}</option>`).join('');
      return `<div class="list-row"><div><strong>${escape(order.number)}</strong><br><small>${escape(order.customer.name)}</small></div><span>${money.format(order.total)}</span><span>${escape(order.paymentMethod)}</span><select data-payment="${escape(order.id)}" aria-label="Payment status for ${escape(order.number)}">${options}</select><a href="invoice.html?id=${encodeURIComponent(order.id)}" target="_blank" rel="noopener">Invoice ↗</a></div>`;
    }).join('') || '<p>No payments yet.</p>';
    select('#discountList').innerHTML = discounts.map(discount =>
      `<div class="list-row"><strong>${escape(discount.code)}</strong><span>${escape(discount.type)}</span><span>${escape(discount.value)}${discount.type === 'percent' ? '%' : ''}</span><small>${escape(discount.expiresAt || 'No expiry')}</small><button type="button" data-delete-discount="${escape(discount.id)}">Delete</button></div>`
    ).join('') || '<p>No discount codes.</p>';
    for (const key of ['currency', 'lowStockThreshold', 'taxRate', 'contactEmail', 'contactPhone', 'bankInstructions']) {
      settingsForm.elements[key].value = settings[key] ?? '';
    }
    for (const [field, service] of Object.entries({ serviceWeb: 'web', servicePhoto: 'photo', serviceContent: 'content' })) {
      settingsForm.elements[field].value = settings.servicePrices?.[service] ?? '';
    }
    settingsForm.elements.deliveryZones.value = settings.deliveryZones.map(zone => `${zone.id} | ${zone.name} | ${zone.fee}`).join('\n');
    select('#auditList').innerHTML = audit.map(entry =>
      `<div class="list-row"><strong>${escape(entry.action)}</strong><span>${escape(entry.user)}</span><span>${escape(entry.detail)}</span><small>${new Date(entry.at).toLocaleString()}</small></div>`
    ).join('') || '<p>No activity recorded yet.</p>';
  }

  async function run(action, status = message, success = '') {
    status.textContent = '';
    try {
      await action();
      status.textContent = success;
    } catch (error) {
      status.textContent = error.message;
    }
  }

  const tabs = [...root.querySelectorAll('.ops-tabs button')];
  const sections = root.querySelectorAll('.ops-panel');
  for (const tab of tabs) {
    tab.setAttribute('aria-pressed', String(tab.classList.contains('active')));
    tab.addEventListener('click', () => {
      for (const item of tabs) {
        item.classList.toggle('active', item === tab);
        item.setAttribute('aria-pressed', String(item === tab));
      }
      for (const section of sections) section.classList.toggle('active', section.id === tab.dataset.panel);
    });
  }

  select('#paymentList').addEventListener('change', event => {
    const { payment } = event.target.dataset;
    if (payment) run(async () => {
      await request('/api/admin/orders/' + encodeURIComponent(payment), {
        method: 'PATCH', body: JSON.stringify({ paymentStatus: event.target.value })
      });
      await load();
    }, message, 'Payment status updated.');
  });

  select('#discountForm').addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const data = Object.fromEntries(new FormData(event.target));
      await request('/api/admin/discounts', { method: 'POST', body: JSON.stringify(data) });
      event.target.reset();
      await load();
    }, message, 'Discount added.');
  });

  select('#discountList').addEventListener('click', event => {
    const id = event.target.closest('[data-delete-discount]')?.dataset.deleteDiscount;
    if (id) run(async () => {
      await request('/api/admin/discounts/' + encodeURIComponent(id), { method: 'DELETE' });
      await load();
    }, message, 'Discount deleted.');
  });

  settingsForm.addEventListener('submit', event => {
    event.preventDefault();
    run(async () => {
      const data = Object.fromEntries(new FormData(settingsForm));
      data.servicePrices = { web: data.serviceWeb, photo: data.servicePhoto, content: data.serviceContent };
      delete data.serviceWeb;
      delete data.servicePhoto;
      delete data.serviceContent;
      data.deliveryZones = data.deliveryZones.split('\n').map(line => {
        const [id, name, fee] = line.split('|').map(part => part.trim());
        return { id, name, fee: Number(fee) };
      }).filter(zone => zone.id && zone.name);
      await request('/api/admin/settings', { method: 'PUT', body: JSON.stringify(data) });
      await load();
    }, select('#settingsMessage'), 'Settings saved.');
  });

  select('#downloadBackup').addEventListener('click', () => run(async () => {
    const data = await request('/api/admin/backup');
    const link = document.createElement('a');
    link.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }));
    link.download = `jz-market-backup-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  }, backupMessage, 'Backup downloaded.'));

  select('#restoreFile').addEventListener('change', event => {
    const input = event.target;
    const file = input.files[0];
    input.value = '';
    if (file && confirm('Replace current products, orders, discounts, and settings with this backup?')) {
      run(async () => {
        const data = JSON.parse(await file.text());
        await request('/api/admin/restore', { method: 'POST', body: JSON.stringify(data) });
        await load();
      }, backupMessage, 'Backup restored.');
    }
  });

  await load();
}
