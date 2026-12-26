"""
Генератор учебных PDF-счетов для демо-состояний, где подобраны все 10 позиций.

Базовый счёт для состояния «Подбираем товары» (9 позиций) — приложенный
учебный файл assets/invoices/invoice-DEMO-853933.pdf, он не пересоздаётся.

Запуск (нужны reportlab и шрифты Arial с кириллицей):
    pip install reportlab
    python tools/generate_invoices.py
    python tools/generate_invoices.py --regular /path/Arial.ttf --bold /path/Arial-Bold.ttf

Результат (файлы уже лежат в репозитории, запуск нужен только для изменений):
    assets/invoices/invoice-DEMO-853933-full.pdf   — 10 позиций, не оплачен
    assets/invoices/invoice-DEMO-853933-paid.pdf   — 10 позиций, оплачен
"""
import argparse
import json
from pathlib import Path

from reportlab.lib.colors import HexColor, white
from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parent.parent
INVOICES = ROOT / 'assets' / 'invoices'
INK = HexColor('#16264A')
TEXT = HexColor('#1F2937')
MUTED = HexColor('#667085')
LINE = HexColor('#E3E8EF')
HEAD_BG = HexColor('#E8EEF9')
WARN_BG = HexColor('#FFF1D6')
WARN_BORDER = HexColor('#D9B36A')
WARN_TEXT = HexColor('#4A3410')
SUCCESS = HexColor('#0D7D4D')

PAGE_W, PAGE_H = A4
MARGIN = 40
CONTENT_W = PAGE_W - 2 * MARGIN


def rub(kopecks):
    rubles, cents = divmod(kopecks, 100)
    return f'{rubles:,}'.replace(',', ' ') + f',{cents:02d}'


def wrap(text, font, size, max_width):
    words, lines, current = text.split(), [], ''
    for word in words:
        candidate = f'{current} {word}'.strip()
        if pdfmetrics.stringWidth(candidate, font, size) <= max_width:
            current = candidate
        else:
            lines.append(current)
            current = word
    if current:
        lines.append(current)
    return lines


def draw_invoice(order, items, total_kopecks, paid, out_path):
    c = canvas.Canvas(str(out_path), pagesize=A4)
    c.setTitle(f'Учебный счёт DEMO-853933{" (оплачен)" if paid else ""}')
    c.setAuthor('Учебные материалы')
    c.setSubject('Учебный документ. Вымышленные реквизиты. Не для реальных платежей.')

    def y(top):
        return PAGE_H - top

    payer = order['payer']

    # Заголовок
    c.setFillColor(INK)
    c.setFont('InvoiceBold', 23)
    c.drawString(MARGIN, y(62), 'УЧЕБНЫЙ СЧЁТ')
    c.setFont('InvoiceBold', 9.5)
    c.drawString(MARGIN, y(80), f'DEMO-853933 / Заявка №{order["number"]}')

    if paid:
        badge_w, badge_h = 104, 24
        bx, by = PAGE_W - MARGIN - badge_w, y(78)
        c.setFillColor(SUCCESS)
        c.roundRect(bx, by, badge_w, badge_h, 12, stroke=0, fill=1)
        c.setFillColor(white)
        c.setFont('InvoiceBold', 9.5)
        c.drawCentredString(bx + badge_w / 2, by + 7.5, 'ОПЛАЧЕНО')

    # Предупреждение
    bar_top = 98
    c.setFillColor(WARN_BG)
    c.setStrokeColor(WARN_BORDER)
    c.setLineWidth(0.8)
    c.roundRect(MARGIN, y(bar_top + 28), CONTENT_W, 28, 3, stroke=1, fill=1)
    c.setFillColor(WARN_TEXT)
    c.setFont('InvoiceBold', 9.5)
    c.drawString(MARGIN + 10, y(bar_top + 18), 'ВЫМЫШЛЕННЫЕ ДАННЫЕ. НЕ ДЛЯ РЕАЛЬНЫХ ПЛАТЕЖЕЙ.')

    # Реквизиты
    c.setFillColor(TEXT)
    c.setFont('Invoice', 9.5)
    top = bar_top + 52
    for line in [
        'Поставщик: ООО Учебный поставщик (вымышленная организация).',
        f'Плательщик: {payer["name"]}',
        f'Тестовые ИНН {payer["inn"]} / КПП {payer["kpp"]}',
        f'{payer["address"]} / {payer["email"]}',
        'Банковские реквизиты не указаны: документ учебный.',
    ]:
        c.drawString(MARGIN, y(top), line)
        top += 15.5

    # Таблица
    col_x = [MARGIN, MARGIN + 26, MARGIN + 26 + 293, MARGIN + 26 + 293 + 52, MARGIN + 26 + 293 + 52 + 70]
    col_right = [col_x[1], col_x[2], col_x[3], col_x[4], MARGIN + CONTENT_W]
    headers = ['№', 'Товар поставщика', 'Кол-во', 'Цена, руб.', 'Сумма, руб.']
    table_top = top + 10
    header_h = 26
    c.setFillColor(HEAD_BG)
    c.rect(MARGIN, y(table_top + header_h), CONTENT_W, header_h, stroke=0, fill=1)
    c.setFillColor(TEXT)
    c.setFont('InvoiceBold', 8.8)
    c.drawString(col_x[0] + 6, y(table_top + 17), headers[0])
    c.drawString(col_x[1] + 6, y(table_top + 17), headers[1])
    for i in range(2, 5):
        c.drawRightString(col_right[i] - 6, y(table_top + 17), headers[i])

    row_top = table_top + header_h
    c.setFont('Invoice', 8.8)
    for index, item in enumerate(items, start=1):
        lines = wrap(item['supplierName'], 'Invoice', 8.8, col_right[1] - col_x[1] - 14)
        row_h = max(22, 13 * len(lines) + 9)
        c.setStrokeColor(LINE)
        c.setLineWidth(0.6)
        c.line(MARGIN, y(row_top + row_h), MARGIN + CONTENT_W, y(row_top + row_h))
        c.setFillColor(TEXT)
        c.setFont('InvoiceBold', 8.8)
        c.drawString(col_x[0] + 6, y(row_top + 14), str(index))
        c.setFont('Invoice', 8.8)
        for line_index, line in enumerate(lines):
            c.drawString(col_x[1] + 6, y(row_top + 14 + line_index * 13), line)
        c.drawRightString(col_right[2] - 6, y(row_top + 14), f'{item["quantity"]} {item["unit"]}')
        c.drawRightString(col_right[3] - 6, y(row_top + 14), rub(item['unitPriceKopecks']))
        c.drawRightString(col_right[4] - 6, y(row_top + 14), rub(item['lineTotalKopecks']))
        row_top += row_h

    # Итог
    total_y = row_top + 34
    c.setFillColor(INK)
    c.setFont('InvoiceBold', 14.5)
    c.drawRightString(MARGIN + CONTENT_W, y(total_y), f'Итого к оплате: {rub(total_kopecks)} руб.')
    c.setFillColor(MUTED)
    c.setFont('Invoice', 8.5)
    c.drawString(MARGIN, y(total_y + 18), 'Учебная сумма; отдельное начисление НДС не предусмотрено.')

    status = 'оплачено' if paid else 'не оплачено'
    c.setFillColor(TEXT)
    c.setFont('Invoice', 8.8)
    notes = [
        f'В счёт включены все {len(items)} подобранных позиций заявки №{order["number"]}.',
        f'Сроки отгрузки по каждой позиции приведены в order.json. Статус оплаты: {status}.',
    ]
    note_y = total_y + 42
    for line in notes:
        for wrapped in wrap(line, 'Invoice', 8.8, CONTENT_W):
            c.drawString(MARGIN, y(note_y), wrapped)
            note_y += 13

    # Подвал
    c.setStrokeColor(LINE)
    c.setLineWidth(0.6)
    c.line(MARGIN, 46, PAGE_W - MARGIN, 46)
    c.setFillColor(MUTED)
    c.setFont('Invoice', 8)
    c.drawString(MARGIN, 32, 'Учебный документ / Вымышленные реквизиты / Не для реальных платежей')
    c.drawRightString(PAGE_W - MARGIN, 32, '1')
    c.showPage()
    c.save()


def main():
    parser = argparse.ArgumentParser(description='Генерация учебных PDF-счетов')
    parser.add_argument('--regular', default=r'C:\Windows\Fonts\arial.ttf')
    parser.add_argument('--bold', default=r'C:\Windows\Fonts\arialbd.ttf')
    args = parser.parse_args()

    pdfmetrics.registerFont(TTFont('Invoice', args.regular))
    pdfmetrics.registerFont(TTFont('InvoiceBold', args.bold))

    order = json.loads((ROOT / 'data' / 'order.json').read_text(encoding='utf-8'))
    demo = json.loads((ROOT / 'data' / 'demo.json').read_text(encoding='utf-8'))

    items = []
    for item in order['items']:
        items.append({**item, **demo['extraMatchedItem']} if item['id'] == demo['extraMatchedItem']['id'] else item)
    total = sum(item['lineTotalKopecks'] for item in items)
    if total != demo['fullTotalKopecks']:
        raise SystemExit(f'Сумма {total} не совпадает с demo.fullTotalKopecks {demo["fullTotalKopecks"]}')

    INVOICES.mkdir(parents=True, exist_ok=True)
    draw_invoice(order, items, total, paid=False, out_path=INVOICES / 'invoice-DEMO-853933-full.pdf')
    draw_invoice(order, items, total, paid=True, out_path=INVOICES / 'invoice-DEMO-853933-paid.pdf')
    print(f'Готово: 2 счёта по {len(items)} позиций на {rub(total)} руб.')


if __name__ == '__main__':
    main()
