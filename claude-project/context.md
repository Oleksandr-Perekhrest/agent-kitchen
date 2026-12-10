# agent-kitchen: контекст проекту

Стан на 2026-12-10, плагін 0.6.0. Джерело правди — репозиторії; цей документ лише вказує, з чого почати. Копія лежить у знаннях Claude Project як `agent-kitchen-context.md`.

## Що це

agent-kitchen — система автономної розробки на Claude Code. Мозковий центр (людина + Claude у Claude Project продукту за правилами `templates/brain/guide.md`) пише `product.md`, роадмап і план етапу (`plan.md`) і віддає їх пакетом, який імпортує `/kitchen:init`; кухня (плагін `kitchen`: шеф, кухар, рецензент, хуки, журнал) виконує план без копіпасту між чатами; людина вирішує лише на воротах (`questions.md`) і зливає PR.

## Репозиторії (публічні)

- https://github.com/Oleksandr-Perekhrest/agent-kitchen — плагін, шаблони (`templates/plan.md`, `templates/roadmap.md`, `templates/project/`), тести (`npm test`), рішення (`decisions/`), історія змін (`CHANGELOG.md`), аналізи з усіх чатів (`analysis/`), `DEVELOPMENT.md`, налаштування Claude Project (`claude-project/`).
- https://github.com/Oleksandr-Perekhrest/kitchen-sandbox — тестовий проект: етапи 01-plural-uk (L1), 02-duration і 03-days (L2) пройдено повністю; 04-relative-time і 05-parse-duration (L2) пройшли за новою схемою «пакет мозку → `/kitchen:init` → кухня» ([0008](../decisions/0008-after-merge-and-ad-hoc-checks.md)); далі 06-money, перший прогін на L3.

## З чого почати новий чат

1. `git clone https://github.com/Oleksandr-Perekhrest/agent-kitchen.git` і прочитати `DEVELOPMENT.md`, `decisions/README.md`, останнє рішення, `CHANGELOG.md` (верхні записи) і `analysis/README.md`.
2. Для роботи з пісочницею — також `kitchen-sandbox`, його `docs/roadmap.md` і останній етап у `docs/stages/`.

## Як працюємо

- Конектор GitHub у робочій організації вимкнено: Claude робить зміни у своєму клоні, комітить від імені автора (Oleksandr Perekhrest <olexandrperekhrest@gmail.com>) і віддає `.patch`; автор застосовує ланцюжком, що починається з `test -f <patch> &&`, відкриває PR і зливає.
- Мови: обговорення і рішення — українською; код, промти, плани, граблі, README — англійською.
- Кожна зміна плагіна: тест у `test/`, `npm test`, `claude plugin validate`, підняти `version`, рядок у граблях або запис у рішеннях.
- Версії інструментів і екшенів перевіряти (`git ls-remote`, `npm view`), не брати з пам'яті; не новіші за два тижні.
- Команди для терміналу — без коментарів у рядку; слеш-команди Claude Code — по одній на повідомлення.
- Механіка важливіша за промти: те, що має виконуватися завжди, — хук із тестом.
- Після кожного патча, що змінює плагін, — коротка інструкція оновлення: 1) `/plugin marketplace update agent-kitchen`; 2) `/plugin` → `kitchen`: перевірити версію, якщо стара — Update now; 3) `/reload-plugins`.
- Кожна версія плагіна — запис у `CHANGELOG.md` по частинах (мозок, шеф, кухар, рецензент, хуки, kitchen-log і звіти, шаблони, репозиторій).
- Знахідки будь-якого чату (налаштування, мозок, патчі) — у `analysis/` патчем, з рядком в індексі й зведенні; копія в знаннях проекту лише для передачі між чатами.

## Далі

1. **Прогін 06-money на 0.6.0** (перший L3): перевірити `Approve` у вікні мержу (`main` після мержу чистий), відсутність запитів дозволу від ad-hoc перевірок.
2. Кольори рядка стану (F1) — окремим патчем, після перевірки документації Claude Code.
3. `/kitchen:plan <stage>` (план у Claude Code без пакета) і `/kitchen:survey` (опис коду для приватних репо).
4. Перенести плейбук пет-проектів у `playbook/`.
5. Перший справжній етап Pawspital.
6. Версія Б кухні (зовнішній оркестратор) — коли прогони покажуть межі версії А.
