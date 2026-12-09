# agent-kitchen: контекст проекту

Стан на 2026-12-09, плагін 0.4.1. Джерело правди — репозиторії; цей документ лише вказує, з чого почати. Копія лежить у знаннях Claude Project як `agent-kitchen-context.md`.

## Що це

agent-kitchen — система автономної розробки на Claude Code. Мозковий центр (людина + Claude) пише роадмап і план етапу (`plan.md`); кухня (плагін `kitchen`: шеф, кухар, рецензент, хуки, журнал) виконує план без копіпасту між чатами; людина вирішує лише на воротах (`questions.md`) і зливає PR.

## Репозиторії (публічні)

- https://github.com/Oleksandr-Perekhrest/agent-kitchen — плагін, шаблони (`templates/plan.md`, `templates/roadmap.md`, `templates/project/`), тести (`npm test`), рішення (`decisions/`), `DEVELOPMENT.md`, налаштування Claude Project (`claude-project/`).
- https://github.com/Oleksandr-Perekhrest/kitchen-sandbox — тестовий проект: етапи 01-plural-uk (L1), 02-duration і 03-days (L2) пройдено повністю; роадмап вичерпано.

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

1. **Мозковий центр** (окремий чат): де і як пишуться роадмап і плани, як план і рядок роадмапу потрапляють у репозиторій без патчів. Варіанти: Claude Project на продукт, що читає `docs/roadmap.md`; скіл `/kitchen:plan <stage>` у Claude Code; обидва.
2. Перший справжній етап Pawspital.
3. Версія Б кухні (зовнішній оркестратор) — коли прогони покажуть межі версії А.
