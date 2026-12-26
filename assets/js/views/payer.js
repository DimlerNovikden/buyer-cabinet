import { esc } from '../html.js';
import { icon } from '../icons.js';

/** Реквизиты плательщика из учебных данных. */
export function renderPayer(payer) {
  return `
    <section class="card payer-card" aria-labelledby="payer-title">
      <div class="payer-head">
        <h2 id="payer-title" class="section-title">Реквизиты плательщика</h2>
        <span class="tag">Учебные данные</span>
      </div>
      <dl class="payer-grid">
        <div class="payer-field payer-field--wide">
          <dt>Плательщик</dt>
          <dd class="payer-name">${esc(payer.name)}</dd>
        </div>
        <div class="payer-field">
          <dt>ИНН</dt>
          <dd>${esc(payer.inn)}</dd>
        </div>
        <div class="payer-field">
          <dt>КПП</dt>
          <dd>${esc(payer.kpp)}</dd>
        </div>
        <div class="payer-field payer-field--wide">
          <dt>Адрес</dt>
          <dd>${esc(payer.address)}</dd>
        </div>
        <div class="payer-field payer-field--wide">
          <dt>Email</dt>
          <dd>${esc(payer.email)}</dd>
        </div>
      </dl>
      <p class="payer-note">${icon('info')}<span>${esc(payer.note)}</span></p>
    </section>`;
}
