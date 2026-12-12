const trackingMessage = document.querySelector('#trackingMessage');
const orderPanel = document.querySelector('#trackedOrder');
const refreshButton = document.querySelector('#trackingRefresh');
const refreshRow = document.querySelector('#trackingRefreshRow');
const trackingPattern = /^[a-f0-9-]{36}\.[a-f0-9]{64}$/;
const statuses = {
  new: 'Order received', confirmed: 'Confirmed', processing: 'Preparing your order',
  ready: 'Ready for delivery or collection', completed: 'Completed', cancelled: 'Cancelled',
  pending: 'Awaiting payment', paid: 'Paid', refunded: 'Refunded'
};

function renderRecent() {
  try {
    const entries = JSON.parse(localStorage.getItem('jz-market-orders') || '[]');
    const links = entries.filter(entry => typeof entry?.path === 'string' && entry.path.startsWith('/order.html#') &&
      trackingPattern.test(entry.path.slice('/order.html#'.length))).map(entry => {
      const row = document.createElement('li');
      const link = document.createElement('a');
      link.href = entry.path;
      link.textContent = entry.number;
      row.append(link);
      return row;
    });
    document.querySelector('#recentTrackingList').replaceChildren(...links);
    document.querySelector('#recentTracking').hidden = !links.length;
  } catch {
    // A private tracking link works without browser storage.
  }
}

async function loadOrder() {
  const token = location.hash.slice(1);
  orderPanel.hidden = true;
  refreshRow.hidden = !trackingPattern.test(token);
  if (!token || refreshRow.hidden) {
    trackingMessage.textContent = token ? 'This tracking link is incomplete.' : 'Open the private link from your order confirmation.';
    return;
  }
  refreshButton.disabled = true;
  trackingMessage.textContent = 'Checking your order…';
  try {
    const response = await fetch('/api/orders/track', {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ token })
    });
    const order = await response.json();
    if (location.hash.slice(1) !== token) return;
    if (!response.ok) throw new Error(order.error || 'Could not load this order.');
    const currency = /^[A-Z]{3}$/.test(order.currency) ? order.currency : 'USD';
    document.querySelector('#trackedNumber').textContent = order.number;
    document.querySelector('#trackedStatus').textContent = statuses[order.status] || 'Processing';
    document.querySelector('#trackedPayment').textContent = statuses[order.paymentStatus] || 'Awaiting payment';
    document.querySelector('#trackedDelivery').textContent = order.deliveryName || 'To be confirmed';
    document.querySelector('#trackedTotal').textContent = new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(order.total);
    trackingMessage.textContent = 'Placed ' + new Date(order.createdAt).toLocaleDateString();
    orderPanel.hidden = false;
  } catch (error) {
    if (location.hash.slice(1) === token) trackingMessage.textContent = error.message;
  } finally {
    if (location.hash.slice(1) === token) refreshButton.disabled = false;
  }
}

renderRecent();
void loadOrder();
window.addEventListener('hashchange', loadOrder);
refreshButton.addEventListener('click', loadOrder);
