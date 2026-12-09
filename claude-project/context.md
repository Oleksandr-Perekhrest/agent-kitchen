# agent-kitchen: контекст проекту

Стан на 2026-12-09, плагін 0.5.0. Джерело правди — репозиторії; цей документ лише вказує, з чого почати. Копія лежить у знаннях Claude Project як `agent-kitchen-context.md`.

## Що це

agent-kitchen — система автономної розробки на Claude Code. Мозковий центр (людина + Claude у Claude Project продукту за правилами `templates/brain/guide.md`) пише `product.md`, роадмап і план етапу (`plan.md`) і віддає їх пакетом, який імпортує `/kitchen:init`; кухня (плагін `kitchen`: шеф, кухар, рецензент, хуки, журнал) виконує план без копіпасту між чатами; людина вирішує лише на воротах (`questions.md`) і зливає PR.

## Репозиторії (публічні)

- https://github.com/Oleksandr-Perekhrest/agent-kitchen — плагін, шаблони (`templates/plan.md`, `templates/roadmap.md`, `templates/project/`), тести (`npm test`), рішення (`decisions/`), `DEVELOPMENT.md`, налаштування Claude Project (`claude-project/`).
- https://github.com/Oleksandr-Perekhrest/kitchen-sandbox — тестовий проект: етапи 01-plural-uk (L1), 02-duration і 03-days (L2) пройдено повністю; заплановано 04-relative-time, 05-parse-duration, 06-money (еталонний пакет із цього чату, [0007](../decisions/0007-brain-center-and-packages.md)).

## З чого почати новий чат

1. `git clone https://github.com/Oleksandr-Perekhrest/agent-kitchen.git` і прочитати `DEVELOPMENT.md`, `decisions/README.md`, останнє рішення.
2. Для роботи з пісочницею — також `kitchen-sandbox`, його `docs/roadmap.md` і останній етап у `docs/stages/`.

## Як працюємо

- Конектор GitHub у робочій організації вимкнено: Claude робить зміни у своєму клоні, комітить від імені автора (Oleksandr Perekhrest <olexandrperekhrest@gmail.com>) і віддає `.patch`; автор застосовує ланцюжком, що починається з `test -f <patch> &&`, відкриває PR і зливає.
- Мови: обговорення і рішення — українською; код, промти, плани, граблі, README — англійською.
- Кожна зміна плагіна: тест у `test/`, `npm test`, `claude plugin validate`, підняти `version`, рядок у граблях або запис у рішеннях.
- Версії інструментів і екшенів перевіряти (`git ls-remote`, `npm view`), не брати з пам'яті; не новіші за два тижні.
- Команди для терміналу — без коментарів у рядку; слеш-команди Claude Code — по одній на повідомлення.
- Механіка важливіша за промти: те, що має виконуватися завжди, — хук із тестом.

## Далі

1. **Перевірка guide** (крос-рев'ю): новий Claude Project «kitchen-sandbox» лише з `templates/brain/instructions.md` планує етап 04; його пакет порівнюємо з еталонним у чаті розробки; потім прогін 04–06.
2. `/kitchen:plan <stage>` (план у Claude Code без пакета) і `/kitchen:survey` (опис коду для приватних репо) — за результатами перевірки.
3. Перенести плейбук пет-проектів у `playbook/`.
4. Перший справжній етап Pawspital.
5. Версія Б кухні (зовнішній оркестратор) — коли прогони покажуть межі версії А.
