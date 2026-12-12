# Турбо Бублик 6.0

**Два пилота. Одна клавиатура и один геймпад. Ещё тринадцать машин на трассе.**

[Скачать для Windows](https://github.com/Rabadan002/turbo-bublik/releases/download/v6.0.0/TurboBublik.exe) · [Автономный HTML](https://github.com/Rabadan002/turbo-bublik/releases/download/v6.0.0/TurboBublik.html) · [Все файлы выпуска](https://github.com/Rabadan002/turbo-bublik/releases/tag/v6.0.0) · [Ролик со звуком](https://github.com/Rabadan002/turbo-bublik/releases/download/v6.0.0/TurboBublik6.mp4)

![Борьба на мосту](previews/v6/duel.jpg)

## От гаража до первого обгона

Скачайте архив или один из двух файлов запуска. Для Windows EXE нужны .NET Desktop Runtime 9 x64 и WebView2. Автономный HTML открывается с диска в современном Edge с WebGL 2. Сервер, регистрация и интернет для заезда не нужны.

Нажмите **J**, чтобы войти в парный гараж. Первый пилот подтверждает готовность **Enter**, второй — **×** или **A**. Норд управляется с клавиатуры, Искра с контроллера. Держите W для разгона. У второго пилота включён детский автогаз. Нажмите Tab в парном гараже для смены зачёта, Y для другой ориентации кадра. Для карьеры нажмите K в главном меню.

| Ночная бухта | Момент на повторе |
|---|---|
| ![Две машины в ночной гонке с предметами](previews/v6/items.jpg) | ![Погоня на повторе](previews/v6/highlight.jpg) |

- 15 вымышленных персонажей, 20 машин, 11 колец и три открытых маршрута. Через L можно загрузить собственную ось дороги и модель здания.
- Личная борьба, общий вызов и командный зачёт пяти троек. Раздельные карьеры на 24 события для одного и двоих.
- 120 шагов физики в секунду, погода, ручная коробка, дрифт, предметы, салон и шесть видов повтора. Музыка и моторы синтезируются на устройстве.
- [Русское руководство](docs/Guide-RU.md), [загрузка GLB и дорог](docs/content6.md), [изменения](CHANGELOG.md), [отчёт об испытаниях](REPORT-6.0.md), [источники](docs/SOURCES-6.0.md).

## Сборка

На Windows x64 установите Node.js 24 с npm и .NET SDK 9 с поддержкой Windows Desktop. Выполните в корне клона команды PowerShell. При первоначальном получении зависимостей нужен интернет или заполненные локальные кэши npm и NuGet.

~~~powershell
npm.cmd ci --ignore-scripts --no-audit --no-fund
npm.cmd run build
dotnet publish desktop/TurboBublik.csproj -c Release -o release
npm.cmd test
node tests/v6/menu.mjs release/TurboBublik.html
node tools/build.mjs --verify
node tests/v6/audit-core.mjs
node tests/v6/audit-ui.mjs
~~~

Первые две сборки дают release/TurboBublik.html и release/TurboBublik.exe с тем же игровым документом внутри. Для браузерных тестов нужен установленный Edge. Сценарий проверки в реальном времени рассчитан на Windows с дисплеем 3840 × 2160.

~~~powershell
./tests/v6/benchmark.ps1 -Folder release -Part primary
./tests/v6/benchmark.ps1 -Folder release -Part inputs
./tests/v6/benchmark.ps1 -Folder release -Part stress
node tests/v6/durability.mjs
~~~

Сценарии выполняются по очереди. Журналы создаются в qa/v6. Инструмент записи запускается командой `node tools/movie6.mjs` после `node tools/build.mjs --verify`. Он использует синтетический ввод и локальный игровой синтезатор. На рабочем столе и в микрофоне запись не ведётся.

## Устройство проекта

Состав и параметры пилотов задаёт [drivers.js](src/drivers.js). Для локальной персонализации на собственной копии замените имена и формы склонения, сохранив 15 индексов, и сделайте свою сетку 5 × 3 в assets/road/portraits.webp. Файл edition.json задаёт имя атласа. Пересоберите HTML и EXE. Не добавляйте личные данные в публичный Git. Готовая страница включает все изображения.

За гонку отвечают [race.js](src/race.js) и [driver-seat.js](src/driver-seat.js). В [view.js](src/view.js) обе камеры используют один мир. Технические пояснения — [физика и ИИ](docs/sim6.md), [графика](docs/views6.md), [звук](docs/audio6.md), [повторы](src/replay.js), [проверки](docs/audit6.md).

Права на оригинальные материалы сохраняются у правообладателей. Отдельная свободная лицензия на собственный код не объявлена. Сведения об авторах и условиях использования компонентов приведены в [реестре](docs/SOURCES-6.0.md), [уведомлениях](assets/licenses/) и [описании моделей](assets/models/credits.md). В архив игры включены тексты лицензий.
