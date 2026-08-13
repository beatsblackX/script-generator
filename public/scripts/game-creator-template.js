(async () => {
    const SCRIPT_NAME = "Добавление игр";
    const TASKS = __GAME_TASKS__;
    const CONFIG = {
        actionDelay: __ACTION_DELAY__,
        waitTimeout: 20000,
        optionTimeout: 12000,
    };

    if (window.gameCreatorRunner?.running) {
        console.warn(`${SCRIPT_NAME} уже работает. Второй экземпляр не запущен.`);
        return;
    }

    const runner = {
        running: true,
        stopRequested: false,
        success: [],
        skipped: [],
        errors: [],
        missingOptions: [],
        missingAdditional: [],
        stop() {
            this.stopRequested = true;
            console.warn(`${SCRIPT_NAME}: остановка запрошена`);
        }
    };

    window.gameCreatorRunner = runner;

    class StopRequested extends Error {
        constructor() {
            super("Stop requested");
            this.name = "StopRequested";
        }
    }

    class AlreadyExistsSkip extends Error {
        constructor(message) {
            super(message || "Error while create game");
            this.name = "AlreadyExistsSkip";
        }
    }

    function sleep(ms) {
        return new Promise((resolve) => setTimeout(resolve, ms));
    }

    async function pause() {
        const delay = Math.max(0, Number(CONFIG.actionDelay) || 0);
        if (delay) {
            await sleep(delay);
        }
    }

    function assertNotStopped() {
        if (runner.stopRequested) {
            throw new StopRequested();
        }
    }

    async function waitFor(getter, message, timeout = CONFIG.waitTimeout, interval = 120) {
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
            await sleep(interval);
        }

        const suffix = lastError ? ` Last error: ${lastError.message || String(lastError)}` : "";
        throw new Error(`${message}${suffix}`);
    }

    function normalizeText(value) {
        return String(value || "").replace(/\s+/g, " ").trim();
    }

    function normalizeLoose(value) {
        return normalizeText(value).casefold ? normalizeText(value).casefold() : normalizeText(value).toLowerCase();
    }

    function sameText(left, right) {
        return normalizeText(left) === normalizeText(right) || normalizeLoose(left) === normalizeLoose(right);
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
            !element ||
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
            if (typeof element.focus === "function") {
                element.focus();
            }
        }
        for (const type of ["mousedown", "mouseup", "click"]) {
            element.dispatchEvent(new MouseEvent(type, {
                bubbles: true,
                cancelable: true,
                view: window,
                button: 0,
            }));
        }
    }

    function setNativeInputValue(input, value) {
        const prototype = input instanceof HTMLTextAreaElement
            ? HTMLTextAreaElement.prototype
            : HTMLInputElement.prototype;
        const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

        if (descriptor && descriptor.set) {
            descriptor.set.call(input, String(value));
        } else {
            input.value = String(value);
        }

        input.dispatchEvent(new InputEvent("input", {
            bubbles: true,
            inputType: value ? "insertText" : "deleteContentBackward",
            data: String(value || ""),
        }));
        input.dispatchEvent(new Event("change", { bubbles: true }));
        input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter" }));
    }

    function findButtonByText(root, text) {
        return Array.from(root.querySelectorAll("button")).find((button) => {
            return normalizeText(button.textContent) === text && isVisible(button) && !isDisabled(button);
        }) || null;
    }

    function findCreateGameButton() {
        return Array.from(document.querySelectorAll("button")).find((button) => {
            return normalizeText(button.textContent) === "Create Game" && isVisible(button) && !isDisabled(button);
        }) || null;
    }

    function findVisibleCreateModal() {
        return Array.from(document.querySelectorAll(".ant-modal-content"))
            .filter(isVisible)
            .reverse()
            .find((modal) => {
                const title = normalizeText(modal.querySelector(".ant-modal-title")?.textContent);
                return title === "Create Game" || Boolean(modal.querySelector("#form_item_name"));
            }) || null;
    }

    async function openCreateModal() {
        const createButton = await waitFor(() => findCreateGameButton(), "Create Game button was not found.");
        fullClick(createButton);
        await pause();
        return waitFor(() => findVisibleCreateModal(), "Create Game modal did not open.");
    }

    function closeModal(modal) {
        const closeButton = modal.closest(".ant-modal")?.querySelector(".ant-modal-close");
        const cancelButton = findButtonByText(modal, "Cancel");
        if (closeButton && isVisible(closeButton) && !isDisabled(closeButton)) {
            fullClick(closeButton);
        } else if (cancelButton) {
            fullClick(cancelButton);
        } else {
            document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", code: "Escape", bubbles: true }));
            document.dispatchEvent(new KeyboardEvent("keyup", { key: "Escape", code: "Escape", bubbles: true }));
        }
    }

    function randomPosition() {
        const min = 1000000000;
        const max = 9999999999;
        return String(Math.floor(min + Math.random() * (max - min + 1)));
    }

    function setInputById(modal, id, value, label) {
        const input = modal.querySelector(`#${id}`);
        if (!input) {
            throw new Error(`${label} input was not found.`);
        }
        input.scrollIntoView({ block: "center", inline: "center" });
        input.focus();
        setNativeInputValue(input, value);
    }

    function getSelectRoot(modal, inputId) {
        const input = modal.querySelector(`#${inputId}`);
        return input ? input.closest(".ant-select") : null;
    }

    function getSelectedValues(root) {
        if (!root) {
            return [];
        }
        return Array.from(root.querySelectorAll(".ant-select-selection-item"))
            .map((item) => normalizeText(item.getAttribute("title") || item.textContent))
            .filter(Boolean);
    }

    function hasSelectedValue(root, value) {
        return getSelectedValues(root).some((item) => sameText(item, value));
    }

    function optionText(option) {
        return normalizeText(
            option.getAttribute("title") ||
            option.querySelector(".ant-select-item-option-content")?.textContent ||
            option.textContent
        );
    }

    function optionMatches(option, value) {
        return sameText(optionText(option), value);
    }

    function findOption(dropdown, value) {
        const options = Array.from(dropdown.querySelectorAll(".ant-select-item-option, [role='option']"))
            .filter((option) => isVisible(option) && !option.classList.contains("ant-select-item-option-disabled"));
        return options.find((option) => normalizeText(optionText(option)) === normalizeText(value)) ||
            options.find((option) => optionMatches(option, value)) ||
            null;
    }

    function findDropdownForInput(input, value) {
        const ids = [
            input.getAttribute("aria-controls"),
            input.getAttribute("aria-owns"),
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
        return visibleDropdowns.find((dropdown) => findOption(dropdown, value)) || visibleDropdowns.at(-1) || null;
    }

    async function selectAntOption(modal, inputId, value, label, multiple = false) {
        const cleanValue = normalizeText(value);
        if (!cleanValue) {
            return;
        }

        const input = modal.querySelector(`#${inputId}`);
        const root = getSelectRoot(modal, inputId);
        if (!input || !root) {
            throw new Error(`${label} select was not found.`);
        }

        if (multiple && hasSelectedValue(root, cleanValue)) {
            console.log(`${label}: already selected ${cleanValue}`);
            return;
        }

        fullClick(root.querySelector(".ant-select-selector") || root);
        await pause();

        try {
            input.focus();
            setNativeInputValue(input, "");
            setNativeInputValue(input, cleanValue);
        } catch (_error) {
            // Some multiple Ant selects keep the search input readonly until opened.
        }

        const dropdown = await waitFor(
            () => findDropdownForInput(input, cleanValue),
            `${label} dropdown was not found for "${cleanValue}".`,
            CONFIG.optionTimeout
        );
        const option = await waitFor(
            () => findOption(dropdown, cleanValue),
            `${label} option was not found: "${cleanValue}".`,
            CONFIG.optionTimeout
        );

        fullClick(option);
        await pause();

        if (multiple) {
            await waitFor(() => hasSelectedValue(root, cleanValue), `${label} did not select "${cleanValue}".`, 5000).catch(() => {});
        }
    }

    async function selectMany(modal, inputId, values, label) {
        for (const value of values || []) {
            try {
                await selectAntOption(modal, inputId, value, label, true);
            } catch (error) {
                runner.missingOptions.push({ label, value, error: error.message || String(error) });
                console.warn(`${label} option skipped: ${value}`, error);
            }
        }
    }

    function findAdditionalFormItem(root) {
        const rows = Array.from(root.querySelectorAll(".ant-form-item-row, .ant-form-item"));
        return rows.find((row) => {
            const label = row.querySelector(".ant-form-item-label label");
            const text = normalizeText((label && (label.getAttribute("title") || label.textContent)) || "");
            return text.toLowerCase() === "additional";
        }) || null;
    }

    function switchTextFromContainer(switchButton) {
        const label = switchButton.closest("label");
        if (label) {
            const parts = Array.from(label.children)
                .filter((child) => child !== switchButton && !child.contains(switchButton))
                .map((child) => normalizeText(child.textContent))
                .filter(Boolean);
            if (parts.length) {
                return normalizeText(parts.join(" "));
            }
        }
        const item = switchButton.closest(".ant-space-item") || switchButton.parentElement;
        if (!item) {
            return "";
        }
        const clone = item.cloneNode(true);
        clone.querySelectorAll("button, .ant-switch, .ant-switch-inner, .ant-switch-handle").forEach((node) => node.remove());
        return normalizeText(clone.textContent);
    }

    function isSwitchChecked(switchButton) {
        return switchButton.getAttribute("aria-checked") === "true" || switchButton.classList.contains("ant-switch-checked");
    }

    async function setAdditionalsExact(modal, values) {
        const additionalRoot = findAdditionalFormItem(modal) || modal;
        const targetLabels = (values || []).map(normalizeText).filter(Boolean);
        const matchedLabels = new Set();
        const switches = Array.from(additionalRoot.querySelectorAll('button[role="switch"]'))
            .filter(isVisible)
            .map((switchButton) => ({
                switchButton,
                label: switchTextFromContainer(switchButton),
            }))
            .filter((item) => item.label);

        for (const item of switches) {
            const shouldBeEnabled = targetLabels.some((target) => sameText(item.label, target));
            if (shouldBeEnabled) {
                matchedLabels.add(targetLabels.find((target) => sameText(item.label, target)) || item.label);
            }

            const checked = isSwitchChecked(item.switchButton);
            if (checked === shouldBeEnabled) {
                console.log(`Additional already ${shouldBeEnabled ? "enabled" : "disabled"}: ${item.label}`);
                continue;
            }

            fullClick(item.switchButton);
            await pause();
            await waitFor(
                () => isSwitchChecked(item.switchButton) === shouldBeEnabled,
                `Additional did not become ${shouldBeEnabled ? "enabled" : "disabled"}: ${item.label}`,
                5000
            );
            console.log(`Additional ${shouldBeEnabled ? "enabled" : "disabled"}: ${item.label}`);
        }

        for (const target of targetLabels) {
            if (!Array.from(matchedLabels).some((label) => sameText(label, target))) {
                runner.missingAdditional.push({ label: target });
                console.warn(`Additional checkbox was not found: ${target}`);
            }
        }
    }

    function findSaveButton(modal) {
        return findButtonByText(modal, "Save");
    }

    function findCreateGameErrorMessage(ignoredMessages = new Set()) {
        return Array.from(document.querySelectorAll(".ant-message-custom-content.ant-message-error, .ant-message-error"))
            .filter(isVisible)
            .filter((message) => !ignoredMessages.has(message))
            .find((message) => normalizeText(message.textContent).includes("Error while create game")) || null;
    }

    async function waitForCreateGameErrorToDisappear() {
        await waitFor(
            () => !findCreateGameErrorMessage(),
            "Create game error message did not disappear.",
            5000
        ).catch(() => {});
    }

    async function saveModal(modal) {
        const saveButton = await waitFor(() => findSaveButton(modal), "Save button was not found.");
        await waitForCreateGameErrorToDisappear();
        const oldErrorMessages = new Set(
            Array.from(document.querySelectorAll(".ant-message-custom-content.ant-message-error, .ant-message-error"))
                .filter(isVisible)
        );
        fullClick(saveButton);

        const result = await waitFor(() => {
            const errorMessage = findCreateGameErrorMessage(oldErrorMessages);
            if (errorMessage) {
                return { type: "already-exists", message: normalizeText(errorMessage.textContent) };
            }
            if (!document.body.contains(modal) || !isVisible(modal)) {
                return { type: "saved" };
            }
            return null;
        }, "Modal did not close after Save.");

        await pause();

        if (result.type === "already-exists") {
            throw new AlreadyExistsSkip(result.message);
        }
    }

    async function createGame(task, index) {
        console.log(`[${index}/${TASKS.length}] Create game: ${task.name}`);
        const modal = await openCreateModal();

        setInputById(modal, "form_item_position", randomPosition(), "Position");
        await pause();
        setInputById(modal, "form_item_name", task.name, "Game Name");
        await pause();

        await selectAntOption(modal, "form_item_providerId", task.provider, "Provider");
        setInputById(modal, "form_item_providerGameId", task.providerGameId, "Provider Game ID");
        await pause();
        await selectAntOption(modal, "form_item_gameTypeId", task.gameType, "Game Type");

        await selectMany(modal, "form_item_categories", task.categories || [], "Categories");
        await selectMany(modal, "form_item_gameModes", task.gameModes || [], "Game Modes");

        if (task.status) {
            await selectAntOption(modal, "form_item_status", task.status, "Game Status");
        }

        await setAdditionalsExact(modal, task.additional || []);
        await saveModal(modal);
        runner.success.push(task.name);
        console.log(`Done: ${task.name}`);
    }

    console.log(`${SCRIPT_NAME} started. Games: ${TASKS.length}`);

    for (let index = 0; index < TASKS.length; index += 1) {
        const task = TASKS[index];
        try {
            assertNotStopped();
            await createGame(task, index + 1);
            await pause();
        } catch (error) {
            if (error instanceof StopRequested) {
                break;
            }
            if (error instanceof AlreadyExistsSkip) {
                runner.skipped.push({
                    name: task.name,
                    reason: "already-exists",
                    message: error.message || "Error while create game",
                });
                console.warn(`Skipped existing game: ${task.name}`);
                const modal = findVisibleCreateModal();
                if (modal) {
                    try {
                        closeModal(modal);
                        await pause();
                    } catch (_closeError) {}
                }
                await waitForCreateGameErrorToDisappear();
                continue;
            }
            runner.errors.push({
                name: task.name,
                error: error.message || String(error),
            });
            console.error(`Error while creating "${task.name}":`, error);

            const modal = findVisibleCreateModal();
            if (modal) {
                try {
                    closeModal(modal);
                    await pause();
                } catch (_closeError) {}
            }
        }
    }

    runner.running = false;
    window.gameCreatorRunnerReport = {
        success: runner.success,
        skipped: runner.skipped,
        errors: runner.errors,
        missingOptions: runner.missingOptions,
        missingAdditional: runner.missingAdditional,
    };
    console.table({
        Total: TASKS.length,
        Success: runner.success.length,
        Skipped: runner.skipped.length,
        Errors: runner.errors.length,
        MissingOptions: runner.missingOptions.length,
        MissingAdditional: runner.missingAdditional.length,
    });
    console.log("Report: window.gameCreatorRunnerReport", window.gameCreatorRunnerReport);
})();

