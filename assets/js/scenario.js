import {
  STAGES,
  DEMO_STATES,
  STATE_TEXT,
  PAYMENT_VIEW,
  PENDING_VIEW,
  DEFAULT_STATE,
} from './statuses.js';
import { formatRub, formatQuantity, formatEta, positionWord, plural, bindUnits } from './money.js';

/** Неизвестное или отсутствующее состояние → исходное состояние задания. */
export function findState(stateId) {
  return DEMO_STATES.find((state) => state.id === stateId)
    ?? DEMO_STATES.find((state) => state.id === DEFAULT_STATE);
}

/**
 * Собирает всё, что нужно для отрисовки страницы, из исходной заявки,
 * демо-данных и выбранного состояния. Чистая функция без DOM.
 */
export function buildScenario(order, demo, stateId) {
  const state = findState(stateId);
  const text = STATE_TEXT[state.id];
  const items = buildItems(order, demo, state);
  const matched = items.filter((item) => item.status === 'matched');
  const pending = items.filter((item) => item.status === 'pending');
  const estimatedKopecks = matched.reduce((sum, item) => sum + item.lineTotalKopecks, 0);

  assertTotal(state, estimatedKopecks, order, demo);

  const invoice = state.invoice
    ? buildInvoice(demo.invoices[state.invoice], demo, matched.length, estimatedKopecks)
    : null;
  const payment = { key: state.payment, ...PAYMENT_VIEW[state.payment] };

  return {
    stateId: state.id,
    orderNumber: order.number,
    payer: order.payer,
    docTitle: `${text.pill} — заявка № ${order.number}`,
    status: {
      pill: text.pill,
      tone: text.tone,
      icon: text.icon,
      title: text.title,
      now: text.now,
      next: text.next,
      question: text.question ? { ...text.question, from: `Менеджер · ${demo.managerEmail} (учебный адрес)` } : null,
      action: buildAction(text, state, invoice, demo, order),
    },
    stages: buildStages(state, text),
    showStepper: state.stageIndex >= 0,
    items,
    counts: { total: items.length, matched: matched.length, pending: pending.length },
    itemsMeta: buildItemsMeta(state, matched.length, items.length),
    itemsNote: buildItemsNote(state, pending, items.length),
    summary: buildSummary({ state, matched, pending, estimatedKopecks, items }),
    payment,
    invoice,
  };
}

function buildItems(order, demo, state) {
  const source = order.items.map((item) => {
    if (state.items === 'none') {
      return {
        ...item,
        supplierName: null,
        supplierSku: null,
        unitPriceKopecks: null,
        lineTotalKopecks: null,
        shippingEta: null,
        status: 'pending',
      };
    }
    if (state.items === 'full' && item.id === demo.extraMatchedItem.id) {
      return { ...item, ...demo.extraMatchedItem };
    }
    return item;
  });

  return source.map((item) => {
    const base = {
      id: item.id,
      clientName: bindUnits(item.clientName),
      quantity: item.quantity,
      unit: item.unit,
      quantityLabel: formatQuantity(item.quantity, item.unit),
    };

    if (item.status === 'matched') {
      return {
        ...base,
        status: 'matched',
        supplierName: bindUnits(item.supplierName),
        supplierSku: item.supplierSku,
        shippingEta: formatEta(item.shippingEta),
        unitPriceKopecks: item.unitPriceKopecks,
        lineTotalKopecks: item.lineTotalKopecks,
        unitPriceLabel: formatRub(item.unitPriceKopecks),
        lineTotalLabel: formatRub(item.lineTotalKopecks),
        pending: null,
      };
    }

    const view = PENDING_VIEW[state.id] ?? PENDING_VIEW.processing;
    return {
      ...base,
      status: 'pending',
      supplierName: null,
      supplierSku: null,
      shippingEta: null,
      unitPriceKopecks: null,
      lineTotalKopecks: null,
      unitPriceLabel: null,
      lineTotalLabel: null,
      pending: { badge: view.badge, hint: view.hint, icon: view.icon },
    };
  });
}

/** Страховка от расхождения данных: показанная сумма всегда равна контрольной из данных. */
function assertTotal(state, estimatedKopecks, order, demo) {
  if (state.items === 'base' && estimatedKopecks !== order.totalKopecks) {
    throw new Error(`Сумма подобранных позиций ${estimatedKopecks} не совпадает с order.totalKopecks ${order.totalKopecks}`);
  }
  if (state.items === 'full' && estimatedKopecks !== demo.fullTotalKopecks) {
    throw new Error(`Итоговая сумма ${estimatedKopecks} не совпадает с demo.fullTotalKopecks ${demo.fullTotalKopecks}`);
  }
}

function buildInvoice(config, demo, matchedCount, totalKopecks) {
  return {
    url: config.url,
    downloadName: config.downloadName,
    title: config.title,
    meta: `${demo.invoiceNumber} · ${matchedCount} ${positionWord(matchedCount)} · ${formatRub(totalKopecks)}`,
    fineprint: config.fineprint,
  };
}

function buildAction(text, state, invoice, demo, order) {
  const { title, text: body, cta } = text.action;
  let resolvedCta = null;

  if (cta?.kind === 'invoice' && invoice) {
    resolvedCta = { kind: 'invoice', label: cta.label, href: invoice.url, download: invoice.downloadName };
  }
  if (cta?.kind === 'mailto') {
    const subject = cta.subject ?? `Заявка № ${order.number} — вопрос от покупателя`;
    resolvedCta = {
      kind: 'mailto',
      label: cta.label,
      href: `mailto:${demo.managerEmail}?subject=${encodeURIComponent(subject)}`,
    };
  }

  return { required: state.requiresAction, title, text: body, cta: resolvedCta };
}

function buildStages(state, text) {
  return STAGES.map((stage, index) => {
    let status = 'todo';
    if (state.stageIndex >= 0) {
      if (index < state.stageIndex) status = 'done';
      else if (index === state.stageIndex) status = 'current';
    }
    return { ...stage, status, tone: status === 'current' ? text.tone : null };
  });
}

function pendingQuantityLabel(pending) {
  const units = new Set(pending.map((item) => item.unit));
  if (units.size === 1) {
    const total = pending.reduce((sum, item) => sum + item.quantity, 0);
    return formatQuantity(total, pending[0].unit);
  }
  return pending.map((item) => item.quantityLabel).join(', ');
}

function buildItemsMeta(state, matchedCount, totalCount) {
  if (state.id === 'cancelled') return `Снимок на момент отмены · подобрано ${matchedCount} из ${totalCount}`;
  if (state.items === 'full') return `Все ${totalCount} ${positionWord(totalCount)} подобраны`;
  return `Подобрано ${matchedCount} из ${totalCount} ${positionWord(totalCount)}`;
}

function buildItemsNote(state, pending, totalCount) {
  if (state.id === 'cancelled') return 'Заявка отменена — позиции показаны для справки.';
  if (!pending.length) return null;
  if (pending.length === totalCount) return 'Пока не подобрана ни одна позиция: цены, сроки отгрузки и счёт появятся после подбора.';
  const ids = pending.map((item) => item.id).join(', ');
  const verb = pending.length === 1 ? 'не входит' : 'не входят';
  return `${pending.length === 1 ? 'Позиция' : 'Позиции'} ${ids} ${verb} в итог и счёт, пока товар не подобран.`;
}

function buildSummary({ state, matched, pending, estimatedKopecks, items }) {
  const totalLabel = formatRub(estimatedKopecks);

  if (state.id === 'cancelled') {
    return {
      mode: 'cancelled',
      eyebrow: 'Заявка отменена',
      amount: null,
      amountText: 'Оплата не требуется',
      sub: 'Подбор остановлен, счёт не выставлялся.',
      breakdown: [],
      note: null,
      progress: null,
    };
  }

  if (state.items === 'none') {
    const count = pending.length;
    return {
      mode: 'none',
      eyebrow: 'Предварительный итог',
      amount: null,
      amountText: 'Сумма уточняется',
      sub: `${count} ${positionWord(count)} ${plural(count, 'ожидает', 'ожидают', 'ожидают')} подбора`,
      breakdown: [
        { label: `Ожидает подбора · ${count} ${positionWord(count)}`, value: 'Цена уточняется', pending: true },
      ],
      note: {
        tone: 'info',
        text: 'Итог появится, когда менеджер подберёт товары. Счёт пока не выставлен.',
      },
      progress: { matched: 0, total: items.length, label: `Подобрано 0 из ${items.length} ${positionWord(items.length)}` },
    };
  }

  if (state.items === 'base') {
    return {
      mode: 'partial',
      eyebrow: 'Предварительный итог',
      amount: totalLabel,
      amountText: null,
      sub: `за ${matched.length} ${positionWord(matched.length)} из ${items.length}`,
      breakdown: [
        { label: `Подобрано · ${matched.length} ${positionWord(matched.length)}`, value: totalLabel },
        {
          label: `Ожидает подбора · ${pending.length} ${positionWord(pending.length)} (${pendingQuantityLabel(pending)})`,
          value: 'Сумма уточняется',
          pending: true,
        },
      ],
      note: {
        tone: 'warning',
        text: 'Итог может измениться: позиция 10 пока не оценена и в сумму не входит. Когда появится цена, мы обновим счёт и пришлём обновлённое предложение.',
      },
      progress: {
        matched: matched.length,
        total: items.length,
        label: `Подобрано ${matched.length} из ${items.length} ${positionWord(items.length)}`,
      },
    };
  }

  const isPaid = state.payment === 'paid';
  return {
    mode: 'full',
    eyebrow: state.id === 'offer_ready' ? 'Итого к оплате' : 'Итого',
    amount: totalLabel,
    amountText: null,
    sub: isPaid ? `${items.length} ${positionWord(items.length)} · оплачено` : `${items.length} ${positionWord(items.length)} · все подобраны`,
    breakdown: [],
    note: isPaid
      ? { tone: 'success', text: 'Все 10 позиций подобраны и оплачены. Сроки отгрузки указаны в каждой позиции.' }
      : { tone: 'info', text: 'Все позиции подобраны. Цены и сроки зафиксированы в счёте DEMO-853933 — итог больше не изменится.' },
    progress: null,
  };
}
