# STOCK · Warehouse Management

STOCK helps small warehouse teams coordinate picking, check received quantities and resolve issues. Managers assign tasks and review financial charts. Warehouse workers can check their queue, confirm a pick and contact a supervisor from their phone. The interface is in Russian and supports light and dark themes.

| Edition | How to try it | Where data lives |
| --- | --- | --- |
| Browser demo | Download the project and open `docs/index.html` | In your browser |
| Team server | With Node.js 24+, run `cd server` and `node stock.mjs show`, then open http://127.0.0.1:8080 | In a shared SQLite database |

To try the server demo, sign in as `pavel` (manager), `lena` (deputy manager) or `mira` (warehouse worker). The demo password is `stock2026`.

## По-русски

STOCK — приложение для небольшого склада. Руководитель распределяет задания и сверяет результаты приёмки. Кладовщик видит очередь, отмечает сборку и обращается за помощью. Кабинеты адаптированы для ПК и телефона.

## Что внутри

- `docs/` — интерактивная витрина для GitHub Pages.
- `server/` — приложение с общей базой SQLite, авторизацией и тремя ролями.

## Попробовать за минуту

Откройте `docs/index.html` в браузере. Используйте «Войти как кладовщик», подтвердите сборку WB и переключитесь на руководителя. В разделе «Приёмка» укажите фактическое количество. Для финансовой сводки откройте главную панель. Светлая и тёмная темы переключаются в шапке.

Учебные данные сохраняются в браузере. Для совместной работы с разных устройств используется серверный вариант.

Для публикации демо выберите папку `/docs` источником GitHub Pages. Для команд ниже перейдите в `server/`.

## Запуск сервера

Нужен Node.js 24+. Внешние пакеты устанавливать не требуется.

```sh
node stock.mjs show
```

Откройте http://127.0.0.1:8080. Учебные аккаунты: `pavel` (руководитель), `lena` (заместитель), `mira` (кладовщик). Общий демонстрационный пароль — `stock2026`. При повторном запуске данные сохраняются.

Для показа по доверенной Wi-Fi сети на Windows запустите в PowerShell:

```powershell
$env:STOCK_HOST="0.0.0.0"
node stock.mjs show
```

Откройте на телефоне адрес ПК из окна сервера. База SQLite рядом с программой содержит рабочие записи и учётные данные. Используйте учебные аккаунты только для демонстрации. Для пустой базы распакуйте проект в отдельную папку, создайте сотрудников командами `node stock.mjs add boss chief "Руководитель"` и `node stock.mjs add worker picker "Кладовщик"`, затем запустите `node stock.mjs serve`. Пароли выводятся при создании.
