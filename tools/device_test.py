"""
Аудит прототипа на подключённом Android-устройстве (реальный Chrome по CDP).

Подготовка:
    adb devices                      # устройство должно быть в состоянии device
    adb forward tcp:9222 localabstract:chrome_devtools_remote
    # в Chrome на устройстве открыть https://dimlernovikden.github.io/buyer-cabinet/
    pip install playwright
    python tools/device_test.py [--url URL] [--port 9222] [--shots DIR]

Скрипт для каждого из 8 состояний проверяет: горизонтальную прокрутку, вылезающие
за экран элементы, обрезанный текст, размеры целей касания (≥44 px), шрифты <11 px,
и запускает axe-core (WCAG 2.0/2.1/2.2 A/AA). Кэш браузера отключается через CDP,
чтобы проверить свежую версию сайта.
"""
import argparse
import json
import urllib.request
from pathlib import Path

from playwright.sync_api import sync_playwright

STATES = ['received', 'processing', 'clarification', 'offer_ready', 'paid', 'shipped', 'completed', 'cancelled']
AXE_URL = 'https://cdn.jsdelivr.net/npm/axe-core@4.10.2/axe.min.js'

METRICS_JS = r"""
() => {
  const vw = document.documentElement.clientWidth;
  const vh = window.innerHeight;
  const visible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const describe = (el) => el.tagName.toLowerCase() + (el.id ? '#' + el.id : '')
    + (typeof el.className === 'string' && el.className.trim() ? '.' + el.className.trim().split(/\s+/).join('.') : '');
  const skip = (el) => el.closest('.sr-only, .skip-link, #announcer');

  const offenders = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || skip(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.right > vw + 1.5 || r.left < -1.5) { offenders.push(describe(el)); if (offenders.length >= 6) break; }
  }
  const clipped = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || skip(el) || el.clientWidth <= 1) continue;
    const cs = getComputedStyle(el);
    const hides = cs.overflowX === 'hidden' || cs.overflow === 'hidden' || cs.textOverflow === 'ellipsis';
    if (hides && el.scrollWidth > el.clientWidth + 1 && el.textContent.trim()) clipped.push(describe(el));
  }
  const smallTargets = [];
  let targetsCount = 0;
  for (const el of document.querySelectorAll('a[href], button, select, [role="button"]')) {
    if (!visible(el) || el.classList.contains('skip-link')) continue;
    targetsCount += 1;
    const r = el.getBoundingClientRect();
    if (r.width < 44 || r.height < 44) {
      smallTargets.push(`${describe(el)} «${(el.innerText || '').trim().replace(/\s+/g, ' ').slice(0, 24)}» ${Math.round(r.width)}×${Math.round(r.height)}`);
    }
  }
  const tiny = [];
  for (const el of document.querySelectorAll('body *')) {
    if (!visible(el) || skip(el)) continue;
    const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
    if (hasText && parseFloat(getComputedStyle(el).fontSize) < 11) tiny.push(describe(el));
  }
  const top = (sel) => {
    const el = document.querySelector(sel);
    if (!el || !visible(el)) return null;
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top + window.scrollY), fullyInFirstScreen: r.bottom <= vh };
  };
  return {
    viewport: `${vw}×${vh} CSS px @${devicePixelRatio}x`,
    overflow: document.documentElement.scrollWidth - vw,
    offenders, clipped, smallTargets, targetsCount, tiny,
    pill: document.querySelector('.page-head .pill')?.innerText.replace(/\u00a0/g, ' ').trim(),
    amount: document.querySelector('.summary__amount')?.innerText.replace(/\u00a0/g, ' ').trim(),
    payment: document.querySelector('.pay-pill')?.innerText.trim(),
    rows: document.querySelectorAll('tr.item').length,
    matched: document.querySelectorAll('tr.item--matched').length,
    pending: document.querySelectorAll('tr.item--pending').length,
    invoice: document.querySelector('[data-invoice-link]')?.getAttribute('href') || null,
    firstScreen: { statusTitle: top('.status-title'), statusNext: top('.status-next'), summary: top('.summary'), amount: top('.summary__amount') },
  };
}
"""


def load_axe():
    try:
        with urllib.request.urlopen(AXE_URL, timeout=30) as response:
            return response.read().decode('utf-8')
    except Exception as exc:  # noqa: BLE001
        print(f'[skip] axe-core недоступен: {str(exc).splitlines()[0]}')
        return None


def main():
    parser = argparse.ArgumentParser(description='Аудит вёрстки на подключённом Android-устройстве через CDP')
    parser.add_argument('--url', default='https://dimlernovikden.github.io/buyer-cabinet')
    parser.add_argument('--port', type=int, default=9222)
    parser.add_argument('--shots', default='', help='папка для скриншотов состояний (необязательно)')
    args = parser.parse_args()

    axe = load_axe()
    shots = Path(args.shots) if args.shots else None
    if shots:
        shots.mkdir(parents=True, exist_ok=True)
    failures = 0

    with sync_playwright() as p:
        browser = p.chromium.connect_over_cdp(f'http://127.0.0.1:{args.port}', timeout=20000)
        ctx = browser.contexts[0]
        page = ctx.pages[0]
        cdp = ctx.new_cdp_session(page)
        cdp.send('Network.enable')
        cdp.send('Network.setCacheDisabled', {'cacheDisabled': True})
        console_errors = []
        page.on('console', lambda m: console_errors.append(m.text) if m.type == 'error' else None)
        page.on('pageerror', lambda e: console_errors.append(str(e)))

        print('Устройство:', json.dumps(page.evaluate("() => ({ua: navigator.userAgent, screen: [screen.width, screen.height], dpr: devicePixelRatio, pointerCoarse: matchMedia('(pointer: coarse)').matches})"), ensure_ascii=False))

        for state in STATES:
            page.goto(f'{args.url}/?state={state}', wait_until='networkidle')
            page.wait_for_selector('.status-card')
            page.wait_for_timeout(350)
            m = page.evaluate(METRICS_JS)
            violations = []
            if axe:
                page.add_script_tag(content=axe)
                result = page.evaluate("axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a','wcag2aa','wcag21aa','wcag22aa'] } })")
                violations = [f"{v['impact']}:{v['id']}" for v in result.get('violations', [])]
            ok = m['overflow'] == 0 and not m['offenders'] and not m['clipped'] and not m['smallTargets'] and not m['tiny'] and not violations
            failures += 0 if ok else 1
            print(f"[{'OK' if ok else 'FAIL'}] {state:13} {m['viewport']} overflow={m['overflow']} rows={m['rows']} (matched {m['matched']}, pending {m['pending']}) targets<44={len(m['smallTargets'])}/{m['targetsCount']} clipped={len(m['clipped'])} tiny={len(m['tiny'])} axe={len(violations)}")
            print(f"       «{m['pill']}» · {m['amount']} · оплата: {m['payment']} · счёт: {m['invoice']}")
            for key in ('offenders', 'clipped', 'smallTargets', 'tiny'):
                if m[key]:
                    print(f'       {key}: {m[key][:6]}')
            if violations:
                print(f'       axe: {violations}')
            if state == 'processing':
                print(f"       первый экран: {m['firstScreen']}")
            if shots:
                page.screenshot(path=str(shots / f'device-{state}.png'))

        if console_errors:
            failures += 1
            print('Ошибки консоли:', console_errors)
        else:
            print('Ошибки консоли: нет')
        browser.close()

    print('Итог:', 'все проверки пройдены' if failures == 0 else f'есть замечания: {failures}')
    return 1 if failures else 0


if __name__ == '__main__':
    raise SystemExit(main())
