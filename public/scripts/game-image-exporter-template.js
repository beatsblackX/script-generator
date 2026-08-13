(() => {
  'use strict';

  /***********************
   * НАСТРОЙКИ
   ***********************/
  const CONFIG = {
    EXACT_GAME_MATCH: __EXACT_GAME_MATCH__,

    DELAY_AFTER_FILTERS: 600,
    DELAY_AFTER_INPUT: 250,
    DELAY_AFTER_SEARCH: 1600,
    DELAY_AFTER_DOWNLOAD: 500,

    WAIT_ROW_MS: 12000,

    FORCE_WEBP_EXTENSION: __FORCE_WEBP_EXTENSION__,

    FALLBACK_DIRECT_LINK: __FALLBACK_DIRECT_LINK__,
  };

  /***********************
   * СПИСОК ИГР
   ***********************/
  const GAMES = __GAMES__;

  /***********************
   * СЛУЖЕБНОЕ
   ***********************/
  let SHOULD_STOP = false;
  let DIRECTORY_HANDLE = null;

  const RESULTS = {
    success: [],
    notFoundInGrid: [],
    imageNotFound: [],
    savedToFolder: [],
    downloadFallback: [],
    downloadFailed: [],
    errors: [],
  };

  window.GameImageExporter = {
    stop() {
      SHOULD_STOP = true;
      console.warn('[GameImageExporter] Остановка запрошена.');
    },
    results: RESULTS,
  };

  const sleep = (ms) => new Promise(resolve => setTimeout(resolve, ms));

  const text = (el) =>
    (el?.innerText || el?.textContent || '')
      .replace(/\s+/g, ' ')
      .trim();

  const isVisible = (el) =>
    !!el && !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);

  const normalize = (value) => {
    return String(value || '')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/ё/g, 'е')
      .replace(/Ё/g, 'Е')
      .toLowerCase()
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  };

  const sanitizeFilename = (name) => {
    return String(name || 'image')
      .replace(/[\\/:*?"<>|]/g, '_')
      .replace(/\s+/g, ' ')
      .replace(/[. ]+$/g, '')
      .trim()
      .slice(0, 170) || 'image';
  };

  const cssEscape = (value) => {
    if (window.CSS?.escape) return CSS.escape(value);
    return String(value).replace(/["\\]/g, '\\$&');
  };

  const clickEl = (el) => {
    if (!el) return false;

    try {
      el.scrollIntoView({ block: 'center', inline: 'center' });
    } catch {}

    el.dispatchEvent(new MouseEvent('mouseover', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('mouseup', { bubbles: true }));
    el.dispatchEvent(new MouseEvent('click', { bubbles: true }));

    return true;
  };

  const waitFor = async (fn, timeoutMs = 10000, intervalMs = 150) => {
    const started = Date.now();

    while (Date.now() - started < timeoutMs) {
      const result = fn();

      if (result) return result;

      await sleep(intervalMs);
    }

    return null;
  };

  const setNativeInputValue = (input, value) => {
    const prototype = Object.getPrototypeOf(input);
    const descriptor = Object.getOwnPropertyDescriptor(prototype, 'value');

    input.focus();

    if (descriptor?.set) {
      descriptor.set.call(input, value);
    } else {
      input.value = value;
    }

    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));
    input.dispatchEvent(new KeyboardEvent('keyup', { bubbles: true, key: 'Enter' }));
  };

  const updatePanelStatus = (message) => {
    const el = document.querySelector('#gie-status');

    if (el) el.textContent = message;

    console.log(`[GameImageExporter] ${message}`);
  };

  const updateFolderStatus = (message) => {
    const el = document.querySelector('#gie-folder');

    if (el) el.textContent = message;
  };

  /***********************
   * UI-ПАНЕЛЬ
   ***********************/
  const createPanel = () => {
    const old = document.querySelector('#gie-panel');
    if (old) old.remove();

    const panel = document.createElement('div');
    panel.id = 'gie-panel';
    panel.style.cssText = `
      position: fixed;
      right: 22px;
      bottom: 22px;
      z-index: 999999;
      width: 360px;
      padding: 16px;
      background: #ffffff;
      color: #111827;
      border: 1px solid #dbe3ef;
      border-radius: 16px;
      box-shadow: 0 14px 40px rgba(15, 23, 42, .22);
      font-family: Arial, sans-serif;
      font-size: 13px;
    `;

    panel.innerHTML = `
      <div style="
        display:flex;
        align-items:center;
        justify-content:space-between;
        margin-bottom:12px;
      ">
        <div style="font-weight:800;font-size:15px;color:#0f172a;">
          Game Image Exporter
        </div>
        <div style="
          padding:4px 8px;
          border-radius:999px;
          background:#e0f2fe;
          color:#0369a1;
          font-size:11px;
          font-weight:700;
        ">
          WEBP
        </div>
      </div>

      <div id="gie-status" style="
        margin-bottom:10px;
        line-height:1.45;
        color:#334155;
        background:#f8fafc;
        border:1px solid #e2e8f0;
        border-radius:10px;
        padding:10px;
        min-height:38px;
      ">
        Готов к запуску
      </div>

      <div id="gie-folder" style="
        margin-bottom:12px;
        line-height:1.35;
        color:#64748b;
        font-size:12px;
      ">
        Папка не выбрана
      </div>

      <button id="gie-pick-folder" style="
        width:100%;
        padding:10px 12px;
        border:0;
        border-radius:10px;
        cursor:pointer;
        font-weight:800;
        margin-bottom:8px;
        color:#ffffff;
        background:#2563eb;
      ">
        Выбрать папку
      </button>

      <button id="gie-start" style="
        width:100%;
        padding:10px 12px;
        border:0;
        border-radius:10px;
        cursor:pointer;
        font-weight:800;
        margin-bottom:8px;
        color:#ffffff;
        background:#16a34a;
      ">
        Старт выгрузки
      </button>

      <button id="gie-stop" style="
        width:100%;
        padding:10px 12px;
        border:1px solid #fecaca;
        border-radius:10px;
        cursor:pointer;
        font-weight:700;
        color:#991b1b;
        background:#fee2e2;
      ">
        Остановить
      </button>
    `;

    document.body.appendChild(panel);

    document.querySelector('#gie-pick-folder').onclick = async () => {
      await pickDirectory();
    };

    document.querySelector('#gie-start').onclick = async () => {
      SHOULD_STOP = false;
      await run();
    };

    document.querySelector('#gie-stop').onclick = () => {
      SHOULD_STOP = true;
      updatePanelStatus('Остановка после текущего действия...');
    };
  };

  const pickDirectory = async () => {
    if (!window.showDirectoryPicker) {
      DIRECTORY_HANDLE = null;
      updateFolderStatus('Выбор папки не поддерживается. Будет обычная папка загрузок браузера.');
      updatePanelStatus('Браузер не поддерживает выбор папки. Используй Chrome / Edge.');
      return;
    }

    try {
      DIRECTORY_HANDLE = await window.showDirectoryPicker({
        mode: 'readwrite',
      });

      updateFolderStatus(`Выбрана папка: ${DIRECTORY_HANDLE.name}`);
      updatePanelStatus('Папка выбрана. Можно запускать выгрузку.');
    } catch (error) {
      DIRECTORY_HANDLE = null;
      updateFolderStatus('Папка не выбрана');
      updatePanelStatus('Выбор папки отменён.');
    }
  };

  /***********************
   * ФИЛЬТРЫ / ПОИСК
   ***********************/
  const ensureFiltersOpen = async () => {
    const showFiltersButton = [...document.querySelectorAll('button')]
      .find(btn => isVisible(btn) && text(btn).includes('Show Filters'));

    if (showFiltersButton) {
      clickEl(showFiltersButton);
      await sleep(CONFIG.DELAY_AFTER_FILTERS);
    }
  };

  const findGameNameInput = () => {
    const containers = [...document.querySelectorAll('.input-container')];

    for (const container of containers) {
      const label = [...container.querySelectorAll('.label-text')]
        .find(el => text(el) === 'Game Name');

      if (label) {
        const input = container.querySelector('input.ant-input, input[type="text"], input');

        if (input) return input;
      }
    }

    const labels = [...document.querySelectorAll('.label-text')]
      .filter(el => text(el) === 'Game Name');

    for (const label of labels) {
      const container =
        label.closest('.input-container') ||
        label.parentElement?.parentElement?.parentElement;

      const input = container?.querySelector?.('input.ant-input, input[type="text"], input');

      if (input) return input;
    }

    return null;
  };

  const findSearchButton = () => {
    return [...document.querySelectorAll('button')]
      .find(btn => isVisible(btn) && text(btn) === 'Search');
  };

  const searchGame = async (gameName) => {
    await ensureFiltersOpen();

    const input = await waitFor(findGameNameInput, 7000);

    if (!input) {
      throw new Error('Не найден input Game Name');
    }

    setNativeInputValue(input, '');
    await sleep(100);

    setNativeInputValue(input, gameName);
    await sleep(CONFIG.DELAY_AFTER_INPUT);

    const searchButton = await waitFor(findSearchButton, 7000);

    if (!searchButton) {
      throw new Error('Не найдена кнопка Search');
    }

    clickEl(searchButton);
    await sleep(CONFIG.DELAY_AFTER_SEARCH);
  };

  /***********************
   * AG GRID
   ***********************/
  const getRows = () => {
    return [...document.querySelectorAll('.ag-row[role="row"]')]
      .filter(isVisible);
  };

  const getRowName = (row) => {
    const nameCell = row.querySelector('[col-id="name"] .ag-cell-value');

    if (!nameCell) return '';

    return text(nameCell);
  };

  const getRowProvider = (row) => {
    const providerCell = row.querySelector('[col-id="providerNames"] .ag-cell-value');

    return providerCell ? text(providerCell) : '';
  };

  const getGameName = (game) => {
    return typeof game === 'string' ? game : game.name;
  };

  const getGameProviders = (game) => {
    if (!game || typeof game !== 'object') return [];

    const raw = [
      game.provider,
      ...(Array.isArray(game.providers) ? game.providers : []),
    ];
    const providers = [];
    const seen = new Set();

    for (const provider of raw) {
      const value = text({ textContent: provider });
      const key = normalize(value);

      if (!value || seen.has(key)) continue;

      seen.add(key);
      providers.push(value);
    }

    return providers;
  };

  const providerMatches = (actualProvider, expectedProvider) => {
    const actual = normalize(actualProvider);
    const expected = normalize(expectedProvider);

    if (!expected) return true;
    if (!actual) return false;
    if (actual === expected) return true;

    return String(actualProvider || '')
      .split(/[,;|/]+/)
      .map(item => normalize(item))
      .filter(Boolean)
      .includes(expected);
  };

  const rowMatchesProvider = (row, game) => {
    const providers = getGameProviders(game);

    if (!providers.length) return true;

    const actualProvider = getRowProvider(row);

    return providers.some(provider => providerMatches(actualProvider, provider));
  };

  const rowMatchesGame = (row, game) => {
    const gameName = getGameName(game);
    const rowName = getRowName(row);

    if (!rowName) return false;

    if (CONFIG.EXACT_GAME_MATCH) {
      return normalize(rowName) === normalize(gameName) && rowMatchesProvider(row, game);
    }

    return normalize(rowName).includes(normalize(gameName)) && rowMatchesProvider(row, game);
  };

  const setGridHorizontalScroll = async (left) => {
    const scrollTargets = [
      ...document.querySelectorAll('.ag-body-horizontal-scroll-viewport'),
      ...document.querySelectorAll('.ag-center-cols-viewport'),
      ...document.querySelectorAll('.ag-body-viewport'),
    ];

    for (const el of scrollTargets) {
      try {
        el.scrollLeft = left;
        el.dispatchEvent(new Event('scroll', { bubbles: true }));
      } catch {}
    }

    await sleep(450);
  };

  const findMatchingRow = async (game) => {
    await setGridHorizontalScroll(0);

    return await waitFor(() => {
      return getRows().find(row => rowMatchesGame(row, game));
    }, CONFIG.WAIT_ROW_MS, 250);
  };

  const findAvatarInRowById = async (rowId, originalRow) => {
    const scan = () => {
      const rows = rowId
        ? [...document.querySelectorAll(`.ag-row[row-id="${cssEscape(rowId)}"]`)]
        : [originalRow];

      for (const row of rows) {
        const avatar =
          row.querySelector('[col-id="iconUrl"] .UploadImage__avatar:not(.UploadImage__avatar--no-image)') ||
          row.querySelector('[col-id="iconUrl"] .UploadImage__avatar');

        if (avatar && isVisible(avatar)) {
          return avatar;
        }
      }

      return null;
    };

    let avatar = scan();

    if (avatar) return avatar;

    const scrollPositions = [500, 900, 1200, 1500, 0];

    for (const pos of scrollPositions) {
      await setGridHorizontalScroll(pos);

      avatar = await waitFor(scan, 1500, 150);

      if (avatar) return avatar;
    }

    return null;
  };

  /***********************
   * URL КАРТИНКИ
   ***********************/
  const extractBackgroundImageUrl = (avatar) => {
    if (!avatar) return null;

    const bg =
      avatar.style.backgroundImage ||
      getComputedStyle(avatar).backgroundImage;

    if (!bg || bg === 'none') return null;

    const match = bg.match(/url\((['"]?)(.*?)\1\)/);

    if (!match?.[2]) return null;

    return match[2]
      .replace(/&amp;/g, '&')
      .trim();
  };

  const getFileNameForGame = (gameName, imageUrl) => {
    const safeName = sanitizeFilename(gameName);

    if (CONFIG.FORCE_WEBP_EXTENSION) {
      return `${safeName}.webp`;
    }

    try {
      const url = new URL(imageUrl, location.href);
      const ext = url.pathname.match(/\.[a-z0-9]+$/i)?.[0] || '.webp';

      return `${safeName}${ext}`;
    } catch {
      return `${safeName}.webp`;
    }
  };

  /***********************
   * СОХРАНЕНИЕ
   ***********************/
  const saveBlobToPickedFolder = async (blob, filename) => {
    if (!DIRECTORY_HANDLE) {
      return false;
    }

    const fileHandle = await DIRECTORY_HANDLE.getFileHandle(filename, {
      create: true,
    });

    const writable = await fileHandle.createWritable();

    await writable.write(blob);
    await writable.close();

    return true;
  };

  const saveBlobToDownloads = (blob, filename) => {
    const objectUrl = URL.createObjectURL(blob);
    const a = document.createElement('a');

    a.href = objectUrl;
    a.download = filename;
    a.style.display = 'none';

    document.body.appendChild(a);
    a.click();

    setTimeout(() => {
      URL.revokeObjectURL(objectUrl);
      a.remove();
    }, 1500);
  };

  const directDownload = (url, filename) => {
    const a = document.createElement('a');

    a.href = url;
    a.download = filename;
    a.target = '_blank';
    a.rel = 'noopener';
    a.style.display = 'none';

    document.body.appendChild(a);
    a.click();

    setTimeout(() => a.remove(), 1000);
  };

  const downloadImage = async (imageUrl, filename) => {
    const absoluteUrl = new URL(imageUrl, location.href).href;

    try {
      const response = await fetch(absoluteUrl, {
        method: 'GET',
        mode: 'cors',
        credentials: 'omit',
        cache: 'no-store',
      });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const blob = await response.blob();

      if (DIRECTORY_HANDLE) {
        await saveBlobToPickedFolder(blob, filename);

        return {
          ok: true,
          method: 'picked-folder',
        };
      }

      saveBlobToDownloads(blob, filename);

      return {
        ok: true,
        method: 'browser-downloads',
      };
    } catch (error) {
      console.warn('[GameImageExporter] fetch скачать не смог:', error);

      if (CONFIG.FALLBACK_DIRECT_LINK) {
        directDownload(absoluteUrl, filename);

        return {
          ok: true,
          method: 'direct-link-fallback',
          warning: error.message,
        };
      }

      return {
        ok: false,
        error: error.message,
      };
    }
  };

  /***********************
   * ОБРАБОТКА ИГРЫ
   ***********************/
  const processGame = async (game, index, total) => {
    const gameName = getGameName(game);
    const expectedProviders = getGameProviders(game);

    updatePanelStatus(`[${index}/${total}] Ищу игру: ${gameName}${expectedProviders.length ? ` / ${expectedProviders.join(', ')}` : ''}`);

    await searchGame(gameName);

    const row = await findMatchingRow(game);

    if (!row) {
      RESULTS.notFoundInGrid.push({ game: gameName, provider: expectedProviders });
      updatePanelStatus(`[${index}/${total}] Игра не найдена: ${gameName}${expectedProviders.length ? ` / ${expectedProviders.join(', ')}` : ''}`);
      return;
    }

    const actualName = getRowName(row);
    const actualProvider = getRowProvider(row);

    if (CONFIG.EXACT_GAME_MATCH && normalize(actualName) !== normalize(gameName)) {
      RESULTS.notFoundInGrid.push({ game: gameName, provider: expectedProviders, actualName, actualProvider });
      updatePanelStatus(`[${index}/${total}] Найдена не та игра: ${actualName}`);
      return;
    }

    const rowId = row.getAttribute('row-id');

    updatePanelStatus(`[${index}/${total}] Игра найдена: ${actualName}${actualProvider ? ` / ${actualProvider}` : ''}. Ищу картинку...`);

    const avatar = await findAvatarInRowById(rowId, row);
    const imageUrl = extractBackgroundImageUrl(avatar);

    if (!imageUrl) {
      RESULTS.imageNotFound.push({ game: gameName, provider: expectedProviders, actualProvider });
      updatePanelStatus(`[${index}/${total}] URL картинки не найден: ${gameName}`);
      return;
    }

    const filename = getFileNameForGame(gameName, imageUrl);

    updatePanelStatus(`[${index}/${total}] Сохраняю: ${filename}`);

    const downloadResult = await downloadImage(imageUrl, filename);

    if (!downloadResult.ok) {
      RESULTS.downloadFailed.push({
        game: gameName,
        provider: actualProvider,
        url: imageUrl,
        error: downloadResult.error,
      });

      updatePanelStatus(`[${index}/${total}] Не удалось скачать: ${gameName}`);
      return;
    }

    if (downloadResult.method === 'picked-folder') {
      RESULTS.savedToFolder.push({
        game: gameName,
        provider: actualProvider,
        file: filename,
        url: imageUrl,
      });
    }

    if (downloadResult.method === 'direct-link-fallback') {
      RESULTS.downloadFallback.push({
        game: gameName,
        provider: actualProvider,
        file: filename,
        url: imageUrl,
        warning: downloadResult.warning,
      });
    }

    RESULTS.success.push({
      game: gameName,
      provider: actualProvider,
      file: filename,
      url: imageUrl,
      method: downloadResult.method,
    });

    await sleep(CONFIG.DELAY_AFTER_DOWNLOAD);

    updatePanelStatus(`[${index}/${total}] Готово: ${gameName}`);
  };

  /***********************
   * ЗАПУСК
   ***********************/
  const run = async () => {
    if (!GAMES.length) {
      updatePanelStatus('Список GAMES пустой.');
      return;
    }

    if (!DIRECTORY_HANDLE && window.showDirectoryPicker) {
      updatePanelStatus('Папка не выбрана. Можно продолжить, но файлы уйдут в обычные загрузки.');
      updateFolderStatus('Папка не выбрана — будет папка загрузок браузера');
    }

    console.log('[GameImageExporter] Игр в списке:', GAMES.length);

    for (let i = 0; i < GAMES.length; i++) {
      if (SHOULD_STOP) {
        updatePanelStatus('Остановлено пользователем.');
        break;
      }

      const game = GAMES[i];
      const gameName = getGameName(game);

      try {
        await processGame(game, i + 1, GAMES.length);
      } catch (error) {
        console.error(`[GameImageExporter] Ошибка на игре "${gameName}":`, error);

        RESULTS.errors.push({
          game: gameName,
          error: error.message,
        });

        updatePanelStatus(`Ошибка: ${gameName} — ${error.message}`);
      }
    }

    console.log('[GameImageExporter] РЕЗУЛЬТАТЫ:', RESULTS);
    console.table(RESULTS.success);

    updatePanelStatus(
      `Завершено. Успешно: ${RESULTS.success.length}, не найдено игр: ${RESULTS.notFoundInGrid.length}, без картинки: ${RESULTS.imageNotFound.length}, ошибок: ${RESULTS.errors.length}`
    );
  };

  createPanel();

  console.log(
    '%cGameImageExporter загружен. Сначала нажми "Выбрать папку", потом "Старт выгрузки".',
    'color: #16a34a; font-weight: bold;'
  );
})();

