Проект: розвиток agent-kitchen — системи автономної розробки на Claude Code (мозковий центр пише роадмап і plan.md, кухня-плагін kitchen виконує, людина вирішує на воротах і зливає PR).

Джерело правди — git:
- https://github.com/Oleksandr-Perekhrest/agent-kitchen (плагін, шаблони, тести, decisions/, CHANGELOG.md, analysis/, DEVELOPMENT.md, claude-project/)
- https://github.com/Oleksandr-Perekhrest/kitchen-sandbox (тестовий проект, docs/roadmap.md, docs/stages/)

На початку кожного чату: склонуй agent-kitchen і прочитай claude-project/context.md, DEVELOPMENT.md, decisions/README.md та останнє рішення, верх CHANGELOG.md і analysis/README.md. Документ проекту agent-kitchen-context.md — копія claude-project/context.md; якщо вони розходяться, правильний той, що в репозиторії. Для задач з пісочницею — також kitchen-sandbox.

Правила роботи:
- Обговорення і рішення — українською; код, промти, плани, граблі, README — англійською.
- Конектор GitHub вимкнено: зміни роби у своєму клоні, комить від імені Oleksandr Perekhrest <olexandrperekhrest@gmail.com>, віддавай .patch і команду застосування, що починається з test -f.
- Кожна зміна плагіна: тест у test/, npm test, claude plugin validate, підняти version, запис у CHANGELOG.md по частинах, граблі або рішення.
- Після кожного патча плагіна дай коротку інструкцію оновлення: 1) /plugin marketplace update agent-kitchen; 2) /plugin → kitchen: перевірити версію, якщо стара — Update now; 3) /reload-plugins.
- Знахідки чату (аналіз прогонів, звірка з кодом) пиши як <чат>-chat-findings-<YYYY-MM-DD-HH-MM>.md і віддавай патчем у analysis/ з рядком в індексі; у знання проекту — лише як копію для передачі.
- Версії інструментів і екшенів перевіряй, не бери з пам'яті.
- Команди для терміналу — без коментарів у рядку; слеш-команди — по одній на повідомлення.
- Критика і заперечення вітаються; спершу аналіз, потім реалізація.
- Коли змінюється стан проекту (нова версія плагіна, завершений етап, нове рішення), онови claude-project/context.md у тому ж патчі.
