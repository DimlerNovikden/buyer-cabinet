import { esc } from '../html.js';
import { icon } from '../icons.js';

/** Таблица позиций: на широком экране — таблица, на узком — карточки (см. CSS). */
export function renderItems(sc, activeFilter = 'all') {
  const { items, counts } = sc;
  const visible = items.filter((item) => activeFilter === 'all' || item.status === activeFilter);
  const showFilters = counts.matched > 0 && counts.pending > 0;
  const filter = showFilters ? activeFilter : 'all';

  const rows = visible.map((item) => (item.status === 'matched' ? renderMatched(item) : renderPending(item))).join('');

  return `
    <section class="card items-card" aria-labelledby="items-title">
      <div class="items-head">
        <div>
          <h2 id="items-title" class="section-title">Позиции заявки</h2>
          <p class="items-meta">${esc(sc.itemsMeta)}</p>
        </div>
        ${showFilters ? renderFilters(counts, filter) : ''}
      </div>
      <div class="items-table-wrap">
        <table class="items-table">
          <thead>
            <tr>
              <th scope="col" class="col-num">№</th>
              <th scope="col" class="col-client">Позиция в вашей заявке</th>
              <th scope="col" class="col-supplier">Предложение поставщика</th>
              <th scope="col" class="col-qty">Кол-во</th>
              <th scope="col" class="col-price">Цена</th>
              <th scope="col" class="col-total">Сумма</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
      ${sc.itemsNote ? `<p class="items-note">${icon('info')}<span>${esc(sc.itemsNote)}</span></p>` : ''}
    </section>`;
}

function renderFilters(counts, active) {
  const defs = [
    { id: 'all', label: 'Все', count: counts.total },
    { id: 'matched', label: 'Подобраны', count: counts.matched },
    { id: 'pending', label: 'Ожидают', count: counts.pending },
  ];
  const buttons = defs.map((def) => `
        <button type="button" class="filter${def.id === active ? ' is-active' : ''}" data-filter="${def.id}" aria-pressed="${def.id === active}">
          ${def.label}<span class="filter__count">${def.count}</span>
        </button>`).join('');

  return `<div class="filters" role="group" aria-label="Фильтр позиций">${buttons}</div>`;
}

function renderMatched(item) {
  return `
    <tr class="item item--matched">
      <td class="col-num"><span class="item-num">${item.id}</span></td>
      <th scope="row" class="col-client">
        <span class="cell-label">Ваша позиция</span>
        <span class="client-name">${esc(item.clientName)}</span>
      </th>
      <td class="col-supplier">
        <span class="cell-label">Предложение поставщика</span>
        <span class="supplier-box">
          <span class="supplier-name">${esc(item.supplierName)}</span>
          <span class="supplier-meta">
            <span class="sku">арт. ${esc(item.supplierSku)}</span>
            ${item.shippingEta ? `<span class="eta">${icon('truck')}<span>${esc(item.shippingEta)}</span></span>` : ''}
          </span>
        </span>
      </td>
      <td class="col-qty"><span class="cell-label">Кол-во</span><span class="num">${esc(item.quantityLabel)}</span></td>
      <td class="col-price"><span class="cell-label">Цена</span><span class="num">${esc(item.unitPriceLabel)}</span></td>
      <td class="col-total"><span class="cell-label">Сумма</span><span class="num num--total">${esc(item.lineTotalLabel)}</span></td>
    </tr>`;
}

function renderPending(item) {
  return `
    <tr class="item item--pending">
      <td class="col-num"><span class="item-num">${item.id}</span></td>
      <th scope="row" class="col-client">
        <span class="cell-label">Ваша позиция</span>
        <span class="client-name">${esc(item.clientName)}</span>
      </th>
      <td class="col-supplier">
        <span class="cell-label">Предложение поставщика</span>
        <span class="supplier-box supplier-box--pending">
          <span class="pending-badge">${icon(item.pending.icon)}<span>${esc(item.pending.badge)}</span></span>
          <span class="pending-hint">${esc(item.pending.hint)}</span>
        </span>
      </td>
      <td class="col-qty"><span class="cell-label">Кол-во</span><span class="num">${esc(item.quantityLabel)}</span></td>
      <td class="col-price"><span class="cell-label">Цена</span><span class="num num--muted">—</span></td>
      <td class="col-total">
        <span class="cell-label">Сумма</span>
        <span class="pending-sum"><span class="num num--muted">Уточняется</span><span class="pending-sum__note">не входит в итог</span></span>
      </td>
    </tr>`;
}
