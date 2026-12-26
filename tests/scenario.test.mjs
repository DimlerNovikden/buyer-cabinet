import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

import { formatRub, formatQuantity, formatEta, plural, positionWord, bindUnits } from '../assets/js/money.js';
import { DEMO_STATES, STAGES, STATE_TEXT, PAYMENT_VIEW, DEFAULT_STATE } from '../assets/js/statuses.js';
import { buildScenario, findState } from '../assets/js/scenario.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const NBSP = '\u00A0';
const order = JSON.parse(readFileSync(join(root, 'data/order.json'), 'utf8'));
const demo = JSON.parse(readFileSync(join(root, 'data/demo.json'), 'utf8'));
const scenario = (id) => buildScenario(order, demo, id);

test('деньги и числа форматируются по-русски', () => {
  assert.equal(formatRub(13178600), `131${NBSP}786${NBSP}₽`);
  assert.equal(formatRub(203800), `2${NBSP}038${NBSP}₽`);
  assert.equal(formatRub(90550), `905,50${NBSP}₽`);
  assert.equal(formatRub(null), '—');
  assert.equal(formatQuantity(4, 'шт.'), `4${NBSP}шт.`);
  assert.equal(formatEta('2-3 рабочих дня после оплаты'), '2–3 рабочих дня после оплаты');
  assert.equal(formatEta('5-7 рабочих дней после оплаты'), '5–7 рабочих дней после оплаты');
  assert.equal(formatEta(null), null);
  assert.equal(bindUnits('Труба НПВХ, 3 м'), `Труба НПВХ, 3${NBSP}м`);
  assert.equal(bindUnits('Труба 3000 мм'), `Труба 3000${NBSP}мм`);
  assert.equal(bindUnits('Тройник DN160/110 45°'), 'Тройник DN160/110 45°');
  assert.equal(bindUnits(null), null);
});

test('в названиях позиций единицы не отрываются от чисел', () => {
  const sc = scenario('processing');
  const first = sc.items[0];
  assert.ok(first.clientName.includes(`3${NBSP}м`));
  assert.ok(first.supplierName.includes(`3000${NBSP}мм`));
  assert.ok(sc.items[1].supplierName.includes(`2000${NBSP}мм`));
});

test('русские формы множественного числа', () => {
  assert.deepEqual([1, 2, 5, 11, 21, 24].map(positionWord), ['позиция', 'позиции', 'позиций', 'позиций', 'позиция', 'позиции']);
  assert.equal(plural(10, 'ожидает', 'ожидают', 'ожидают'), 'ожидают');
  assert.equal(plural(1, 'ожидает', 'ожидают', 'ожидают'), 'ожидает');
});

test('исходные данные задания не изменены и согласованы', () => {
  assert.equal(order.number, '853933');
  assert.equal(order.items.length, 10);
  const matched = order.items.filter((item) => item.status === 'matched');
  const pending = order.items.filter((item) => item.status === 'pending');
  assert.equal(matched.length, order.processedCount);
  assert.equal(pending.length, 1);
  assert.equal(order.totalCount, 10);
  for (const item of matched) {
    assert.equal(item.unitPriceKopecks * item.quantity, item.lineTotalKopecks, `позиция ${item.id}`);
    assert.ok(item.supplierName && item.supplierSku && item.shippingEta);
  }
  for (const item of pending) {
    assert.equal(item.unitPriceKopecks, null);
    assert.equal(item.lineTotalKopecks, null);
  }
  const sum = matched.reduce((total, item) => total + item.lineTotalKopecks, 0);
  assert.equal(sum, order.totalKopecks);
  assert.equal(formatRub(sum), `131${NBSP}786${NBSP}₽`);
});

test('состояние по умолчанию — «Подбираем товары» с данными задания', () => {
  const sc = scenario(undefined);
  assert.equal(sc.stateId, 'processing');
  assert.equal(sc.counts.total, 10);
  assert.equal(sc.counts.matched, 9);
  assert.equal(sc.counts.pending, 1);
  assert.equal(sc.summary.amount, `131${NBSP}786${NBSP}₽`);
  assert.equal(sc.summary.eyebrow, 'Предварительный итог');
  assert.equal(sc.summary.mode, 'partial');
  assert.match(sc.summary.note.text, /Итог может измениться/);
  assert.equal(sc.invoice.url, 'assets/invoices/invoice-DEMO-853933.pdf');
  assert.equal(sc.payment.label, 'Не оплачен');
  assert.equal(sc.status.action.required, false);
  assert.equal(sc.showStepper, true);
  assert.equal(sc.items.find((item) => item.id === 10).status, 'pending');
  assert.equal(sc.items.find((item) => item.id === 10).unitPriceLabel, null);
  assert.equal(sc.items.find((item) => item.id === 10).lineTotalLabel, null);
  assert.equal(sc.items.find((item) => item.id === 10).pending.badge, 'Ожидает подбора');
});

test('неизвестное состояние откатывается к состоянию по умолчанию', () => {
  assert.equal(findState('nope').id, DEFAULT_STATE);
  assert.equal(scenario('nope').stateId, DEFAULT_STATE);
});

test('у каждого демо-состояния есть тексты, оплата и корректные ссылки', () => {
  assert.equal(DEMO_STATES.length, 8);
  for (const state of DEMO_STATES) {
    assert.ok(STATE_TEXT[state.id], `нет текста для ${state.id}`);
    assert.ok(PAYMENT_VIEW[state.payment], `нет оплаты для ${state.id}`);
    const sc = scenario(state.id);
    assert.equal(sc.stateId, state.id);
    assert.ok(sc.status.title.length > 5);
    assert.equal(sc.status.action.required, state.requiresAction);
    assert.equal(sc.counts.total, 10);
    if (state.invoice) {
      assert.ok(sc.invoice, `нет счёта для ${state.id}`);
      assert.ok(existsSync(join(root, sc.invoice.url)), `файл счёта не найден: ${sc.invoice.url}`);
    } else {
      assert.equal(sc.invoice, null);
    }
  }
  for (const key of Object.keys(demo.invoices)) {
    assert.ok(existsSync(join(root, demo.invoices[key].url)), `файл счёта не найден: ${demo.invoices[key].url}`);
  }
});

test('«Заявка получена»: цены не показаны, счёта ещё нет', () => {
  const sc = scenario('received');
  assert.equal(sc.counts.matched, 0);
  assert.equal(sc.counts.pending, 10);
  assert.equal(sc.summary.amount, null);
  assert.equal(sc.summary.amountText, 'Сумма уточняется');
  assert.equal(sc.summary.eyebrow, 'Предварительный итог');
  assert.equal(sc.invoice, null);
  assert.equal(sc.payment.label, 'Счёт ещё не выставлен');
  assert.ok(sc.items.every((item) => item.status === 'pending' && item.unitPriceLabel === null));
  assert.equal(sc.stages[0].status, 'current');
  assert.equal(sc.stages[1].status, 'todo');
});

test('«Нужно уточнение»: требует ответа покупателя, итог предварительный', () => {
  const sc = scenario('clarification');
  assert.equal(sc.status.action.required, true);
  assert.equal(sc.status.pill, 'Нужно уточнение');
  assert.ok(sc.status.question);
  assert.match(sc.status.action.cta.href, /^mailto:manager@example\.com\?subject=/);
  assert.match(decodeURIComponent(sc.status.action.cta.href), /Заявка № 853933/);
  assert.equal(sc.items.find((item) => item.id === 10).pending.badge, 'Нужно уточнение');
  assert.equal(sc.summary.amount, `131${NBSP}786${NBSP}₽`);
  assert.equal(sc.stages[1].status, 'current');
  assert.equal(sc.stages[1].tone, 'warning');
});

test('«Предложение готово»: все 10 позиций, итог 141 586 ₽, счёт и оплата', () => {
  const sc = scenario('offer_ready');
  assert.equal(sc.counts.matched, 10);
  assert.equal(sc.counts.pending, 0);
  assert.equal(sc.summary.mode, 'full');
  assert.equal(sc.summary.eyebrow, 'Итого к оплате');
  assert.equal(sc.summary.amount, `141${NBSP}586${NBSP}₽`);
  assert.equal(sc.summary.note.tone, 'info');
  assert.equal(sc.payment.label, 'Ожидает оплаты');
  assert.equal(sc.payment.tone, 'warning');
  assert.equal(sc.invoice.url, 'assets/invoices/invoice-DEMO-853933-full.pdf');
  assert.equal(sc.invoice.meta, `DEMO-853933 · 10 позиций · 141${NBSP}586${NBSP}₽`);
  assert.equal(sc.status.action.required, true);
  assert.equal(sc.status.action.cta.href, sc.invoice.url);
  assert.equal(sc.status.action.cta.download, sc.invoice.downloadName);
  const tenth = sc.items.find((item) => item.id === 10);
  assert.equal(tenth.status, 'matched');
  assert.equal(tenth.supplierSku, 'DEMO-010');
  assert.equal(tenth.lineTotalLabel, `9${NBSP}800${NBSP}₽`);
  const sum = sc.items.reduce((total, item) => total + item.lineTotalKopecks, 0);
  assert.equal(sum, demo.fullTotalKopecks);
});

test('оплаченные этапы: оплата получена, счёт оплачен, этапы идут по цепочке', () => {
  for (const [id, currentIndex] of [['paid', 3], ['shipped', 4], ['completed', 5]]) {
    const sc = scenario(id);
    assert.equal(sc.payment.label, 'Оплачен', id);
    assert.equal(sc.payment.tone, 'success', id);
    assert.equal(sc.invoice.url, 'assets/invoices/invoice-DEMO-853933-paid.pdf', id);
    assert.equal(sc.status.action.required, false, id);
    assert.equal(sc.stages.findIndex((stage) => stage.status === 'current'), currentIndex, id);
    assert.equal(sc.stages.filter((stage) => stage.status === 'done').length, currentIndex, id);
    assert.equal(sc.summary.amount, `141${NBSP}586${NBSP}₽`, id);
    assert.equal(sc.summary.note.tone, 'success', id);
  }
  assert.equal(scenario('paid').summary.eyebrow, 'Итого');
  assert.equal(scenario('completed').status.tone, 'success');
  assert.equal(STAGES.length, 6);
});

test('«Заявка отменена»: без счёта, этапов и оплаты', () => {
  const sc = scenario('cancelled');
  assert.equal(sc.showStepper, false);
  assert.equal(sc.invoice, null);
  assert.equal(sc.payment.label, 'Оплата не требуется');
  assert.equal(sc.summary.mode, 'cancelled');
  assert.equal(sc.summary.amount, null);
  assert.equal(sc.summary.amountText, 'Оплата не требуется');
  assert.match(sc.status.action.cta.href, /^mailto:/);
  assert.equal(sc.items.find((item) => item.id === 10).pending.badge, 'Подбор остановлен');
});

test('данные не мутируются при сборке сценариев', () => {
  const orderCopy = JSON.stringify(order);
  const demoCopy = JSON.stringify(demo);
  for (const state of DEMO_STATES) scenario(state.id);
  assert.equal(JSON.stringify(order), orderCopy);
  assert.equal(JSON.stringify(demo), demoCopy);
});
