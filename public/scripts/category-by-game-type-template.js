(async () => {
    const SCRIPT_NAME = "Расставить категорию за GameType";
    const GAME_TYPE_RULES = __GAME_TYPE_RULES__;
    const TARGET_GAME_NAMES = __TARGET_GAME_NAMES__;
    const MATCH_BY_NAME_LIST = TARGET_GAME_NAMES.length > 0;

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

    if (window.categoryByGameTypeRunner?.running) {
        console.warn(`${SCRIPT_NAME} уже работает. Второй экземпляр не запущен.`);
        return;
    }

    const runner = {
        running: true,
        processed: new Set(),
        attempts: new Map(),
        successCount: 0,
        alreadyCorrectCount: 0,
        skippedNoRuleCount: 0,
        skippedCount: 0,
        errorCount: 0,
        missingCategories: [],
        notFoundNames: [],
        stopRequested: false,
        stop() {
            this.stopRequested = true;
            console.warn(`⛔ ${SCRIPT_NAME} остановлен`);
        }
    };

    window.categoryByGameTypeRunner = runner;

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

    function normalizeKey(value) {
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
            element.dispatchEvent(new EventClass(type, eventOptions));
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

    async function setHorizontalScroll(left) {
        const viewport = await waitFor(
            () => getHorizontalViewport(),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для горизонтальной прокрутки"
        );

        viewport.scrollLeft = Math.max(0, Math.min(left, viewport.scrollWidth));
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
        await sleep(CONFIG.afterScroll);
        return viewport;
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

    async function scrollGridLeft() {
        await setHorizontalScroll(0);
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

    function getRows() {
        return Array.from(document.querySelectorAll('[role="row"][row-index]')).filter(isVisible);
    }

    function getRowGameId(row) {
        return normalizeText(row.querySelector('[col-id="id"] .ag-cell-value')?.textContent);
    }

    function getRowGameName(row) {
        return normalizeText(row.querySelector('[col-id="name"] .ag-cell-value')?.textContent) || "(без названия)";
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

    function findRowElementByKey(key) {
        return getRows().find((row) => getRowKey(row) === key) || null;
    }

    function getVisibleNamedRows() {
        return getRows()
            .map((row) => {
                const name = getRowGameName(row);
                if (!name || name === "(без названия)") {
                    return null;
                }

                return {
                    row,
                    key: getRowKey(row),
                    name
                };
            })
            .filter(Boolean);
    }

    function findNamedRowByGameName(gameName) {
        const target = normalizeKey(gameName);
        return getVisibleNamedRows().find((rowInfo) => normalizeKey(rowInfo.name) === target) || null;
    }

    function getRowGameType(row) {
        const cell = row.querySelector('[col-id="gameTypeNames"]');
        if (!cell) {
            return "";
        }

        const selected = cell.querySelector(".ant-select-selection-item");
        return normalizeText(
            selected?.getAttribute("title") ||
            selected?.textContent ||
            cell.querySelector(".ag-cell-value")?.textContent ||
            cell.textContent
        );
    }

    function getRowCategories(row) {
        const cell = row.querySelector('[col-id="categories"]');
        if (!cell) {
            return [];
        }

        return Array.from(cell.querySelectorAll(".ant-tag, .tag-theme-neutral"))
            .map((tag) => normalizeText(tag.childNodes?.[0]?.textContent || tag.textContent))
            .filter(Boolean);
    }

    function findEditButtonInRow(row) {
        const categoriesCell = row.querySelector('[col-id="categories"]');
        if (!categoriesCell) {
            return null;
        }

        const editIcon = Array.from(categoriesCell.querySelectorAll('span[role="img"][aria-label="edit"]'))
            .find((icon) => isVisible(icon));
        const button = editIcon?.closest("button") || null;

        if (!button || !isVisible(button) || isDisabled(button)) {
            return null;
        }

        return button;
    }

    function getRuleForGameType(gameType) {
        const direct = RULES_BY_GAME_TYPE.get(normalizeKey(gameType));
        if (direct) {
            return direct;
        }

        const parts = normalizeText(gameType)
            .split(/[;,|/]+/)
            .map(normalizeKey)
            .filter(Boolean);

        for (const part of parts) {
            const rule = RULES_BY_GAME_TYPE.get(part);
            if (rule) {
                return rule;
            }
        }

        return null;
    }

    function buildRowInfo(row) {
        const gameType = getRowGameType(row);
        if (!gameType) {
            return null;
        }

        return {
            row,
            key: getRowKey(row),
            name: getRowGameName(row),
            gameType,
            categories: getRowCategories(row),
            editButton: findEditButtonInRow(row)
        };
    }

    function getVisibleGameTypeRows() {
        return getRows()
            .map(buildRowInfo)
            .filter(Boolean);
    }

    function getNextUnprocessedVisibleRow() {
        return getVisibleGameTypeRows().find((rowInfo) => !runner.processed.has(rowInfo.key)) || null;
    }

    async function findGameTypeRowForNamedRow(namedRow) {
        await scrollGridRight();

        return await waitFor(
            () => {
                const row = findRowElementByKey(namedRow.key);
                if (!row) {
                    return null;
                }

                const info = buildRowInfo(row);
                if (!info) {
                    return null;
                }

                return {
                    ...info,
                    name: namedRow.name
                };
            },
            CONFIG.waitTimeout,
            `Строка с GameType не найдена после поиска: ${namedRow.name}`
        );
    }

    function getVisibleModalContent() {
        return Array.from(document.querySelectorAll(".ant-modal-content"))
            .filter(isVisible)
            .at(-1) || null;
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

    async function findEditableRow(rowInfo) {
        const currentRow = findRowElementByKey(rowInfo.key) || rowInfo.row;
        const currentButton = currentRow ? findEditButtonInRow(currentRow) : null;
        if (currentButton) {
            return {
                ...rowInfo,
                row: currentRow,
                editButton: currentButton
            };
        }

        const viewport = await waitFor(
            () => getHorizontalViewport(),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для поиска колонки categories"
        );
        const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        const positions = [
            viewport.scrollLeft,
            maxLeft,
            Math.max(0, maxLeft - 350),
            Math.max(0, maxLeft - 700),
            Math.max(0, maxLeft - 1050),
            0
        ];

        for (const position of positions) {
            await setHorizontalScroll(position);
            const row = findRowElementByKey(rowInfo.key);
            const editButton = row ? findEditButtonInRow(row) : null;
            if (row && editButton) {
                return {
                    ...rowInfo,
                    row,
                    editButton
                };
            }
        }

        throw new Error(`Кнопка редактирования categories не найдена: ${rowInfo.name}`);
    }

    async function openCategoriesModal(rowInfo) {
        const refreshed = await findEditableRow(rowInfo);
        refreshed.row.scrollIntoView({ block: "center", inline: "center" });
        await sleep(CONFIG.afterEditClick);

        if (!refreshed.editButton || !isVisible(refreshed.editButton) || isDisabled(refreshed.editButton)) {
            throw new Error("Кнопка редактирования категорий недоступна.");
        }

        fullClick(refreshed.editButton);
        const modal = await waitFor(
            () => getVisibleModalContent(),
            CONFIG.waitTimeout,
            "Модальное окно Select Categories не появилось"
        );

        await sleep(CONFIG.afterEditClick);
        return modal;
    }

    function allTargetCategoriesAlreadySet(rowInfo, categories) {
        const current = new Set((rowInfo.categories || []).map(normalizeKey));
        return categories.every((categoryName) => current.has(normalizeKey(categoryName)));
    }

    async function processRow(rowInfo) {
        const rule = getRuleForGameType(rowInfo.gameType);
        if (!rule) {
            runner.processed.add(rowInfo.key);
            runner.skippedNoRuleCount += 1;
            console.log(`↷ Нет правила для GameType "${rowInfo.gameType}": ${rowInfo.name}`);
            return;
        }

        console.log(`▶ ${rowInfo.name} | GameType: ${rowInfo.gameType} -> ${rule.categories.join(", ")}`);

        if (allTargetCategoriesAlreadySet(rowInfo, rule.categories)) {
            runner.processed.add(rowInfo.key);
            runner.alreadyCorrectCount += 1;
            console.log(`ℹ Категории уже стоят: ${rowInfo.name}`);
            return;
        }

        const modal = await openCategoriesModal(rowInfo);

        for (const categoryName of rule.categories) {
            const tag = await waitForCategoryTag(modal, categoryName);
            if (!tag) {
                runner.missingCategories.push({
                    rowKey: rowInfo.key,
                    name: rowInfo.name,
                    gameType: rowInfo.gameType,
                    category: categoryName
                });
                console.warn(`⚠ Категория ${categoryName} не найдена: ${rowInfo.name}. Пропускаю её.`);
                continue;
            }

            if (tag.classList.contains("ant-tag-checkable-checked")) {
                console.log(`ℹ ${categoryName} уже выбрана: ${rowInfo.name}`);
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
        console.log(`✅ Готово: ${rowInfo.name}`);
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
        await scrollGridRight();
        const nextRow = getNextUnprocessedVisibleRow();

        return {
            heightIncreased: currentHeight > previousHeight,
            hasUnprocessedVisibleRow: Boolean(nextRow)
        };
    }

    async function processNamedGames() {
        await ensureFiltersOpen();

        for (let index = 0; index < TARGET_GAME_NAMES.length; index += 1) {
            const gameName = TARGET_GAME_NAMES[index];
            assertNotStopped();
            console.log(`[${index + 1}/${TARGET_GAME_NAMES.length}] Ищу игру: ${gameName}`);

            let rowInfo = null;

            try {
                await performSearch(gameName);
                await scrollGridLeft();

                const namedRow = await waitFor(
                    () => findNamedRowByGameName(gameName),
                    CONFIG.waitTimeout,
                    `Игра не найдена: ${gameName}`
                ).catch(() => null);

                if (!namedRow) {
                    runner.notFoundNames.push(gameName);
                    console.warn(`Игра не найдена, пропускаю: ${gameName}`);
                    continue;
                }

                rowInfo = await findGameTypeRowForNamedRow(namedRow);

                let completedOrSkipped = false;
                while (!completedOrSkipped && (runner.attempts.get(rowInfo.key) || 0) < CONFIG.maxAttemptsPerRow) {
                    completedOrSkipped = await processRowWithRetries(rowInfo);

                    if (!completedOrSkipped) {
                        await sleep(CONFIG.afterScroll);
                        rowInfo = await findGameTypeRowForNamedRow(namedRow);
                    }
                }

                if (!completedOrSkipped && !runner.processed.has(rowInfo.key)) {
                    runner.skippedCount += 1;
                    runner.processed.add(rowInfo.key);
                    console.warn(`Игра пропущена после ${CONFIG.maxAttemptsPerRow} попыток: ${gameName}`);
                }
            } catch (error) {
                if (error instanceof StopRequested) {
                    throw error;
                }

                runner.errorCount += 1;
                runner.skippedCount += 1;
                if (rowInfo?.key) {
                    runner.processed.add(rowInfo.key);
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
            await scrollGridRight();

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
        console.log(`Правил: ${GAME_TYPE_RULES.length}`);
        console.log(`Режим: ${MATCH_BY_NAME_LIST ? "по списку игр" : "вся таблица"}`);
        if (MATCH_BY_NAME_LIST) {
            console.log(`Игр в списке: ${TARGET_GAME_NAMES.length}`);
            console.log(`Не найдено по названию: ${runner.notFoundNames.length}`);
        }
        console.log(`Успешно: ${runner.successCount}`);
        console.log(`Уже было правильно: ${runner.alreadyCorrectCount}`);
        console.log(`Без правила GameType: ${runner.skippedNoRuleCount}`);
        console.log(`Ошибок: ${runner.errorCount}`);
        console.log(`Пропущено после ошибок: ${runner.skippedCount}`);
        console.log(`Не найдено категорий: ${runner.missingCategories.length}`);

        window.categoryByGameTypeRunnerReport = {
            rules: GAME_TYPE_RULES,
            mode: MATCH_BY_NAME_LIST ? "name-search" : "all-table",
            targetGameNames: TARGET_GAME_NAMES,
            successCount: runner.successCount,
            alreadyCorrectCount: runner.alreadyCorrectCount,
            skippedNoRuleCount: runner.skippedNoRuleCount,
            skippedCount: runner.skippedCount,
            errorCount: runner.errorCount,
            missingCategories: runner.missingCategories,
            notFoundNames: runner.notFoundNames
        };
        console.log("Отчёт: window.categoryByGameTypeRunnerReport", window.categoryByGameTypeRunnerReport);
    }

    const RULES_BY_GAME_TYPE = new Map(
        GAME_TYPE_RULES.map((rule) => [normalizeKey(rule.gameType), rule])
    );

    console.log(`🚀 ${SCRIPT_NAME} запущен`);
    console.log(`Режим: ${MATCH_BY_NAME_LIST ? `по списку игр (${TARGET_GAME_NAMES.length})` : "вся таблица"}`);
    console.table(GAME_TYPE_RULES);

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
