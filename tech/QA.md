# Проверка tech workspace — 09.12.2026

## Статус

Реализация и локальная проверка подготовлены. Публикация **не выполнена**: GitHub connector отвечает `403 Resource not accessible by integration` на создание дерева; браузер авторизован, но загрузка архива требует выключенного сейчас доступа расширения ChatGPT к file URLs. Пользователю задан вопрос о разрешении. Коммитов и деплоя не заявляем.

Не выполнены: реальный браузерный smoke (Monaco, Pyodide, KaTeX, адаптивность), сборка Docker image, Go runtime и end-to-end Actions / GitHub commits. В текущем shell недоступны сеть/DNS и bind TCP; Docker и Go CLI не найдены. Готовые тесты не равны выполненным тестам.

## Выполнено

- 3 курса, 54 обычные лекции +5 проектов, 190 обычных заданий +5 проектов. Все task/file/checker связи проверены. У каждого кодового задания есть реальные контрактные либо мутационные тесты; d — ручная отметка с рубрикой.
- Python unit: **11/11 PASS**. Проверены цельность комплекта, чистые стартеры, положительная/отрицательная RD проверка, отсутствие зачёта у Run, запрет подменять grader, неверные selector/action, protected/path traversal/oversize файлы и ручные задания.
- JavaScript: **8/8 PASS** (прямой запуск двух test-файлов Node 24.22.3). Проверены сохранность принятой версии после редактирования и reload, merge без потери черновика, отказы неверных backup, сигнал quota error, GitHub conflict retry/merge без записи токена в состояние, отмена worker без влияния на следующий запуск, запрет неполного browser fallback для server tasks и HTTPS URL validation.
- Реальная проверка публичного кода через engine: QA **136/136** ожидаемых исходов (66 обычных задач +2 проекта; reference PASS, clean starter FAIL), RD **108/108** (52 задачи +2 проекта). Итого **244** исхода без ошибок после исправления pytest Failed.
- QA дополнительно через in-process путь, используемый браузерным engine: **136/136** ожидаемых исходов. Это CPython симуляция пути engine, **не** запуск WebAssembly/Pyodide.
- Реальные pytest meta-cases: **11/11** некорректных/слабых suites отвергнуты (zero tests, module/test skip, xfail/xpass, import, baseline, setup/teardown, SystemExit, survived mutations).
- JavaScript modules прошли `node --check`; Python-файлы compile/AST проверены. `scripts/publish.py` без `--apply` выполнил 11 unit checks и не изменил удалённый репозиторий.

Среда фактических Python integration: CPython **3.12.16**, pytest **9.2.0**, NumPy **2.5.4**, pandas **3.0.6**, SciPy **1.18.1**, statsmodels **0.15.0**, HTTPX **0.28.1**, OR-Tools **9.15.6755** (существующая .venv курса). Dockerfile закрепляет другие версии и требует отдельного smoke.

## Исправление, найденное интеграционной проверкой

Первый полный прогон обнаружил 10 QA задач, где авторские тесты корректно находили мутации через `pytest.fail()` / неудачный `pytest.raises`, но новый адаптер не засчитывал `Failed`: этот класс относится к BaseException. Адаптер приведён к исходному контракту checker: в call-фазе разрешены обычные Exception, AssertionError и pytest Failed; collection/setup/teardown, skip/xfail, наборы с другими node IDs и process-control exceptions не считаются обнаружением дефекта. Повторный QA и in-process QA завершились без ошибок.

## Следующие проверки после разблокировки доступа

1. Опубликовать `tech/` и `.github/workflows/tech-runner.yml`, дождаться Pages deployment.
2. Открыть страницу и проверить домашнюю, все три маршрута, редактор/файлы, формулы, fullscreen, клавиши, узкий экран, сохранение/reload, reference PASS / starter FAIL, stop.
3. Дождаться `tests/smoke_docker.py`: подготовлены **26 ожидаемых исходов**, включая Go, CP-SAT, async, QA mutation и проекты; пока не запускались.
4. Проверить dispatch → result → commit → restore, затем подтвердить фактическую доступность URL. Для подключения сайта нужен пользовательский GitHub token в его настройках; токены в чат/код не помещаются.

Создание интерфейса и выполнение тестов агентом не являются прохождением курсов учеником. Никакие имеющиеся student-файлы исходных курсов не изменялись.
