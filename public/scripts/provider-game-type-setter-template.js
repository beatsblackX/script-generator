(async () => {
    const SCRIPT_NAME = "Расставить Game Type по Provider Game Type";
    const GAME_TYPE_RULES = __PROVIDER_GAME_TYPE_RULES__;

    const CONFIG = {
        afterSelectOpen: 350,
        afterFilterInput: 450,
        afterOptionClick: 450,
        afterScroll: 600,
        afterSubmit: 1200,
        selectAttempts: 3,
        optionScrollRounds: 12,
        scrollStepRatio: 0.75,
        bottomChecksLimit: 6,
        waitTimeout: 15000
    };

    if (window.providerGameTypeSetter?.running) {
        console.warn(`${SCRIPT_NAME} уже работает. Второй экземпляр не запущен.`);
        return;
    }

    const runner = {
        running: true,
        processed: new Set(),
        changedCount: 0,
        alreadyCorrectCount: 0,
        skippedNoRuleCount: 0,
        skippedCount: 0,
        errorCount: 0,
        missingOptions: [],
        errors: [],
        stopRequested: false,
        stop() {
            this.stopRequested = true;
            console.warn(`⛔ ${SCRIPT_NAME} остановлен`);
        }
    };

    window.providerGameTypeSetter = runner;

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
        return String(value || "").replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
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
            element.getAttribute("aria-disabled") === "true" ||
            element.classList.contains("ant-select-disabled")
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
        if (typeof InputEvent === "function") {
            input.dispatchEvent(new InputEvent("input", {
                bubbles: true,
                inputType: value ? "insertText" : "deleteContentBackward",
                data: value || null
            }));
        }
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter" }));
    }

    function getProviderGamesModal() {
        const modals = Array.from(document.querySelectorAll(".ant-modal-content"))
            .filter(isVisible);

        return modals.find((modal) => {
            const title = normalizeText(modal.querySelector(".ant-modal-title")?.textContent);
            return title === "Provider Games";
        }) || modals.find((modal) => modal.querySelector('[col-id="providerGameType"]')) || null;
    }

    function getVerticalViewport(modal) {
        return (
            modal.querySelector(".ag-body-viewport") ||
            modal.querySelector(".ag-center-cols-viewport")
        );
    }

    function getHorizontalViewport(modal) {
        return (
            modal.querySelector(".ag-body-horizontal-scroll-viewport") ||
            modal.querySelector(".ag-body-viewport") ||
            modal.querySelector(".ag-center-cols-viewport")
        );
    }

    async function setHorizontalScroll(modal, left) {
        const viewport = await waitFor(
            () => getHorizontalViewport(modal),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для горизонтальной прокрутки"
        );

        viewport.scrollLeft = Math.max(0, Math.min(left, viewport.scrollWidth));
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
        await sleep(CONFIG.afterScroll);
        return viewport;
    }

    async function scrollGridTop(modal) {
        const viewport = await waitFor(
            () => getVerticalViewport(modal),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для вертикальной прокрутки"
        );

        viewport.scrollTop = 0;
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
        await sleep(CONFIG.afterScroll);
    }

    async function scrollDown(modal) {
        const viewport = await waitFor(
            () => getVerticalViewport(modal),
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

    function getRows(modal) {
        return Array.from(modal.querySelectorAll('.ag-row[role="row"][row-index]'))
            .filter((row) => isVisible(row) && row.querySelector('[col-id="providerGameType"]'));
    }

    function getCell(row, colId) {
        return row.querySelector(`[col-id="${colId}"]`);
    }

    function getCellText(row, colId) {
        const cell = getCell(row, colId);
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

    function getRowKey(row) {
        return [
            row.getAttribute("row-id") || "",
            getCellText(row, "0"),
            getCellText(row, "providerName"),
            getCellText(row, "name"),
            getCellText(row, "providerGameType")
        ].join(" | ");
    }

    function findGameTypeSelect(row) {
        const cell = getCell(row, "gameTypeId");
        if (!cell) {
            return null;
        }

        return Array.from(cell.querySelectorAll(".ant-select"))
            .find((select) => isVisible(select) && !isDisabled(select)) || null;
    }

    function getCurrentGameType(row) {
        return getCellText(row, "gameTypeId");
    }

    function getRuleForProviderGameType(providerGameType) {
        const direct = RULES_BY_PROVIDER_GAME_TYPE.get(normalizeKey(providerGameType));
        if (direct) {
            return direct;
        }

        const parts = normalizeText(providerGameType)
            .split(/[;,|/]+/)
            .map(normalizeKey)
            .filter(Boolean);

        for (const part of parts) {
            const rule = RULES_BY_PROVIDER_GAME_TYPE.get(part);
            if (rule) {
                return rule;
            }
        }

        return null;
    }

    function buildRowInfo(row) {
        const providerGameType = getCellText(row, "providerGameType");
        if (!providerGameType) {
            return null;
        }

        return {
            row,
            key: getRowKey(row),
            gameMode: getCellText(row, "0"),
            provider: getCellText(row, "providerName"),
            name: getCellText(row, "name"),
            providerGameType,
            currentGameType: getCurrentGameType(row)
        };
    }

    function getVisibleProviderRows(modal) {
        return getRows(modal)
            .map(buildRowInfo)
            .filter(Boolean);
    }

    function getNextUnprocessedVisibleRow(modal) {
        return getVisibleProviderRows(modal).find((rowInfo) => !runner.processed.has(rowInfo.key)) || null;
    }

    function optionText(option) {
        return normalizeText(
            option.getAttribute("title") ||
            option.querySelector(".ant-select-item-option-content")?.textContent ||
            option.textContent
        );
    }

    function findOption(dropdown, targetValue) {
        const target = normalizeText(targetValue);
        const targetKey = normalizeKey(targetValue);
        const options = Array.from(dropdown.querySelectorAll(".ant-select-item-option, [role='option']"))
            .filter((option) => isVisible(option) && !option.classList.contains("ant-select-item-option-disabled"));

        return options.find((option) => optionText(option) === target) ||
            options.find((option) => normalizeKey(optionText(option)) === targetKey) ||
            null;
    }

    function findDropdownForSelect(select, targetValue) {
        const input = select.querySelector("input[role='combobox'], input.ant-select-selection-search-input");
        const ids = [
            input?.getAttribute("aria-controls"),
            input?.getAttribute("aria-owns")
        ].filter(Boolean);

        for (const id of ids) {
            const owned = document.getElementById(id);
            const dropdown = owned?.closest(".ant-select-dropdown") || owned;
            if (dropdown && isVisible(dropdown)) {
                return dropdown;
            }
        }

        const visibleDropdowns = Array.from(document.querySelectorAll(".ant-select-dropdown:not(.ant-select-dropdown-hidden)"))
            .filter(isVisible);
        return visibleDropdowns.find((dropdown) => findOption(dropdown, targetValue)) || visibleDropdowns.at(-1) || null;
    }

    function getDropdownScrollContainer(dropdown) {
        return (
            dropdown.querySelector(".rc-virtual-list-holder") ||
            dropdown.querySelector(".ant-select-item-option")?.parentElement ||
            dropdown
        );
    }

    async function findOptionWithDropdownScroll(dropdown, targetValue) {
        let option = findOption(dropdown, targetValue);
        if (option) {
            return option;
        }

        const scroller = getDropdownScrollContainer(dropdown);
        if (!scroller) {
            return null;
        }

        const startTop = scroller.scrollTop || 0;
        const maxTop = Math.max(0, (scroller.scrollHeight || 0) - (scroller.clientHeight || 0));
        const step = Math.max(24, (scroller.clientHeight || 180) * 0.8);
        const positions = [0, startTop, maxTop].filter((value, index, array) => array.indexOf(value) === index);

        for (let top = 0; top <= maxTop; top += step) {
            positions.push(Math.min(maxTop, top));
        }

        for (let index = 0; index < Math.min(positions.length, CONFIG.optionScrollRounds + 3); index += 1) {
            assertNotStopped();
            scroller.scrollTop = positions[index];
            scroller.dispatchEvent(new Event("scroll", { bubbles: true }));
            await sleep(120);

            option = findOption(dropdown, targetValue);
            if (option) {
                return option;
            }
        }

        return null;
    }

    function dispatchSelectKey(input, key, code = key) {
        input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key, code }));
        input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key, code }));
    }

    async function openGameTypeDropdown(select, targetGameType) {
        const selector = select.querySelector(".ant-select-selector") || select;
        const arrow = select.querySelector(".ant-select-arrow");
        const input = select.querySelector("input[role='combobox'], input.ant-select-selection-search-input");
        const clickTargets = [selector, arrow, select].filter(Boolean);

        for (const target of clickTargets) {
            fullClick(target);
            await sleep(CONFIG.afterSelectOpen);

            const dropdown = findDropdownForSelect(select, targetGameType);
            if (dropdown) {
                return dropdown;
            }
        }

        if (input) {
            input.focus();
            for (const event of [
                new KeyboardEvent("keydown", { bubbles: true, key: "ArrowDown", code: "ArrowDown", altKey: true }),
                new KeyboardEvent("keyup", { bubbles: true, key: "ArrowDown", code: "ArrowDown", altKey: true }),
                new KeyboardEvent("keydown", { bubbles: true, key: "Enter", code: "Enter" }),
                new KeyboardEvent("keyup", { bubbles: true, key: "Enter", code: "Enter" })
            ]) {
                input.dispatchEvent(event);
            }
            await sleep(CONFIG.afterSelectOpen);
        }

        return await waitFor(
            () => findDropdownForSelect(select, targetGameType),
            CONFIG.waitTimeout,
            `Выпадающее меню gameTypeId не открылось для "${targetGameType}"`
        );
    }

    async function trySelectGameTypeOnce(rowInfo, targetGameType) {
        const row = rowInfo.row;
        const select = findGameTypeSelect(row);
        if (!select) {
            throw new Error(`Селект gameTypeId не найден: ${rowInfo.name || rowInfo.providerGameType}`);
        }

        const input = select.querySelector("input[role='combobox'], input.ant-select-selection-search-input");
        let dropdown = await openGameTypeDropdown(select, targetGameType);
        let option = await findOptionWithDropdownScroll(dropdown, targetGameType);

        if (!option && input) {
            input.focus();
            try {
                setNativeInputValue(input, "");
                await sleep(80);
                setNativeInputValue(input, targetGameType);
                await sleep(CONFIG.afterFilterInput);
            } catch (_error) {
                // Some Ant selects are readonly; for them the opened dropdown is enough.
            }

            dropdown = await waitFor(
                () => findDropdownForSelect(select, targetGameType),
                CONFIG.waitTimeout,
                `Выпадающее меню gameTypeId не найдено после фильтра "${targetGameType}"`
            );
            option = await findOptionWithDropdownScroll(dropdown, targetGameType);
        }

        option = option || await waitFor(
            () => findOptionWithDropdownScroll(dropdown, targetGameType),
            CONFIG.waitTimeout,
            `Опция Game Type не найдена: "${targetGameType}"`
        );

        fullClick(option);
        await sleep(CONFIG.afterOptionClick);

        return await waitFor(
            () => normalizeKey(getCurrentGameType(row)) === normalizeKey(targetGameType),
            6000,
            `Game Type не применился: "${targetGameType}"`
        ).catch(() => false);
    }

    async function tryKeyboardSelectGameType(rowInfo, targetGameType) {
        const row = rowInfo.row;
        const select = findGameTypeSelect(row);
        if (!select) {
            return false;
        }

        const input = select.querySelector("input[role='combobox'], input.ant-select-selection-search-input");
        if (!input) {
            return false;
        }

        await openGameTypeDropdown(select, targetGameType);
        input.focus();

        try {
            setNativeInputValue(input, "");
            await sleep(80);
            setNativeInputValue(input, targetGameType);
            await sleep(CONFIG.afterFilterInput);
        } catch (_error) {
            return false;
        }

        dispatchSelectKey(input, "ArrowDown", "ArrowDown");
        await sleep(120);
        dispatchSelectKey(input, "Enter", "Enter");
        await sleep(CONFIG.afterOptionClick);

        return await waitFor(
            () => normalizeKey(getCurrentGameType(row)) === normalizeKey(targetGameType),
            5000,
            `Game Type не применился через клавиатуру: "${targetGameType}"`
        ).catch(() => false);
    }

    async function closeDropdownByKeyboard() {
        document.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Escape", code: "Escape" }));
        document.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Escape", code: "Escape" }));
        await sleep(120);
    }

    async function selectGameTypeInRow(rowInfo, targetGameType) {
        let lastError = null;

        for (let attempt = 1; attempt <= CONFIG.selectAttempts; attempt += 1) {
            assertNotStopped();
            try {
                console.log(`Попытка выбора Game Type ${attempt}/${CONFIG.selectAttempts}: ${targetGameType}`);
                const selected = await trySelectGameTypeOnce(rowInfo, targetGameType);
                if (selected) {
                    return;
                }

                const keyboardSelected = await tryKeyboardSelectGameType(rowInfo, targetGameType);
                if (keyboardSelected) {
                    return;
                }

                lastError = new Error(`Game Type "${targetGameType}" не подтвердился после клика по пункту.`);
            } catch (error) {
                lastError = error;
            }

            await closeDropdownByKeyboard();
            await sleep(CONFIG.afterSelectOpen);
        }

        throw lastError || new Error(`Не удалось выбрать Game Type: "${targetGameType}"`);
    }

    async function ensureRowHasGameTypeSelect(modal, rowInfo) {
        const currentRow = rowInfo.row;
        if (findGameTypeSelect(currentRow)) {
            return rowInfo;
        }

        const viewport = await waitFor(
            () => getHorizontalViewport(modal),
            CONFIG.waitTimeout,
            "Не найден контейнер AG Grid для поиска gameTypeId"
        );
        const maxLeft = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        const positions = [
            viewport.scrollLeft,
            maxLeft,
            Math.max(0, maxLeft - 250),
            Math.max(0, maxLeft - 500),
            0
        ];

        for (const position of positions) {
            await setHorizontalScroll(modal, position);
            const row = getRows(modal).find((item) => getRowKey(item) === rowInfo.key);
            if (row && findGameTypeSelect(row)) {
                return {
                    ...rowInfo,
                    row,
                    currentGameType: getCurrentGameType(row)
                };
            }
        }

        throw new Error(`Колонка gameTypeId не найдена для строки: ${rowInfo.name || rowInfo.providerGameType}`);
    }

    async function processRow(modal, rowInfo) {
        const rule = getRuleForProviderGameType(rowInfo.providerGameType);
        if (!rule) {
            runner.processed.add(rowInfo.key);
            runner.skippedNoRuleCount += 1;
            console.log(`↷ Нет правила для Provider Game Type "${rowInfo.providerGameType}": ${rowInfo.name}`);
            return;
        }

        const targetGameType = rule.gameType;
        if (normalizeKey(rowInfo.currentGameType) === normalizeKey(targetGameType)) {
            runner.processed.add(rowInfo.key);
            runner.alreadyCorrectCount += 1;
            console.log(`ℹ Game Type уже стоит: ${rowInfo.name || rowInfo.providerGameType} -> ${targetGameType}`);
            return;
        }

        const editableRowInfo = await ensureRowHasGameTypeSelect(modal, rowInfo);
        console.log(`▶ ${editableRowInfo.name || "(без названия)"}: ${editableRowInfo.providerGameType} -> ${targetGameType}`);

        try {
            await selectGameTypeInRow(editableRowInfo, targetGameType);
            runner.changedCount += 1;
            console.log(`✅ Выбрано: ${targetGameType}`);
        } catch (error) {
            runner.missingOptions.push({
                key: rowInfo.key,
                gameMode: rowInfo.gameMode,
                provider: rowInfo.provider,
                name: rowInfo.name,
                providerGameType: rowInfo.providerGameType,
                targetGameType,
                error: error.message || String(error)
            });
            throw error;
        } finally {
            runner.processed.add(rowInfo.key);
        }
    }

    async function hasNewRowsAfterWait(modal, previousHeight) {
        await sleep(CONFIG.afterScroll);
        const viewport = getVerticalViewport(modal);
        const currentHeight = viewport ? viewport.scrollHeight : previousHeight;
        const nextRow = getNextUnprocessedVisibleRow(modal);

        return {
            heightIncreased: currentHeight > previousHeight,
            hasUnprocessedVisibleRow: Boolean(nextRow)
        };
    }

    async function processAllRows(modal) {
        let bottomChecks = 0;
        await setHorizontalScroll(modal, 0);
        await scrollGridTop(modal);

        while (true) {
            assertNotStopped();

            const rowInfo = getNextUnprocessedVisibleRow(modal);
            if (rowInfo) {
                bottomChecks = 0;
                try {
                    await processRow(modal, rowInfo);
                } catch (error) {
                    if (error instanceof StopRequested) {
                        throw error;
                    }

                    runner.errorCount += 1;
                    runner.errors.push({
                        key: rowInfo.key,
                        name: rowInfo.name,
                        providerGameType: rowInfo.providerGameType,
                        error: error.message || String(error)
                    });
                    console.error("Ошибка строки:", rowInfo, error);
                }
                continue;
            }

            const scrollResult = await scrollDown(modal);
            const endCheck = await hasNewRowsAfterWait(modal, scrollResult.beforeHeight);

            if (!scrollResult.atBottom || scrollResult.moved || endCheck.heightIncreased || endCheck.hasUnprocessedVisibleRow) {
                if (endCheck.hasUnprocessedVisibleRow) {
                    bottomChecks = 0;
                }
                continue;
            }

            bottomChecks += 1;
            if (bottomChecks >= CONFIG.bottomChecksLimit) {
                break;
            }
        }
    }

    const RULES_BY_PROVIDER_GAME_TYPE = new Map(
        GAME_TYPE_RULES.map((rule) => [normalizeKey(rule.providerGameType), rule])
    );

    console.log(`🚀 ${SCRIPT_NAME} запущен`);
    console.log("Правила:", GAME_TYPE_RULES);
    console.log("Остановить можно так: window.providerGameTypeSetter.stop()");

    let stopped = false;

    try {
        const modal = await waitFor(
            () => getProviderGamesModal(),
            CONFIG.waitTimeout,
            "Модальное окно Provider Games не найдено"
        );

        await processAllRows(modal);
        console.log("Update Selected не нажимаю: изменения оставлены в модалке.");
    } catch (error) {
        if (error instanceof StopRequested) {
            stopped = true;
        } else {
            runner.errorCount += 1;
            runner.errors.push({ error: error.message || String(error) });
            console.error(`❌ ${SCRIPT_NAME}:`, error);
        }
    } finally {
        runner.running = false;

        console.log(`🏁 ${SCRIPT_NAME} завершён${stopped ? " (остановлен вручную)" : ""}`);
        console.table({
            Rules: GAME_TYPE_RULES.length,
            Changed: runner.changedCount,
            AlreadyCorrect: runner.alreadyCorrectCount,
            SkippedNoRule: runner.skippedNoRuleCount,
            Skipped: runner.skippedCount,
            Errors: runner.errorCount,
            MissingOptions: runner.missingOptions.length
        });

        window.providerGameTypeSetterReport = {
            rules: GAME_TYPE_RULES,
            changedCount: runner.changedCount,
            alreadyCorrectCount: runner.alreadyCorrectCount,
            skippedNoRuleCount: runner.skippedNoRuleCount,
            skippedCount: runner.skippedCount,
            errorCount: runner.errorCount,
            missingOptions: runner.missingOptions,
            errors: runner.errors,
            stopped
        };
        console.log("Отчёт: window.providerGameTypeSetterReport", window.providerGameTypeSetterReport);
    }
})();
