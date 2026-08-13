(() => {
  'use strict';

  /***********************
   * НАСТРОЙКИ
   ***********************/
  const CONFIG = {
    EXACT_GAME_MATCH: __EXACT_GAME_MATCH__,          // true = название в таблице должно совпасть с названием игры
    AUTO_MATCH_FILES: __AUTO_MATCH_FILES__,          // искать файл по похожему названию игры
    ALLOW_FILE_CONTAINS_MATCH: __ALLOW_FILE_CONTAINS_MATCH__, // если точного файла нет, пробовать contains-поиск
    UPLOAD_MULTIPLE_MATCHES: __UPLOAD_MULTIPLE_MATCHES__, // если найдено несколько строк игры, загрузить изображение во все
    FAST_UPLOAD: __FAST_UPLOAD__,               // true = грузить прямо в iconUrl ячейку без Edit-модалки
    STOP_ON_ERROR: __STOP_ON_ERROR__,            // true = остановиться при первой ошибке

    DELAY_AFTER_FILTERS: 600,
    DELAY_AFTER_INPUT: 250,
    DELAY_AFTER_SEARCH: 1600,
    DELAY_AFTER_MODAL_OPEN: 900,
    DELAY_AFTER_UPLOAD: 1200,
    DELAY_AFTER_SAVE: 1800,

    WAIT_ROW_MS: 12000,
    WAIT_MODAL_MS: 10000,
    WAIT_SAVE_CLOSE_MS: 12000,
  };

  /***********************
   * СПИСОК ИГР
   *
   * Вариант 1:
   * "BR26: Fé no Pé"
   *
   * Вариант 2:
   * { name: "BR26: Fé no Pé", file: "BR26 Fe no Pe.webp" }
   ***********************/
  const GAMES = __GAMES__;

  /***********************
   * СЛУЖЕБНОЕ
   ***********************/
  let SHOULD_STOP = false;

  const RESULTS = {
    success: [],
    notFoundInGrid: [],
    fileNotFound: [],
    editButtonNotFound: [],
    uploadInputNotFound: [],
    imageAlreadyExists: [],
    saveFailed: [],
    errors: [],
  };

  window.GameImageUploader = {
    stop() {
      SHOULD_STOP = true;
      console.warn('[GameImageUploader] Остановка запрошена.');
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
      .replace(/\.[a-z0-9]+$/i, '')
      .replace(/&/g, ' and ')
      .replace(/[^a-zа-я0-9]+/gi, ' ')
      .replace(/\s+/g, ' ')
      .trim();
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
    const el = document.querySelector('#giu-status');

    if (el) el.textContent = message;

    console.log(`[GameImageUploader] ${message}`);
  };

  /***********************
   * UI-ПАНЕЛЬ
   ***********************/
  const createPanel = () => {
    const old = document.querySelector('#giu-panel');
    if (old) old.remove();

    const panel = document.createElement('div');
    panel.id = 'giu-panel';
    panel.style.cssText = `
      position: fixed;
      right: 20px;
      bottom: 20px;
      z-index: 999999;
      width: 320px;
      padding: 14px;
      background: #0f172a;
      color: #f8fafc;
      border-radius: 12px;
      border: 1px solid #334155;
      box-shadow: 0 10px 30px rgba(0,0,0,.35);
      font-family: Arial, sans-serif;
      font-size: 13px;
    `;

    panel.innerHTML = `
      <div style="font-weight:700;margin-bottom:10px;color:#ffffff;">Game Image Uploader</div>
      <div id="giu-status" style="
        margin-bottom:12px;
        padding:8px 10px;
        line-height:1.35;
        background:#f8fafc;
        color:#0f172a;
        border:1px solid #cbd5e1;
        border-radius:8px;
        font-weight:600;
      ">Готов к запуску</div>
      <button id="giu-start" style="
        width:100%;
        padding:9px 10px;
        border:1px solid #60a5fa;
        border-radius:8px;
        cursor:pointer;
        font-weight:700;
        margin-bottom:8px;
        background:#2563eb !important;
        color:#ffffff !important;
        opacity:1 !important;
      ">Выбрать папку и старт</button>
      <button id="giu-stop" style="
        width:100%;
        padding:9px 10px;
        border:1px solid #fca5a5;
        border-radius:8px;
        cursor:pointer;
        font-weight:700;
        background:#dc2626 !important;
        color:#ffffff !important;
        opacity:1 !important;
      ">Остановить</button>
    `;

    document.body.appendChild(panel);

    document.querySelector('#giu-stop').onclick = () => {
      SHOULD_STOP = true;
      updatePanelStatus('Остановка после текущего действия...');
    };

    document.querySelector('#giu-start').onclick = async () => {
      SHOULD_STOP = false;

      try {
        const files = await pickImageFolder();

        if (!files.length) {
          updatePanelStatus('Файлы не выбраны.');
          return;
        }

        await run(files);
      } catch (error) {
        console.error(error);
        updatePanelStatus(`Ошибка запуска: ${error.message}`);
      }
    };
  };

  const pickImageFolder = () => {
    return new Promise((resolve) => {
      const input = document.createElement('input');

      input.type = 'file';
      input.multiple = true;
      input.webkitdirectory = true;
      input.accept = 'image/*';
      input.style.display = 'none';

      document.body.appendChild(input);

      input.addEventListener('change', () => {
        const files = [...input.files].filter(file => file.type.startsWith('image/'));
        input.remove();
        resolve(files);
      });

      input.click();
    });
  };

  /***********************
   * ПОИСК ФАЙЛОВ
   ***********************/
  const createFileIndex = (files) => {
    const byExactName = new Map();
    const byNormalizedName = new Map();

    for (const file of files) {
      const exact = file.name.toLowerCase();
      const normalized = normalize(file.name);

      byExactName.set(exact, file);

      if (!byNormalizedName.has(normalized)) {
        byNormalizedName.set(normalized, []);
      }

      byNormalizedName.get(normalized).push(file);
    }

    return {
      files,
      byExactName,
      byNormalizedName,
    };
  };

  const findFileForGame = (game, fileIndex) => {
    const gameName = typeof game === 'string' ? game : game.name;
    const manualFile = typeof game === 'object' ? game.file : null;

    if (manualFile) {
      const exact = fileIndex.byExactName.get(manualFile.toLowerCase());

      if (exact) return exact;

      const manualNorm = normalize(manualFile);
      const normalizedMatches = fileIndex.byNormalizedName.get(manualNorm);

      if (normalizedMatches?.length === 1) return normalizedMatches[0];
    }

    if (!CONFIG.AUTO_MATCH_FILES) return null;

    const gameNorm = normalize(gameName);
    const exactNormMatches = fileIndex.byNormalizedName.get(gameNorm);

    if (exactNormMatches?.length === 1) {
      return exactNormMatches[0];
    }

    if (CONFIG.ALLOW_FILE_CONTAINS_MATCH) {
      const containsMatches = fileIndex.files.filter(file => {
        const fileNorm = normalize(file.name);

        return fileNorm.includes(gameNorm) || gameNorm.includes(fileNorm);
      });

      if (containsMatches.length === 1) {
        return containsMatches[0];
      }

      if (containsMatches.length > 1) {
        console.warn(
          `[GameImageUploader] Несколько файлов подходят для "${gameName}":`,
          containsMatches.map(f => f.name)
        );
      }
    }

    return null;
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
      const container = label.closest('.input-container') || label.parentElement?.parentElement?.parentElement;
      const input = container?.querySelector?.('input.ant-input, input[type="text"], input');

      if (input) return input;
    }

    return null;
  };

  const findSearchButton = () => {
    return [...document.querySelectorAll('button')]
      .find(btn => {
        const btnText = text(btn);
        return isVisible(btn) && btnText === 'Search';
      });
  };

  const searchGame = async (gameName) => {
    await ensureFiltersOpen();

    const input = await waitFor(findGameNameInput, 7000);

    if (!input) {
      throw new Error('Не найден input Game Name');
    }

    setNativeInputValue(input, '');
    await sleep(80);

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

  const findMatchingRow = (game) => {
    return getRows().find(row => rowMatchesGame(row, game));
  };

  const getRowKey = (row) => {
    const rowId = row.getAttribute('row-id');

    if (rowId) return `row-id:${rowId}`;

    const rowIndex = row.getAttribute('row-index') || '';
    const ariaRowIndex = row.getAttribute('aria-rowindex') || '';
    const name = getRowName(row);
    const top = Math.round(row.getBoundingClientRect?.().top || 0);

    return `row:${rowIndex}:${ariaRowIndex}:${name}:${top}`;
  };

  const findMatchingRows = (game) => {
    const seen = new Set();
    const rows = [];

    for (const row of getRows()) {
      if (!rowMatchesGame(row, game)) {
        continue;
      }

      const key = getRowKey(row);
      if (seen.has(key)) {
        continue;
      }

      seen.add(key);
      rows.push(row);
    }

    return rows;
  };

  const findRowByKey = (rowKey, game) => {
    return (
      getRows().find(row => getRowKey(row) === rowKey) ||
      getRows().find(row => rowMatchesGame(row, game)) ||
      null
    );
  };

  const scrollGridHorizontally = async (position) => {
    const scrolls = [
      ...document.querySelectorAll('.ag-body-horizontal-scroll-viewport'),
      ...document.querySelectorAll('.ag-center-cols-viewport'),
      ...document.querySelectorAll('.ag-body-viewport'),
    ].filter(Boolean);

    for (const el of scrolls) {
      try {
        if (position === 'right') el.scrollLeft = el.scrollWidth;
        if (position === 'left') el.scrollLeft = 0;
      } catch {}
    }

    await sleep(500);
  };

  const findEditButtonForRow = async (row) => {
    const rowId = row.getAttribute('row-id');

    const findInsideCurrentDom = () => {
      const relatedRows = rowId
        ? [...document.querySelectorAll(`.ag-row[row-id="${CSS.escape(rowId)}"]`)]
        : [row];

      for (const relatedRow of relatedRows) {
        const exactButton =
          relatedRow.querySelector('button[title="Edit"].button-factory-btn') ||
          relatedRow.querySelector('button[title="Edit"]');

        if (exactButton && isVisible(exactButton)) {
          return exactButton;
        }
      }

      return null;
    };

    let button = findInsideCurrentDom();
    if (button) return button;

    await scrollGridHorizontally('right');

    button = findInsideCurrentDom();
    if (button) return button;

    await scrollGridHorizontally('left');

    return findInsideCurrentDom();
  };

  const findFastUploadInputForRow = async (row) => {
    const rowId = row.getAttribute('row-id');

    const findInsideCurrentDom = () => {
      const relatedRows = rowId
        ? [...document.querySelectorAll(`.ag-row[row-id="${CSS.escape(rowId)}"]`)]
        : [row];

      for (const relatedRow of relatedRows) {
        const iconCell = relatedRow.querySelector('[col-id="iconUrl"]');
        const input =
          iconCell?.querySelector('input.UploadImage__input[type="file"], input[type="file"]') ||
          relatedRow.querySelector('.game-list__upload input.UploadImage__input[type="file"], .UploadImage__input[type="file"]');

        if (input) return input;
      }

      return null;
    };

    let input = findInsideCurrentDom();
    if (input) return input;

    await scrollGridHorizontally('left');

    input = findInsideCurrentDom();
    if (input) return input;

    await scrollGridHorizontally('right');

    input = findInsideCurrentDom();
    if (input) return input;

    await scrollGridHorizontally('left');

    return findInsideCurrentDom();
  };

  /***********************
   * МОДАЛКА / ЗАГРУЗКА / SAVE
   ***********************/
  const getActiveModal = () => {
    const modals = [...document.querySelectorAll('.ant-modal')]
      .filter(isVisible);

    return modals.at(-1) || null;
  };

  const findUploadInputInModal = (modal) => {
    const targetLabel = normalize('Game Image');
    const uploadBlocks = [...modal.querySelectorAll('.game-edit__images .UploadImage, .UploadImage')]
      .filter((block, index, blocks) => blocks.indexOf(block) === index);

    for (const block of uploadBlocks) {
      const labels = [...block.querySelectorAll('label')].map(label => normalize(text(label)));

      if (!labels.includes(targetLabel)) continue;

      const input = block.querySelector('.UploadImage__container input[type="file"], input[type="file"]');

      if (input) return input;
    }

    return null;
  };

  const uploadFileToInput = async (input, file) => {
    const dataTransfer = new DataTransfer();

    dataTransfer.items.add(file);

    input.files = dataTransfer.files;

    input.dispatchEvent(new Event('input', { bubbles: true }));
    input.dispatchEvent(new Event('change', { bubbles: true }));

    await sleep(CONFIG.DELAY_AFTER_UPLOAD);
  };

  const getUploadImageState = (input) => {
    const container =
      input?.closest?.('.UploadImage__container') ||
      input?.closest?.('.UploadImage') ||
      input?.parentElement ||
      null;
    const avatar = container?.querySelector?.('.UploadImage__avatar') || null;
    const background = avatar
      ? (avatar.style?.backgroundImage || getComputedStyle(avatar).backgroundImage || '')
      : '';
    const normalizedBackground = String(background || '').trim().toLowerCase();
    const hasImage = Boolean(
      normalizedBackground &&
      normalizedBackground !== 'none' &&
      !normalizedBackground.includes('undefined') &&
      !normalizedBackground.includes('url("")') &&
      !normalizedBackground.includes("url('')")
    );

    return {
      container,
      avatar,
      background,
      hasImage,
    };
  };

  const findSaveButton = (modal) => {
    return [...modal.querySelectorAll('button')]
      .find(btn => {
        const btnText = text(btn);
        return isVisible(btn) && btnText === 'Save';
      });
  };

  const waitModalClosed = async (modal) => {
    return await waitFor(() => {
      return !document.body.contains(modal) || !isVisible(modal);
    }, CONFIG.WAIT_SAVE_CLOSE_MS, 250);
  };

  const processMatchedRow = async ({ game, gameName, file, rowKey, actualName, actualProvider, index, total, matchIndex, matchTotal }) => {
    const progress = matchTotal > 1
      ? `[${index}/${total} | ${matchIndex}/${matchTotal}]`
      : `[${index}/${total}]`;
    const row = findRowByKey(rowKey, game);

    if (!row) {
      RESULTS.notFoundInGrid.push({ game: gameName, provider: getGameProviders(game), row: matchIndex, reason: 'Строка пропала после поиска' });
      updatePanelStatus(`${progress} Строка пропала после поиска: ${gameName}`);
      return;
    }

    if (CONFIG.FAST_UPLOAD) {
      updatePanelStatus(`${progress} Найдено: ${actualName}${actualProvider ? ` / ${actualProvider}` : ''}. Быстро загружаю в iconUrl...`);

      const fileInput = await findFastUploadInputForRow(row);

      if (!fileInput) {
        RESULTS.uploadInputNotFound.push({ game: gameName, provider: getGameProviders(game), row: matchIndex, mode: 'fast' });
        updatePanelStatus(`${progress} input[type=file] в iconUrl не найден: ${gameName}`);
        return;
      }

      const imageState = getUploadImageState(fileInput);

      if (imageState.hasImage) {
        RESULTS.imageAlreadyExists.push({
          game: gameName,
          provider: actualProvider,
          actualName,
          row: matchIndex,
          rowsFound: matchTotal,
          image: imageState.background,
          mode: 'fast',
        });

        updatePanelStatus(`${progress} Картинка уже есть, скипаю: ${gameName}`);
        return;
      }

      await uploadFileToInput(fileInput, file);
      await sleep(CONFIG.DELAY_AFTER_SAVE);

      RESULTS.success.push({
        game: gameName,
        provider: actualProvider,
        actualName,
        row: matchIndex,
        rowsFound: matchTotal,
        file: file.name,
        mode: 'fast',
      });

      updatePanelStatus(`${progress} Готово быстрым способом: ${gameName}`);
      return;
    }

    updatePanelStatus(`${progress} Найдено: ${actualName}${actualProvider ? ` / ${actualProvider}` : ''}. Открываю Edit...`);

    const editButton = await findEditButtonForRow(row);

    if (!editButton) {
      RESULTS.editButtonNotFound.push({ game: gameName, provider: getGameProviders(game), row: matchIndex });
      updatePanelStatus(`${progress} Не найдена кнопка Edit: ${gameName}`);
      return;
    }

    clickEl(editButton);

    const modal = await waitFor(getActiveModal, CONFIG.WAIT_MODAL_MS, 250);

    if (!modal) {
      RESULTS.errors.push({ game: gameName, provider: getGameProviders(game), row: matchIndex, error: 'Модалка не открылась' });
      updatePanelStatus(`${progress} Модалка не открылась: ${gameName}`);
      return;
    }

    await sleep(CONFIG.DELAY_AFTER_MODAL_OPEN);

    const fileInput = findUploadInputInModal(modal);

    if (!fileInput) {
      RESULTS.uploadInputNotFound.push({ game: gameName, provider: getGameProviders(game), row: matchIndex });
      updatePanelStatus(`${progress} input[type=file] для Game Image не найден в модалке: ${gameName}`);
      return;
    }

    updatePanelStatus(`${progress} Загружаю файл: ${file.name}`);

    await uploadFileToInput(fileInput, file);

    const saveButton = findSaveButton(modal);

    if (!saveButton) {
      RESULTS.saveFailed.push({ game: gameName, provider: getGameProviders(game), row: matchIndex });
      updatePanelStatus(`${progress} Не найдена кнопка Save: ${gameName}`);
      return;
    }

    updatePanelStatus(`${progress} Нажимаю Save: ${gameName}`);

    clickEl(saveButton);

    const closed = await waitModalClosed(modal);

    if (!closed) {
      RESULTS.saveFailed.push({ game: gameName, provider: getGameProviders(game), row: matchIndex });
      updatePanelStatus(`${progress} Save нажал, но модалка не закрылась: ${gameName}`);

      if (CONFIG.STOP_ON_ERROR) {
        SHOULD_STOP = true;
      }

      return;
    }

    await sleep(CONFIG.DELAY_AFTER_SAVE);

    RESULTS.success.push({
      game: gameName,
      provider: actualProvider,
      actualName,
      row: matchIndex,
      rowsFound: matchTotal,
      file: file.name,
    });

    updatePanelStatus(`${progress} Готово: ${gameName}`);
  };

  const processGame = async (game, fileIndex, index, total) => {
    const gameName = getGameName(game);
    const expectedProviders = getGameProviders(game);

    updatePanelStatus(`[${index}/${total}] Поиск: ${gameName}${expectedProviders.length ? ` / ${expectedProviders.join(', ')}` : ''}`);

    const file = findFileForGame(game, fileIndex);

    if (!file) {
      RESULTS.fileNotFound.push({ game: gameName, provider: expectedProviders });
      updatePanelStatus(`[${index}/${total}] Файл не найден: ${gameName}`);
      return;
    }

    await searchGame(gameName);

    const matchingRows = await waitFor(() => {
      const rows = CONFIG.UPLOAD_MULTIPLE_MATCHES
        ? findMatchingRows(game)
        : (findMatchingRow(game) ? [findMatchingRow(game)] : []);

      return rows.length ? rows : null;
    }, CONFIG.WAIT_ROW_MS, 250);

    if (!matchingRows?.length) {
      RESULTS.notFoundInGrid.push({ game: gameName, provider: expectedProviders });
      updatePanelStatus(`[${index}/${total}] Игра не найдена в таблице: ${gameName}${expectedProviders.length ? ` / ${expectedProviders.join(', ')}` : ''}`);
      return;
    }

    const targets = matchingRows.map((row) => ({
      rowKey: getRowKey(row),
      actualName: getRowName(row),
      actualProvider: getRowProvider(row),
    }));

    if (CONFIG.UPLOAD_MULTIPLE_MATCHES && targets.length > 1) {
      updatePanelStatus(`[${index}/${total}] Найдено строк: ${targets.length}. Загружаю во все...`);
    }

    for (let matchIndex = 0; matchIndex < targets.length; matchIndex++) {
      if (SHOULD_STOP) break;

      await processMatchedRow({
        game,
        gameName,
        file,
        rowKey: targets[matchIndex].rowKey,
        actualName: targets[matchIndex].actualName,
        actualProvider: targets[matchIndex].actualProvider,
        index,
        total,
        matchIndex: matchIndex + 1,
        matchTotal: targets.length,
      });
    }
  };

  /***********************
   * ЗАПУСК
   ***********************/
  const run = async (files) => {
    const fileIndex = createFileIndex(files);

    console.log('[GameImageUploader] Выбрано файлов:', files.length);
    console.log('[GameImageUploader] Игр в списке:', GAMES.length);

    if (!GAMES.length) {
      updatePanelStatus('Список GAMES пустой.');
      return;
    }

    for (let i = 0; i < GAMES.length; i++) {
      if (SHOULD_STOP) {
        updatePanelStatus('Остановлено пользователем.');
        break;
      }

      const game = GAMES[i];

      try {
        await processGame(game, fileIndex, i + 1, GAMES.length);
      } catch (error) {
        const gameName = typeof game === 'string' ? game : game.name;

        console.error(`[GameImageUploader] Ошибка на игре "${gameName}":`, error);

        RESULTS.errors.push({
          game: gameName,
          error: error.message,
        });

        updatePanelStatus(`Ошибка: ${gameName} — ${error.message}`);

        if (CONFIG.STOP_ON_ERROR) {
          break;
        }
      }
    }

    console.log('[GameImageUploader] РЕЗУЛЬТАТЫ:', RESULTS);
    console.table(RESULTS.success);

    updatePanelStatus(
      `Завершено. Успешно: ${RESULTS.success.length}, картинки уже были: ${RESULTS.imageAlreadyExists.length}, файлов нет: ${RESULTS.fileNotFound.length}, игр не найдено: ${RESULTS.notFoundInGrid.length}, ошибок: ${RESULTS.errors.length}`
    );
  };

  createPanel();

  console.log(
    '%cGameImageUploader загружен. Нажми кнопку "Выбрать папку и старт" справа снизу.',
    'color: #22c55e; font-weight: bold;'
  );
})();

