import { esc } from '../html.js';
import { icon } from '../icons.js';

/** Боковая карточка: итог, расшифровка, оплата и счёт. */
export function renderSummary(sc) {
  const s = sc.summary;
  const amount = s.amount
    ? `<p class="summary__amount">${esc(s.amount)}</p>`
    : `<p class="summary__amount summary__amount--text">${esc(s.amountText)}</p>`;

  return `
    <section class="card summary" aria-labelledby="summary-title">
      <div class="summary__calc">
        <h2 id="summary-title" class="summary__eyebrow">${esc(s.eyebrow)}</h2>
        ${amount}
        <p class="summary__sub">${esc(s.sub)}</p>
        ${s.progress ? renderProgress(s.progress) : ''}
        ${s.breakdown.length ? renderBreakdown(s.breakdown) : ''}
        ${s.note ? renderNote(s.note) : ''}
      </div>
      <div class="summary__pay">
        ${renderPayment(sc.payment)}
        ${renderInvoice(sc.invoice, s.mode)}
      </div>
    </section>`;
}

function renderProgress(progress) {
  const total = Math.max(progress.total, 1);
  const matchedPercent = (progress.matched / total) * 100;
  const pendingPercent = 100 - matchedPercent;
  const isDone = progress.matched === progress.total;

  return `
    <div class="progress">
      <div class="progress__bar" role="progressbar" aria-label="Подобрано позиций" aria-valuemin="0" aria-valuemax="${progress.total}" aria-valuenow="${progress.matched}" aria-valuetext="${esc(progress.label)}">
        ${matchedPercent > 0 ? `<span class="progress__matched${isDone ? ' progress__matched--done' : ''}" style="width:${matchedPercent}%"></span>` : ''}
        ${pendingPercent > 0 ? `<span class="progress__pending" style="width:${pendingPercent}%"></span>` : ''}
      </div>
      <p class="progress__label">${esc(progress.label)}</p>
    </div>`;
}

function renderBreakdown(rows) {
  const items = rows.map((row) => `
      <div class="breakdown__row${row.pending ? ' breakdown__row--pending' : ''}">
        <dt>${esc(row.label)}</dt>
        <dd>${esc(row.value)}</dd>
      </div>`).join('');

  return `<dl class="breakdown">${items}</dl>`;
}

function renderNote(note) {
  const iconName = note.tone === 'warning' ? 'alert' : note.tone === 'success' ? 'check-circle' : 'info';
  return `<div class="note note--${note.tone}">${icon(iconName)}<p>${esc(note.text)}</p></div>`;
}

/** Статус оплаты — отдельная от обработки заявки сущность. */
function renderPayment(payment) {
  return `
    <div class="payment payment--${payment.tone}">
      <div class="payment__head">
        <span class="payment__label">${icon('card')}<span>Оплата</span></span>
        <span class="pay-pill pay-pill--${payment.tone}"><span class="pay-pill__dot" aria-hidden="true"></span>${esc(payment.label)}</span>
      </div>
      <p class="payment__hint">${esc(payment.hint)}</p>
    </div>`;
}

function renderInvoice(invoice, mode) {
  if (!invoice) {
    const cancelled = mode === 'cancelled';
    return `
      <div class="invoice invoice--empty">
        <span class="invoice__file invoice__file--empty">${icon('file')}</span>
        <div>
          <p class="invoice__title">${cancelled ? 'Счёт не выставлялся' : 'Счёт ещё не выставлен'}</p>
          <p class="invoice__meta">${cancelled ? 'Заявка отменена — оплата не требуется.' : 'Появится здесь после подбора товаров.'}</p>
        </div>
      </div>`;
  }

  return `
    <div class="invoice">
      <div class="invoice__head">
        <span class="invoice__file">${icon('file')}</span>
        <div>
          <p class="invoice__title">${esc(invoice.title)}</p>
          <p class="invoice__meta">${esc(invoice.meta)}</p>
        </div>
      </div>
      <a class="btn btn--primary btn--block" href="${esc(invoice.url)}" download="${esc(invoice.downloadName)}" type="application/pdf" data-invoice-link>
        ${icon('download')}<span>Скачать счёт PDF</span>
      </a>
      <p class="invoice__fine">${icon('shield')}<span>${esc(invoice.fineprint)}</span></p>
    </div>`;
}
