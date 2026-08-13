(async () => {
    if (window.__checkboxSetterRunning) {
        console.warn("Checkbox setter is already running. Use stopCheckboxSetter() before starting another run.");
        return;
    }

    const SETTINGS = {
        CLICK_DELAY: 500,
        SEARCH_DELAY: 1800,
        MODAL_DELAY: 1200,
        AFTER_CLOSE_DELAY: 700,
        AFTER_SAVE_DELAY: 1500,
        WAIT_TIMEOUT: 15000,
        MAX_ROWS_PER_GAME: 50,
        MIN_NAME_MATCH_SCORE: 700
    };

    const GAMES = __CHECKBOX_GAMES__;
    const TARGET_CHECKED = __TARGET_CHECKED__;
    const STRICT_NAME_MATCH = true;

    window.__checkboxSetterRunning = true;
    window.__checkboxSetterStop = false;
    window.stopCheckboxSetter = function stopCheckboxSetter() {
        window.__checkboxSetterStop = true;
        console.warn("Stop requested. The script will stop after the current step.");
    };

    const report = {
        targetChecked: TARGET_CHECKED,
        matchMode: "name-and-provider",
        updated: [],
        alreadySet: [],
        noResults: [],
        nameMismatch: [],
        providerMismatch: [],
        checkboxNotFound: [],
        errors: []
    };
    window.checkboxSetterReport = report;

    class StopRequested extends Error {
        constructor() {
            super("Stop requested");
            this.name = "StopRequested";
        }
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    async function waitFor(callback, errorMessage, timeout = SETTINGS.WAIT_TIMEOUT, interval = 100) {
        const startedAt = Date.now();
        let lastError = null;

        while (Date.now() - startedAt < timeout) {
            try {
                const value = await callback();
                if (value) {
                    return value;
                }
            } catch (error) {
                lastError = error;
            }

            await sleep(interval);
        }

        const suffix = lastError ? ` Last error: ${lastError.message || String(lastError)}` : "";
        throw new Error(`${errorMessage}${suffix}`);
    }

    function ensureNotStopped() {
        if (window.__checkboxSetterStop) {
            throw new StopRequested();
        }
    }

    function normalizeText(value) {
        return String(value || "").replace(/\s+/g, " ").trim();
    }

    function normalizeGameName(value) {
        return normalizeText(value).toLowerCase();
    }

    function normalizeComparableGameName(value) {
        return normalizeGameName(value)
            .replace(/&/g, " and ")
            .replace(/[’'`´]/g, "")
            .replace(/[^0-9a-zа-яё]+/gi, " ")
            .replace(/\s+/g, " ")
            .trim();
    }

    function uniqueTokens(value) {
        return Array.from(new Set(value.split(" ").map((token) => token.trim()).filter(Boolean)));
    }

    function getNameMatchDetails(actualName, expectedName) {
        const actualStrict = normalizeGameName(actualName);
        const expectedStrict = normalizeGameName(expectedName);

        if (!actualStrict || !expectedStrict) {
            return { score: 0, reason: "empty" };
        }

        if (actualStrict === expectedStrict) {
            return { score: 1000, reason: "exact" };
        }

        const actual = normalizeComparableGameName(actualName);
        const expected = normalizeComparableGameName(expectedName);

        if (!actual || !expected) {
            return { score: 0, reason: "empty" };
        }

        if (actual === expected) {
            return { score: 950, reason: "normalized exact" };
        }

        if (actual.includes(expected) || expected.includes(actual)) {
            const shorter = Math.min(actual.length, expected.length);
            const longer = Math.max(actual.length, expected.length);
            const coverage = longer ? shorter / longer : 0;

            if (coverage >= 0.7) {
                return {
                    score: 700 + Math.round(coverage * 100),
                    reason: "partial"
                };
            }
        }

        const expectedTokens = uniqueTokens(expected).filter((token) => token.length > 1);
        const actualTokens = new Set(uniqueTokens(actual).filter((token) => token.length > 1));
        if (expectedTokens.length) {
            const matchedTokens = expectedTokens.filter((token) => actualTokens.has(token)).length;
            const ratio = matchedTokens / expectedTokens.length;

            if (ratio >= 0.85) {
                return {
                    score: 650 + Math.round(ratio * 100),
                    reason: "tokens"
                };
            }
        }

        return { score: 0, reason: "different" };
    }

    function isVisible(element) {
        if (!element || !document.documentElement.contains(element)) {
            return false;
        }

        const style = window.getComputedStyle(element);
        if (style.display === "none" || style.visibility === "hidden" || Number(style.opacity) === 0) {
            return false;
        }

        const rect = element.getBoundingClientRect();
        return rect.width > 0 && rect.height > 0;
    }

    function isDisabled(element) {
        return Boolean(
            element.disabled ||
            element.getAttribute("disabled") !== null ||
            element.getAttribute("aria-disabled") === "true" ||
            element.classList.contains("ant-btn-loading")
        );
    }

    function fullClick(element) {
        if (!element) {
            throw new Error("Cannot click an empty element.");
        }

        element.scrollIntoView({ block: "center", inline: "center" });
        try {
            element.focus({ preventScroll: true });
        } catch (_error) {
            element.focus();
        }

        for (const type of ["mousedown", "mouseup", "click"]) {
            element.dispatchEvent(new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                view: window,
                button: 0
            }));
        }
    }

    function findButtonByText(root, text) {
        return Array.from(root.querySelectorAll("button")).find((button) => {
            return normalizeText(button.textContent) === text && isVisible(button) && !isDisabled(button);
        }) || null;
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

    function findGameNameInput() {
        const containers = Array.from(document.querySelectorAll(".input-container"));
        for (const container of containers) {
            const hasGameNameLabel = Array.from(container.querySelectorAll(".label-text")).some((label) => {
                return normalizeText(label.textContent) === "Game Name";
            });

            if (!hasGameNameLabel) {
                continue;
            }

            const input = container.querySelector('input.ant-input[type="text"]');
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

    function findGamesListHeader() {
        return Array.from(document.querySelectorAll(".FilterBuilder__header")).find((header) => {
            const title = header.querySelector(".FilterBuilder__name");
            return title && normalizeText(title.textContent) === "Games list" && isVisible(header);
        }) || null;
    }

    function findFiltersToggleButton() {
        const root = findGamesListHeader() || document;
        return Array.from(root.querySelectorAll("button")).find((button) => {
            const text = normalizeText(button.textContent);
            return (
                (text === "Show Filters" || text === "Hide Filters") &&
                isVisible(button) &&
                !isDisabled(button)
            );
        }) || null;
    }

    async function ensureFiltersVisible() {
        const toggleButton = findFiltersToggleButton();
        if (!toggleButton || normalizeText(toggleButton.textContent) !== "Show Filters") {
            return;
        }

        fullClick(toggleButton);
        await waitFor(() => {
            const currentButton = findFiltersToggleButton();
            return (
                findGameNameInput() ||
                (currentButton && normalizeText(currentButton.textContent) === "Hide Filters")
            );
        }, "Filters did not open.");
        await sleep(SETTINGS.CLICK_DELAY);
    }

    async function performSearch(gameName) {
        await ensureFiltersVisible();

        const input = await waitFor(findGameNameInput, "Game Name input was not found.");
        setNativeInputValue(input, "");
        setNativeInputValue(input, gameName);
        await sleep(SETTINGS.CLICK_DELAY);

        const searchButton = await waitFor(findSearchButton, "Search button was not found.");
        fullClick(searchButton);
        console.log("Search complete.");
        await sleep(SETTINGS.SEARCH_DELAY);
    }

    function getGridIndex(row) {
        const root = row.closest(".ag-root-wrapper") || row.closest(".ag-root");
        if (!root) {
            return -1;
        }

        return Array.from(document.querySelectorAll(".ag-root-wrapper, .ag-root")).indexOf(root);
    }

    function getRowKey(row) {
        const gridIndex = getGridIndex(row);
        const rowId = row.getAttribute("row-id") || "";
        const rowIndex = row.getAttribute("row-index") || "";
        const ariaRowIndex = row.getAttribute("aria-rowindex") || "";

        if (rowId || rowIndex || ariaRowIndex) {
            return `${gridIndex}|${rowId}|${rowIndex}|${ariaRowIndex}`;
        }

        const rowText = normalizeText(row.textContent).slice(0, 200);
        return `${gridIndex}|text|${rowText}`;
    }

    function getRowIdentity(row) {
        const rect = row.getBoundingClientRect();
        return {
            gridIndex: getGridIndex(row),
            rowId: row.getAttribute("row-id") || "",
            rowIndex: row.getAttribute("row-index") || "",
            ariaRowIndex: row.getAttribute("aria-rowindex") || "",
            transform: row.style.transform || "",
            top: Math.round(rect.top)
        };
    }

    function rowsRepresentSameDataRow(leftRow, rightRow) {
        if (!leftRow || !rightRow) {
            return false;
        }

        if (leftRow === rightRow) {
            return true;
        }

        const left = getRowIdentity(leftRow);
        const right = getRowIdentity(rightRow);

        if (left.gridIndex !== -1 && right.gridIndex !== -1 && left.gridIndex !== right.gridIndex) {
            return false;
        }

        if (left.rowId && right.rowId && left.rowId === right.rowId) {
            return true;
        }

        if (left.rowIndex && right.rowIndex && left.rowIndex === right.rowIndex) {
            if (!left.ariaRowIndex || !right.ariaRowIndex || left.ariaRowIndex === right.ariaRowIndex) {
                return true;
            }
        }

        if (left.ariaRowIndex && right.ariaRowIndex && left.ariaRowIndex === right.ariaRowIndex) {
            return true;
        }

        if (left.transform && right.transform && left.transform === right.transform) {
            return true;
        }

        return Math.abs(left.top - right.top) <= 2;
    }

    function getRowName(row) {
        const nameCell =
            row.querySelector('[col-id="name"] .ag-cell-value') ||
            row.querySelector('[col-id="name"]');

        return normalizeText(nameCell ? nameCell.textContent : "");
    }

    function getRowProviderName(row) {
        const providerCell =
            row.querySelector('[col-id="providerNames"] .ag-cell-value') ||
            row.querySelector('[col-id="providerNames"]');

        return normalizeText(providerCell ? providerCell.textContent : "");
    }

    function normalizeProviderName(value) {
        return normalizeText(value).toLowerCase();
    }

    function getExpectedProviderNames(game) {
        const rawProviders = [
            game && game.provider,
            ...(Array.isArray(game && game.providers) ? game.providers : [])
        ];
        const providers = [];
        const seen = new Set();

        for (const provider of rawProviders) {
            const value = normalizeText(provider);
            const key = normalizeProviderName(value);
            if (!value || seen.has(key)) {
                continue;
            }

            seen.add(key);
            providers.push(value);
        }

        return providers;
    }

    function providerNameMatches(actualProvider, expectedProvider) {
        const actual = normalizeProviderName(actualProvider);
        const expected = normalizeProviderName(expectedProvider);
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
            .map((item) => normalizeProviderName(item))
            .filter(Boolean)
            .includes(expected);
    }

    function rowProviderMatchesExpected(row, game) {
        const expectedProviders = getExpectedProviderNames(game);
        if (!expectedProviders.length) {
            return true;
        }

        const actualProvider = getRowProviderName(row);
        return expectedProviders.some((provider) => providerNameMatches(actualProvider, provider));
    }

    function rowNameMatchesExpected(row, expectedName) {
        return getNameMatchDetails(getRowName(row), expectedName).score >= SETTINGS.MIN_NAME_MATCH_SCORE;
    }

    function findEditButtonInRow(row) {
        const buttons = [
            ...Array.from(row.querySelectorAll('button[title="Edit"]')),
            ...Array.from(row.querySelectorAll('[aria-label="edit"], .anticon-edit')).map((element) => {
                return element.closest("button");
            })
        ].filter(Boolean);

        return buttons.find((button, index) => {
            return (
                buttons.indexOf(button) === index &&
                isVisible(button) &&
                !isDisabled(button) &&
                !button.closest('[col-id="categories"]') &&
                !button.closest('[col-id="iconUrl"]')
            );
        }) || null;
    }

    function findEditButtonInActionsCell(cell) {
        const buttons = [
            ...Array.from(cell.querySelectorAll('button[title="Edit"]')),
            ...Array.from(cell.querySelectorAll('[aria-label="edit"], .anticon-edit')).map((element) => {
                return element.closest("button");
            })
        ].filter(Boolean);

        return buttons.find((button, index) => {
            return (
                buttons.indexOf(button) === index &&
                isVisible(button) &&
                !isDisabled(button)
            );
        }) || null;
    }

    function findActionsEditButtonForCandidate(candidate) {
        const actionCells = Array.from(document.querySelectorAll('[col-id="actions_pinned"]'))
            .filter(isVisible)
            .map((cell) => ({
                cell,
                row: cell.closest('[role="row"][row-index]')
            }))
            .filter((item) => item.row && rowsRepresentSameDataRow(candidate.row, item.row));

        for (const item of actionCells) {
            const editButton = findEditButtonInActionsCell(item.cell);
            if (editButton) {
                return {
                    row: item.row,
                    editButton,
                    key: getRowKey(item.row)
                };
            }
        }

        return null;
    }

    function getVisibleRows() {
        return Array.from(document.querySelectorAll('[role="row"][row-index]')).filter(isVisible);
    }

    function getVisibleNamedRows(expectedName) {
        return getVisibleRows()
            .map((row) => {
                const rowName = getRowName(row);
                const match = getNameMatchDetails(rowName, expectedName);

                return {
                    row,
                    name: rowName,
                    provider: getRowProviderName(row),
                    nameMatch: match,
                    key: getRowKey(row)
                };
            })
            .filter((item) => item.name);
    }

    function findBestVisibleRowCandidate(expectedName, seenRows) {
        const candidates = getVisibleNamedRows(expectedName)
            .filter((item) => !seenRows.has(item.key))
            .sort((left, right) => {
                if (right.nameMatch.score !== left.nameMatch.score) {
                    return right.nameMatch.score - left.nameMatch.score;
                }

                return normalizeText(left.name).length - normalizeText(right.name).length;
            });

        return candidates[0] || null;
    }

    function getVisibleEditableRows() {
        return getVisibleRows()
            .map((row) => {
                const editButton = findEditButtonInRow(row);

                if (!editButton) {
                    return null;
                }

                return {
                    row,
                    editButton,
                    key: getRowKey(row)
                };
            })
            .filter(Boolean);
    }

    function findVisibleRowByKey(key) {
        return getVisibleRows().find((row) => getRowKey(row) === key) || null;
    }

    function findVisibleRowsByKey(key) {
        return getVisibleRows().filter((row) => getRowKey(row) === key);
    }

    function findVisibleRowsForCandidate(candidate) {
        return getVisibleRows().filter((row) => {
            return getRowKey(row) === candidate.key || rowsRepresentSameDataRow(candidate.row, row);
        });
    }

    function findVisibleEditableRowByKey(key) {
        return getVisibleEditableRows().find((item) => item.key === key) || null;
    }

    function findEditableRowSegmentForCandidate(candidate) {
        const actionsMatch = findActionsEditButtonForCandidate(candidate);
        if (actionsMatch) {
            return actionsMatch;
        }

        for (const row of findVisibleRowsForCandidate(candidate)) {
            const editButton = findEditButtonInRow(row);
            if (editButton) {
                return {
                    row,
                    editButton,
                    key: getRowKey(row)
                };
            }
        }

        return null;
    }

    function getGridRootForRow(row) {
        return row.closest(".ag-root-wrapper, .ag-root") || document;
    }

    function getHorizontalScrollViewports(root = document) {
        return Array.from(root.querySelectorAll(".ag-body-horizontal-scroll-viewport, .ag-center-cols-viewport"))
            .filter(isVisible)
            .filter((viewport) => viewport.scrollWidth > viewport.clientWidth + 2);
    }

    function scrollHorizontalViewport(viewport, left) {
        const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        const nextLeft = Math.max(0, Math.min(max, left));
        viewport.scrollLeft = nextLeft;
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
        return nextLeft;
    }

    async function resetHorizontalScrollForNames() {
        for (const viewport of getHorizontalScrollViewports()) {
            scrollHorizontalViewport(viewport, 0);
        }

        await sleep(150);
    }

    async function findEditableCandidate(candidate) {
        let editableSegment = findEditableRowSegmentForCandidate(candidate);
        if (editableSegment) {
            return { ...candidate, ...editableSegment };
        }

        let row = findVisibleRowByKey(candidate.key) || candidate.row;
        let editButton = findEditButtonInRow(row);

        if (editButton) {
            return { ...candidate, row, editButton, key: getRowKey(row) };
        }

        const root = getGridRootForRow(row);
        const viewport = getHorizontalScrollViewports(root)[0] || null;
        if (!viewport) {
            return null;
        }

        const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
        const positions = Array.from(new Set([
            viewport.scrollLeft,
            max,
            Math.round(max * 0.75),
            Math.round(max * 0.5),
            Math.round(max * 0.25),
            0
        ].filter((position) => Number.isFinite(position))));

        for (const position of positions) {
            scrollHorizontalViewport(viewport, position);
            await sleep(SETTINGS.CLICK_DELAY);

            editableSegment = findEditableRowSegmentForCandidate(candidate);
            if (editableSegment) {
                return { ...candidate, ...editableSegment };
            }

            row = findVisibleRowByKey(candidate.key) || candidate.row;
            editButton = findEditButtonInRow(row);
            if (editButton) {
                return { ...candidate, row, editButton, key: getRowKey(row) };
            }
        }

        return null;
    }

    function scrollAgGridDown() {
        const viewport = Array.from(document.querySelectorAll(".ag-body-viewport")).find(isVisible);
        if (!viewport) {
            return false;
        }

        const before = viewport.scrollTop;
        const max = Math.max(0, viewport.scrollHeight - viewport.clientHeight);
        if (before >= max - 2) {
            return false;
        }

        const step = Math.max(Math.floor(viewport.clientHeight * 0.85), 240);
        viewport.scrollTop = Math.min(max, before + step);
        viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
        return viewport.scrollTop !== before;
    }

    function findGameModal() {
        return Array.from(document.querySelectorAll(".ant-modal"))
            .reverse()
            .find((modal) => isVisible(modal) && modal.querySelector("form") && modal.querySelector(".ant-switch")) || null;
    }

    async function waitForGameModal() {
        const modal = await waitFor(findGameModal, "Game edit modal was not found.");
        await sleep(SETTINGS.MODAL_DELAY);
        console.log("Modal opened.");
        return modal;
    }

    function findAdditionalFormItem(modal) {
        const rows = Array.from(modal.querySelectorAll(".ant-form-item-row, .ant-form-item"));
        return rows.find((row) => {
            const label = row.querySelector(".ant-form-item-label label");
            const text = normalizeText((label && (label.getAttribute("title") || label.textContent)) || "");
            return text.toLowerCase() === "additional";
        }) || null;
    }

    function switchTextFromLabel(label, switchButton) {
        if (!label) {
            return "";
        }

        const parts = Array.from(label.children)
            .filter((child) => child !== switchButton && !child.contains(switchButton))
            .map((child) => normalizeText(child.textContent))
            .filter(Boolean);

        return normalizeText(parts.join(" "));
    }

    function switchTextFromContainer(switchButton) {
        const item = switchButton.closest(".ant-space-item") || switchButton.parentElement;
        if (!item) {
            return "";
        }

        const clone = item.cloneNode(true);
        clone.querySelectorAll("button, .ant-switch, .ant-switch-inner, .ant-switch-handle").forEach((node) => node.remove());
        return normalizeText(clone.textContent);
    }

    function getSwitchLabelText(switchButton) {
        return switchTextFromLabel(switchButton.closest("label"), switchButton) || switchTextFromContainer(switchButton);
    }

    function isSwitchChecked(switchButton) {
        return switchButton.getAttribute("aria-checked") === "true" || switchButton.classList.contains("ant-switch-checked");
    }

    function uniqueCheckboxLabels(labels) {
        const result = [];
        const seen = new Set();

        for (const label of labels || []) {
            const value = normalizeText(label);
            const key = value.toLowerCase();
            if (!value || seen.has(key)) {
                continue;
            }

            seen.add(key);
            result.push(value);
        }

        return result;
    }

    function getTargetCheckboxLabels(game) {
        return uniqueCheckboxLabels(game && game.checkboxes);
    }

    function findAdditionalSwitch(modal, checkboxLabel) {
        const root = findAdditionalFormItem(modal) || modal;
        const target = normalizeText(checkboxLabel).toLowerCase();

        return Array.from(root.querySelectorAll('button[role="switch"]')).find((switchButton) => {
            return isVisible(switchButton) && normalizeText(getSwitchLabelText(switchButton)).toLowerCase() === target;
        }) || null;
    }

    async function setAdditionalSwitch(modal, checkboxLabel) {
        const switchButton = await waitFor(
            () => findAdditionalSwitch(modal, checkboxLabel),
            `Additional checkbox "${checkboxLabel}" was not found.`
        );
        const before = isSwitchChecked(switchButton);

        if (before === TARGET_CHECKED) {
            return { changed: false, before, after: before };
        }

        fullClick(switchButton);
        await waitFor(
            () => isSwitchChecked(switchButton) === TARGET_CHECKED,
            `Additional checkbox "${checkboxLabel}" did not become ${TARGET_CHECKED ? "checked" : "unchecked"}.`,
            5000
        );

        return { changed: true, before, after: TARGET_CHECKED };
    }

    function findSaveButton(modal) {
        return findButtonByText(modal, "Save");
    }

    async function closeModal(modal) {
        if (!modal || !document.body.contains(modal) || !isVisible(modal)) {
            return;
        }

        const cancelButton = findButtonByText(modal, "Cancel");
        const closeButton = modal.querySelector(".ant-modal-close");

        if (cancelButton) {
            fullClick(cancelButton);
        } else if (closeButton && isVisible(closeButton) && !isDisabled(closeButton)) {
            fullClick(closeButton);
        } else {
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
            document.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", code: "Escape", bubbles: true }));
        }

        await waitFor(() => !document.body.contains(modal) || !isVisible(modal), "Modal did not close.");
        await sleep(SETTINGS.AFTER_CLOSE_DELAY);
    }

    async function closeOpenGameModal() {
        const modal = findGameModal();
        if (modal) {
            await closeModal(modal).catch(() => {});
        }
    }

    async function openRowModal(candidate) {
        candidate.row.scrollIntoView({ block: "center", inline: "nearest" });
        await sleep(SETTINGS.CLICK_DELAY);

        const refreshed = await findEditableCandidate(findVisibleEditableRowByKey(candidate.key) || candidate);
        if (!refreshed) {
            throw new Error("Edit button became unavailable.");
        }

        const editButton = refreshed.editButton;
        if (!editButton || !isVisible(editButton) || isDisabled(editButton)) {
            throw new Error("Edit button became unavailable.");
        }

        fullClick(editButton);
        return waitForGameModal();
    }

    async function processGame(game, index, total) {
        const name = game.name;
        console.log(`[${index + 1}/${total}] ${name}`);

        await performSearch(name);
        await resetHorizontalScrollForNames();

        const seenRows = new Set();
        let checkedRows = 0;
        let foundAnyRows = false;
        let nameMismatchRows = 0;
        let providerMismatchRows = 0;
        let scrollAttemptsWithoutCandidate = 0;
        const expectedProviders = getExpectedProviderNames(game);

        while (checkedRows < SETTINGS.MAX_ROWS_PER_GAME) {
            ensureNotStopped();

            const namedCandidate = findBestVisibleRowCandidate(name, seenRows);

            if (!namedCandidate) {
                const scrolled = scrollAgGridDown();
                if (!scrolled || scrollAttemptsWithoutCandidate >= 2) {
                    break;
                }
                scrollAttemptsWithoutCandidate += 1;
                await sleep(SETTINGS.CLICK_DELAY);
                await resetHorizontalScrollForNames();
                continue;
            }

            scrollAttemptsWithoutCandidate = 0;
            foundAnyRows = true;
            seenRows.add(namedCandidate.key);
            checkedRows += 1;

            if (STRICT_NAME_MATCH && !rowNameMatchesExpected(namedCandidate.row, name)) {
                nameMismatchRows += 1;
                console.log(`Name mismatch. Expected "${name}", got "${getRowName(namedCandidate.row)}". Skipping row.`);
                continue;
            }

            if (!rowProviderMatchesExpected(namedCandidate.row, game)) {
                providerMismatchRows += 1;
                console.log(`Provider mismatch. Expected "${expectedProviders.join(", ")}", got "${getRowProviderName(namedCandidate.row)}". Skipping row.`);
                continue;
            }

            if (namedCandidate.nameMatch.score < 1000) {
                console.log(`Closest row name: "${namedCandidate.name}" (${namedCandidate.nameMatch.reason}, score ${namedCandidate.nameMatch.score}).`);
            }

            const candidate = await findEditableCandidate(namedCandidate);
            if (!candidate) {
                throw new Error(`Edit button was not found for matched row "${namedCandidate.name}".`);
            }

            const modal = await openRowModal(candidate);
            const actualProviderName = getRowProviderName(candidate.row) || namedCandidate.provider;
            if (expectedProviders.length) {
                console.log(`Provider matched: ${actualProviderName}`);
            }

            const checkboxLabels = getTargetCheckboxLabels(game);
            if (!checkboxLabels.length) {
                report.checkboxNotFound.push({
                    name,
                    providerName: actualProviderName,
                    checkedRows,
                    checkboxes: [],
                    error: "No Additional checkboxes were configured for this game."
                });
                console.warn("No Additional checkboxes were configured for this game.");
                await closeModal(modal);
                return;
            }

            const switchResults = [];
            const missingCheckboxes = [];

            for (const checkboxLabel of checkboxLabels) {
                try {
                    const switchResult = await setAdditionalSwitch(modal, checkboxLabel);
                    switchResults.push({
                        checkbox: checkboxLabel,
                        ...switchResult
                    });
                } catch (error) {
                    missingCheckboxes.push({
                        checkbox: checkboxLabel,
                        error: error.message || String(error)
                    });
                }
            }

            if (missingCheckboxes.length) {
                for (const item of missingCheckboxes) {
                    report.checkboxNotFound.push({
                        name,
                        providerName: actualProviderName,
                        checkedRows,
                        checkbox: item.checkbox,
                        checkboxes: checkboxLabels,
                        error: item.error
                    });
                }
                console.warn("One or more Additional checkboxes were not found. Modal will be closed without saving.", missingCheckboxes);
                await closeModal(modal);
                return;
            }

            const changedSwitches = switchResults.filter((item) => item.changed);
            if (!changedSwitches.length) {
                report.alreadySet.push({
                    name,
                    providerName: actualProviderName,
                    checkedRows,
                    checkboxes: checkboxLabels,
                    checked: TARGET_CHECKED
                });
                console.log(`${checkboxLabels.join(", ")} already ${TARGET_CHECKED ? "checked" : "unchecked"}. Save was not clicked.`);
                await closeModal(modal);
                return;
            }

            const saveButton = await waitFor(() => findSaveButton(modal), "Save button was not found.");
            fullClick(saveButton);
            console.log("Save clicked.");

            await waitFor(() => {
                return !document.body.contains(modal) || !isVisible(modal);
            }, "Modal did not close after Save.");

            await sleep(SETTINGS.AFTER_SAVE_DELAY);
            report.updated.push({
                name,
                providerName: actualProviderName,
                checkedRows,
                checkboxes: checkboxLabels,
                changedCheckboxes: changedSwitches.map((item) => item.checkbox),
                checked: TARGET_CHECKED
            });
            console.log(`${changedSwitches.map((item) => item.checkbox).join(", ")} changed to ${TARGET_CHECKED ? "checked" : "unchecked"}.`);
            return;
        }

        if (!foundAnyRows) {
            report.noResults.push({
                name,
                checkedRows
            });
            console.warn("No editable rows were found.");
        } else if (STRICT_NAME_MATCH && nameMismatchRows > 0 && checkedRows === nameMismatchRows) {
            report.nameMismatch.push({
                name,
                checkedRows,
                error: "Strict name match failed for every checked row."
            });
            console.warn("Strict name match failed for every checked row.");
        } else if (expectedProviders.length && providerMismatchRows > 0 && checkedRows === providerMismatchRows) {
            report.providerMismatch.push({
                name,
                expectedProviders,
                checkedRows,
                error: "Provider match failed for every checked row."
            });
            console.warn("Provider match failed for every checked row.");
        } else {
            report.noResults.push({
                name,
                checkedRows,
                nameMismatchRows,
                providerMismatchRows,
                error: "No row matched the game name and provider."
            });
            console.warn("No row matched the game name and provider.");
        }
    }

    function printSummary() {
        const summary = {
            TargetCheckboxes: "from table",
            TargetChecked: TARGET_CHECKED,
            MatchMode: "name-and-provider",
            StrictNameMatch: STRICT_NAME_MATCH,
            Updated: report.updated.length,
            AlreadySet: report.alreadySet.length,
            NoResults: report.noResults.length,
            NameMismatch: report.nameMismatch.length,
            ProviderMismatch: report.providerMismatch.length,
            CheckboxNotFound: report.checkboxNotFound.length,
            Errors: report.errors.length
        };
        console.table(summary);
        console.log("Full report is available at window.checkboxSetterReport", report);
    }

    try {
        for (let index = 0; index < GAMES.length; index += 1) {
            ensureNotStopped();

            const game = GAMES[index];
            try {
                await processGame(game, index, GAMES.length);
            } catch (error) {
                if (error instanceof StopRequested) {
                    throw error;
                }

                report.errors.push({
                    name: game && game.name,
                    checkedRows: 0,
                    error: error.message || String(error)
                });
                console.error("Game processing error:", error);
                await closeOpenGameModal();
            }
        }
    } catch (error) {
        if (error instanceof StopRequested) {
            console.warn("Stopped by user.");
        } else {
            console.error("Fatal error:", error);
            report.errors.push({
                name: "",
                checkedRows: 0,
                error: error.message || String(error)
            });
        }
    } finally {
        window.__checkboxSetterRunning = false;
        printSummary();
    }
})();
