(async () => {
    const SCRIPT_NAME = "Расставить категорию из таблицы";
    const GAME_CATEGORY_TASKS = __GAME_CATEGORY_TASKS__;
    const CATEGORY_NAMES = Array.from(new Set(GAME_CATEGORY_TASKS.flatMap((task) => task.categories || [])));
    const TARGET_GAME_NAMES = GAME_CATEGORY_TASKS.map((task) => task.name);
    const MATCH_BY_NAME_LIST = true;

    const CONFIG = {
        afterEditClick: 400,
        afterCategoryClick: 250,
        afterSubmit: 800,
        afterScroll: 600,
        afterFilterToggle: 600,
        afterSearchInput: 250,
        afterSearch: 1800,
        scrollStepRatio: 0.75,
        bottomChecksLimit: 6,
        waitTimeout: 15000,
        maxAttemptsPerRow: 3
    };

    if (window.categoryFromTableRunner?.running) {
        console.warn(`${SCRIPT_NAME} уже работает. Второй экземпляр не запущен.`);
        return;
    }

    const runner = {
        running: true,
        processed: new Set(),
        attempts: new Map(),
        successCount: 0,
        errorCount: 0,
        skippedCount: 0,
        missingCategories: [],
        notFoundNames: [],
        stopRequested: false,
        stop() {
            this.stopRequested = true;
            console.warn(`⛔ ${SCRIPT_NAME} остановлен`);
        }
    };

    window.categoryFromTableRunner = runner;

    class StopRequested extends Error {
        constructor() {
            super("Stop requested");
            this.name = "StopRequested";
        }
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    function assertNotStopped() {
        if (runner.stopRequested) {
            throw new StopRequested();
        }
    }

    async function waitFor(getter, timeout = CONFIG.waitTimeout, message = "Ожидание элемента превысило таймаут") {
        const startedAt = Date.now();
        let lastError = null;

        while (Date.now() - startedAt < timeout) {
            assertNotStopped();

            try {
                const value = await getter();
                if (value) {
                    return value;
                }
            } catch (error) {
                lastError = error;
            }

            await sleep(100);
        }

        const details = lastError ? ` Последняя ошибка: ${lastError.message || String(lastError)}` : "";
        throw new Error(`${message}.${details}`);
    }

    function normalizeText(value) {
        return String(value || "").replace(/\s+/g, " ").trim();
    }

    function normalizeName(value) {
        return normalizeText(value).toLocaleLowerCase();
    }

    function isVisible(element) {
        return Boolean(
            element &&
            (
                element.offsetWidth ||
                element.offsetHeight ||
                element.getClientRects().length
            )
        );
    }

    function isDisabled(element) {
        return Boolean(
            !element ||
            element.disabled ||
            element.getAttribute("disabled") !== null ||
            element.getAttribute("aria-disabled") === "true"
        );
    }

    function fullClick(element) {
        if (!element) {
            throw new Error("Нельзя нажать на пустой элемент.");
        }

        element.scrollIntoView({ block: "center", inline: "center" });
        if (typeof element.focus === "function") {
            try {
                element.focus({ preventScroll: true });
            } catch (_error) {
                element.focus();
            }
        }

        const rect = element.getBoundingClientRect();
        const eventOptions = {
            bubbles: true,
            cancelable: true,
            view: window,
            button: 0,
            clientX: rect.left + rect.width / 2,
            clientY: rect.top + rect.height / 2
        };

        for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
            const EventClass = type.startsWith("pointer") && window.PointerEvent ? PointerEvent : MouseEvent;
            element.dispatchEvent(new EventClass(type, {
                ...eventOptions
            }));
        }

        if (typeof element.click === "function") {
            element.click();
        } else {
            element.dispatchEvent(new MouseEvent("click", eventOptions));
        }
    }

    function setNativeInputValue(input, value) {
        const prototype = input instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

        if (descriptor && descriptor.set) {
            descriptor.set.call(input, value);
        } else {
            input.value = value;
        }

        input.dispatchEvent(new Event("input", { bubbles: true }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter" }));
    }

    function getVerticalViewport() {
        return (
            document.querySelector(".ag-body-viewport") ||
            document.querySelector(".ag-center-cols-viewport")
        );
    }

    function getHorizontalViewport() {
        return (
            document.querySelector(".ag-body-horizontal-scroll-viewport") ||
            document.querySelector(".ag-body-viewport") ||
            document.querySelector(".ag-center-cols-viewport")
        );
    }

    async function scrollGridLeft() {
        const viewport = await waitFor(
            () => getHorizontalViewport(),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для горизонтальной прокрутки"
        );

        viewport.scrollLeft = 0;
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
        await sleep(CONFIG.afterScroll);
    }

    async function scrollGridRight() {
        const viewport = await waitFor(
            () => getHorizontalViewport(),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для горизонтальной прокрутки"
        );

        viewport.scrollLeft = viewport.scrollWidth;
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
        await sleep(CONFIG.afterScroll);
    }

    async function ensureFiltersOpen() {
        const showFiltersButton = Array.from(document.querySelectorAll("button"))
            .find((button) => {
                return (
                    isVisible(button) &&
                    !isDisabled(button) &&
                    normalizeText(button.textContent).includes("Show Filters")
                );
            });

        if (showFiltersButton) {
            fullClick(showFiltersButton);
            await sleep(CONFIG.afterFilterToggle);
        }
    }

    function findGameNameInput() {
        const acceptedLabels = new Set(["Game Name", "Name", "Game"]);
        const containers = Array.from(document.querySelectorAll(".input-container"));

        for (const container of containers) {
            const hasGameNameLabel = Array.from(container.querySelectorAll(".label-text")).some((label) => {
                return acceptedLabels.has(normalizeText(label.textContent));
            });

            if (!hasGameNameLabel) {
                continue;
            }

            const input = container.querySelector('input.ant-input[type="text"], input.ant-input');
            if (input && isVisible(input)) {
                return input;
            }
        }

        return null;
    }

    function findSearchButton() {
        return Array.from(document.querySelectorAll("button")).find((button) => {
            const hasSearchIcon = Boolean(button.querySelector('[role="img"][aria-label="search"]'));
            return (
                hasSearchIcon &&
                normalizeText(button.textContent) === "Search" &&
                isVisible(button) &&
                !isDisabled(button)
            );
        }) || null;
    }

    async function performSearch(gameName) {
        await ensureFiltersOpen();

        const input = await waitFor(
            () => findGameNameInput(),
            CONFIG.waitTimeout,
            "Поле Game Name для поиска не найдено"
        );

        setNativeInputValue(input, "");
        await sleep(100);
        setNativeInputValue(input, gameName);
        await sleep(CONFIG.afterSearchInput);

        const searchButton = await waitFor(
            () => findSearchButton(),
            CONFIG.waitTimeout,
            "Кнопка Search не найдена"
        );

        fullClick(searchButton);
        console.log(`Поиск: ${gameName}`);
        await sleep(CONFIG.afterSearch);
    }

    function getRowGameId(row) {
        return normalizeText(row.querySelector('[col-id="id"] .ag-cell-value')?.textContent);
    }

    function getRowGameName(row) {
        return normalizeText(row.querySelector('[col-id="name"] .ag-cell-value')?.textContent) || "(без названия)";
    }

    function getRowProviderName(row) {
        return normalizeText(row.querySelector('[col-id="providerNames"] .ag-cell-value')?.textContent);
    }

    function getTaskProviders(task) {
        const providers = [];
        const seen = new Set();
        const rawProviders = [
            task && task.provider,
            ...(Array.isArray(task && task.providers) ? task.providers : [])
        ];

        for (const provider of rawProviders) {
            const value = normalizeText(provider);
            const key = normalizeName(value);
            if (!value || seen.has(key)) {
                continue;
            }

            seen.add(key);
            providers.push(value);
        }

        return providers;
    }

    function providerNameMatches(actualProvider, expectedProvider) {
        const actual = normalizeName(actualProvider);
        const expected = normalizeName(expectedProvider);
        if (!expected) {
            return true;
        }
        if (!actual) {
            return false;
        }
        if (actual === expected) {
            return true;
        }

        return actual
            .split(/[,;|/]+/)
            .map((item) => normalizeName(item))
            .filter(Boolean)
            .includes(expected);
    }

    function rowProviderMatchesTask(rowInfo, task) {
        const providers = getTaskProviders(task);
        if (!providers.length) {
            return true;
        }

        return providers.some((provider) => providerNameMatches(rowInfo.provider, provider));
    }

    function getRowKey(row) {
        const rowId = normalizeText(row.getAttribute("row-id"));
        const gameId = getRowGameId(row);
        const rowIndex = normalizeText(row.getAttribute("row-index"));

        if (rowId) {
            return `row-id:${rowId}`;
        }
        if (gameId) {
            return `game-id:${gameId}`;
        }
        if (rowIndex) {
            return `row-index:${rowIndex}`;
        }

        return `text:${normalizeText(row.textContent).slice(0, 160)}`;
    }

    function findEditButtonInRow(row) {
        const editIcon = Array.from(row.querySelectorAll('span[role="img"][aria-label="edit"]'))
            .find((icon) => isVisible(icon));
        const button = editIcon?.closest("button") || null;

        if (!button || !isVisible(button) || isDisabled(button)) {
            return null;
        }

        return button;
    }

    function getVisibleRows() {
        return Array.from(document.querySelectorAll('[role="row"][row-index]'))
            .filter(isVisible)
            .map((row) => {
                const editButton = findEditButtonInRow(row);
                if (!editButton) {
                    return null;
                }

                return {
                    row,
                    editButton,
                    key: getRowKey(row),
                    name: getRowGameName(row),
                    provider: getRowProviderName(row)
                };
            })
            .filter(Boolean);
    }

    function getVisibleNamedRows() {
        return Array.from(document.querySelectorAll('[role="row"][row-index]'))
            .filter(isVisible)
            .map((row) => {
                const name = getRowGameName(row);
                if (!name || name === "(без названия)") {
                    return null;
                }

                return {
                    row,
                    key: getRowKey(row),
                    name,
                    provider: getRowProviderName(row)
                };
            })
            .filter(Boolean);
    }

    function findVisibleRowByKey(key) {
        return getVisibleRows().find((item) => item.key === key) || null;
    }

    function findNamedRowByTask(task) {
        const target = normalizeName(task.name);
        return getVisibleNamedRows().find((rowInfo) => {
            return normalizeName(rowInfo.name) === target && rowProviderMatchesTask(rowInfo, task);
        }) || null;
    }

    async function findEditableRowForNamedRow(namedRow) {
        await scrollGridRight();

        const editableRow = await waitFor(
            () => {
                const byKey = findVisibleRowByKey(namedRow.key);
                if (byKey) {
                    return {
                        ...byKey,
                        name: namedRow.name
                    };
                }

                return getVisibleRows().find((rowInfo) => {
                    return normalizeName(rowInfo.name) === normalizeName(namedRow.name) && rowProviderMatchesTask(rowInfo, namedRow);
                }) || null;
            },
            CONFIG.waitTimeout,
            `Кнопка редактирования категорий не найдена для "${namedRow.name}"`
        );

        return {
            ...editableRow,
            name: namedRow.name
        };
    }

    function getVisibleModalContent() {
        return Array.from(document.querySelectorAll(".ant-modal-content"))
            .filter(isVisible)
            .at(-1) || null;
    }

    function formatCategoryList() {
        return CATEGORY_NAMES.join(", ");
    }

    function findCategoryTag(modal, categoryName) {
        return Array.from(modal.querySelectorAll("span.ant-tag.ant-tag-checkable, .ant-tag-checkable"))
            .find((tag) => isVisible(tag) && normalizeText(tag.textContent) === categoryName) || null;
    }

    async function waitForCategoryTag(modal, categoryName, timeout = 1200) {
        const startedAt = Date.now();

        while (Date.now() - startedAt < timeout) {
            assertNotStopped();
            const tag = findCategoryTag(modal, categoryName);
            if (tag) {
                return tag;
            }
            await sleep(100);
        }

        return null;
    }

    function findSubmitButton(modal) {
        return Array.from(modal.querySelectorAll("button.ant-btn.ant-btn-primary, button"))
            .find((button) => {
                return normalizeText(button.textContent) === "Submit" && isVisible(button) && !isDisabled(button);
            }) || null;
    }

    function findCancelButton(modal) {
        return Array.from(modal.querySelectorAll(".ant-modal-footer button"))
            .find((button) => {
                return normalizeText(button.textContent) === "Cancel" && isVisible(button) && !isDisabled(button);
            }) || null;
    }

    async function closeOpenModal() {
        const modal = getVisibleModalContent();
        if (!modal) {
            return;
        }

        const root = modal.closest(".ant-modal") || modal;
        const closeButton = root.querySelector(".ant-modal-close");
        const cancelButton = findCancelButton(modal);

        if (closeButton && isVisible(closeButton) && !isDisabled(closeButton)) {
            fullClick(closeButton);
        } else if (cancelButton) {
            fullClick(cancelButton);
        } else {
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
            document.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", code: "Escape", bubbles: true }));
        }

        await waitFor(
            () => !document.body.contains(modal) || !isVisible(modal),
            CONFIG.waitTimeout,
            "Модальное окно не закрылось"
        ).catch(() => {});
    }

    async function openCategoriesModal(rowInfo) {
        rowInfo.row.scrollIntoView({ block: "center", inline: "center" });
        await sleep(CONFIG.afterEditClick);

        const refreshed = findVisibleRowByKey(rowInfo.key) || rowInfo;
        const editButton = refreshed.editButton;

        if (!editButton || !isVisible(editButton) || isDisabled(editButton)) {
            throw new Error("Кнопка редактирования категорий недоступна.");
        }

        fullClick(editButton);
        const modal = await waitFor(
            () => getVisibleModalContent(),
            CONFIG.waitTimeout,
            "Модальное окно Select Categories не появилось"
        );

        await sleep(CONFIG.afterEditClick);
        return modal;
    }

    async function processRow(rowInfo) {
        const gameName = rowInfo.name;
        const categoryNames = rowInfo.categories && rowInfo.categories.length ? rowInfo.categories : CATEGORY_NAMES;
        console.log(`▶ Обработка: ${gameName}. Категории: ${categoryNames.join(", ")}`);

        const modal = await openCategoriesModal(rowInfo);

        for (const categoryName of categoryNames) {
            const tag = await waitForCategoryTag(modal, categoryName);
            if (!tag) {
                runner.missingCategories.push({
                    rowKey: rowInfo.key,
                    name: gameName,
                    category: categoryName
                });
                console.warn(`⚠ Категория ${categoryName} не найдена: ${gameName}. Пропускаю её.`);
                continue;
            }

            if (tag.classList.contains("ant-tag-checkable-checked")) {
                console.log(`ℹ ${categoryName} уже выбран: ${gameName}`);
            } else {
                fullClick(tag);
                await waitFor(
                    () => findCategoryTag(modal, categoryName)?.classList.contains("ant-tag-checkable-checked"),
                    CONFIG.waitTimeout,
                    `Категория ${categoryName} не стала выбранной`
                );
                await sleep(CONFIG.afterCategoryClick);
            }
        }

        const submitButton = await waitFor(
            () => findSubmitButton(modal),
            CONFIG.waitTimeout,
            "Кнопка Submit не найдена"
        );

        fullClick(submitButton);
        await waitFor(
            () => !document.body.contains(modal) || !isVisible(modal),
            CONFIG.waitTimeout,
            "Модальное окно не закрылось после Submit"
        );

        await sleep(CONFIG.afterSubmit);
        runner.processed.add(rowInfo.key);
        runner.successCount += 1;
        console.log(`✅ Готово: ${gameName}`);
    }

    async function processRowWithRetries(rowInfo) {
        const attemptsDone = runner.attempts.get(rowInfo.key) || 0;
        if (attemptsDone >= CONFIG.maxAttemptsPerRow) {
            return false;
        }

        try {
            runner.attempts.set(rowInfo.key, attemptsDone + 1);
            await processRow(rowInfo);
            return true;
        } catch (error) {
            if (error instanceof StopRequested) {
                throw error;
            }

            runner.errorCount += 1;
            console.error(`❌ Ошибка при обработке: ${rowInfo.name}`, error);
            await closeOpenModal();

            const currentAttempts = runner.attempts.get(rowInfo.key) || 0;
            if (currentAttempts >= CONFIG.maxAttemptsPerRow) {
                runner.skippedCount += 1;
                runner.processed.add(rowInfo.key);
                console.warn(`⚠ Строка пропущена после ${CONFIG.maxAttemptsPerRow} попыток`, rowInfo);
                return true;
            }

            return false;
        }
    }

    function getNextUnprocessedVisibleRow() {
        return getVisibleRows().find((rowInfo) => !runner.processed.has(rowInfo.key)) || null;
    }

    async function scrollDown() {
        const viewport = await waitFor(
            () => getVerticalViewport(),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для вертикальной прокрутки"
        );

        const beforeTop = viewport.scrollTop;
        const beforeHeight = viewport.scrollHeight;
        const maxScrollTop = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        const step = Math.max(1, viewport.clientHeight * CONFIG.scrollStepRatio);

        viewport.scrollTop = Math.min(maxScrollTop, beforeTop + step);
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));

        console.log("↧ Загружаю следующие строки");
        await sleep(CONFIG.afterScroll);

        return {
            moved: viewport.scrollTop !== beforeTop,
            atBottom: viewport.scrollTop >= Math.max(0, viewport.scrollHeight - viewport.clientHeight) - 2,
            beforeHeight,
            afterHeight: viewport.scrollHeight
        };
    }

    async function hasNewRowsAfterWait(previousHeight) {
        await sleep(CONFIG.afterScroll);
        const viewport = getVerticalViewport();
        const currentHeight = viewport ? viewport.scrollHeight : previousHeight;
        const nextRow = getNextUnprocessedVisibleRow();

        return {
            heightIncreased: currentHeight > previousHeight,
            hasUnprocessedVisibleRow: Boolean(nextRow)
        };
    }

    async function processNamedGames() {
        await ensureFiltersOpen();

        for (let index = 0; index < TARGET_GAME_NAMES.length; index += 1) {
            const task = GAME_CATEGORY_TASKS[index];
            const gameName = task.name;
            const taskCategories = task.categories || [];
            assertNotStopped();
            console.log(`[${index + 1}/${TARGET_GAME_NAMES.length}] Ищу игру: ${gameName}`);

            let namedRow = null;

            try {
                await performSearch(gameName);
                await scrollGridLeft();

                namedRow = await waitFor(
                    () => findNamedRowByTask(task),
                    CONFIG.waitTimeout,
                    `Игра не найдена: ${gameName}`
                ).catch(() => null);

                if (!namedRow) {
                    runner.notFoundNames.push(gameName);
                    console.warn(`Игра не найдена, пропускаю: ${gameName}`);
                    continue;
                }

                let completedOrSkipped = false;
                while (!completedOrSkipped && (runner.attempts.get(namedRow.key) || 0) < CONFIG.maxAttemptsPerRow) {
                    const editableRow = await findEditableRowForNamedRow(namedRow);
                    completedOrSkipped = await processRowWithRetries({ ...editableRow, categories: taskCategories });

                    if (!completedOrSkipped) {
                        await sleep(CONFIG.afterScroll);
                    }
                }

                if (!completedOrSkipped && !runner.processed.has(namedRow.key)) {
                    runner.skippedCount += 1;
                    runner.processed.add(namedRow.key);
                    console.warn(`Игра пропущена после ${CONFIG.maxAttemptsPerRow} попыток: ${gameName}`);
                }
            } catch (error) {
                if (error instanceof StopRequested) {
                    throw error;
                }

                runner.errorCount += 1;
                runner.skippedCount += 1;
                if (namedRow?.key) {
                    runner.processed.add(namedRow.key);
                }
                console.error(`Ошибка при обработке игры "${gameName}":`, error);
                await closeOpenModal();
            }
        }
    }

    async function processAllRows() {
        let bottomChecks = 0;
        await scrollGridRight();

        while (true) {
            assertNotStopped();

            const rowInfo = getNextUnprocessedVisibleRow();
            if (rowInfo) {
                bottomChecks = 0;
                const completedOrSkipped = await processRowWithRetries(rowInfo);
                if (!completedOrSkipped) {
                    await sleep(CONFIG.afterScroll);
                }
                continue;
            }

            const scrollResult = await scrollDown();
            const endCheck = await hasNewRowsAfterWait(scrollResult.beforeHeight);

            if (!scrollResult.atBottom || scrollResult.moved || endCheck.heightIncreased || endCheck.hasUnprocessedVisibleRow) {
                if (endCheck.hasUnprocessedVisibleRow) {
                    bottomChecks = 0;
                }
                continue;
            }

            bottomChecks += 1;
            console.log(`🔍 Проверка конца списка ${bottomChecks}/${CONFIG.bottomChecksLimit}`);

            if (bottomChecks >= CONFIG.bottomChecksLimit) {
                break;
            }
        }
    }

    function printSummary(stopped) {
        if (stopped) {
            console.warn(`⛔ ${SCRIPT_NAME} остановлен`);
        }

        console.log(`🏁 ${SCRIPT_NAME} завершён`);
        console.log(`Категории: ${formatCategoryList()}`);
        console.log(`Режим: ${MATCH_BY_NAME_LIST ? "поиск по названиям" : "вся таблица"}`);
        if (MATCH_BY_NAME_LIST) {
            console.log(`Игр в списке: ${TARGET_GAME_NAMES.length}`);
            console.log(`Не найдено по названию: ${runner.notFoundNames.length}`);
        }
        console.log(`Успешно: ${runner.successCount}`);
        console.log(`Ошибок: ${runner.errorCount}`);
        console.log(`Пропущено: ${runner.skippedCount}`);
        console.log(`Не найдено категорий: ${runner.missingCategories.length}`);
        window.categoryFromTableRunnerReport = {
            categories: CATEGORY_NAMES,
            mode: MATCH_BY_NAME_LIST ? "name-search" : "all-table",
            targetGameNames: TARGET_GAME_NAMES,
            tasks: GAME_CATEGORY_TASKS,
            successCount: runner.successCount,
            errorCount: runner.errorCount,
            skippedCount: runner.skippedCount,
            missingCategories: runner.missingCategories,
            notFoundNames: runner.notFoundNames
        };
        console.log("Отчёт: window.categoryFromTableRunnerReport", window.categoryFromTableRunnerReport);
    }

    console.log(`🚀 ${SCRIPT_NAME} запущен`);
    console.log(`Категории: ${formatCategoryList()}`);
    console.log(`Режим: ${MATCH_BY_NAME_LIST ? `поиск по названиям (${TARGET_GAME_NAMES.length})` : "вся таблица"}`);

    let stopped = false;

    try {
        if (MATCH_BY_NAME_LIST) {
            await processNamedGames();
        } else {
            await processAllRows();
        }
    } catch (error) {
        if (error instanceof StopRequested) {
            stopped = true;
        } else {
            runner.errorCount += 1;
            console.error("Критическая ошибка скрипта:", error);
            await closeOpenModal();
        }
    } finally {
        runner.running = false;
        printSummary(stopped || runner.stopRequested);
    }
})();
