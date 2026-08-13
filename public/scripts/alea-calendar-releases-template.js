(async () => {
  "use strict";

  const CONFIG = {
    SCROLL_COLUMNS: __SCROLL_COLUMNS__,
    SCROLL_DELAY: 220,
    MAX_SCROLL_STEPS_PER_CONTAINER: 60,
  };

  const PROVIDER_MAPPINGS = [{"source": "Felix Gaming", "target": "AleaPlay_Felix"}, {"source": "Booming Games", "target": "AleaPlay_Booming_Games"}, {"source": "Betsoft", "target": "AleaPlay_BetSoft"}, {"source": "Playtech", "target": "AleaPlay_Playtech"}, {"source": "Yggdrasil", "target": "AleaPlay_Yggdrasil"}, {"source": "TaDa Gaming", "target": "AleaPlay_TadaGaming"}, {"source": "Belatra", "target": "AleaPlay_BelatraGames"}, {"source": "Amigo Gaming", "target": "AleaPlay_Amigo_Gaming"}, {"source": "7777 gaming", "target": "AleaPlay_7777Gaming"}, {"source": "Ruby Play", "target": "AleaPlay_RubyPlay"}, {"source": "Novomatic", "target": "AleaPlay_Novomatic"}, {"source": "Skywind", "target": "AleaPlay_Skywind"}, {"source": "Booongo", "target": "AleaPlay_Booongo"}, {"source": "Microgaming", "target": "AleaPlay_Microgaming"}, {"source": "KA Gaming", "target": "AleaPlay_KaGaming"}, {"source": "Onlyplay", "target": "AleaPlay_Onlyplay"}, {"source": "Pragmatic Play Live", "target": "AleaPlay_Pragmatic_Play_Live"}, {"source": "TurboGames", "target": "AleaPlay_TurboGames"}, {"source": "Endorphina", "target": "AleaPlay_Endorphina"}, {"source": "Hacksaw Gaming", "target": "AleaPlay_HacksawGaming"}, {"source": "Evolution", "target": "AleaPlay_Evolution"}, {"source": "LagioGaming", "target": "AleaPlay_LagioGaming"}, {"source": "Mancala", "target": "AleaPlay_Mancala"}, {"source": "3 Oaks Gaming", "target": "AleaPlay_3Oaks_Gaming"}, {"source": "Kalamba", "target": "AleaPlay_Kalamba"}, {"source": "Mascot Gaming", "target": "AleaPlay_Mascot"}, {"source": "Fugaso", "target": "AleaPlay_Fugaso"}, {"source": "Pragmatic Play", "target": "AleaPlay_PragmaticPlay"}, {"source": "Red Tiger Gaming", "target": "AleaPlay_Red_Tiger"}, {"source": "NetEnt", "target": "AleaPlay_NetEnt"}, {"source": "Habanero", "target": "AleaPlay_Habanero"}, {"source": "Evoplay", "target": "AleaPlay_Evoplay"}, {"source": "Red Rake Gaming", "target": "AleaPlay_Red_Rake_Gaming"}, {"source": "Spribe", "target": "AleaPlay_Spribe"}, {"source": "Playson", "target": "AleaPlay_Playson"}, {"source": "Galaxsys", "target": "AleaPlay_Galaxsys"}, {"source": "PG Soft", "target": "AleaPlay_PGSoft"}, {"source": "Spinomenal", "target": "AleaPlay_Spinomenal"}, {"source": "Vibra Gaming", "target": "AleaPlay_Vibra_Gaming"}, {"source": "Pascal Gaming", "target": "AleaPlay_PascalGaming"}, {"source": "Skywind Live", "target": "AleaPlay_SkywindLive"}, {"source": "ElaGames", "target": "AleaPlay_ELAGames"}, {"source": "Gaming Corps", "target": "AleaPlay_Gaming_Corps"}, {"source": "OneTouch", "target": "AleaPlay_OneTouch"}, {"source": "Gamzix", "target": "AleaPlay_Gamzix"}];

  let shouldStop = false;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const text = (element) =>
    String(element?.innerText || element?.textContent || "")
      .replace(/\s+/g, " ")
      .trim();

  const isVisible = (element) =>
    !!element && !!(element.offsetWidth || element.offsetHeight || element.getClientRects().length);

  const waitFor = async (fn, timeout = 8000, interval = 150) => {
    const started = Date.now();

    while (Date.now() - started < timeout) {
      const result = fn();

      if (result) return result;

      await sleep(interval);
    }

    return null;
  };

  const clickElement = async (element) => {
    if (!element) return false;
    const view = element.ownerDocument?.defaultView || window;

    try {
      element.scrollIntoView({ block: "center", inline: "center" });
    } catch {}

    await sleep(120);

    element.dispatchEvent(new view.MouseEvent("mouseover", { bubbles: true }));
    element.dispatchEvent(new view.MouseEvent("mousedown", { bubbles: true }));
    element.dispatchEvent(new view.MouseEvent("mouseup", { bubbles: true }));
    element.click();

    return true;
  };

  const closeOpenedMenus = async () => {
    document.dispatchEvent(new KeyboardEvent("keydown", {
      key: "Escape",
      code: "Escape",
      keyCode: 27,
      which: 27,
      bubbles: true,
    }));

    await sleep(250);
  };

  const escapeHtml = (value) =>
    String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#039;");

  const EXPORT_COLUMNS = [
    "Дата релиза",
    "Название",
    "Провайдер",
    "Game ID",
    "Ссылка на игру",
    "Кнопка материалов",
  ];

  const safeFilePart = (value) =>
    String(value || "")
      .replace(/[\\/:*?"<>|]+/g, "_")
      .replace(/\s+/g, "_")
      .replace(/^_+|_+$/g, "")
      .slice(0, 80);

  const getExportBaseName = (rows) => {
    const dates = unique(rows.map((row) => row["Дата релиза"])).filter(Boolean);
    const suffix = dates.length
      ? safeFilePart(dates.length === 1 ? dates[0] : `${dates[0]}_${dates[dates.length - 1]}`)
      : new Date().toISOString().slice(0, 10);

    return `alea_calendar_${suffix || "export"}`;
  };

  const downloadBlob = (content, fileName, type) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = fileName;
    link.style.display = "none";

    document.body.appendChild(link);
    link.click();
    link.remove();

    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const csvCell = (value) => {
    const str = String(value ?? "");

    if (/[",\n\r;]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }

    return str;
  };

  const downloadRowsCsv = (rows) => {
    const lines = [
      EXPORT_COLUMNS.map(csvCell).join(","),
      ...rows.map((row) => EXPORT_COLUMNS.map((column) => csvCell(row[column])).join(",")),
    ];

    downloadBlob(
      "\ufeff" + lines.join("\r\n"),
      `${getExportBaseName(rows)}.csv`,
      "text/csv;charset=utf-8"
    );
  };

  const downloadRowsExcel = (rows) => {
    const header = EXPORT_COLUMNS
      .map((column) => `<th>${escapeHtml(column)}</th>`)
      .join("");
    const body = rows
      .map((row) => `<tr>${EXPORT_COLUMNS.map((column) => `<td>${escapeHtml(row[column])}</td>`).join("")}</tr>`)
      .join("");
    const html = `<!doctype html>
<html>
<head>
  <meta charset="utf-8">
  <style>
    table { border-collapse: collapse; font-family: Arial, sans-serif; font-size: 12px; }
    th, td { border: 1px solid #cbd5e1; padding: 6px 8px; mso-number-format:"\\@"; }
    th { background: #eef2f7; font-weight: 700; }
  </style>
</head>
<body>
  <table>
    <thead><tr>${header}</tr></thead>
    <tbody>${body}</tbody>
  </table>
</body>
</html>`;

    downloadBlob(
      "\ufeff" + html,
      `${getExportBaseName(rows)}.xls`,
      "application/vnd.ms-excel;charset=utf-8"
    );
  };

  const unique = (items) => {
    const result = [];
    const seen = new Set();

    for (const item of items) {
      const value = String(item || "").trim();
      const key = value.toLowerCase();

      if (!value || seen.has(key)) continue;

      seen.add(key);
      result.push(value);
    }

    return result;
  };

  const normalizeProviderName = (value) =>
    String(value || "")
      .trim()
      .replace(/\s+/g, " ")
      .toLowerCase();

  const providerMappingLookup = new Map(
    PROVIDER_MAPPINGS.map((mapping) => [
      normalizeProviderName(mapping.source ?? mapping.from),
      mapping.target ?? mapping.to,
    ])
    .filter(([source, target]) => source && target)
  );

  const mapProviderName = (value) => {
    const textValue = String(value || "").trim();
    if (!textValue) return textValue;

    const direct = providerMappingLookup.get(normalizeProviderName(textValue));
    if (direct) return direct;

    const delimiter = textValue.includes(";") ? ";" : (textValue.includes(",") ? "," : "");
    if (!delimiter) return textValue;

    return textValue
      .split(delimiter)
      .map((part) => {
        const clean = part.trim();
        return providerMappingLookup.get(normalizeProviderName(clean)) || clean;
      })
      .join(`${delimiter} `);
  };

  const attrValue = (value) => String(value).replace(/["\\]/g, "\\$&");

  const getDateFromCell = (cell) => {
    const testId = cell?.getAttribute?.("data-testid") || "";
    const match = testId.match(/game-calendar_week-view-cell_(\d{4}-\d{2}-\d{2})/);

    return match ? match[1] : "";
  };

  const getDayLabel = (date) => {
    if (!date) return "";

    const header = document.querySelector(`[data-testid="view-date-${attrValue(date)}"]`);
    if (!header) return "";

    return text(header);
  };

  const getDayCells = () =>
    [...document.querySelectorAll('[data-testid^="game-calendar_week-view-cell_"]')];

  const getCardContainers = (cell) => {
    const candidates = [...cell.querySelectorAll('[data-testid="Card__Box"]')];
    const cards = candidates.filter((card) => {
      const hasGameLink = Boolean(card.querySelector('a[href*="/games/"]'));
      const hasImageBox = Boolean(
        card.querySelector('[data-testid="CardImage__Box"]') ||
        card.querySelector('[data-testid="card-image"]')
      );

      return hasGameLink && hasImageBox;
    });

    return [...new Set(cards)];
  };

  const getGameId = (card, scope) => {
    const link = card.querySelector('a[href*="/games/"]');
    const href = link?.getAttribute("href") || link?.href || "";
    const fromHref = href.match(/\/games\/(\d+)/)?.[1];

    if (fromHref) return fromHref;

    const downloadButton = scope?.querySelector?.('[data-testid^="card-download-select-button-"]');
    return downloadButton?.getAttribute("data-testid")?.match(/card-download-select-button-(\d+)/)?.[1] || "";
  };

  const getGameUrl = (card) => {
    const link = card.querySelector('a[href*="/games/"]');
    const href = link?.getAttribute("href") || "";

    if (!href) return "";

    try {
      return new URL(href, location.origin).href;
    } catch {
      return href;
    }
  };

  const getCardScope = (card) => {
    let node = card;

    for (let depth = 0; node && depth < 5; depth++) {
      if (node.querySelector?.('[data-testid="CardDownloadSelect__Box"]')) {
        return node;
      }

      node = node.parentElement;
    }

    return card.parentElement || card;
  };

  const getMaterials = (scope, gameId) => {
    const selector = gameId
      ? `[data-testid^="download-"][data-testid$="-${attrValue(gameId)}"]`
      : '[data-testid^="download-"]';
    const items = [...scope.querySelectorAll(selector)];
    const materials = [];

    for (const item of items) {
      const testId = item.getAttribute("data-testid") || "";
      const type = testId
        .replace(/^download-/, "")
        .replace(new RegExp(`-${gameId}$`), "");
      const label = text(item);

      materials.push({
        type,
        label,
        testId,
      });
    }

    return materials;
  };

  const extractCard = (cell, card, indexInDay) => {
    const date = getDateFromCell(cell);
    const scope = getCardScope(card);
    const link = card.querySelector('a[href*="/games/"]');
    const image = card.querySelector('[data-testid="card-image"]');
    const gameId = getGameId(card, scope);
    const downloadButton = scope.querySelector('[data-testid^="card-download-select-button-"]');
    const name = text(link) || link?.getAttribute("aria-label") || image?.getAttribute("alt") || "";
    const provider = mapProviderName(text(card.querySelector('[data-testid="card-subtitle"]')));

    const row = {
      "Дата релиза": date,
      "Название": name,
      "Провайдер": provider,
      "Game ID": gameId,
      "Ссылка на игру": getGameUrl(card),
      "Кнопка материалов": gameId ? `downloadAleaCalendarMaterials("${gameId}")` : "",
    };

    Object.defineProperties(row, {
      __downloadButtonTestId: {
        value: downloadButton?.getAttribute("data-testid") || "",
        enumerable: false,
      },
    });

    return row;
  };

  const makeRowKey = (row) =>
    [
      row["Дата релиза"],
      row["Game ID"],
      row["Название"],
      row["Провайдер"],
    ].join("||");

  const collectVisibleRows = (rowsByKey) => {
    const cells = getDayCells();

    for (const cell of cells) {
      const cards = getCardContainers(cell);

      cards.forEach((card, index) => {
        const row = extractCard(cell, card, index);
        const key = makeRowKey(row);

        if (!row["Название"] || rowsByKey.has(key)) return;

        rowsByKey.set(key, row);
      });
    }
  };

  const getScrollableContainers = (root) => {
    const candidates = [root, ...root.querySelectorAll("*")];

    return candidates.filter((element) => {
      const style = getComputedStyle(element);
      const canScrollY = /(auto|scroll|overlay)/.test(style.overflowY);
      return canScrollY && element.scrollHeight > element.clientHeight + 8;
    });
  };

  const scrollContainerAndCollect = async (container, rowsByKey) => {
    let previousTop = -1;

    container.scrollTop = 0;
    await sleep(CONFIG.SCROLL_DELAY);
    collectVisibleRows(rowsByKey);

    for (let step = 0; step < CONFIG.MAX_SCROLL_STEPS_PER_CONTAINER; step++) {
      if (shouldStop) return;

      previousTop = container.scrollTop;
      container.scrollTop = Math.min(
        container.scrollHeight,
        container.scrollTop + Math.max(220, Math.floor(container.clientHeight * 0.8))
      );

      await sleep(CONFIG.SCROLL_DELAY);
      collectVisibleRows(rowsByKey);

      if (container.scrollTop === previousTop) break;
      if (container.scrollTop + container.clientHeight >= container.scrollHeight - 4) break;
    }
  };

  const scrollColumnsAndCollect = async (rowsByKey) => {
    const cells = getDayCells();

    for (const cell of cells) {
      if (shouldStop) return;

      const date = getDateFromCell(cell);
      const containers = getScrollableContainers(cell);

      console.log(`[Alea Calendar] Проверяю столбик ${date || "без даты"}. Скролл-контейнеров: ${containers.length}`);

      for (const container of containers) {
        if (shouldStop) return;
        await scrollContainerAndCollect(container, rowsByKey);
      }
    }
  };

  const sortRows = (rows) => {
    return [...rows].sort((left, right) => {
      const dateCompare = String(left["Дата релиза"]).localeCompare(String(right["Дата релиза"]));
      if (dateCompare) return dateCompare;

      return String(left["Название"]).localeCompare(String(right["Название"]), "ru");
    });
  };

  const getDownloadRow = (gameId) =>
    (window.aleaCalendarReleaseRows || []).find((row) => String(row["Game ID"]) === String(gameId)) || null;

  const getGameDetailUrl = (row) => {
    const existingUrl = row?.["Ссылка на игру"];

    if (existingUrl) return existingUrl;

    const gameId = row?.["Game ID"];
    if (!gameId) return "";

    try {
      return new URL(`/games/${gameId}`, location.origin).href;
    } catch {
      return `/games/${gameId}`;
    }
  };

  const waitForInWindow = async (targetWindow, fn, timeout = 45000, interval = 250) => {
    const started = Date.now();

    while (Date.now() - started < timeout) {
      try {
        if (!targetWindow || targetWindow.closed) return null;

        const result = fn(targetWindow.document, targetWindow);
        if (result) return result;
      } catch {}

      await sleep(interval);
    }

    return null;
  };

  const findVisibleInDocument = (targetDocument, selector) =>
    [...targetDocument.querySelectorAll(selector)].find(isVisible) || null;

  const getVisibleGameDetailDownloadOptions = (targetDocument) =>
    [...targetDocument.querySelectorAll('[role="menuitem"][data-testid], [data-testid^="Download_"]')]
      .filter(isVisible)
      .map((item) => `${item.getAttribute("data-testid") || ""}: ${text(item)}`)
      .filter(Boolean);

  const openGameDetailWindow = (detailUrl, gameId) => {
    const gameWindow = window.open(detailUrl, `alea-game-${gameId}`);

    if (gameWindow) {
      try {
        gameWindow.focus();
      } catch {}
    }

    return gameWindow;
  };

  const downloadMaterialsForGame = async (gameId) => {
    const row = getDownloadRow(gameId);

    if (!row) {
      console.warn(`[Alea Calendar] Игра с Game ID ${gameId} не найдена в собранной таблице.`);
      return false;
    }

    const detailUrl = getGameDetailUrl(row);

    if (!detailUrl) {
      console.warn(`[Alea Calendar] Не удалось собрать ссылку на страницу игры: ${row["Название"]} (${gameId})`);
      return false;
    }

    const gameWindow = openGameDetailWindow(detailUrl, gameId);

    if (!gameWindow) {
      console.warn(`[Alea Calendar] Браузер заблокировал открытие страницы игры. Разреши pop-up для сайта и повтори: ${row["Название"]} (${gameId})`);
      return false;
    }

    await closeOpenedMenus();

    console.log(`[Alea Calendar] Открываю страницу игры для полного промо-пакета: ${row["Название"]} (${gameId})`);

    const downloadButton = await waitForInWindow(
      gameWindow,
      (targetDocument) => findVisibleInDocument(targetDocument, '[data-testid="GameDetailDownload__Button"]'),
      60000,
      300
    );

    if (!downloadButton) {
      console.warn(`[Alea Calendar] На странице игры не найдена кнопка скачивания: ${row["Название"]} (${gameId})`);
      return false;
    }

    await clickElement(downloadButton);

    const fullPromoAction = await waitForInWindow(
      gameWindow,
      (targetDocument) => findVisibleInDocument(targetDocument, '[data-testid="Download_Full_Promo_Pack_Action"]'),
      15000,
      250
    );

    if (!fullPromoAction) {
      const visibleOptions = await waitForInWindow(
        gameWindow,
        (targetDocument) => {
          const items = getVisibleGameDetailDownloadOptions(targetDocument);
          return items.length ? items : null;
        },
        3000,
        250
      );

      console.warn(
        `[Alea Calendar] Пункт полного промо-пакета не найден: ${row["Название"]} (${gameId}). Доступные пункты:`,
        visibleOptions || []
      );

      return false;
    }

    console.log(`[Alea Calendar] Скачиваю полный промо-пакет: ${row["Название"]} (${gameId})`);
    await clickElement(fullPromoAction);
    await sleep(1000);

    console.log(`[Alea Calendar] Скачивание полного промо-пакета запущено: ${row["Название"]} (${gameId})`);

    return true;
  };

  const renderHtmlTable = (rows) => {
    document.querySelector("#alea-calendar-exporter-panel")?.remove();

    const panel = document.createElement("div");
    panel.id = "alea-calendar-exporter-panel";
    panel.style.cssText = `
      position: fixed;
      inset: 24px;
      z-index: 999999;
      display: grid;
      grid-template-rows: auto 1fr;
      min-width: 720px;
      background: #ffffff;
      color: #111827;
      border: 1px solid #cbd5e1;
      border-radius: 10px;
      box-shadow: 0 24px 60px rgba(15, 23, 42, .28);
      font-family: Arial, sans-serif;
      overflow: hidden;
    `;

    panel.innerHTML = `
      <div style="display:flex;align-items:center;justify-content:space-between;gap:12px;padding:12px 14px;border-bottom:1px solid #e5e7eb;background:#f8fafc;">
        <div>
          <div style="font-weight:800;font-size:15px;">Alea Calendar Export</div>
          <div style="font-size:12px;color:#64748b;margin-top:2px;">Игр: ${rows.length}. Ссылки в колонке материалов открывают страницу игры и скачивают полный промо-пакет.</div>
        </div>
        <div style="display:flex;align-items:center;gap:8px;">
          <button type="button" data-ace-download-csv style="border:1px solid #0f766e;background:#ffffff;color:#0f766e;border-radius:7px;padding:7px 10px;cursor:pointer;font-weight:700;">Скачать CSV</button>
          <button type="button" data-ace-download-xls style="border:1px solid #0f766e;background:#ffffff;color:#0f766e;border-radius:7px;padding:7px 10px;cursor:pointer;font-weight:700;">Скачать Excel</button>
          <button type="button" data-ace-close style="border:1px solid #cbd5e1;background:#ffffff;border-radius:7px;padding:7px 10px;cursor:pointer;font-weight:700;">Закрыть</button>
        </div>
      </div>
      <div style="overflow:auto;">
        <table style="width:100%;border-collapse:collapse;font-size:12px;">
          <thead>
            <tr style="background:#eef2f7;text-align:left;">
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Дата релиза</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Название</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Провайдер</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Game ID</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Ссылка на игру</th>
              <th style="padding:8px;border-bottom:1px solid #cbd5e1;">Кнопка материалов</th>
            </tr>
          </thead>
          <tbody>
            ${rows.map((row) => `
              <tr>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(row["Дата релиза"])}</td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;font-weight:700;">${escapeHtml(row["Название"])}</td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(row["Провайдер"])}</td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">${escapeHtml(row["Game ID"])}</td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">
                  ${row["Ссылка на игру"] ? `<a href="${escapeHtml(row["Ссылка на игру"])}" target="_blank" rel="noopener">Открыть</a>` : ""}
                </td>
                <td style="padding:8px;border-bottom:1px solid #e5e7eb;">
                  ${row["Game ID"] ? `<a href="#" data-ace-download="${escapeHtml(row["Game ID"])}">Скачать промо-пакет</a>` : ""}
                </td>
              </tr>
            `).join("")}
          </tbody>
        </table>
      </div>
    `;

    panel.querySelector("[data-ace-close]")?.addEventListener("click", () => panel.remove());
    panel.querySelector("[data-ace-download-csv]")?.addEventListener("click", () => downloadRowsCsv(rows));
    panel.querySelector("[data-ace-download-xls]")?.addEventListener("click", () => downloadRowsExcel(rows));
    panel.querySelectorAll("[data-ace-download]").forEach((link) => {
      link.addEventListener("click", async (event) => {
        event.preventDefault();
        await downloadMaterialsForGame(link.getAttribute("data-ace-download"));
      });
    });

    document.body.appendChild(panel);
  };

  const run = async () => {
    const rowsByKey = new Map();

    window.stopAleaCalendarExporter = () => {
      shouldStop = true;
      console.warn("[Alea Calendar] Остановка запрошена.");
    };

    console.log("[Alea Calendar] Старт. Остановить можно командой: stopAleaCalendarExporter()");

    collectVisibleRows(rowsByKey);

    if (CONFIG.SCROLL_COLUMNS) {
      await scrollColumnsAndCollect(rowsByKey);
    }

    const rows = sortRows(rowsByKey.values()).map((row) => ({
      ...row,
      "Провайдер": mapProviderName(row["Провайдер"]),
    }));

    window.aleaCalendarReleaseRows = rows;
    window.downloadAleaCalendarMaterials = downloadMaterialsForGame;
    window.aleaCalendarDownloadMaterials = downloadMaterialsForGame;
    window.aleaCalendarReleaseReport = {
      rows,
      count: rows.length,
      dates: unique(rows.map((row) => row["Дата релиза"])),
      providerMappings: PROVIDER_MAPPINGS.length,
      generatedAt: new Date().toISOString(),
    };

    renderHtmlTable(rows);
    console.table(rows);
    console.log(`[Alea Calendar] Готово. Собрано игр: ${rows.length}. Зависимостей провайдеров: ${PROVIDER_MAPPINGS.length}`);
    console.log("[Alea Calendar] Данные также лежат тут: window.aleaCalendarReleaseRows");
    console.log('[Alea Calendar] Скачать полный промо-пакет можно кликом в таблице на странице или командой: downloadAleaCalendarMaterials("GAME_ID")');
    console.log("[Alea Calendar] Отчёт: window.aleaCalendarReleaseReport", window.aleaCalendarReleaseReport);
  };

  await run();
})();

