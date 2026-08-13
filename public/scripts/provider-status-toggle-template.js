(async () => {
  const SCRIPT_NAME = "Отключение/Включение провайдеров";

  const TARGET_ACTIVE = __TARGET_ACTIVE__;
  const PROVIDERS = __PROVIDER_NAMES__;

  const SETTINGS = {
    clickDelay: 450,
    searchDelay: 1600,
    modalDelay: 1000,
    saveDelay: 1500,
    waitTimeout: 15000,
    maxHorizontalScrolls: 12
  };

  if (window.__providerStatusToggleRunning) {
    console.warn(`${SCRIPT_NAME} уже работает. Для остановки: stopProviderStatusToggle()`);
    return;
  }

  const report = {
    targetActive: TARGET_ACTIVE,
    updated: [],
    alreadyTarget: [],
    notFound: [],
    nameMismatch: [],
    errors: []
  };

  window.providerStatusToggleReport = report;
  window.__providerStatusToggleRunning = true;
  window.__providerStatusToggleStop = false;
  window.stopProviderStatusToggle = function stopProviderStatusToggle() {
    window.__providerStatusToggleStop = true;
    console.warn("Остановка запрошена. Скрипт остановится после текущего шага.");
  };

  class StopRequested extends Error {
    constructor() {
      super("Stop requested");
      this.name = "StopRequested";
    }
  }

  function sleep(ms) {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  function ensureNotStopped() {
    if (window.__providerStatusToggleStop) {
      throw new StopRequested();
    }
  }

  async function waitFor(callback, message, timeout = SETTINGS.waitTimeout, interval = 120) {
    const startedAt = Date.now();
    let lastError = null;

    while (Date.now() - startedAt < timeout) {
      ensureNotStopped();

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

    const suffix = lastError ? ` Последняя ошибка: ${lastError.message || String(lastError)}` : "";
    throw new Error(`${message}${suffix}`);
  }

  function normalizeText(value) {
    return String(value || "").replace(/\s+/g, " ").trim();
  }

  function normalizeKey(value) {
    return normalizeText(value).casefold ? normalizeText(value).casefold() : normalizeText(value).toLowerCase();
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
      throw new Error("Нельзя нажать на пустой элемент.");
    }

    element.scrollIntoView({ block: "center", inline: "center" });
    try {
      element.focus({ preventScroll: true });
    } catch (_error) {
      if (typeof element.focus === "function") {
        element.focus();
      }
    }

    const rect = element.getBoundingClientRect();
    const options = {
      bubbles: true,
      cancelable: true,
      view: window,
      button: 0,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2
    };

    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup", "click"]) {
      const EventClass = type.startsWith("pointer") && window.PointerEvent ? PointerEvent : MouseEvent;
      element.dispatchEvent(new EventClass(type, options));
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
  }

  function findShowFiltersButton() {
    return Array.from(document.querySelectorAll("button")).find((button) => {
      return normalizeText(button.textContent) === "Show Filters" && isVisible(button) && !isDisabled(button);
    }) || null;
  }

  function areFiltersOpen() {
    return Boolean(
      Array.from(document.querySelectorAll("button")).some((button) => {
        return normalizeText(button.textContent) === "Hide Filters" && isVisible(button);
      }) ||
      Array.from(document.querySelectorAll(".FilterBuilder__content .label-text")).some((label) => {
        return normalizeText(label.textContent) === "Provider";
      })
    );
  }

  async function openFiltersIfNeeded() {
    if (areFiltersOpen()) {
      return;
    }

    const button = await waitFor(findShowFiltersButton, "Кнопка Show Filters не найдена.");
    fullClick(button);
    await waitFor(areFiltersOpen, "Фильтры не открылись после клика Show Filters.");
    await sleep(SETTINGS.clickDelay);
  }

  function findInputContainerByLabel(labelText) {
    return Array.from(document.querySelectorAll(".input-container")).find((container) => {
      return Array.from(container.querySelectorAll(".label-text")).some((label) => {
        return normalizeText(label.textContent) === labelText;
      });
    }) || null;
  }

  function findProviderInput() {
    const container = findInputContainerByLabel("Provider");
    return container ? container.querySelector('input.ant-input[type="text"], input.ant-input') : null;
  }

  function findSearchButton() {
    const filter = document.querySelector(".FilterBuilder__content") || document;
    return Array.from(filter.querySelectorAll("button")).find((button) => {
      const hasSearchIcon = Boolean(button.querySelector('[aria-label="search"]'));
      return (
        normalizeText(button.textContent) === "Search" &&
        hasSearchIcon &&
        isVisible(button) &&
        !isDisabled(button)
      );
    }) || null;
  }

  async function searchProvider(providerName) {
    await openFiltersIfNeeded();

    const input = await waitFor(findProviderInput, "Поле Provider не найдено.");
    setNativeInputValue(input, "");
    await sleep(80);
    setNativeInputValue(input, providerName);
    input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter", code: "Enter" }));
    await sleep(SETTINGS.clickDelay);

    const searchButton = await waitFor(findSearchButton, "Кнопка Search не найдена.");
    fullClick(searchButton);
    console.log(`Поиск провайдера: ${providerName}`);
    await sleep(SETTINGS.searchDelay);
  }

  function getRowKey(row) {
    return `${row.getAttribute("row-id") || ""}|${row.getAttribute("row-index") || ""}`;
  }

  function getRowIdentity(row) {
    return {
      rowId: row?.getAttribute("row-id") || "",
      rowIndex: row?.getAttribute("row-index") || ""
    };
  }

  function isSameRowIdentity(row, identity) {
    if (!row || !identity) {
      return false;
    }

    const rowId = row.getAttribute("row-id") || "";
    const rowIndex = row.getAttribute("row-index") || "";

    if (identity.rowId && rowId && rowId === identity.rowId) {
      return true;
    }

    return Boolean(identity.rowIndex && rowIndex && rowIndex === identity.rowIndex);
  }

  function getVisibleRowsByIdentity(identity) {
    return Array.from(document.querySelectorAll('[role="row"][row-index]'))
      .filter(isVisible)
      .filter((row) => isSameRowIdentity(row, identity));
  }

  function getProviderNameFromRow(row) {
    const nameCell = row.querySelector('[col-id="name"]');
    if (!nameCell) {
      return "";
    }

    const value = nameCell.querySelector(".ag-cell-value") || nameCell;
    return normalizeText(value.textContent);
  }

  function getProviderStatusFromRow(row) {
    const statusCell = row.querySelector('[col-id="active"]');
    if (!statusCell) {
      return null;
    }

    const value = statusCell.querySelector(".ag-cell-value") || statusCell;
    const status = normalizeText(value.textContent).toLowerCase();
    if (status === "active") {
      return true;
    }
    if (status === "blocked") {
      return false;
    }
    return null;
  }

  function findVisibleProviderRow(providerName) {
    const target = normalizeKey(providerName);
    return Array.from(document.querySelectorAll('[role="row"][row-index]'))
      .filter(isVisible)
      .find((row) => normalizeKey(getProviderNameFromRow(row)) === target) || null;
  }

  function isEditButton(button) {
    const hasEditIcon = Boolean(button.querySelector('[aria-label="edit"], .anticon-edit'));
    return (
      (button.getAttribute("title") === "Edit" || hasEditIcon) &&
      isVisible(button) &&
      !isDisabled(button)
    );
  }

  function findVisibleEditButtons() {
    return Array.from(document.querySelectorAll("button")).filter(isEditButton);
  }

  function findEditButtonInRow(row) {
    return Array.from(row.querySelectorAll("button")).find(isEditButton) || null;
  }

  function findEditButtonForRowIdentity(identity) {
    const relatedRows = getVisibleRowsByIdentity(identity);

    for (const relatedRow of relatedRows) {
      const button = findEditButtonInRow(relatedRow);
      if (button) {
        return button;
      }
    }

    return findVisibleEditButtons().find((button) => {
      const buttonRow = button.closest('[role="row"][row-index]');
      return buttonRow && isSameRowIdentity(buttonRow, identity);
    }) || null;
  }

  function getHorizontalViewport() {
    return (
      document.querySelector(".ag-body-horizontal-scroll-viewport") ||
      document.querySelector(".ag-center-cols-viewport") ||
      document.querySelector(".ag-body-viewport")
    );
  }

  function scrollGridRight() {
    const viewport = getHorizontalViewport();
    if (!viewport) {
      return false;
    }

    const before = viewport.scrollLeft;
    const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    if (before >= max - 2) {
      return false;
    }

    const step = Math.max(Math.floor(viewport.clientWidth * 0.75), 300);
    viewport.scrollLeft = Math.min(max, before + step);
    viewport.dispatchEvent(new Event("scroll", { bubbles: true }));
    return viewport.scrollLeft !== before;
  }

  async function findEditButtonForProvider(providerName) {
    let row = await waitFor(() => findVisibleProviderRow(providerName), `Провайдер "${providerName}" не найден в таблице.`);
    const identity = getRowIdentity(row);
    const rowKey = getRowKey(row);

    for (let attempt = 0; attempt <= SETTINGS.maxHorizontalScrolls; attempt += 1) {
      row = Array.from(document.querySelectorAll('[role="row"][row-index]'))
        .filter(isVisible)
        .find((item) => getRowKey(item) === rowKey) || findVisibleProviderRow(providerName);

      const button = findEditButtonForRowIdentity(identity) || (row ? findEditButtonInRow(row) : null);
      if (button) {
        return { row, button };
      }

      if (!scrollGridRight()) {
        break;
      }
      await sleep(SETTINGS.clickDelay);
    }

    const visibleEditButtons = findVisibleEditButtons();
    if (visibleEditButtons.length === 1) {
      console.warn(`Не удалось связать кнопку Edit со строкой "${providerName}" по row-index, нажимаю единственную видимую кнопку Edit.`);
      return { row, button: visibleEditButtons[0] };
    }

    throw new Error(`Кнопка Edit не найдена для провайдера "${providerName}".`);
  }

  function findProviderModal() {
    return Array.from(document.querySelectorAll(".ant-modal"))
      .reverse()
      .find((modal) => {
        const title = normalizeText(modal.querySelector(".ant-modal-title")?.textContent || "");
        return isVisible(modal) && (
          title.includes("Edit provider") ||
          Boolean(modal.querySelector("#form_item_name")) ||
          Array.from(modal.querySelectorAll(".ant-form-item-label label")).some((label) => {
            return normalizeText(label.getAttribute("title") || label.textContent) === "Provider Status";
          })
        );
      }) || null;
  }

  async function waitForProviderModal() {
    const modal = await waitFor(findProviderModal, "Модальное окно провайдера не открылось.");
    await sleep(SETTINGS.modalDelay);
    return modal;
  }

  function getModalProviderName(modal) {
    const input = modal.querySelector("#form_item_name");
    return normalizeText(input?.value || input?.getAttribute("value") || "");
  }

  function findFormItemByLabel(modal, labelText) {
    return Array.from(modal.querySelectorAll(".ant-form-item, .ant-form-item-row")).find((item) => {
      return Array.from(item.querySelectorAll(".ant-form-item-label label")).some((label) => {
        return normalizeText(label.getAttribute("title") || label.textContent) === labelText;
      });
    }) || null;
  }

  function findProviderStatusSwitch(modal) {
    const item = findFormItemByLabel(modal, "Provider Status");
    return item ? item.querySelector('button[role="switch"]') : null;
  }

  function isSwitchChecked(button) {
    return button?.getAttribute("aria-checked") === "true" || button?.classList.contains("ant-switch-checked");
  }

  async function setProviderStatus(modal, providerName) {
    const modalName = getModalProviderName(modal);
    if (modalName && normalizeKey(modalName) !== normalizeKey(providerName)) {
      report.nameMismatch.push({ provider: providerName, modalName });
      throw new Error(`Открылась не та модалка: ожидали "${providerName}", получили "${modalName}".`);
    }

    const statusSwitch = await waitFor(() => findProviderStatusSwitch(modal), "Switch Provider Status не найден.");
    const before = isSwitchChecked(statusSwitch);

    if (before === TARGET_ACTIVE) {
      return { changed: false, before, after: before };
    }

    fullClick(statusSwitch);
    await waitFor(
      () => isSwitchChecked(statusSwitch) === TARGET_ACTIVE,
      `Provider Status не стал ${TARGET_ACTIVE ? "Active" : "Blocked"}.`,
      5000
    );

    return { changed: true, before, after: TARGET_ACTIVE };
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

    await waitFor(() => !document.body.contains(modal) || !isVisible(modal), "Модальное окно не закрылось.");
    await sleep(SETTINGS.clickDelay);
  }

  async function processProvider(providerName, index, total) {
    console.log(`[${index + 1}/${total}] ${providerName}`);
    await searchProvider(providerName);

    let row = null;
    try {
      row = await waitFor(() => findVisibleProviderRow(providerName), `Провайдер "${providerName}" не найден после поиска.`, 8000);
    } catch (_error) {
      row = null;
    }

    if (!row) {
      report.notFound.push({
        provider: providerName,
        error: "Провайдер не найден после поиска."
      });
      console.warn(`${providerName}: не найден после поиска, перехожу к следующему.`);
      return;
    }

    const visibleName = getProviderNameFromRow(row);
    if (normalizeKey(visibleName) !== normalizeKey(providerName)) {
      report.nameMismatch.push({ provider: providerName, rowName: visibleName });
      throw new Error(`Строка не совпала полностью: ожидали "${providerName}", получили "${visibleName}".`);
    }

    const rowStatus = getProviderStatusFromRow(row);
    if (rowStatus === TARGET_ACTIVE) {
      report.alreadyTarget.push({
        provider: providerName,
        active: TARGET_ACTIVE,
        source: "table"
      });
      console.log(`${providerName}: уже ${TARGET_ACTIVE ? "Active" : "Blocked"} в таблице, модалку не открываю.`);
      return;
    }

    const { button } = await findEditButtonForProvider(providerName);
    fullClick(button);

    const modal = await waitForProviderModal();
    const statusResult = await setProviderStatus(modal, providerName);

    if (!statusResult.changed) {
      report.alreadyTarget.push({
        provider: providerName,
        active: TARGET_ACTIVE
      });
      console.log(`${providerName}: уже ${TARGET_ACTIVE ? "Active" : "Blocked"}. Save не нажимаю.`);
      await closeModal(modal);
      return;
    }

    const saveButton = await waitFor(() => findSaveButton(modal), "Кнопка Save не найдена.");
    fullClick(saveButton);
    console.log(`${providerName}: Save нажата.`);

    await waitFor(() => !document.body.contains(modal) || !isVisible(modal), "Модальное окно не закрылось после Save.");
    await sleep(SETTINGS.saveDelay);

    report.updated.push({
      provider: providerName,
      active: TARGET_ACTIVE
    });
    console.log(`${providerName}: переведён в ${TARGET_ACTIVE ? "Active" : "Blocked"}.`);
  }

  function printSummary() {
    console.table({
      TargetActive: TARGET_ACTIVE,
      Updated: report.updated.length,
      AlreadyTarget: report.alreadyTarget.length,
      NotFound: report.notFound.length,
      NameMismatch: report.nameMismatch.length,
      Errors: report.errors.length
    });
    console.log("Полный отчёт: window.providerStatusToggleReport", report);
  }

  try {
    for (let index = 0; index < PROVIDERS.length; index += 1) {
      ensureNotStopped();
      const provider = PROVIDERS[index];

      try {
        await processProvider(provider, index, PROVIDERS.length);
      } catch (error) {
        if (error instanceof StopRequested) {
          throw error;
        }

        const message = error.message || String(error);
        if (message.includes("не найден")) {
          report.notFound.push({ provider, error: message });
        } else {
          report.errors.push({ provider, error: message });
        }
        console.error(`${provider}: ошибка`, error);
        await closeModal(findProviderModal()).catch(() => {});
      }
    }
  } catch (error) {
    if (error instanceof StopRequested) {
      console.warn("Скрипт остановлен пользователем.");
    } else {
      report.errors.push({ provider: "", error: error.message || String(error) });
      console.error("Фатальная ошибка:", error);
    }
  } finally {
    window.__providerStatusToggleRunning = false;
    printSummary();
  }
})();

