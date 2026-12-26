"""
Браузерная проверка прототипа (Playwright). Поднимает локальный сервер,
проходит по всем демо-состояниям на десктопе и телефоне, проверяет фильтры,
скачивание PDF и отсутствие горизонтальной прокрутки.

Запуск (по желанию, для разработки):
    pip install playwright pypdf
    playwright install chromium   # или используйте установленный Edge/Chrome
    python tools/smoke_test.py
"""
import functools
import http.server
import io
import os
import sys
import tempfile
import threading
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parent.parent

# Суммы записаны с обычными пробелами: normalize() заменяет ими неразрывные.
STATES = {
    'received': dict(pill='Заявка получена', amount='Сумма уточняется', pay='Счёт ещё не выставлен', invoice=None),
    'processing': dict(pill='Подбираем товары', amount='131 786 ₽', pay='Не оплачен', invoice='invoice-DEMO-853933.pdf'),
    'clarification': dict(pill='Нужно уточнение', amount='131 786 ₽', pay='Не оплачен', invoice='invoice-DEMO-853933.pdf'),
    'offer_ready': dict(pill='Предложение готово', amount='141 586 ₽', pay='Ожидает оплаты', invoice='invoice-DEMO-853933-full.pdf'),
    'paid': dict(pill='Идёт сборка заказа', amount='141 586 ₽', pay='Оплачен', invoice='invoice-DEMO-853933-paid.pdf'),
    'shipped': dict(pill='Отгружено', amount='141 586 ₽', pay='Оплачен', invoice='invoice-DEMO-853933-paid.pdf'),
    'completed': dict(pill='Доставлено', amount='141 586 ₽', pay='Оплачен', invoice='invoice-DEMO-853933-paid.pdf'),
    'cancelled': dict(pill='Заявка отменена', amount='Оплата не требуется', pay='Оплата не требуется', invoice=None),
}


class QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass


def launch(p):
    errors = []
    for kwargs in ({}, {'channel': 'msedge'}, {'channel': 'chrome'}):
        try:
            return p.chromium.launch(headless=True, **kwargs)
        except Exception as exc:  # noqa: BLE001
            errors.append(str(exc).splitlines()[0])
    raise RuntimeError('Не удалось запустить браузер: ' + '; '.join(errors))


def pdf_text(path):
    try:
        from pypdf import PdfReader
    except ImportError:
        return None
    reader = PdfReader(str(path))
    return '\n'.join(page.extract_text() or '' for page in reader.pages)


def normalize(value):
    return value.replace('\u00a0', ' ').replace('\u2009', ' ').strip()


def check(condition, message):
    if not condition:
        raise AssertionError(message)


def run_state_checks(page, base, viewport_name):
    for state_id, expected in STATES.items():
        page.goto(f'{base}/?state={state_id}', wait_until='networkidle')
        page.wait_for_selector('.status-card')
        check(page.locator('#demo-state').input_value() == state_id, f'{state_id}: select не синхронизирован')
        check(normalize(page.locator('.page-head .pill').inner_text()) == expected['pill'], f'{state_id}: неверный статус в шапке')
        check(normalize(page.locator('.summary__amount').inner_text()) == expected['amount'], f'{state_id}: сумма')
        check(normalize(page.locator('.pay-pill').inner_text()) == expected['pay'], f'{state_id}: оплата')
        check(page.locator('tr.item').count() == 10, f'{state_id}: должно быть 10 позиций')
        overflow = page.evaluate('document.documentElement.scrollWidth - document.documentElement.clientWidth')
        check(overflow <= 0, f'{state_id}/{viewport_name}: горизонтальная прокрутка {overflow}px')

        links = page.locator('[data-invoice-link]')
        if expected['invoice']:
            check(links.count() == 1, f'{state_id}: нет кнопки счёта')
            href = links.first.get_attribute('href')
            check(href.endswith(expected['invoice']), f'{state_id}: ссылка на счёт {href}')
            if viewport_name == 'mobile':
                check(page.locator('.mobile-cta').is_visible(), f'{state_id}: нет мобильной кнопки счёта')
        else:
            check(links.count() == 0, f'{state_id}: счёта быть не должно')
            check(not page.locator('.mobile-cta').is_visible(), f'{state_id}: мобильная кнопка не должна показываться')
    print(f'[ok] {viewport_name}: все 8 состояний проверены')


def run_mobile_checks(page, base):
    """Закреплённая кнопка счёта, цели касания и отсутствие перекрытия подвала на телефоне."""
    page.goto(base, wait_until='networkidle')
    page.wait_for_selector('.mobile-cta:not([hidden])')
    check(page.locator('.mobile-cta').is_visible(), 'на первом экране закреплённая кнопка счёта должна быть видна')

    small = page.evaluate("""() => [...document.querySelectorAll('a[href], button, select')]
        .filter((el) => !el.classList.contains('skip-link') && getComputedStyle(el).display !== 'none' && el.getBoundingClientRect().width > 0)
        .map((el) => { const r = el.getBoundingClientRect(); return { t: (el.innerText || '').trim().replace(/\\s+/g, ' ').slice(0, 24), w: Math.round(r.width), h: Math.round(r.height) }; })
        .filter((t) => t.w < 44 || t.h < 44)""")
    check(not small, f'цели касания меньше 44px: {small}')

    page.locator('#summary [data-invoice-link]').scroll_into_view_if_needed()
    page.evaluate("() => document.querySelector('#summary [data-invoice-link]').scrollIntoView({ block: 'center' })")
    page.wait_for_timeout(350)
    check(not page.locator('.mobile-cta').is_visible(), 'закреплённая кнопка должна скрываться, пока кнопка в карточке итога на экране')
    check(page.locator('#summary [data-invoice-link]').is_visible(), 'кнопка счёта в карточке итога должна быть видна')

    page.evaluate("() => window.scrollTo(0, 0)")
    page.wait_for_timeout(350)
    check(page.locator('.mobile-cta').is_visible(), 'закреплённая кнопка должна возвращаться после прокрутки от карточки итога')

    page.evaluate("() => window.scrollTo(0, document.documentElement.scrollHeight)")
    page.wait_for_timeout(350)
    footer_bottom = page.evaluate("() => Math.round(document.querySelector('.footer__inner').getBoundingClientRect().bottom)")
    bar_top = page.evaluate("() => Math.round(document.querySelector('.mobile-cta').getBoundingClientRect().top)")
    check(footer_bottom <= bar_top, f'подвал перекрыт закреплённой кнопкой: footer bottom {footer_bottom} > bar top {bar_top}')
    print('[ok] mobile: закреплённая кнопка, цели касания ≥44px, подвал не перекрыт')


def run_download_checks(page, base):
    cases = [
        ('processing', 'invoice-DEMO-853933.pdf', '131 786,00'),
        ('offer_ready', 'invoice-DEMO-853933-full.pdf', '141 586,00'),
        ('paid', 'invoice-DEMO-853933-paid.pdf', '141 586,00'),
    ]
    for state_id, filename, total in cases:
        page.goto(f'{base}/?state={state_id}', wait_until='networkidle')
        page.wait_for_selector('[data-invoice-link]')
        link = page.locator('[data-invoice-link]')
        href = link.get_attribute('href')
        response = page.request.get(f'{base}/{href}')
        check(response.status == 200, f'{state_id}: PDF не отдаётся по {href}')
        check('application/pdf' in response.headers.get('content-type', ''), f'{state_id}: неверный Content-Type PDF')
        with page.expect_download() as download_info:
            link.click()
        download = download_info.value
        suggested = download.suggested_filename
        check(suggested.lower().endswith('.pdf'), f'{state_id}: имя файла {suggested}')
        check('Счёт DEMO-853933' in suggested, f'{state_id}: имя файла без названия счёта: {suggested}')
        with tempfile.TemporaryDirectory() as tmp:
            target = os.path.join(tmp, 'invoice.pdf')
            download.save_as(target)
            raw = Path(target).read_bytes()
            check(raw[:5] == b'%PDF-', f'{state_id}: файл не является PDF')
            text = pdf_text(target)
            if text is not None:
                check(total in text, f'{state_id}: в PDF нет суммы {total}')
                check('DEMO-853933' in text, f'{state_id}: в PDF нет номера счёта')
        print(f'[ok] {state_id}: скачан {suggested} ({len(raw)} байт)')


def run_interaction_checks(page, base):
    page.goto(base, wait_until='networkidle')
    page.wait_for_selector('.items-card')
    check(page.locator('#demo-state').input_value() == 'processing', 'по умолчанию должно открываться состояние processing')
    check(normalize(page.locator('.summary__amount').inner_text()) == '131 786 ₽', 'итог по умолчанию')

    rows = page.locator('tr.item')
    check(rows.count() == 10, 'всего строк')
    check(page.locator('tr.item--matched').count() == 9, 'подобрано строк')
    check(page.locator('tr.item--pending').count() == 1, 'ожидает строк')
    pending_text = normalize(page.locator('tr.item--pending').inner_text())
    check('Ожидает подбора' in pending_text, 'у необработанной позиции нет статуса')
    check('не входит в итог' in pending_text, 'не указано, что позиция не входит в итог')
    check('0 ₽' not in pending_text and '0,00' not in pending_text, 'пустая позиция не должна выглядеть бесплатной')
    check('4 шт.' in pending_text, 'количество необработанной позиции')
    check('Тройник DN160/110 45°' in pending_text, 'название необработанной позиции')
    matched_first = normalize(page.locator('tr.item--matched').first.inner_text())
    for fragment in ['Труба НПВХ для наружной канализации SN4 Ду110, 3 м', 'Труба ПВХ Sinikon DN110×3,2 SN4, 3000 мм', 'DEMO-001',
                     '8 шт.', '2 038 ₽', '16 304 ₽', '2–3 рабочих дня после оплаты']:
        check(fragment in matched_first, f'в первой строке нет «{fragment}»')

    page.locator('[data-filter="pending"]').click()
    check(page.locator('tr.item').count() == 1, 'фильтр «Ожидают»')
    page.locator('[data-filter="matched"]').click()
    check(page.locator('tr.item').count() == 9, 'фильтр «Подобраны»')
    page.locator('[data-filter="all"]').click()
    check(page.locator('tr.item').count() == 10, 'фильтр «Все»')

    page.locator('#demo-state').select_option('offer_ready')
    check('state=offer_ready' in page.url, 'состояние не попало в URL')
    check(normalize(page.locator('.summary__amount').inner_text()) == '141 586 ₽', 'итог после переключения')
    check(page.locator('.filters').count() == 0, 'фильтры не нужны, когда все позиции подобраны')
    check(page.locator('.action--required').is_visible(), 'для предложения нужен блок действия')

    page.goto(f'{base}/?state=clarification', wait_until='networkidle')
    check(page.locator('.question').is_visible(), 'нет вопроса менеджера')
    check(page.locator('.action--required a[href^="mailto:"]').count() == 1, 'нет ссылки ответа менеджеру')

    page.goto(f'{base}/?state=unknown', wait_until='networkidle')
    check(page.locator('#demo-state').input_value() == 'processing', 'неизвестное состояние → processing')
    print('[ok] интерактив: фильтры, переключатель, URL, блоки действий')


_AXE_SOURCE = None


def axe_source():
    global _AXE_SOURCE
    if _AXE_SOURCE is None:
        from urllib.request import urlopen
        with urlopen('https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js', timeout=20) as response:
            _AXE_SOURCE = response.read().decode('utf-8')
    return _AXE_SOURCE


def run_axe(page, base, viewport_name):
    try:
        source = axe_source()
    except Exception as exc:  # noqa: BLE001
        print(f'[skip] axe-core недоступен: {str(exc).splitlines()[0]}')
        return
    total = 0
    for state_id in STATES:
        page.goto(f'{base}/?state={state_id}', wait_until='networkidle')
        page.wait_for_selector('.status-card')
        page.add_script_tag(content=source)
        result = page.evaluate("axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa'] } })")
        for item in result.get('violations', []):
            total += 1
            targets = ', '.join(node['target'][0] if node['target'] else '?' for node in item['nodes'][:4])
            print(f"[axe:{viewport_name}/{state_id}] {item['impact']}: {item['id']} — {item['help']} ({targets})")
    check(total == 0, f'axe-core нашёл нарушения: {total}')
    print(f'[ok] {viewport_name}: axe-core не нашёл нарушений WCAG A/AA во всех состояниях')


def main():
    server = http.server.ThreadingHTTPServer(('127.0.0.1', 0), functools.partial(QuietHandler, directory=str(ROOT)))
    port = server.server_address[1]
    base = f'http://127.0.0.1:{port}'
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as p:
            browser = launch(p)
            for name, viewport in [('desktop', {'width': 1440, 'height': 1000}), ('tablet', {'width': 1024, 'height': 900}), ('mobile', {'width': 390, 'height': 844})]:
                context = browser.new_context(viewport=viewport, locale='ru-RU', has_touch=(name == 'mobile'), is_mobile=(name == 'mobile'))
                page = context.new_page()
                console_errors = []
                page.on('console', lambda msg: console_errors.append(msg.text) if msg.type == 'error' else None)
                page.on('pageerror', lambda err: console_errors.append(str(err)))
                run_state_checks(page, base, name)
                run_axe(page, base, name)
                if name == 'desktop':
                    run_interaction_checks(page, base)
                    run_download_checks(page, base)
                if name == 'mobile':
                    run_mobile_checks(page, base)
                check(not console_errors, f'{name}: ошибки в консоли: {console_errors}')
                context.close()
            browser.close()
    finally:
        server.shutdown()
    print('Все проверки пройдены.')


if __name__ == '__main__':
    sys.exit(main())
