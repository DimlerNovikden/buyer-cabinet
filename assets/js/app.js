import { esc } from './html.js';
import { icon } from './icons.js';
import { DEMO_STATES, DEFAULT_STATE } from './statuses.js';
import { buildScenario, findState } from './scenario.js';
import { renderPageHead, renderStatus } from './views/status.js';
import { renderSummary } from './views/summary.js';
import { renderItems } from './views/items.js';
import { renderPayer } from './views/payer.js';

const state = { order: null, demo: null, scenario: null, filter: 'all' };

const els = {
  select: document.getElementById('demo-state'),
  topbarPayer: document.getElementById('topbar-payer'),
  pageHead: document.getElementById('page-head'),
  status: document.getElementById('status'),
  summary: document.getElementById('summary'),
  items: document.getElementById('items'),
  payer: document.getElementById('payer'),
  mobileCta: document.getElementById('mobile-cta'),
  announcer: document.getElementById('announcer'),
};

function readStateFromUrl() {
  const params = new URLSearchParams(window.location.search);
  return findState(params.get('state')).id;
}

function populateSelect() {
  els.select.innerHTML = DEMO_STATES
    .map((item) => `<option value="${esc(item.id)}">${esc(item.selectLabel)}</option>`)
    .join('');
}

function updateUrl(stateId) {
  const url = new URL(window.location.href);
  if (stateId === DEFAULT_STATE) url.searchParams.delete('state');
  else url.searchParams.set('state', stateId);
  window.history.replaceState(null, '', url);
}

function render(stateId, { announce = false } = {}) {
  const sc = buildScenario(state.order, state.demo, stateId);
  const hasBothGroups = sc.counts.matched > 0 && sc.counts.pending > 0;
  if (!hasBothGroups) state.filter = 'all';
  state.scenario = sc;

  document.title = sc.docTitle;
  els.select.value = sc.stateId;
  els.topbarPayer.innerHTML = `${icon('building')}<span>${esc(sc.payer.name)}</span>`;
  els.pageHead.innerHTML = renderPageHead(sc);
  els.status.innerHTML = renderStatus(sc);
  els.summary.innerHTML = renderSummary(sc);
  els.items.innerHTML = renderItems(sc, state.filter);
  els.payer.innerHTML = renderPayer(sc.payer);
  renderMobileCta(sc);

  if (announce) els.announcer.textContent = `Показано состояние: ${sc.status.pill}`;
}

let ctaObserver = null;

function renderMobileCta(sc) {
  ctaObserver?.disconnect();
  ctaObserver = null;

  const invoice = sc.invoice;
  if (!invoice) {
    els.mobileCta.hidden = true;
    els.mobileCta.classList.remove('is-hidden');
    els.mobileCta.innerHTML = '';
    document.body.classList.remove('has-mobile-cta');
    return;
  }

  const amount = sc.summary.amount ?? sc.summary.amountText;
  els.mobileCta.hidden = false;
  els.mobileCta.classList.remove('is-hidden');
  els.mobileCta.innerHTML = `
    <div class="container mobile-cta__inner">
      <div class="mobile-cta__info">
        <span class="mobile-cta__label">${esc(sc.summary.eyebrow)}</span>
        <strong class="mobile-cta__amount">${esc(amount)}</strong>
      </div>
      <a class="btn btn--primary" href="${esc(invoice.url)}" download="${esc(invoice.downloadName)}" type="application/pdf">
        ${icon('download')}<span>Скачать счёт PDF</span>
      </a>
    </div>`;
  document.body.classList.add('has-mobile-cta');

  // Закреплённая кнопка не дублирует кнопку в карточке итога, пока та видна на экране.
  const inlineCta = els.summary.querySelector('[data-invoice-link]');
  if (inlineCta && 'IntersectionObserver' in window) {
    ctaObserver = new IntersectionObserver(([entry]) => {
      els.mobileCta.classList.toggle('is-hidden', entry.isIntersecting);
    }, { rootMargin: '0px 0px -84px 0px', threshold: 0.9 });
    ctaObserver.observe(inlineCta);
  }
}

function onSelectChange() {
  const stateId = els.select.value;
  state.filter = 'all';
  updateUrl(stateId);
  render(stateId, { announce: true });
}

function onItemsClick(event) {
  const button = event.target.closest('[data-filter]');
  if (!button) return;
  state.filter = button.dataset.filter;
  els.items.innerHTML = renderItems(state.scenario, state.filter);
  els.items.querySelector(`[data-filter="${state.filter}"]`)?.focus();
}

async function loadJson(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Не удалось загрузить ${url}: ${response.status}`);
  return response.json();
}

async function init() {
  populateSelect();
  els.select.addEventListener('change', onSelectChange);
  els.items.addEventListener('click', onItemsClick);
  window.addEventListener('popstate', () => {
    state.filter = 'all';
    render(readStateFromUrl());
  });

  try {
    const [order, demo] = await Promise.all([loadJson('data/order.json'), loadJson('data/demo.json')]);
    state.order = order;
    state.demo = demo;
    render(readStateFromUrl());
  } catch (error) {
    els.status.innerHTML = '<div class="card load-error"><h2 class="section-title">Не удалось загрузить данные заявки</h2><p>Обновите страницу. Если открываете файл напрямую, запустите локальный сервер командой <code>npm start</code>.</p></div>';
    console.error(error);
  }
}

init();
