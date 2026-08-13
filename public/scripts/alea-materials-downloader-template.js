(async () => {
  const games = __GAME_NAMES__;
  const DELAY_AFTER_SEARCH_INPUT = 2500;
  const DELAY_AFTER_ROW_FOUND = 600;

  let shouldStop = false;
  const results = [];

  window.aleaMaterialsDownloadReport = results;
  window.stopAleaMaterialsDownloader = () => {
    shouldStop = true;
    console.warn("Остановка запрошена. Скрипт остановится после текущей игры.");
  };

  const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const normalize = (text) =>
    String(text || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();

  const waitFor = async (fn, timeout = 20000, interval = 200) => {
    const started = Date.now();

    while (Date.now() - started < timeout) {
      const result = fn();
      if (result) return result;
      await delay(interval);
    }

    throw new Error("Timeout waiting for element");
  };

  const setInputValue = (input, value) => {
    const prototype = Object.getPrototypeOf(input);
    const descriptor = Object.getOwnPropertyDescriptor(prototype, "value");

    if (descriptor?.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }

    input.dispatchEvent(new InputEvent("input", {
      bubbles: true,
      inputType: value ? "insertText" : "deleteContentBackward",
      data: value,
    }));

    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const clickElement = async (element) => {
    element.scrollIntoView({ block: "center", inline: "center" });
    await delay(150);

    element.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
    element.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
    element.click();
  };

  const findSearchInput = () =>
    document.querySelector('[data-testid="TableSearch_Input"]') ||
    document.querySelector('input[placeholder="Пошук"]') ||
    document.querySelector('input[role="textbox"]');

  const findRows = () =>
    [...document.querySelectorAll('tr[data-testid^="table-row-"]')];

  const findGameRow = (gameName) => {
    const target = normalize(gameName);
    const rows = findRows();

    return rows.find((row) => {
      const nameCell = row.querySelector('[data-testid^="table-row-cell-name-"]');
      const link = nameCell?.querySelector("a");
      const text = normalize(link?.textContent || nameCell?.textContent);

      return text === target || text.includes(target);
    });
  };

  const closeOpenedMenu = async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
    }));

    await delay(300);
  };

  const downloadAssetsForGame = async (game) => {
    console.log(`Ищу игру: ${game}`);

    const searchInput = await waitFor(findSearchInput);

    searchInput.focus();
    setInputValue(searchInput, "");
    await delay(500);

    setInputValue(searchInput, game);
    await delay(DELAY_AFTER_SEARCH_INPUT);

    const row = await waitFor(() => findGameRow(game), 25000);
    await delay(DELAY_AFTER_ROW_FOUND);

    const actionButton = row.querySelector('[data-testid^="action-button-"]');
    if (!actionButton) {
      throw new Error("Не найдена кнопка действий в строке игры");
    }

    await clickElement(actionButton);

    const downloadItem = await waitFor(() =>
      document.querySelector('[data-testid^="action-download-assets-"]')
    );

    await clickElement(downloadItem);

    console.log(`Скачивание запущено: ${game}`);
  };

  console.log(`Старт. Игр в списке: ${games.length}`);
  console.log("Остановить скрипт можно командой: stopAleaMaterialsDownloader()");

  for (const game of games) {
    if (shouldStop) {
      console.warn("Остановлено пользователем.");
      break;
    }

    try {
      await closeOpenedMenu();
      await downloadAssetsForGame(game);

      results.push({
        game,
        status: "ok",
      });

      await delay(3000);
    } catch (error) {
      console.error(`Ошибка для игры "${game}":`, error);

      results.push({
        game,
        status: "error",
        error: error.message,
      });

      await closeOpenedMenu();
      await delay(1000);
    }
  }

  console.table(results);
  console.log("Готово");
})();

