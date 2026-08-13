(async () => {
    if (window.__gameActivatorRunning) {
        console.warn("Game activator is already running. Use stopGameActivator() before starting another run.");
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

    const GAMES = __ACTIVATION_GAMES__;
    const TARGET_STATUS = __TARGET_STATUS__;
    const MATCH_BY_NAME_ONLY = __MATCH_BY_NAME_ONLY__;
    const STRICT_NAME_MATCH = __STRICT_NAME_MATCH__;

    window.__gameActivatorRunning = true;
    window.__gameActivatorStop = false;
    window.stopGameActivator = function stopGameActivator() {
        window.__gameActivatorStop = true;
        console.warn("Stop requested. The script will stop after the current step.");
    };

    const report = {
        targetStatus: TARGET_STATUS,
        matchMode: MATCH_BY_NAME_ONLY ? "name-only" : "provider-id",
        activated: [],
        alreadyActive: [],
        ambiguous: [],
        noResults: [],
        idNotFound: [],
        nameMismatch: [],
        providerMismatch: [],
        errors: []
    };
    window.gameActivationReport = report;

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
        if (window.__gameActivatorStop) {
            throw new StopRequested();
        }
    }

    function normalizeText(value) {
        return String(value || "").replace(/\s+/g, " ").trim();
    }

    function normalizeId(value) {
        return normalizeText(value).toLowerCase();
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
            .find((modal) => isVisible(modal) && modal.querySelector("#form_item_providerGameId")) || null;
    }

    async function waitForGameModal() {
        const modal = await waitFor(findGameModal, "Game edit modal was not found.");
        await sleep(SETTINGS.MODAL_DELAY);
        console.log("Modal opened.");
        return modal;
    }

    function getProviderGameId(modal) {
        const input = modal.querySelector("#form_item_providerGameId");
        if (!input) {
            throw new Error("Provider Game ID input was not found.");
        }
        return normalizeText(input.value || input.getAttribute("value") || "");
    }

    function getStatusInput(modal) {
        return modal.querySelector("input#form_item_status");
    }

    function getStatusSelectRoot(statusInput) {
        return statusInput ? statusInput.closest(".ant-select") : null;
    }

    function getCurrentStatus(modal) {
        const statusInput = getStatusInput(modal);
        const root = getStatusSelectRoot(statusInput);
        const selectedItem = root ? root.querySelector(".ant-select-selection-item") : null;
        return normalizeText(
            (selectedItem && (selectedItem.getAttribute("title") || selectedItem.textContent)) || ""
        ).toUpperCase();
    }

    function findStatusOption(dropdown) {
        return Array.from(dropdown.querySelectorAll(".ant-select-item-option, [role='option']")).find((option) => {
            return isVisible(option) && normalizeText(option.textContent).toUpperCase() === TARGET_STATUS;
        }) || null;
    }

    function findStatusDropdown(statusInput) {
        const ids = [
            statusInput.getAttribute("aria-controls"),
            statusInput.getAttribute("aria-owns")
        ].filter(Boolean);

        for (const id of ids) {
            const owned = document.getElementById(id);
            if (!owned) {
                continue;
            }

            const dropdown = owned.closest(".ant-select-dropdown") || owned;
            if (dropdown && isVisible(dropdown)) {
                return dropdown;
            }
        }

        return Array.from(document.querySelectorAll(".ant-select-dropdown:not(.ant-select-dropdown-hidden)"))
            .filter(isVisible)
            .find((dropdown) => findStatusOption(dropdown)) || null;
    }

    async function selectTargetStatus(modal) {
        const statusInput = getStatusInput(modal);
        if (!statusInput) {
            throw new Error("Game Status input was not found.");
        }

        fullClick(statusInput);
        await waitFor(() => {
            return statusInput.getAttribute("aria-expanded") === "true" || findStatusDropdown(statusInput);
        }, "Game Status dropdown did not open.");

        const dropdown = await waitFor(() => findStatusDropdown(statusInput), "Game Status dropdown was not found.");
        const statusOption = findStatusOption(dropdown);
        if (!statusOption) {
            throw new Error(`${TARGET_STATUS} option was not found.`);
        }

        fullClick(statusOption);
        await waitFor(() => getCurrentStatus(modal) === TARGET_STATUS, `Game Status did not become ${TARGET_STATUS}.`);
        console.log(`${TARGET_STATUS} selected.`);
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
        const ids = Array.isArray(game.ids) ? game.ids.filter(Boolean) : [];
        const expectedProviderId = ids[0] || "";

        console.log(`[${index + 1}/${total}] ${name}`);

        if (!MATCH_BY_NAME_ONLY && ids.length !== 1) {
            report.ambiguous.push({
                name,
                providerId: expectedProviderId,
                checkedRows: 0,
                error: `Excel match is not unique: ${game.excelStatus || "ambiguous"}`
            });
            console.warn("Skipped because Excel match is not unique.", game);
            return;
        }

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
            const actualProviderId = getProviderGameId(modal);
            console.log(`Provider Game ID: ${actualProviderId}`);
            const actualProviderName = getRowProviderName(candidate.row) || namedCandidate.provider;
            if (expectedProviders.length) {
                console.log(`Provider matched: ${actualProviderName}`);
            }

            if (!MATCH_BY_NAME_ONLY && normalizeId(actualProviderId) !== normalizeId(expectedProviderId)) {
                console.log("ID mismatch. Closing modal and checking the next row.");
                await closeModal(modal);
                continue;
            }

            console.log(MATCH_BY_NAME_ONLY ? "Name-only mode: Provider Game ID check skipped." : "ID matched.");
            const currentStatus = getCurrentStatus(modal);
            if (currentStatus === TARGET_STATUS) {
                report.alreadyActive.push({
                    name,
                    providerId: MATCH_BY_NAME_ONLY ? actualProviderId : expectedProviderId,
                    providerName: actualProviderName,
                    checkedRows,
                    status: TARGET_STATUS
                });
                console.log(`Game is already ${TARGET_STATUS}. Save was not clicked.`);
                await closeModal(modal);
                return;
            }

            await selectTargetStatus(modal);

            const saveButton = await waitFor(() => findSaveButton(modal), "Save button was not found.");
            fullClick(saveButton);
            console.log("Save clicked.");

            await waitFor(() => {
                return !document.body.contains(modal) || !isVisible(modal);
            }, "Modal did not close after Save.");

            await sleep(SETTINGS.AFTER_SAVE_DELAY);
            report.activated.push({
                name,
                providerId: MATCH_BY_NAME_ONLY ? actualProviderId : expectedProviderId,
                providerName: actualProviderName,
                checkedRows,
                status: TARGET_STATUS
            });
            console.log(`Game status changed to ${TARGET_STATUS}.`);
            return;
        }

        if (!foundAnyRows) {
            report.noResults.push({
                name,
                providerId: expectedProviderId,
                checkedRows
            });
            console.warn("No editable rows were found.");
        } else if (STRICT_NAME_MATCH && nameMismatchRows > 0 && checkedRows === nameMismatchRows) {
            report.nameMismatch.push({
                name,
                providerId: expectedProviderId,
                checkedRows,
                error: "Strict name match failed for every checked row."
            });
            console.warn("Strict name match failed for every checked row.");
        } else if (expectedProviders.length && providerMismatchRows > 0 && checkedRows === providerMismatchRows) {
            report.providerMismatch.push({
                name,
                providerId: expectedProviderId,
                expectedProviders,
                checkedRows,
                error: "Provider match failed for every checked row."
            });
            console.warn("Provider match failed for every checked row.");
        } else {
            report.idNotFound.push({
                name,
                providerId: expectedProviderId,
                checkedRows,
                nameMismatchRows,
                providerMismatchRows,
                error: "Expected Provider Game ID was not found in checked rows."
            });
            console.warn("Expected Provider Game ID was not found.");
        }
    }

    function printSummary() {
        const summary = {
            TargetStatus: TARGET_STATUS,
            MatchMode: MATCH_BY_NAME_ONLY ? "name-only" : "provider-id",
            StrictNameMatch: STRICT_NAME_MATCH,
            Updated: report.activated.length,
            AlreadyTargetStatus: report.alreadyActive.length,
            Ambiguous: report.ambiguous.length,
            NoResults: report.noResults.length,
            IdNotFound: report.idNotFound.length,
            NameMismatch: report.nameMismatch.length,
            ProviderMismatch: report.providerMismatch.length,
            Errors: report.errors.length
        };
        console.table(summary);
        console.log("Full report is available at window.gameActivationReport", report);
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
                    providerId: MATCH_BY_NAME_ONLY ? "" : (game && Array.isArray(game.ids) ? game.ids[0] || "" : ""),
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
                providerId: "",
                checkedRows: 0,
                error: error.message || String(error)
            });
        }
    } finally {
        window.__gameActivatorRunning = false;
        printSummary();
    }
})();
