import { esc } from '../html.js';
import { icon } from '../icons.js';

/** Шапка страницы: номер заявки, статус обработки и плательщик. */
export function renderPageHead(sc) {
  return `
    <p class="eyebrow">Заявка на подбор товаров</p>
    <div class="page-head__row">
      <h1 class="page-title">Заявка № ${esc(sc.orderNumber)}</h1>
      <div class="page-head__meta">
        <span class="pill pill--${sc.status.tone}"><span class="pill__dot" aria-hidden="true"></span>${esc(sc.status.pill)}</span>
        <span class="meta-chip">${icon('building')}<span>${esc(sc.payer.name)}</span></span>
      </div>
    </div>`;
}

/** Карточка статуса: этапы, что происходит сейчас, что дальше и нужны ли действия. */
export function renderStatus(sc) {
  const s = sc.status;
  return `
    <section class="card status-card status-card--${s.tone}" aria-labelledby="status-title">
      ${sc.showStepper ? renderStepper(sc.stages) : ''}
      <div class="status-body">
        <div class="status-now">
          <span class="status-icon status-icon--${s.tone}">${icon(s.icon)}</span>
          <div class="status-now__text">
            <p class="kicker">Сейчас</p>
            <h2 id="status-title" class="status-title">${esc(s.title)}</h2>
            <p class="status-text">${esc(s.now)}</p>
          </div>
        </div>
        <div class="status-next">
          <p class="status-next__label">${icon('arrow-right')}<span>Что будет дальше</span></p>
          <p class="status-next__text">${esc(s.next)}</p>
        </div>
      </div>
      ${s.question ? renderQuestion(s.question) : ''}
      ${renderAction(s.action)}
    </section>`;
}

function renderStepper(stages) {
  const items = stages.map((stage, index) => {
    const isDone = stage.status === 'done';
    const isCurrent = stage.status === 'current';
    const srStatus = isDone ? 'пройдено' : isCurrent ? 'текущий этап' : 'впереди';
    const tone = isCurrent ? ` step--${stage.tone}` : '';
    return `<li class="step step--${stage.status}${tone}"${isCurrent ? ' aria-current="step"' : ''}>
        <span class="step__marker" aria-hidden="true">${isDone ? icon('check') : index + 1}</span>
        <span class="step__label">${esc(stage.label)}<span class="sr-only"> — ${srStatus}</span></span>
      </li>`;
  }).join('');

  return `<ol class="stepper" aria-label="Этапы обработки заявки">${items}</ol>`;
}

function renderQuestion(question) {
  return `
    <div class="question">
      <span class="question__icon">${icon('help')}</span>
      <div class="question__body">
        <p class="question__label">${esc(question.label)}</p>
        <p class="question__text">«${esc(question.text)}»</p>
        <p class="question__from">${esc(question.from)}</p>
      </div>
    </div>`;
}

function renderAction(action) {
  let cta = '';
  if (action.cta) {
    const common = `class="btn btn--primary" href="${esc(action.cta.href)}"`;
    cta = action.cta.download
      ? `<a ${common} download="${esc(action.cta.download)}" type="application/pdf">${icon('download')}<span>${esc(action.cta.label)}</span></a>`
      : `<a ${common}>${icon('mail')}<span>${esc(action.cta.label)}</span></a>`;
  }

  return `
    <div class="action action--${action.required ? 'required' : 'calm'}">
      <span class="action__icon">${icon(action.required ? 'alert' : 'check-circle')}</span>
      <div class="action__body">
        <p class="action__title">${esc(action.title)}</p>
        <p class="action__text">${esc(action.text)}</p>
      </div>
      ${cta ? `<div class="action__cta action__cta--${action.cta.kind}">${cta}</div>` : ''}
    </div>`;
}
