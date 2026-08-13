"use client";

import { useState } from "react";
import * as XLSX from "xlsx";

type MenuTab = "main" | "tools" | "alley";
type ScriptItem = { id:string; title:string; description:string; enabled?:boolean };
type ScriptGroup = { title:string; scripts:ScriptItem[] };
type TableCell = string | number | boolean | null;
type TableTask = { name:string; categories:string[]; provider?:string };
type ImageUploadTask = { name:string; file?:string; provider?:string };
type GameCreationTask = { name:string; provider:string; providerGameId:string; gameType:string; categories:string[]; gameModes:string[]; status?:string; additional:string[] };
type CheckboxTask = { name:string; provider?:string; checkboxes:string[] };
type ActivationTask = { name:string; ids:string[]; excelStatus:"matched"; provider?:string };
type IconMatchRow = { gameName:string; filePath:string; score:number; status:"Совпало"|"Проверить"|"Не найдено" };
type JsonTableRow = Record<string,TableCell|string>;

const CATEGORIES = [
  "All Slots","777","Asia","Baccarat","Big Wins","Blackjack","Book Slots","Bonus Buy",
  "Bonus Eligible","Books","Christmas","Classic Slots","Crash & Instant","Crash Games",
  "Drops & Wins","Egypt","Egyptian Slots","Football","Fruit Slots","Fruits","Game shows",
  "Gems","Gold","Halloween","Hot","Hot Games","JACKPOT","Jackpots","Live Casino",
  "Live Lotteries","Lotteries","Megaways","Mystics","New Releases","New Games","Poker",
  "Roulette","Seasonal Highlights","Slots","Table games","table_games","TOP Games",
  "TOP Live Casino","VIP","VIP Games",
];

const GROUPS:Record<MenuTab,ScriptGroup[]> = {
  main:[
    { title:"КАТЕГОРИИ", scripts:[
      { id:"category", title:"Расставить категорию", description:"Готовый консольный JS для AG Grid: проходит по строкам, открывает категории, выбирает нужную категорию и нажимает Submit.", enabled:true },
      { id:"category-gametype", title:"Расставить категорию за GameType", description:"Готовый консольный JS для AG Grid: читает GameType в строке, находит правило GameType → категории и проставляет нужные категории.", enabled:true },
      { id:"category-table", title:"Расставить категорию из таблицы", description:"Берёт Excel/CSV с названиями игр и категориями, ищет каждую игру по Game Name и ставит категории из строки таблицы.", enabled:true },
    ]},
    { title:"ИГРЫ", scripts:[
      { id:"activate-provider", title:"Активировать игры по Provider Game ID", description:"Собирает полный консольный JS для AG Grid: берёт Excel/CSV и меняет статус по Provider Game ID или названию.", enabled:true },
      { id:"add-games", title:"Добавление игр", description:"Берёт Excel/CSV с данными игр, открывает Create Game, заполняет форму, выбирает Provider/Game type/Categories/Game Modes/Status, выставляет Additional строго по таблице и нажимает Save.", enabled:true },
      { id:"provider-gametype", title:"Расставить Game Type по Provider Game Type", description:"Готовый консольный JS для модального окна Provider Games: читает Provider Game Type в строке и выбирает нужный Game Type по зависимостям без финального нажатия Update Selected.", enabled:true },
    ]},
    { title:"ЧЕКБОКСЫ", scripts:[
      { id:"checkboxes", title:"Проставление чекбоксов", description:"Собирает консольный JS для AG Grid: ищет игры из Excel/CSV, открывает модалку и выставляет нужный переключатель в блоке Additional.", enabled:true },
    ]},
    { title:"ИЗОБРАЖЕНИЯ", scripts:[
      { id:"export-images", title:"Выгрузка изображений", description:"Готовый консольный JS: ищет игры по названию, берёт текущую картинку из таблицы и сохраняет её в выбранную папку или загрузки браузера.", enabled:true },
      { id:"insert-images", title:"Вставка изображений", description:"Готовый консольный JS: выбирает папку с картинками, ищет игры по списку, открывает Edit, загружает изображение и нажимает Save.", enabled:true },
    ]},
    { title:"ПРОВАЙДЕРЫ", scripts:[
      { id:"providers", title:"Отключение/Включение провайдеров", description:"Готовый консольный JS: открывает фильтры, ищет провайдера по точному названию, открывает Edit, меняет Provider Status и нажимает Save.", enabled:true },
    ]},
  ],
  tools:[
    { title:"СОПОСТАВЛЕНИЕ", scripts:[
      { id:"match-games-icons", title:"Сопоставление игр и иконок", description:"Сравнивает список названий игр со списком файлов иконок, показывает лучший вариант и выгружает CSV-таблицу.", enabled:true },
    ]},
    { title:"ТАБЛИЦЫ", scripts:[
      { id:"json-to-table", title:"JSON в таблицу", description:"Преобразует JSON-файлы с массивом games или массивом в корне в таблицу с предпросмотром и выгрузкой CSV/Excel.", enabled:true },
    ]},
  ],
  alley:[
    { title:"КАЛЕНДАРЬ", scripts:[
      { id:"release-calendar", title:"Выгрузка календаря релизов", description:"Консольный JS для Alea Calendar: проходит по столбцам дней, собирает дату релиза, название, провайдера, ID игры и материалы, затем выводит console.table.", enabled:true },
    ]},
    { title:"МАТЕРИАЛЫ", scripts:[
      { id:"download-assets", title:"Выгрузка материалов по названию", description:"Консольный JS для Alea: ищет игры по названию, открывает меню действий и запускает Download assets.", enabled:true },
    ]},
  ],
};

const cleanLines=(value:string)=>Array.from(new Set(value.split(/\r?\n/).map(v=>v.trim()).filter(Boolean)));

export default function Home() {
  const [tab,setTab]=useState<MenuTab>("main");
  const [active,setActive]=useState<ScriptItem>(GROUPS.main[0].scripts[0]);
  const [selected,setSelected]=useState<string[]>(["All Slots"]);
  const [searchByName,setSearchByName]=useState(false);
  const [gameNames,setGameNames]=useState("");
  const [gameTypeRules,setGameTypeRules]=useState("Slots => All Slots");
  const [gameTypeSearch,setGameTypeSearch]=useState(false);
  const [gameTypeGameNames,setGameTypeGameNames]=useState("");
  const [gameTypeFileName,setGameTypeFileName]=useState("category_by_game_type.generated.js");
  const [tableFile,setTableFile]=useState<File|null>(null);
  const [tableRows,setTableRows]=useState<TableCell[][]>([]);
  const [tableSheets,setTableSheets]=useState<string[]>([]);
  const [tableSheet,setTableSheet]=useState("");
  const [tableNameColumn,setTableNameColumn]=useState("A");
  const [tableCategoryColumn,setTableCategoryColumn]=useState("");
  const [tableProviderColumn,setTableProviderColumn]=useState("");
  const [tableCsvEncoding,setTableCsvEncoding]=useState("");
  const [tableFileName,setTableFileName]=useState("category_from_table.generated.js");
  const [tableStatus,setTableStatus]=useState("Готов к работе.");
  const [imageFile,setImageFile]=useState<File|null>(null);
  const [imageRows,setImageRows]=useState<TableCell[][]>([]);
  const [imageSheets,setImageSheets]=useState<string[]>([]);
  const [imageSheet,setImageSheet]=useState("");
  const [imageGameList,setImageGameList]=useState("");
  const [imageNameColumn,setImageNameColumn]=useState("");
  const [imageProviderColumn,setImageProviderColumn]=useState("");
  const [imageCsvEncoding,setImageCsvEncoding]=useState("");
  const [imageExactMatch,setImageExactMatch]=useState(true);
  const [imageForceWebp,setImageForceWebp]=useState(true);
  const [imageFallback,setImageFallback]=useState(true);
  const [imageFileName,setImageFileName]=useState("game_image_exporter.generated.js");
  const [imageStatus,setImageStatus]=useState("Готов к работе.");
  const [uploadFile,setUploadFile]=useState<File|null>(null);
  const [uploadRows,setUploadRows]=useState<TableCell[][]>([]);
  const [uploadSheets,setUploadSheets]=useState<string[]>([]);
  const [uploadSheet,setUploadSheet]=useState("");
  const [uploadNameColumn,setUploadNameColumn]=useState("");
  const [uploadProviderColumn,setUploadProviderColumn]=useState("");
  const [uploadPathColumn,setUploadPathColumn]=useState("");
  const [uploadCsvEncoding,setUploadCsvEncoding]=useState("");
  const [uploadExactMatch,setUploadExactMatch]=useState(true);
  const [uploadAutoFiles,setUploadAutoFiles]=useState(true);
  const [uploadContains,setUploadContains]=useState(true);
  const [uploadMultiple,setUploadMultiple]=useState(false);
  const [uploadFast,setUploadFast]=useState(false);
  const [uploadStopOnError,setUploadStopOnError]=useState(false);
  const [uploadFileName,setUploadFileName]=useState("game_image_uploader.generated.js");
  const [uploadStatus,setUploadStatus]=useState("Готов к работе.");
  const [calendarScroll,setCalendarScroll]=useState(true);
  const [calendarFileName,setCalendarFileName]=useState("alea_calendar_releases.generated.js");
  const [calendarStatus,setCalendarStatus]=useState("Готов к работе.");
  const [materialsGames,setMaterialsGames]=useState("");
  const [materialsFileName,setMaterialsFileName]=useState("alea_materials_downloader.generated.js");
  const [materialsStatus,setMaterialsStatus]=useState("Готов к работе.");
  const [providerAction,setProviderAction]=useState<"blocked"|"active">("blocked");
  const [providerNames,setProviderNames]=useState("");
  const [providerFileName,setProviderFileName]=useState("provider_status_toggle.generated.js");
  const [providerStatus,setProviderStatus]=useState("Готов к работе.");
  const [creatorFile,setCreatorFile]=useState<File|null>(null);
  const [creatorRows,setCreatorRows]=useState<TableCell[][]>([]);
  const [creatorSheets,setCreatorSheets]=useState<string[]>([]);
  const [creatorSheet,setCreatorSheet]=useState("");
  const [creatorCsvEncoding,setCreatorCsvEncoding]=useState("");
  const [creatorDelay,setCreatorDelay]=useState("900");
  const [creatorFileName,setCreatorFileName]=useState("game_creator.generated.js");
  const [creatorStatus,setCreatorStatus]=useState("Готов к работе.");
  const [checkboxFile,setCheckboxFile]=useState<File|null>(null);
  const [checkboxRows,setCheckboxRows]=useState<TableCell[][]>([]);
  const [checkboxSheets,setCheckboxSheets]=useState<string[]>([]);
  const [checkboxSheet,setCheckboxSheet]=useState("");
  const [checkboxAllFile,setCheckboxAllFile]=useState(true);
  const [checkboxTargetChecked,setCheckboxTargetChecked]=useState(true);
  const [checkboxNameColumn,setCheckboxNameColumn]=useState("");
  const [checkboxProviderColumn,setCheckboxProviderColumn]=useState("");
  const [checkboxValuesColumn,setCheckboxValuesColumn]=useState("");
  const [checkboxCsvEncoding,setCheckboxCsvEncoding]=useState("");
  const [checkboxFileName,setCheckboxFileName]=useState("checkbox_setter.generated.js");
  const [checkboxStatus,setCheckboxStatus]=useState("Готов к работе.");
  const [activationFile,setActivationFile]=useState<File|null>(null);
  const [activationRows,setActivationRows]=useState<TableCell[][]>([]);
  const [activationSheets,setActivationSheets]=useState<string[]>([]);
  const [activationSheet,setActivationSheet]=useState("");
  const [activationAllFile,setActivationAllFile]=useState(true);
  const [activationNameOnly,setActivationNameOnly]=useState(false);
  const [activationStrictName,setActivationStrictName]=useState(true);
  const [activationTargetStatus,setActivationTargetStatus]=useState<"ACTIVE"|"BLOCKED">("ACTIVE");
  const [activationNameColumn,setActivationNameColumn]=useState("");
  const [activationIdColumn,setActivationIdColumn]=useState("B");
  const [activationProviderColumn,setActivationProviderColumn]=useState("");
  const [activationCsvEncoding,setActivationCsvEncoding]=useState("");
  const [activationFileName,setActivationFileName]=useState("game_activator.generated.js");
  const [activationStatus,setActivationStatus]=useState("Готов к работе.");
  const [providerGameTypeRules,setProviderGameTypeRules]=useState("slot => Slots");
  const [providerGameTypeFileName,setProviderGameTypeFileName]=useState("provider_game_type_setter.generated.js");
  const [providerGameTypeStatus,setProviderGameTypeStatus]=useState("Готов к работе.");
  const [matchGameNames,setMatchGameNames]=useState("");
  const [matchIconNames,setMatchIconNames]=useState("");
  const [matchMinScore,setMatchMinScore]=useState("55");
  const [matchFileName,setMatchFileName]=useState("icon_match_table.csv");
  const [matchRows,setMatchRows]=useState<IconMatchRow[]>([]);
  const [matchUnusedIcons,setMatchUnusedIcons]=useState<string[]>([]);
  const [matchStatus,setMatchStatus]=useState("Готов к работе.");
  const [jsonFiles,setJsonFiles]=useState<File[]>([]);
  const [jsonTableRows,setJsonTableRows]=useState<JsonTableRow[]>([]);
  const [jsonHeaders,setJsonHeaders]=useState<string[]>([]);
  const [jsonFileName,setJsonFileName]=useState("json_table.csv");
  const [jsonStatus,setJsonStatus]=useState("Готов к работе.");
  const [code,setCode]=useState("");
  const [error,setError]=useState("");
  const [copied,setCopied]=useState(false);
  const [loading,setLoading]=useState(false);

  function chooseTab(next:MenuTab) {
    setTab(next);
    setActive(GROUPS[next][0].scripts[0]);
    setCode(""); setError("");
  }
  function chooseScript(script:ScriptItem) { setActive(script); setCode(""); setError(""); }
  function toggleCategory(name:string) {
    setSelected(current=>current.includes(name)?current.filter(v=>v!==name):[...current,name]);
  }
  function parseGameTypeRules(value:string) {
    const merged=new Map<string,{gameType:string;categories:string[]}>();
    const lines=cleanLines(value);
    if(!lines.length) throw new Error("Добавьте хотя бы одну зависимость GameType → категории.");
    lines.forEach((line,index)=>{
      const parts=line.split(/\s*(?:=>|->|→)\s*/);
      if(parts.length!==2||!parts[0].trim()||!parts[1].trim())
        throw new Error(`Ошибка в строке ${index+1}. Используйте формат: Slots => All Slots`);
      const gameType=parts[0].trim();
      const categories=parts[1].split(",").map(v=>v.trim()).filter(Boolean);
      if(!categories.length) throw new Error(`В строке ${index+1} не указана категория.`);
      const key=gameType.toLocaleLowerCase();
      const current=merged.get(key);
      if(current) current.categories=Array.from(new Set([...current.categories,...categories]));
      else merged.set(key,{gameType,categories:Array.from(new Set(categories))});
    });
    return Array.from(merged.values());
  }
  function columnIndex(value:string) {
    const text=value.trim().toUpperCase();
    if(!text) return -1;
    if(/^\d+$/.test(text)) return Math.max(0,Number(text)-1);
    if(!/^[A-Z]+$/.test(text)) throw new Error(`Некорректная колонка: ${value}`);
    return text.split("").reduce((total,char)=>total*26+char.charCodeAt(0)-64,0)-1;
  }
  function cellText(value:TableCell) { return String(value??"").trim(); }
  function looksLikeHeader(row:TableCell[]) {
    return row.some(cell=>/game\s*name|названи|categor|категор|provider|провайдер/i.test(cellText(cell)));
  }
  function resolveTableColumns(rows:TableCell[][]) {
    const header=rows[0]||[];
    const normalized=header.map(cell=>cellText(cell).toLocaleLowerCase());
    const name=tableNameColumn.trim()?columnIndex(tableNameColumn):
      normalized.findIndex(value=>/game\s*name|название игры|^name$/.test(value));
    let provider=tableProviderColumn.trim()?columnIndex(tableProviderColumn):
      normalized.findIndex(value=>/provider|провайдер/.test(value));
    let categories=tableCategoryColumn.trim()?columnIndex(tableCategoryColumn):
      normalized.findIndex(value=>/categor|категор/.test(value));
    if(name<0) throw new Error("Не удалось определить колонку названия игры.");
    if(categories<0) categories=provider>=0?Math.min(provider+1,Math.max(0,(rows[0]?.length||2)-1)):1;
    if(provider===categories) provider=-1;
    return {name,provider,categories};
  }
  function buildTableTasks(rows:TableCell[][]):TableTask[] {
    if(!rows.length) throw new Error("Сначала загрузите Excel или CSV.");
    const columns=resolveTableColumns(rows);
    const data=looksLikeHeader(rows[0])?rows.slice(1):rows;
    const tasks=data.map(row=>{
      const name=cellText(row[columns.name]);
      const categories=cellText(row[columns.categories]).split(/[,;\n]+/).map(v=>v.trim()).filter(Boolean);
      const provider=columns.provider>=0?cellText(row[columns.provider]):"";
      return {name,categories,...(provider?{provider}:{})};
    }).filter(task=>task.name&&task.categories.length);
    if(!tasks.length) throw new Error("В выбранных колонках не найдено строк с названием игры и категориями.");
    const merged=new Map<string,TableTask>();
    tasks.forEach(task=>{
      const key=`${task.name.toLocaleLowerCase()}::${(task.provider||"").toLocaleLowerCase()}`;
      const existing=merged.get(key);
      if(existing) existing.categories=Array.from(new Set([...existing.categories,...task.categories]));
      else merged.set(key,{...task,categories:Array.from(new Set(task.categories))});
    });
    return Array.from(merged.values());
  }
  async function readTableFile(file:File,sheetName?:string) {
    try {
      setTableStatus("Читаю файл...");
      const bytes=await file.arrayBuffer();
      const workbook=XLSX.read(bytes,{type:"array",codepage:tableCsvEncoding.trim()?Number(tableCsvEncoding):undefined});
      const sheets=workbook.SheetNames;
      const selectedSheet=sheetName&&sheets.includes(sheetName)?sheetName:sheets[0];
      if(!selectedSheet) throw new Error("В файле не найдено листов.");
      const rows=XLSX.utils.sheet_to_json<TableCell[]>(workbook.Sheets[selectedSheet],{header:1,raw:false,defval:""});
      setTableFile(file); setTableSheets(sheets); setTableSheet(selectedSheet); setTableRows(rows);
      setTableStatus(`Файл загружен: ${rows.length} строк, лист «${selectedSheet}».`);
      setCode(""); setError("");
    } catch(e) {
      setTableFile(null); setTableRows([]); setTableSheets([]); setTableSheet("");
      const message=e instanceof Error?e.message:"Не удалось прочитать файл.";
      setError(message); setTableStatus(message);
    }
  }
  async function changeTableSheet(value:string) {
    setTableSheet(value);
    if(tableFile) await readTableFile(tableFile,value);
  }
  async function readImageFile(file:File,sheetName?:string) {
    try {
      setImageStatus("Читаю файл...");
      const bytes=await file.arrayBuffer();
      const workbook=XLSX.read(bytes,{type:"array",codepage:imageCsvEncoding.trim()?Number(imageCsvEncoding):undefined});
      const sheets=workbook.SheetNames;
      const selectedSheet=sheetName&&sheets.includes(sheetName)?sheetName:sheets[0];
      if(!selectedSheet) throw new Error("В файле не найдено листов.");
      const rows=XLSX.utils.sheet_to_json<TableCell[]>(workbook.Sheets[selectedSheet],{header:1,raw:false,defval:""});
      setImageFile(file); setImageRows(rows); setImageSheets(sheets); setImageSheet(selectedSheet);
      setImageStatus(`Файл загружен: ${rows.length} строк, лист «${selectedSheet}».`);
      setCode(""); setError("");
    } catch(e) {
      setImageFile(null); setImageRows([]); setImageSheets([]); setImageSheet("");
      const message=e instanceof Error?e.message:"Не удалось прочитать файл.";
      setError(message); setImageStatus(message);
    }
  }
  async function changeImageSheet(value:string) {
    setImageSheet(value);
    if(imageFile) await readImageFile(imageFile,value);
  }
  function buildImageGames() {
    const games:Array<{name:string;provider?:string}>=[];
    cleanLines(imageGameList).forEach(line=>{
      const [name,...providerParts]=line.split("|");
      const provider=providerParts.join("|").trim();
      if(name.trim()) games.push({name:name.trim(),...(provider?{provider}:{})});
    });
    if(imageRows.length) {
      const header=imageRows[0]||[];
      const normalized=header.map(cell=>cellText(cell).toLocaleLowerCase());
      const nameColumn=imageNameColumn.trim()?columnIndex(imageNameColumn):
        Math.max(0,normalized.findIndex(value=>/game\s*name|название игры|^name$/.test(value)));
      let providerColumn=imageProviderColumn.trim()?columnIndex(imageProviderColumn):
        normalized.findIndex(value=>/provider|провайдер/.test(value));
      if(providerColumn===nameColumn) providerColumn=-1;
      const data=looksLikeHeader(imageRows[0])?imageRows.slice(1):imageRows;
      data.forEach(row=>{
        const name=cellText(row[nameColumn]);
        const provider=providerColumn>=0?cellText(row[providerColumn]):"";
        if(name) games.push({name,...(provider?{provider}:{})});
      });
    }
    const unique=new Map<string,{name:string;provider?:string}>();
    games.forEach(game=>unique.set(`${game.name.toLocaleLowerCase()}::${(game.provider||"").toLocaleLowerCase()}`,game));
    const result=Array.from(unique.values());
    if(!result.length) throw new Error("Добавьте список игр или загрузите Excel/CSV.");
    return result;
  }
  async function readUploadFile(file:File,sheetName?:string) {
    try {
      setUploadStatus("Читаю файл...");
      const bytes=await file.arrayBuffer();
      const workbook=XLSX.read(bytes,{type:"array",codepage:uploadCsvEncoding.trim()?Number(uploadCsvEncoding):undefined});
      const sheets=workbook.SheetNames;
      const selectedSheet=sheetName&&sheets.includes(sheetName)?sheetName:sheets[0];
      if(!selectedSheet) throw new Error("В файле не найдено листов.");
      const rows=XLSX.utils.sheet_to_json<TableCell[]>(workbook.Sheets[selectedSheet],{header:1,raw:false,defval:""});
      setUploadFile(file); setUploadRows(rows); setUploadSheets(sheets); setUploadSheet(selectedSheet);
      setUploadStatus(`Файл загружен: ${rows.length} строк, лист «${selectedSheet}».`);
      setCode(""); setError("");
    } catch(e) {
      setUploadFile(null); setUploadRows([]); setUploadSheets([]); setUploadSheet("");
      const message=e instanceof Error?e.message:"Не удалось прочитать файл.";
      setError(message); setUploadStatus(message);
    }
  }
  async function changeUploadSheet(value:string) {
    setUploadSheet(value);
    if(uploadFile) await readUploadFile(uploadFile,value);
  }
  function buildUploadTasks():ImageUploadTask[] {
    if(!uploadRows.length) throw new Error("Сначала загрузите Excel или CSV.");
    const header=uploadRows[0]||[];
    const normalized=header.map(cell=>cellText(cell).toLocaleLowerCase());
    const name=uploadNameColumn.trim()?columnIndex(uploadNameColumn):normalized.findIndex(value=>/game\s*name|название игры|^name$/.test(value));
    let provider=uploadProviderColumn.trim()?columnIndex(uploadProviderColumn):normalized.findIndex(value=>/provider|провайдер/.test(value));
    let file=uploadPathColumn.trim()?columnIndex(uploadPathColumn):normalized.findIndex(value=>/file\s*path|file|путь|файл/.test(value));
    const nameIndex=name>=0?name:0;
    if(provider===nameIndex) provider=-1;
    if(file===nameIndex||file===provider) file=-1;
    const data=looksLikeHeader(uploadRows[0])?uploadRows.slice(1):uploadRows;
    const tasks=data.map(row=>{
      const gameName=cellText(row[nameIndex]);
      const providerName=provider>=0?cellText(row[provider]):"";
      const filePath=file>=0?cellText(row[file]):"";
      return {name:gameName,...(filePath?{file:filePath}:{}),...(providerName?{provider:providerName}:{})};
    }).filter(task=>task.name);
    const unique=new Map<string,ImageUploadTask>();
    tasks.forEach(task=>unique.set(`${task.name.toLocaleLowerCase()}::${(task.provider||"").toLocaleLowerCase()}::${(task.file||"").toLocaleLowerCase()}`,task));
    const result=Array.from(unique.values());
    if(!result.length) throw new Error("В выбранных колонках не найдено названий игр.");
    return result;
  }
  async function readCreatorFile(file:File,sheetName?:string) {
    try {
      setCreatorStatus("Читаю файл...");
      const bytes=await file.arrayBuffer();
      const workbook=XLSX.read(bytes,{type:"array",codepage:creatorCsvEncoding.trim()?Number(creatorCsvEncoding):undefined});
      const sheets=workbook.SheetNames;
      const selectedSheet=sheetName&&sheets.includes(sheetName)?sheetName:sheets[0];
      if(!selectedSheet) throw new Error("В файле не найдено листов.");
      const rows=XLSX.utils.sheet_to_json<TableCell[]>(workbook.Sheets[selectedSheet],{header:1,raw:false,defval:""});
      setCreatorFile(file); setCreatorRows(rows); setCreatorSheets(sheets); setCreatorSheet(selectedSheet);
      setCreatorStatus(`Файл загружен: ${rows.length} строк, лист «${selectedSheet}».`); setCode(""); setError("");
    } catch(e) {
      setCreatorFile(null); setCreatorRows([]); setCreatorSheets([]); setCreatorSheet("");
      const message=e instanceof Error?e.message:"Не удалось прочитать файл."; setError(message); setCreatorStatus(message);
    }
  }
  async function changeCreatorSheet(value:string) { setCreatorSheet(value); if(creatorFile) await readCreatorFile(creatorFile,value); }
  function buildCreatorTasks():GameCreationTask[] {
    if(creatorRows.length<2) throw new Error("Загрузите таблицу с заголовками и хотя бы одной игрой.");
    const header=creatorRows[0].map(cell=>cellText(cell).toLocaleLowerCase().replace(/[^a-zа-я0-9]+/g,""));
    const find=(...names:string[])=>header.findIndex(value=>names.includes(value));
    const columns={name:find("gamename","названиеигры"),provider:find("provider","провайдер"),providerGameId:find("providergameid","idигрыпровайдера"),gameType:find("gametype","типигры"),categories:find("categories","категории"),gameModes:find("gamemodes","режимыигры"),status:find("gamestatus","status","статусигры"),additional:find("additional","дополнительно")};
    const missing=Object.entries(columns).filter(([key,index])=>["name","provider","providerGameId","gameType"].includes(key)&&index<0).map(([key])=>key);
    if(missing.length) throw new Error(`Не найдены обязательные колонки: ${missing.join(", ")}. Используйте файл-пример.`);
    const list=(value:TableCell)=>cellText(value).split(/[,;\n]+/).map(item=>item.trim()).filter(Boolean);
    const tasks=creatorRows.slice(1).map(row=>({
      name:cellText(row[columns.name]), provider:cellText(row[columns.provider]), providerGameId:cellText(row[columns.providerGameId]), gameType:cellText(row[columns.gameType]),
      categories:columns.categories>=0?list(row[columns.categories]):[], gameModes:columns.gameModes>=0?list(row[columns.gameModes]):[],
      ...(columns.status>=0&&cellText(row[columns.status])?{status:cellText(row[columns.status])}:{}), additional:columns.additional>=0?list(row[columns.additional]):[],
    })).filter(task=>task.name&&task.provider&&task.providerGameId&&task.gameType);
    if(!tasks.length) throw new Error("В таблице не найдено заполненных строк игр.");
    return tasks;
  }
  async function readCheckboxFile(file:File,sheetName?:string) {
    try {
      setCheckboxStatus("Читаю файл...");
      const bytes=await file.arrayBuffer();
      const workbook=XLSX.read(bytes,{type:"array",codepage:checkboxCsvEncoding.trim()?Number(checkboxCsvEncoding):undefined});
      const sheets=workbook.SheetNames;
      const selectedSheet=sheetName&&sheets.includes(sheetName)?sheetName:sheets[0];
      if(!selectedSheet) throw new Error("В файле не найдено листов.");
      const rows=XLSX.utils.sheet_to_json<TableCell[]>(workbook.Sheets[selectedSheet],{header:1,raw:false,defval:""});
      setCheckboxFile(file); setCheckboxRows(rows); setCheckboxSheets(sheets); setCheckboxSheet(selectedSheet);
      setCheckboxStatus(`Файл загружен: ${rows.length} строк, лист «${selectedSheet}».`); setCode(""); setError("");
    } catch(e) {
      setCheckboxFile(null); setCheckboxRows([]); setCheckboxSheets([]); setCheckboxSheet("");
      const message=e instanceof Error?e.message:"Не удалось прочитать файл."; setError(message); setCheckboxStatus(message);
    }
  }
  async function changeCheckboxSheet(value:string) { setCheckboxSheet(value); if(checkboxFile) await readCheckboxFile(checkboxFile,value); }
  function buildCheckboxTasks():CheckboxTask[] {
    if(!checkboxAllFile) throw new Error("Включите «Весь файл»: ручной список игр удалён из этого шаблона.");
    if(checkboxRows.length<2) throw new Error("Загрузите Excel/CSV с заголовками и хотя бы одной игрой.");
    const header=checkboxRows[0].map(cell=>cellText(cell).toLocaleLowerCase().replace(/[^a-zа-я0-9]+/g,""));
    const automatic=(pattern:RegExp)=>header.findIndex(value=>pattern.test(value));
    const name=checkboxNameColumn.trim()?columnIndex(checkboxNameColumn):automatic(/^(gamename|name|названиеигры)$/);
    const provider=checkboxProviderColumn.trim()?columnIndex(checkboxProviderColumn):automatic(/^(provider|провайдер)$/);
    const values=checkboxValuesColumn.trim()?columnIndex(checkboxValuesColumn):automatic(/additional|checkbox|чекбокс|дополнительно/);
    if(name<0) throw new Error("Не найдена колонка названия игры. Укажите её вручную.");
    const list=(value:TableCell)=>cellText(value).split(/[,;\n]+/).map(item=>item.trim()).filter(Boolean);
    const tasks=checkboxRows.slice(1).map(row=>{
      const gameName=cellText(row[name]);
      const rowCheckboxes=values>=0?list(row[values]):[];
      return {name:gameName,...(provider>=0&&cellText(row[provider])?{provider:cellText(row[provider])}:{}),checkboxes:rowCheckboxes};
    }).filter(task=>task.name);
    if(!tasks.length) throw new Error("В выбранных колонках не найдено подходящих игр.");
    if(tasks.some(task=>!task.checkboxes.length)) throw new Error("У каждой строки должна быть заполнена колонка Additional/Checkboxes.");
    return tasks;
  }
  function buildProviderGameTypeRules() {
    const merged=new Map<string,{providerGameType:string;gameType:string}>();
    const lines=cleanLines(providerGameTypeRules);
    if(!lines.length) throw new Error("Добавьте хотя бы одну зависимость Provider Game Type → Game Type.");
    lines.forEach((line,index)=>{
      const parts=line.split(/\s*(?:=>|->|→)\s*/);
      if(parts.length!==2||!parts[0].trim()||!parts[1].trim()) throw new Error(`Ошибка в строке ${index+1}. Используйте формат: slot => Slots`);
      const providerGameType=parts[0].trim(); const gameType=parts[1].trim();
      merged.set(providerGameType.toLocaleLowerCase(),{providerGameType,gameType});
    });
    return Array.from(merged.values());
  }
  async function readActivationFile(file:File,sheetName?:string) {
    try {
      setActivationStatus("Читаю файл...");
      const bytes=await file.arrayBuffer();
      const workbook=XLSX.read(bytes,{type:"array",codepage:activationCsvEncoding.trim()?Number(activationCsvEncoding):undefined});
      const sheets=workbook.SheetNames;
      const selectedSheet=sheetName&&sheets.includes(sheetName)?sheetName:sheets[0];
      if(!selectedSheet) throw new Error("В файле не найдено листов.");
      const rows=XLSX.utils.sheet_to_json<TableCell[]>(workbook.Sheets[selectedSheet],{header:1,raw:false,defval:""});
      setActivationFile(file); setActivationRows(rows); setActivationSheets(sheets); setActivationSheet(selectedSheet);
      setActivationStatus(`Файл загружен: ${rows.length} строк, лист «${selectedSheet}».`); setCode(""); setError("");
    } catch(e) {
      setActivationFile(null); setActivationRows([]); setActivationSheets([]); setActivationSheet("");
      const message=e instanceof Error?e.message:"Не удалось прочитать файл."; setError(message); setActivationStatus(message);
    }
  }
  async function changeActivationSheet(value:string) { setActivationSheet(value); if(activationFile) await readActivationFile(activationFile,value); }
  function buildActivationTasks():ActivationTask[] {
    if(!activationAllFile) throw new Error("Включите «Весь файл»: ручной список игр удалён из этого шаблона.");
    if(activationRows.length<2) throw new Error("Загрузите Excel/CSV с заголовками и хотя бы одной игрой.");
    const header=activationRows[0].map(cell=>cellText(cell).toLocaleLowerCase().replace(/[^a-zа-я0-9]+/g,""));
    const automatic=(pattern:RegExp)=>header.findIndex(value=>pattern.test(value));
    const name=activationNameColumn.trim()?columnIndex(activationNameColumn):automatic(/^(gamename|name|названиеигры)$/);
    const id=activationIdColumn.trim()?columnIndex(activationIdColumn):automatic(/providergameid|gameid|idигры/);
    const provider=activationProviderColumn.trim()?columnIndex(activationProviderColumn):automatic(/^(provider|провайдер)$/);
    if(name<0) throw new Error("Не найдена колонка названия игры. Укажите её вручную.");
    if(!activationNameOnly&&id<0) throw new Error("Не найдена колонка Provider Game ID. Укажите её вручную или включите «Только по названию».");
    const tasks=activationRows.slice(1).map(row=>{
      const gameName=cellText(row[name]); const gameId=id>=0?cellText(row[id]):""; const providerName=provider>=0?cellText(row[provider]):"";
      return {name:gameName,ids:gameId?[gameId]:[],excelStatus:"matched" as const,...(providerName?{provider:providerName}:{})};
    }).filter(task=>task.name&&(activationNameOnly||task.ids.length));
    const unique=new Map<string,ActivationTask>();
    tasks.forEach(task=>unique.set(`${task.name.toLocaleLowerCase()}::${task.ids[0]||""}::${(task.provider||"").toLocaleLowerCase()}`,task));
    const result=Array.from(unique.values());
    if(!result.length) throw new Error("В выбранных колонках не найдено подходящих игр.");
    return result;
  }
  function normalizeMatchName(value:string) {
    const base=value.trim().split(/[\\/]/).pop()||value;
    return base.replace(/\.[a-z0-9]{2,5}$/i,"").replace(/([a-zа-яё])([A-ZА-ЯЁ])/g,"$1 $2").replace(/&/g," and ").replace(/[’'`´]/g,"").toLocaleLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-zа-яё0-9]+/gi," ").replace(/\s+/g," ").trim();
  }
  function levenshteinDistance(left:string,right:string) {
    const previous=Array.from({length:right.length+1},(_,index)=>index);
    for(let i=1;i<=left.length;i+=1) {
      let diagonal=previous[0]; previous[0]=i;
      for(let j=1;j<=right.length;j+=1) {
        const above=previous[j];
        previous[j]=Math.min(previous[j]+1,previous[j-1]+1,diagonal+(left[i-1]===right[j-1]?0:1));
        diagonal=above;
      }
    }
    return previous[right.length];
  }
  function matchSimilarity(left:string,right:string) {
    const a=normalizeMatchName(left); const b=normalizeMatchName(right);
    if(!a||!b) return 0;
    if(a===b) return 100;
    const compactA=a.replace(/\s/g,""); const compactB=b.replace(/\s/g,"");
    const edit=Math.round((1-levenshteinDistance(compactA,compactB)/Math.max(compactA.length,compactB.length))*100);
    const tokensA=new Set(a.split(" ")); const tokensB=new Set(b.split(" "));
    const intersection=Array.from(tokensA).filter(token=>tokensB.has(token)).length;
    const tokenScore=Math.round(intersection/Math.max(tokensA.size,tokensB.size)*100);
    const contains=compactA.includes(compactB)||compactB.includes(compactA)?Math.round(Math.min(compactA.length,compactB.length)/Math.max(compactA.length,compactB.length)*100):0;
    return Math.max(0,Math.min(100,Math.max(edit,tokenScore,contains)));
  }
  function runIconMatching() {
    const games=cleanLines(matchGameNames); const icons=cleanLines(matchIconNames);
    if(!games.length) throw new Error("Добавьте список игр.");
    if(!icons.length) throw new Error("Добавьте список названий иконок.");
    const minScore=Math.max(0,Math.min(100,Number(matchMinScore)||0));
    const pairs=games.flatMap((game,gameIndex)=>icons.map((icon,iconIndex)=>({gameIndex,iconIndex,score:matchSimilarity(game,icon)}))).sort((a,b)=>b.score-a.score);
    const assignedGames=new Map<number,{iconIndex:number;score:number}>(); const usedIcons=new Set<number>();
    pairs.forEach(pair=>{if(pair.score>=minScore&&!assignedGames.has(pair.gameIndex)&&!usedIcons.has(pair.iconIndex)){assignedGames.set(pair.gameIndex,{iconIndex:pair.iconIndex,score:pair.score});usedIcons.add(pair.iconIndex);}});
    const rows:IconMatchRow[]=games.map((game,index)=>{const match=assignedGames.get(index);if(!match)return {gameName:game,filePath:"",score:0,status:"Не найдено"};return {gameName:game,filePath:icons[match.iconIndex],score:match.score,status:match.score>=90?"Совпало":"Проверить"};});
    const unused=icons.filter((_,index)=>!usedIcons.has(index));
    setMatchRows(rows); setMatchUnusedIcons(unused); setMatchStatus(`Готово: сопоставлено ${assignedGames.size} из ${games.length}.`); setError("");
  }
  function csvCell(value:string|number) { const text=String(value??""); return /[",\n;]/.test(text)?`"${text.replace(/"/g,'""')}"`:text; }
  function downloadMatchCsv(mode:"matched"|"missing") {
    const source=mode==="matched"?matchRows.filter(row=>row.status!=="Не найдено"):matchRows.filter(row=>row.status==="Не найдено");
    if(!source.length) return;
    const headers=mode==="matched"?["Game Name","File Path","Score","Status"]:["Game Name","Status"];
    const body=source.map(row=>mode==="matched"?[row.gameName,row.filePath,row.score,row.status]:[row.gameName,row.status]);
    const csv="\uFEFF"+[headers,...body].map(row=>row.map(csvCell).join(",")).join("\r\n");
    const requested=(matchFileName.trim()||"icon_match_table.csv").replace(/[\\/:*?"<>|]+/g,"_"); const base=requested.replace(/\.csv$/i,"");
    const filename=mode==="matched"?`${base}.csv`:`${base}_missing.csv`;
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})); const link=document.createElement("a"); link.href=url; link.download=filename; link.click(); URL.revokeObjectURL(url);
  }
  function flattenJsonValue(value:unknown,prefix="",target:JsonTableRow={}) {
    if(value===null||typeof value!=="object") {
      target[prefix||"value"]=(value===undefined?"":value) as TableCell|string;
      return target;
    }
    if(Array.isArray(value)) {
      target[prefix||"value"]=value.every(item=>item===null||typeof item!=="object")?value.map(item=>String(item??"")).join(", "):JSON.stringify(value);
      return target;
    }
    const entries=Object.entries(value as Record<string,unknown>);
    if(!entries.length&&prefix) target[prefix]="{}";
    entries.forEach(([key,item])=>flattenJsonValue(item,prefix?`${prefix}.${key}`:key,target));
    return target;
  }
  function extractJsonRecords(value:unknown,fileName:string) {
    const records=Array.isArray(value)?value:value&&typeof value==="object"&&Array.isArray((value as {games?:unknown}).games)?(value as {games:unknown[]}).games:null;
    if(!records) throw new Error(`${fileName}: ожидается массив в корне или массив в поле games.`);
    return records.map(item=>flattenJsonValue(item));
  }
  async function convertJsonFiles() {
    if(!jsonFiles.length) throw new Error("Загрузите хотя бы один JSON-файл.");
    const allRows:JsonTableRow[]=[];
    for(const file of jsonFiles) {
      const text=(await file.text()).replace(/^\uFEFF/,"");
      let parsed:unknown;
      try { parsed=JSON.parse(text); } catch { throw new Error(`${file.name}: файл содержит некорректный JSON.`); }
      const rows=extractJsonRecords(parsed,file.name);
      rows.forEach(row=>allRows.push(jsonFiles.length>1?{"Source File":file.name,...row}:row));
    }
    if(!allRows.length) throw new Error("В загруженных JSON-файлах не найдено записей.");
    const headers=Array.from(new Set(allRows.flatMap(row=>Object.keys(row))));
    setJsonTableRows(allRows); setJsonHeaders(headers); setJsonStatus(`Готово: ${allRows.length} строк, ${headers.length} колонок из ${jsonFiles.length} файл(ов).`); setError("");
  }
  function jsonOutputBase() { return (jsonFileName.trim()||"json_table.csv").replace(/[\\/:*?"<>|]+/g,"_").replace(/\.(csv|xlsx?)$/i,""); }
  function downloadJsonCsv() {
    if(!jsonTableRows.length) return;
    const matrix=[jsonHeaders,...jsonTableRows.map(row=>jsonHeaders.map(header=>row[header]??""))];
    const csv="\uFEFF"+matrix.map(row=>row.map(value=>csvCell(value as string|number)).join(",")).join("\r\n");
    const url=URL.createObjectURL(new Blob([csv],{type:"text/csv;charset=utf-8"})); const link=document.createElement("a");link.href=url;link.download=`${jsonOutputBase()}.csv`;link.click();URL.revokeObjectURL(url);
  }
  function downloadJsonExcel() {
    if(!jsonTableRows.length) return;
    const sheet=XLSX.utils.json_to_sheet(jsonTableRows,{header:jsonHeaders});
    sheet["!cols"]=jsonHeaders.map(header=>({wch:Math.min(45,Math.max(12,header.length+2,...jsonTableRows.slice(0,200).map(row=>String(row[header]??"").length+2)))}));
    sheet["!autofilter"]={ref:`A1:${XLSX.utils.encode_col(Math.max(0,jsonHeaders.length-1))}${jsonTableRows.length+1}`};
    const workbook=XLSX.utils.book_new(); XLSX.utils.book_append_sheet(workbook,sheet,"Data");
    XLSX.writeFile(workbook,`${jsonOutputBase()}.xlsx`);
  }
  async function generate() {
    if (active.id==="category"&&!selected.length) { setError("Выберите хотя бы одну категорию."); return; }
    if(active.id==="match-games-icons") { try{setError("");runIconMatching();}catch(e){const message=e instanceof Error?e.message:"Не удалось сопоставить списки.";setError(message);setMatchStatus(message);} return; }
    if(active.id==="json-to-table") { try{setLoading(true);setError("");await convertJsonFiles();}catch(e){const message=e instanceof Error?e.message:"Не удалось преобразовать JSON.";setError(message);setJsonStatus(message);}finally{setLoading(false);} return; }
    if (active.id!=="category"&&active.id!=="category-gametype"&&active.id!=="category-table"&&active.id!=="export-images"&&active.id!=="insert-images"&&active.id!=="release-calendar"&&active.id!=="download-assets"&&active.id!=="providers"&&active.id!=="add-games"&&active.id!=="checkboxes"&&active.id!=="activate-provider"&&active.id!=="provider-gametype") return;
    try {
      setLoading(true); setError(""); setCopied(false);
      const isGameType=active.id==="category-gametype";
      const isTable=active.id==="category-table";
      const isImageExport=active.id==="export-images";
      const isImageUpload=active.id==="insert-images";
      const isCalendar=active.id==="release-calendar";
      const isMaterials=active.id==="download-assets";
      const isProviders=active.id==="providers";
      const isCreator=active.id==="add-games";
      const isCheckboxes=active.id==="checkboxes";
      const isActivation=active.id==="activate-provider";
      const isProviderGameType=active.id==="provider-gametype";
      const templateUrl=isProviderGameType?"/scripts/provider-game-type-setter-template.js":isActivation?"/scripts/game-activator-template.js":isCheckboxes?"/scripts/checkbox-setter-template.js":isCreator?"/scripts/game-creator-template.js":isProviders?"/scripts/provider-status-toggle-template.js":isMaterials?"/scripts/alea-materials-downloader-template.js":isCalendar?"/scripts/alea-calendar-releases-template.js":isImageUpload?"/scripts/game-image-uploader-template.js":isImageExport?"/scripts/game-image-exporter-template.js":isGameType?"/scripts/category-by-game-type-template.js":isTable?"/scripts/category-from-table-template.js":"/scripts/category-template.js";
      const response=await fetch(templateUrl,{cache:"no-store"});
      if(!response.ok) throw new Error(`Не удалось загрузить шаблон: HTTP ${response.status}`);
      const template=await response.text();
      if(isProviderGameType) {
        if(!template.includes("__PROVIDER_GAME_TYPE_RULES__")) throw new Error("В шаблоне отсутствует параметр зависимостей Provider Game Type.");
        const rules=buildProviderGameTypeRules();
        setCode(template.replace("__PROVIDER_GAME_TYPE_RULES__",JSON.stringify(rules,null,4)));
        setProviderGameTypeStatus(`Скрипт сгенерирован. Зависимостей: ${rules.length}.`);
      } else if(isActivation) {
        const required=["__ACTIVATION_GAMES__","__TARGET_STATUS__","__MATCH_BY_NAME_ONLY__","__STRICT_NAME_MATCH__"];
        if(required.some(marker=>!template.includes(marker))) throw new Error("В шаблоне активации отсутствуют параметры генератора.");
        const tasks=buildActivationTasks();
        setCode(template.replace("__ACTIVATION_GAMES__",JSON.stringify(tasks,null,4)).replace("__TARGET_STATUS__",JSON.stringify(activationTargetStatus)).replace("__MATCH_BY_NAME_ONLY__",String(activationNameOnly)).replace("__STRICT_NAME_MATCH__",String(activationStrictName)));
        setActivationStatus(`Скрипт сгенерирован. Игр: ${tasks.length}. Статус: ${activationTargetStatus}.`);
      } else if(isCheckboxes) {
        const required=["__CHECKBOX_GAMES__","__TARGET_CHECKED__"];
        if(required.some(marker=>!template.includes(marker))) throw new Error("В шаблоне чекбоксов отсутствуют параметры генератора.");
        const tasks=buildCheckboxTasks();
        setCode(template.replace("__CHECKBOX_GAMES__",JSON.stringify(tasks,null,4)).replace("__TARGET_CHECKED__",String(checkboxTargetChecked)));
        setCheckboxStatus(`Скрипт сгенерирован. Игр: ${tasks.length}. Поиск по названию${tasks.some(task=>task.provider)?" и провайдеру":""}.`);
      } else if(isCreator) {
        if(!template.includes("__GAME_TASKS__")||!template.includes("__ACTION_DELAY__")) throw new Error("В шаблоне добавления игр отсутствуют параметры генератора.");
        const tasks=buildCreatorTasks(); const delay=Math.max(0,Number(creatorDelay)||0);
        setCode(template.replace("__GAME_TASKS__",JSON.stringify(tasks,null,4)).replace("__ACTION_DELAY__",String(delay)));
        setCreatorStatus(`Скрипт сгенерирован. Игр: ${tasks.length}. Задержка: ${delay} мс.`);
      } else if(isProviders) {
        if(!template.includes("__TARGET_ACTIVE__")||!template.includes("__PROVIDER_NAMES__")) throw new Error("В шаблоне провайдеров отсутствуют параметры генератора.");
        const providers=cleanLines(providerNames);
        if(!providers.length) throw new Error("Добавьте хотя бы одного провайдера.");
        setCode(template.replace("__TARGET_ACTIVE__",String(providerAction==="active")).replace("__PROVIDER_NAMES__",JSON.stringify(providers,null,4)));
        setProviderStatus(`Скрипт сгенерирован. Провайдеров: ${providers.length}. Действие: ${providerAction==="active"?"Active":"Blocked"}.`);
      } else if(isMaterials) {
        if(!template.includes("__GAME_NAMES__")) throw new Error("В шаблоне выгрузки материалов отсутствует список игр.");
        const games=cleanLines(materialsGames);
        if(!games.length) throw new Error("Добавьте хотя бы одно название игры.");
        setCode(template.replace("__GAME_NAMES__",JSON.stringify(games,null,4)));
        setMaterialsStatus(`Скрипт сгенерирован. Игр: ${games.length}.`);
      } else if(isCalendar) {
        if(!template.includes("__SCROLL_COLUMNS__")) throw new Error("В шаблоне календаря отсутствует параметр прокрутки.");
        setCode(template.replace("__SCROLL_COLUMNS__",String(calendarScroll)));
        setCalendarStatus("Скрипт успешно сгенерирован.");
      } else if(isImageUpload) {
        const required=["__GAMES__","__EXACT_GAME_MATCH__","__AUTO_MATCH_FILES__","__ALLOW_FILE_CONTAINS_MATCH__","__UPLOAD_MULTIPLE_MATCHES__","__FAST_UPLOAD__","__STOP_ON_ERROR__"];
        if(required.some(marker=>!template.includes(marker))) throw new Error("В шаблоне вставки изображений отсутствуют параметры генератора.");
        const games=buildUploadTasks();
        setCode(template.replace("__GAMES__",JSON.stringify(games,null,4))
          .replace("__EXACT_GAME_MATCH__",String(uploadExactMatch)).replace("__AUTO_MATCH_FILES__",String(uploadAutoFiles))
          .replace("__ALLOW_FILE_CONTAINS_MATCH__",String(uploadContains)).replace("__UPLOAD_MULTIPLE_MATCHES__",String(uploadMultiple))
          .replace("__FAST_UPLOAD__",String(uploadFast)).replace("__STOP_ON_ERROR__",String(uploadStopOnError)));
        setUploadStatus(`Скрипт сгенерирован. Игр: ${games.length}.`);
      } else if(isImageExport) {
        const required=["__GAMES__","__EXACT_GAME_MATCH__","__FORCE_WEBP_EXTENSION__","__FALLBACK_DIRECT_LINK__"];
        if(required.some(marker=>!template.includes(marker))) throw new Error("В шаблоне выгрузки отсутствуют параметры генератора.");
        const games=buildImageGames();
        setCode(template
          .replace("__GAMES__",JSON.stringify(games,null,4))
          .replace("__EXACT_GAME_MATCH__",String(imageExactMatch))
          .replace("__FORCE_WEBP_EXTENSION__",String(imageForceWebp))
          .replace("__FALLBACK_DIRECT_LINK__",String(imageFallback)));
        setImageStatus(`Скрипт сгенерирован. Игр: ${games.length}.`);
      } else if(isTable) {
        if(!template.includes("__GAME_CATEGORY_TASKS__")) throw new Error("В шаблоне отсутствует параметр таблицы.");
        const tasks=buildTableTasks(tableRows);
        setCode(template.replace("__GAME_CATEGORY_TASKS__",JSON.stringify(tasks,null,4)));
        setTableStatus(`Скрипт сгенерирован. Игр: ${tasks.length}.`);
      } else if(isGameType) {
        if(!template.includes("__GAME_TYPE_RULES__")||!template.includes("__TARGET_GAME_NAMES__"))
          throw new Error("В шаблоне отсутствуют параметры генератора GameType.");
        setCode(template
          .replace("__GAME_TYPE_RULES__",JSON.stringify(parseGameTypeRules(gameTypeRules),null,4))
          .replace("__TARGET_GAME_NAMES__",JSON.stringify(gameTypeSearch?cleanLines(gameTypeGameNames):[],null,4)));
      } else {
        if(!template.includes("__CATEGORY_NAMES__")||!template.includes("__TARGET_GAME_NAMES__"))
          throw new Error("В шаблоне отсутствуют параметры генератора.");
        setCode(template
          .replace("__CATEGORY_NAMES__",JSON.stringify(selected,null,4))
          .replace("__TARGET_GAME_NAMES__",JSON.stringify(searchByName?cleanLines(gameNames):[],null,4)));
      }
    } catch(e) { const message=e instanceof Error?e.message:"Не удалось сгенерировать скрипт."; setCode(""); setError(message); if(active.id==="category-table")setTableStatus(message); if(active.id==="export-images")setImageStatus(message); if(active.id==="insert-images")setUploadStatus(message); if(active.id==="release-calendar")setCalendarStatus(message); if(active.id==="download-assets")setMaterialsStatus(message); if(active.id==="providers")setProviderStatus(message); if(active.id==="add-games")setCreatorStatus(message); if(active.id==="checkboxes")setCheckboxStatus(message); }
    finally { setLoading(false); }
  }
  async function copy() {
    if(!code) return;
    await navigator.clipboard.writeText(code); setCopied(true);
    window.setTimeout(()=>setCopied(false),1600);
  }
  function download() {
    if(!code) return;
    const requestedName=active.id==="provider-gametype"?providerGameTypeFileName:active.id==="activate-provider"?activationFileName:active.id==="category-table"?tableFileName:active.id==="export-images"?imageFileName:active.id==="insert-images"?uploadFileName:active.id==="release-calendar"?calendarFileName:active.id==="download-assets"?materialsFileName:active.id==="providers"?providerFileName:active.id==="add-games"?creatorFileName:active.id==="checkboxes"?checkboxFileName:gameTypeFileName;
    const fallbackName=active.id==="provider-gametype"?"provider_game_type_setter.generated.js":active.id==="activate-provider"?"game_activator.generated.js":active.id==="category-table"?"category_from_table.generated.js":active.id==="export-images"?"game_image_exporter.generated.js":active.id==="insert-images"?"game_image_uploader.generated.js":active.id==="release-calendar"?"alea_calendar_releases.generated.js":active.id==="download-assets"?"alea_materials_downloader.generated.js":active.id==="providers"?"provider_status_toggle.generated.js":active.id==="add-games"?"game_creator.generated.js":active.id==="checkboxes"?"checkbox_setter.generated.js":"category_by_game_type.generated.js";
    const safeName=(requestedName.trim()||fallbackName).replace(/[\\/:*?"<>|]+/g,"_");
    const finalName=safeName.toLocaleLowerCase().endsWith(".js")?safeName:`${safeName}.js`;
    const url=URL.createObjectURL(new Blob([code],{type:"text/javascript;charset=utf-8"}));
    const link=document.createElement("a"); link.href=url; link.download=finalName; link.click();
    URL.revokeObjectURL(url);
  }

  return <main className="app">
    <aside className="sidebar">
      <header className="brand">
        <div className="brandIcon">JS</div>
        <div><h1>Генератор скриптов</h1><p>Выбери шаблон и заполни значения</p><span className="version">v1.1</span></div>
      </header>
      <div className="tabs">
        <button className={tab==="main"?"active":""} onClick={()=>chooseTab("main")}>Основные</button>
        <button className={tab==="tools"?"active":""} onClick={()=>chooseTab("tools")}>Инструменты</button>
        <button className={tab==="alley"?"active wide":"wide"} onClick={()=>chooseTab("alley")}>Скрипты Алея</button>
      </div>
      <nav className="scriptNav">
        {GROUPS[tab].map(group=><section className="navGroup" key={group.title}>
          <div className="groupTitle"><span>{group.title}</span><b>{group.scripts.length}</b><i/></div>
          {group.scripts.map(script=><button type="button" key={script.id}
            className={active.id===script.id?"scriptCard active":"scriptCard"} onClick={()=>chooseScript(script)}>
            <strong>{script.title}</strong><span>{script.description}</span>
          </button>)}
        </section>)}
      </nav>
    </aside>

    <section className="content">
      <header className="contentHeader">
        <div><span>ТЕКУЩИЙ ШАБЛОН</span><h2>{active.title}</h2><p>{active.description}</p></div>
        {active.enabled&&<button className="generateTop" onClick={generate} disabled={loading}>{active.id==="match-games-icons"?"Сопоставить":active.id==="json-to-table"?(loading?"Преобразование...":"Преобразовать"):loading?"Генерация...":"Сгенерировать"}</button>}
      </header>
      {active.id==="category"?<div className="formArea">
        <fieldset className="categoryFieldset"><legend>Категории</legend>
          <div className="categoryGrid">{CATEGORIES.map(name=><label key={name} className={selected.includes(name)?"categoryOption checked":"categoryOption"}>
            <input type="checkbox" checked={selected.includes(name)} onChange={()=>toggleCategory(name)}/><span>{name}</span>
          </label>)}</div>
        </fieldset>
        <label className="searchToggle">
          <input type="checkbox" checked={searchByName} onChange={e=>setSearchByName(e.target.checked)}/>
          <span><strong>Искать игры по названию</strong><small>Если включено, появится поле со списком игр. Скрипт будет искать каждую игру по Game Name и ставить категории только найденным названиям.</small></span>
        </label>
        {searchByName&&<label className="gameList"><strong>Список игр для поиска по названию</strong>
          <textarea value={gameNames} onChange={e=>setGameNames(e.target.value)} placeholder="Одна игра на строку."/>
        </label>}
        {error&&<div className="error">{error}</div>}
        <section className="output">
          <div className="outputHeader"><div><strong>Готовый скрипт</strong><span>Скопируйте код и запустите его в консоли backoffice.</span></div>
            <button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button></div>
          <pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre>
        </section>
      </div>:active.id==="category-gametype"?<div className="formArea gameTypeForm">
        <label className="rulesField">
          <strong>Зависимости GameType → категории</strong>
          <textarea value={gameTypeRules} onChange={e=>setGameTypeRules(e.target.value)}
            placeholder={"Slots => All Slots\nLive Casino => Live Casino, TOP Live Casino"}/>
          <small>Одна зависимость на строку. Несколько категорий указывайте через запятую.</small>
        </label>

        <label className="searchToggle">
          <input type="checkbox" checked={gameTypeSearch} onChange={e=>setGameTypeSearch(e.target.checked)}/>
          <span><strong>Искать по списку игр</strong><small>Если включено, скрипт будет искать каждую игру по Game Name и расставлять категории по её GameType.</small></span>
        </label>

        {gameTypeSearch&&<label className="gameList"><strong>Список игр</strong>
          <textarea value={gameTypeGameNames} onChange={e=>setGameTypeGameNames(e.target.value)} placeholder="Одна игра на строку."/>
        </label>}

        <label className="fileNameField"><strong>Имя готового файла</strong>
          <input value={gameTypeFileName} onChange={e=>setGameTypeFileName(e.target.value)} placeholder="category_by_game_type.generated.js"/>
        </label>

        {error&&<div className="error">{error}</div>}

        <div className="resultGrid">
          <section className="output gameTypeOutput">
            <div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div>
              <div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button>
                <button onClick={download} disabled={!code}>Скачать</button></div>
            </div>
            <pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre>
          </section>
          <aside className="statusPanel"><h3>Статус</h3>
            <div className={error?"statusBox statusError":"statusBox"}>{error|| (code?"Скрипт успешно сгенерирован.":"Готов к работе.")}</div>
            <pre>{JSON.stringify(code?{rules:cleanLines(gameTypeRules).length,mode:gameTypeSearch?"name-search":"all-table"}:{},null,2)}</pre>
          </aside>
        </div>
      </div>:active.id==="category-table"?<div className="formArea tableForm">
        <label className="fileDrop"
          onDragOver={event=>event.preventDefault()}
          onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void readTableFile(file);}}>
          <strong>{tableFile?tableFile.name:"Перетащи файл сюда"}</strong>
          <span>{tableFile?`${(tableFile.size/1024).toFixed(1)} КБ`:"или нажми, чтобы выбрать файл"}</span>
          <input type="file" accept=".xlsx,.xls,.csv,.tsv" onChange={event=>{const file=event.target.files?.[0];if(file)void readTableFile(file);}}/>
        </label>

        <section className="sampleTable"><div><strong>Пример таблицы</strong><small>Provider необязателен: если заполнен, скрипт сверит колонку providerNames.</small></div>
          <table><thead><tr><th>Game Name</th><th>Provider</th><th>Categories</th></tr></thead>
            <tbody><tr><td>Sky Pearls</td><td>Gamebeat</td><td>Jackpots, All Slots</td></tr><tr><td>Coin Volcano</td><td></td><td>Hot Now, All Slots</td></tr></tbody></table>
        </section>

        {tableRows.length>0&&<section className="tablePreview">
          <div className="previewHeader"><div><strong>Предпросмотр таблицы</strong><small>{tableFile?.name} | строк: {tableRows.length} | показано: {Math.min(tableRows.length,100)}</small></div>
            <button onClick={()=>tableFile&&void readTableFile(tableFile,tableSheet)}>Обновить</button></div>
          <div className="previewScroll"><table><thead><tr><th>#</th>{Array.from({length:Math.max(...tableRows.slice(0,100).map(row=>row.length),0)},(_,index)=><th key={index}>{XLSX.utils.encode_col(index)}</th>)}</tr></thead>
            <tbody>{tableRows.slice(0,100).map((row,rowIndex)=><tr key={rowIndex}><th>{rowIndex+1}</th>{Array.from({length:Math.max(...tableRows.slice(0,100).map(item=>item.length),0)},(_,cellIndex)=><td key={cellIndex}>{cellText(row[cellIndex])}</td>)}</tr>)}</tbody>
          </table></div>
        </section>}

        <div className="tableFields">
          <label><strong>Колонка названия игры</strong><input value={tableNameColumn} onChange={e=>setTableNameColumn(e.target.value)} placeholder="A"/></label>
          <label><strong>Колонка категорий</strong><input value={tableCategoryColumn} onChange={e=>setTableCategoryColumn(e.target.value)} placeholder="Авто или B/C"/></label>
          <label><strong>Колонка провайдера</strong><input value={tableProviderColumn} onChange={e=>setTableProviderColumn(e.target.value)} placeholder="Авто или B"/></label>
          <label><strong>Лист Excel</strong><select value={tableSheet} onChange={e=>void changeTableSheet(e.target.value)} disabled={!tableSheets.length}>
            {!tableSheets.length&&<option value="">Пусто = первый лист</option>}{tableSheets.map(sheet=><option key={sheet} value={sheet}>{sheet}</option>)}
          </select></label>
          <label><strong>Кодировка CSV</strong><input value={tableCsvEncoding} onChange={e=>setTableCsvEncoding(e.target.value)} placeholder="Пусто = авто"/></label>
        </div>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={tableFileName} onChange={e=>setTableFileName(e.target.value)} placeholder="category_from_table.generated.js"/></label>

        <div className="resultGrid">
          <section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div>
            <div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div>
            <pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre>
          </section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||tableStatus}</div>
            <pre>{JSON.stringify(code?{rows:tableRows.length,sheet:tableSheet,file:tableFile?.name}:{},null,2)}</pre></aside>
        </div>
      </div>:active.id==="export-images"?<div className="formArea imageExportForm">
        <label className="fileDrop" onDragOver={event=>event.preventDefault()}
          onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void readImageFile(file);}}>
          <strong>{imageFile?imageFile.name:"Перетащи файл сюда"}</strong>
          <span>{imageFile?`${(imageFile.size/1024).toFixed(1)} КБ`:"или нажми, чтобы выбрать файл"}</span>
          <input type="file" accept=".xlsx,.xls,.csv,.tsv" onChange={event=>{const file=event.target.files?.[0];if(file)void readImageFile(file);}}/>
        </label>
        <section className="sampleTable"><div><strong>Пример таблицы</strong><small>Provider необязателен: если заполнен, скрипт сверит провайдера найденной игры.</small></div>
          <table><thead><tr><th>Game Name</th><th>Provider</th></tr></thead><tbody><tr><td>Voltage Blitz Zeus Up</td><td>Gamebeat</td></tr><tr><td>Mad Hit Gold</td><td></td></tr></tbody></table>
        </section>
        <label className="gameList"><strong>Список игр</strong><textarea value={imageGameList} onChange={e=>setImageGameList(e.target.value)} placeholder="Одна игра на строку. Можно: Game Name | Provider"/></label>
        <div className="tableFields">
          <label><strong>Лист Excel</strong><select value={imageSheet} onChange={e=>void changeImageSheet(e.target.value)} disabled={!imageSheets.length}>
            {!imageSheets.length&&<option value="">Оставь пустым для первого листа</option>}{imageSheets.map(sheet=><option key={sheet} value={sheet}>{sheet}</option>)}
          </select></label>
          <label><strong>Колонка названия игры</strong><input value={imageNameColumn} onChange={e=>setImageNameColumn(e.target.value)} placeholder="Авто или A"/></label>
          <label><strong>Колонка провайдера</strong><input value={imageProviderColumn} onChange={e=>setImageProviderColumn(e.target.value)} placeholder="Авто или B"/></label>
          <label><strong>Кодировка CSV</strong><input value={imageCsvEncoding} onChange={e=>setImageCsvEncoding(e.target.value)} placeholder="Пусто = авто"/></label>
        </div>
        <div className="imageOptions">
          <label className="searchToggle"><input type="checkbox" checked={imageExactMatch} onChange={e=>setImageExactMatch(e.target.checked)}/><span><strong>Точное совпадение названия игры</strong><small>Название в таблице должно совпасть с названием из списка.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={imageForceWebp} onChange={e=>setImageForceWebp(e.target.checked)}/><span><strong>Всегда сохранять как .webp</strong><small>Имя файла будет построено из названия игры с расширением .webp.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={imageFallback} onChange={e=>setImageFallback(e.target.checked)}/><span><strong>Fallback через прямую ссылку</strong><small>Если fetch не скачал картинку, открыть прямую ссылку на файл.</small></span></label>
        </div>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={imageFileName} onChange={e=>setImageFileName(e.target.value)} placeholder="game_image_exporter.generated.js"/></label>
        <div className="resultGrid">
          <section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||imageStatus}</div><pre>{JSON.stringify(code?{file:imageFile?.name||null,sheet:imageSheet||null,source:imageRows.length?"table":"list"}:{},null,2)}</pre></aside>
        </div>
      </div>:active.id==="insert-images"?<div className="formArea imageUploadForm">
        <label className="fileDrop" onDragOver={event=>event.preventDefault()}
          onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void readUploadFile(file);}}>
          <strong>{uploadFile?uploadFile.name:"Перетащи файл сюда"}</strong>
          <span>{uploadFile?`${(uploadFile.size/1024).toFixed(1)} КБ`:"или нажми, чтобы выбрать файл"}</span>
          <input type="file" accept=".xlsx,.xls,.csv,.tsv" onChange={event=>{const file=event.target.files?.[0];if(file)void readUploadFile(file);}}/>
        </label>
        <section className="sampleTable"><div><strong>Пример таблицы</strong><small>Provider необязателен: если заполнен, скрипт сверит колонку providerNames.</small></div>
          <table><thead><tr><th>Game Name</th><th>Provider</th><th>File Path</th></tr></thead><tbody><tr><td>Voltage Blitz Zeus Up</td><td>Gamebeat</td><td>Voltage Blitz Zeus Up.webp</td></tr><tr><td>Mad Hit Gold</td><td></td><td>Mad Hit Gold.webp</td></tr></tbody></table>
        </section>
        {uploadRows.length>0&&<section className="tablePreview">
          <div className="previewHeader"><div><strong>Предпросмотр таблицы</strong><small>{uploadFile?.name} | строк: {uploadRows.length} | показано: {Math.min(uploadRows.length,100)} | лист: {uploadSheet}</small></div>
            <button onClick={()=>uploadFile&&void readUploadFile(uploadFile,uploadSheet)}>Обновить</button></div>
          <div className="previewScroll"><table><thead><tr><th>#</th>{Array.from({length:Math.max(...uploadRows.slice(0,100).map(row=>row.length),0)},(_,index)=><th key={index}>{XLSX.utils.encode_col(index)}</th>)}</tr></thead>
            <tbody>{uploadRows.slice(0,100).map((row,rowIndex)=><tr key={rowIndex}><th>{rowIndex+1}</th>{Array.from({length:Math.max(...uploadRows.slice(0,100).map(item=>item.length),0)},(_,cellIndex)=><td key={cellIndex}>{cellText(row[cellIndex])}</td>)}</tr>)}</tbody>
          </table></div>
        </section>}
        <div className="tableFields">
          <label><strong>Лист Excel</strong><select value={uploadSheet} onChange={e=>void changeUploadSheet(e.target.value)} disabled={!uploadSheets.length}>{!uploadSheets.length&&<option value="">Оставь пустым для первого листа</option>}{uploadSheets.map(sheet=><option key={sheet} value={sheet}>{sheet}</option>)}</select></label>
          <label><strong>Кодировка CSV</strong><input value={uploadCsvEncoding} onChange={e=>setUploadCsvEncoding(e.target.value)} placeholder="Пусто = авто"/></label>
          <label><strong>Колонка названия игры</strong><input value={uploadNameColumn} onChange={e=>setUploadNameColumn(e.target.value)} placeholder="Авто или A"/></label>
          <label><strong>Колонка файла / пути</strong><input value={uploadPathColumn} onChange={e=>setUploadPathColumn(e.target.value)} placeholder="Авто или B/C"/></label>
          <label><strong>Колонка провайдера</strong><input value={uploadProviderColumn} onChange={e=>setUploadProviderColumn(e.target.value)} placeholder="Авто или B"/></label>
        </div>
        <div className="imageOptions uploadOptions">
          <label className="searchToggle"><input type="checkbox" checked={uploadExactMatch} onChange={e=>setUploadExactMatch(e.target.checked)}/><span><strong>Точное совпадение названия игры</strong><small>Название в таблице должно совпасть с названием из списка.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={uploadAutoFiles} onChange={e=>setUploadAutoFiles(e.target.checked)}/><span><strong>Автоматически искать файл по названию игры</strong><small>Если файл не указан вручную, скрипт попробует подобрать его по похожему имени.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={uploadContains} onChange={e=>setUploadContains(e.target.checked)}/><span><strong>Разрешить contains-поиск файла</strong><small>Если точного совпадения файла нет, искать файл, чьё имя содержит название игры или наоборот.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={uploadMultiple} onChange={e=>setUploadMultiple(e.target.checked)}/><span><strong>Вставка нескольких изображений</strong><small>Если поиск нашёл несколько строк с этой игрой, вставить изображение во все найденные строки.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={uploadFast} onChange={e=>setUploadFast(e.target.checked)}/><span><strong>Быстрый способ</strong><small>Загружает изображение прямо в ячейку iconUrl без открытия Edit-модалки.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={uploadStopOnError} onChange={e=>setUploadStopOnError(e.target.checked)}/><span><strong>Остановиться при первой ошибке</strong><small>Прерывает выполнение скрипта, если одна из игр завершилась ошибкой.</small></span></label>
        </div>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={uploadFileName} onChange={e=>setUploadFileName(e.target.value)} placeholder="game_image_uploader.generated.js"/></label>
        <div className="resultGrid">
          <section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||uploadStatus}</div><pre>{JSON.stringify(code?{rows:uploadRows.length,sheet:uploadSheet,file:uploadFile?.name}:{},null,2)}</pre></aside>
        </div>
      </div>:active.id==="release-calendar"?<div className="formArea calendarForm">
        <label className="searchToggle calendarToggle"><input type="checkbox" checked={calendarScroll} onChange={e=>setCalendarScroll(e.target.checked)}/><span><strong>Прокручивать столбики полностью</strong><small>Если в столбцах есть внутренний скролл, скрипт пройдёт вниз и соберёт карточки, которые появляются после прокрутки.</small></span></label>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={calendarFileName} onChange={e=>setCalendarFileName(e.target.value)} placeholder="alea_calendar_releases.generated.js"/></label>
        <div className="resultGrid calendarResult">
          <section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||calendarStatus}</div><pre>{JSON.stringify(code?{scrollColumns:calendarScroll}:{},null,2)}</pre></aside>
        </div>
      </div>:active.id==="download-assets"?<div className="formArea materialsForm">
        <label className="gameList materialsList"><strong>Список игр</strong><textarea value={materialsGames} onChange={e=>setMaterialsGames(e.target.value)} placeholder="Одна игра на строку."/></label>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={materialsFileName} onChange={e=>setMaterialsFileName(e.target.value)} placeholder="alea_materials_downloader.generated.js"/></label>
        <div className="resultGrid materialsResult">
          <section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||materialsStatus}</div><pre>{JSON.stringify(code?{games:cleanLines(materialsGames).length}:{},null,2)}</pre></aside>
        </div>
      </div>:active.id==="providers"?<div className="formArea providersForm">
        <label className="providerAction"><strong>Действие</strong><select value={providerAction} onChange={e=>setProviderAction(e.target.value as "blocked"|"active")}><option value="blocked">Отключить / Blocked</option><option value="active">Включить / Active</option></select></label>
        <label className="gameList providerList"><strong>Список провайдеров</strong><textarea value={providerNames} onChange={e=>setProviderNames(e.target.value)} placeholder={"Один провайдер на строку, например:\nBGaming\nEvolution\nPragmatic Play"}/></label>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={providerFileName} onChange={e=>setProviderFileName(e.target.value)} placeholder="provider_status_toggle.generated.js"/></label>
        <div className="resultGrid providersResult">
          <section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||providerStatus}</div><pre>{JSON.stringify(code?{providers:cleanLines(providerNames).length,action:providerAction==="active"?"Active":"Blocked"}:{},null,2)}</pre></aside>
        </div>
      </div>:active.id==="provider-gametype"?<div className="formArea providerGameTypeForm">
        <label className="rulesField"><strong>Зависимости Provider Game Type → Game Type</strong><textarea value={providerGameTypeRules} onChange={e=>setProviderGameTypeRules(e.target.value)} placeholder="slot => Slots"/><small>Одна зависимость на строку. Формат: Provider Game Type → Game Type.</small></label>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={providerGameTypeFileName} onChange={e=>setProviderGameTypeFileName(e.target.value)} placeholder="provider_game_type_setter.generated.js"/></label>
        <div className="resultGrid providerGameTypeResult"><section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||providerGameTypeStatus}</div><pre>{JSON.stringify(code?{rules:cleanLines(providerGameTypeRules).length,updateSelected:false}:{},null,2)}</pre></aside></div>
      </div>:active.id==="activate-provider"?<div className="formArea activationForm">
        <label className="fileDrop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void readActivationFile(file);}}>
          <strong>{activationFile?activationFile.name:"Перетащи файл сюда"}</strong><span>{activationFile?`${(activationFile.size/1024).toFixed(1)} КБ`:"или нажми, чтобы выбрать файл"}</span>
          <input type="file" accept=".xlsx,.xls,.csv,.tsv" onChange={event=>{const file=event.target.files?.[0];if(file)void readActivationFile(file);}}/>
        </label>
        <section className="checkboxSampleCard">
          <div className="checkboxSampleHeader"><div><strong>Пример таблицы</strong><small>Provider необязателен: если он заполнен, скрипт дополнительно сверит провайдера найденной строки.</small></div><a href="/examples/game-activator-example.xlsx" download="game-activator-example.xlsx">Скачать пример CSV</a></div>
          <div className="checkboxSampleTable"><table><thead><tr><th>Game Name</th><th>Provider Game ID</th><th>Provider</th></tr></thead><tbody><tr><td>JetX3</td><td>123</td><td>AleaPlay_Smartsoft</td></tr><tr><td>DoubleX</td><td>456</td><td>AleaPlay_Smartsoft</td></tr></tbody></table></div>
        </section>
        {activationRows.length>0&&<section className="tablePreview"><div className="previewHeader"><div><strong>Предпросмотр таблицы</strong><small>{activationFile?.name} | строк: {activationRows.length} | показано: {Math.min(activationRows.length,100)} | лист: {activationSheet}</small></div><button onClick={()=>activationFile&&void readActivationFile(activationFile,activationSheet)}>Обновить</button></div>
          <div className="previewScroll"><table><thead><tr><th>#</th>{Array.from({length:Math.max(...activationRows.slice(0,100).map(row=>row.length),0)},(_,index)=><th key={index}>{XLSX.utils.encode_col(index)}</th>)}</tr></thead><tbody>{activationRows.slice(0,100).map((row,rowIndex)=><tr key={rowIndex}><th>{rowIndex+1}</th>{Array.from({length:Math.max(...activationRows.slice(0,100).map(item=>item.length),0)},(_,cellIndex)=><td key={cellIndex}>{cellText(row[cellIndex])}</td>)}</tr>)}</tbody></table></div>
        </section>}
        <div className="checkboxModeGrid activationModeGrid">
          <label className="searchToggle"><input type="checkbox" checked={activationAllFile} onChange={e=>setActivationAllFile(e.target.checked)}/><span><strong>Весь файл</strong><small>Брать все игры из Excel/CSV. Ручной список игр в этом шаблоне не используется.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={activationNameOnly} onChange={e=>setActivationNameOnly(e.target.checked)}/><span><strong>Только по названию</strong><small>Не проверять Provider Game ID и искать игры по названию.</small></span></label>
          <label className="searchToggle"><input type="checkbox" checked={activationStrictName} onChange={e=>setActivationStrictName(e.target.checked)}/><span><strong>Строго сверять имя</strong><small>Перед изменением статуса проверить полное совпадение названия игры.</small></span></label>
        </div>
        <label className="providerAction activationStatusField"><strong>Статус</strong><select value={activationTargetStatus} onChange={e=>setActivationTargetStatus(e.target.value as "ACTIVE"|"BLOCKED")}><option value="ACTIVE">ACTIVE</option><option value="BLOCKED">BLOCKED</option></select></label>
        <div className="tableFields activationFields">
          <label><strong>Лист Excel</strong><select value={activationSheet} onChange={e=>void changeActivationSheet(e.target.value)} disabled={!activationSheets.length}>{!activationSheets.length&&<option value="">Оставьте пустым для первого листа</option>}{activationSheets.map(sheet=><option key={sheet} value={sheet}>{sheet}</option>)}</select></label>
          <label><strong>Колонка названия</strong><input value={activationNameColumn} onChange={e=>setActivationNameColumn(e.target.value)} placeholder="Авто или A"/></label>
          <label><strong>Колонка Provider Game ID</strong><input value={activationIdColumn} onChange={e=>setActivationIdColumn(e.target.value)} placeholder="Авто или B"/></label>
          <label><strong>Колонка провайдера</strong><input value={activationProviderColumn} onChange={e=>setActivationProviderColumn(e.target.value)} placeholder="Авто или C"/></label>
          <label><strong>Кодировка текста/CSV</strong><input value={activationCsvEncoding} onChange={e=>setActivationCsvEncoding(e.target.value)} placeholder="Пусто = авто"/></label>
        </div>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={activationFileName} onChange={e=>setActivationFileName(e.target.value)} placeholder="game_activator.generated.js"/></label>
        <div className="resultGrid activationResult"><section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||activationStatus}</div><pre>{JSON.stringify(code?{rows:activationRows.length,sheet:activationSheet,mode:activationNameOnly?"name-only":"provider-id",targetStatus:activationTargetStatus}:{},null,2)}</pre></aside></div>
      </div>:active.id==="add-games"?<div className="formArea creatorForm">
        <label className="fileDrop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void readCreatorFile(file);}}>
          <strong>{creatorFile?creatorFile.name:"Перетащи файл сюда"}</strong><span>{creatorFile?`${(creatorFile.size/1024).toFixed(1)} КБ`:"или нажми, чтобы выбрать файл"}</span>
          <input type="file" accept=".xlsx,.xls,.csv,.tsv" onChange={event=>{const file=event.target.files?.[0];if(file)void readCreatorFile(file);}}/>
        </label>
        <section className="creatorSample">
          <div className="creatorSampleHeader"><div><strong>Пример таблицы</strong><small>Categories, Game Modes и Additional можно писать через запятую или точку с запятой.</small></div><a href="/examples/game-creator-example.xlsx" download="game-creator-example.xlsx">Скачать пример CSV</a></div>
          <div className="creatorSampleScroll"><table><thead><tr><th>Game Name</th><th>Provider</th><th>Provider Game ID</th><th>Game Type</th><th>Categories</th><th>Game Modes</th><th>Game Status</th><th>Additional</th></tr></thead>
            <tbody><tr><td>Sky Pearls</td><td>BGaming</td><td>sky-pearls</td><td>Slots</td><td>Jackpots, All Slots</td><td>Desktop, Mobile</td><td>ACTIVE</td><td>Demo, Jackpot</td></tr><tr><td>Coin Volcano</td><td>BGaming</td><td>coin-volcano</td><td>Slots</td><td>Hot Now, All Slots</td><td>Desktop, Mobile</td><td>ACTIVE</td><td>Demo</td></tr></tbody>
          </table></div>
        </section>
        {creatorRows.length>0&&<section className="tablePreview"><div className="previewHeader"><div><strong>Предпросмотр таблицы</strong><small>{creatorFile?.name} | строк: {creatorRows.length} | показано: {Math.min(creatorRows.length,100)} | лист: {creatorSheet}</small></div><button onClick={()=>creatorFile&&void readCreatorFile(creatorFile,creatorSheet)}>Обновить</button></div>
          <div className="previewScroll"><table><thead><tr><th>#</th>{Array.from({length:Math.max(...creatorRows.slice(0,100).map(row=>row.length),0)},(_,index)=><th key={index}>{XLSX.utils.encode_col(index)}</th>)}</tr></thead><tbody>{creatorRows.slice(0,100).map((row,rowIndex)=><tr key={rowIndex}><th>{rowIndex+1}</th>{Array.from({length:Math.max(...creatorRows.slice(0,100).map(item=>item.length),0)},(_,cellIndex)=><td key={cellIndex}>{cellText(row[cellIndex])}</td>)}</tr>)}</tbody></table></div>
        </section>}
        <div className="tableFields creatorFields">
          <label><strong>Лист Excel</strong><select value={creatorSheet} onChange={e=>void changeCreatorSheet(e.target.value)} disabled={!creatorSheets.length}>{!creatorSheets.length&&<option value="">Пусто = первый лист</option>}{creatorSheets.map(sheet=><option key={sheet} value={sheet}>{sheet}</option>)}</select></label>
          <label><strong>Кодировка CSV</strong><input value={creatorCsvEncoding} onChange={e=>setCreatorCsvEncoding(e.target.value)} placeholder="Пусто = авто"/></label>
          <label><strong>Задержка между действиями (мс)</strong><input type="number" min="0" step="100" value={creatorDelay} onChange={e=>setCreatorDelay(e.target.value)} placeholder="900"/></label>
        </div>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={creatorFileName} onChange={e=>setCreatorFileName(e.target.value)} placeholder="game_creator.generated.js"/></label>
        <div className="resultGrid creatorResult"><section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||creatorStatus}</div><pre>{JSON.stringify(code?{rows:creatorRows.length,sheet:creatorSheet,file:creatorFile?.name,delay:Number(creatorDelay)||0}:{},null,2)}</pre></aside></div>
      </div>:active.id==="checkboxes"?<div className="formArea checkboxForm">
        <label className="fileDrop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const file=event.dataTransfer.files[0];if(file)void readCheckboxFile(file);}}>
          <strong>{checkboxFile?checkboxFile.name:"Перетащи файл сюда"}</strong><span>{checkboxFile?`${(checkboxFile.size/1024).toFixed(1)} КБ`:"или нажми, чтобы выбрать файл"}</span>
          <input type="file" accept=".xlsx,.xls,.csv,.tsv" onChange={event=>{const file=event.target.files?.[0];if(file)void readCheckboxFile(file);}}/>
        </label>
        <section className="checkboxSampleCard">
          <div className="checkboxSampleHeader"><div><strong>Пример таблицы</strong><small>В колонке Additional можно указать несколько чекбоксов через запятую.</small></div><a href="/examples/checkbox-setter-example.xlsx" download="checkbox-setter-example.xlsx">Скачать пример CSV</a></div>
          <div className="checkboxSampleTable"><table><thead><tr><th>Provider</th><th>Game Name</th><th>Additional</th></tr></thead><tbody><tr><td>AleaPlay_Smartsoft</td><td>JetX3</td><td>Demo, Free Spins</td></tr><tr><td>AleaPlay_Smartsoft</td><td>DoubleX</td><td>Jackpot</td></tr></tbody></table></div>
        </section>
        {checkboxRows.length>0&&<section className="tablePreview"><div className="previewHeader"><div><strong>Предпросмотр таблицы</strong><small>{checkboxFile?.name} | строк: {checkboxRows.length} | показано: {Math.min(checkboxRows.length,100)} | лист: {checkboxSheet}</small></div><button onClick={()=>checkboxFile&&void readCheckboxFile(checkboxFile,checkboxSheet)}>Обновить</button></div>
          <div className="previewScroll"><table><thead><tr><th>#</th>{Array.from({length:Math.max(...checkboxRows.slice(0,100).map(row=>row.length),0)},(_,index)=><th key={index}>{XLSX.utils.encode_col(index)}</th>)}</tr></thead><tbody>{checkboxRows.slice(0,100).map((row,rowIndex)=><tr key={rowIndex}><th>{rowIndex+1}</th>{Array.from({length:Math.max(...checkboxRows.slice(0,100).map(item=>item.length),0)},(_,cellIndex)=><td key={cellIndex}>{cellText(row[cellIndex])}</td>)}</tr>)}</tbody></table></div>
        </section>}
        <div className="checkboxModeGrid">
          <label className="searchToggle"><input type="checkbox" checked={checkboxAllFile} onChange={e=>setCheckboxAllFile(e.target.checked)}/><span><strong>Весь файл</strong><small>Брать все игры из Excel/CSV. Ручной список игр в этом шаблоне не используется.</small></span></label>
        </div>
        <fieldset className="checkboxState"><legend>Состояние</legend><p>Выберите, что скрипт должен сделать с найденными переключателями.</p><div className="stateChoice"><label className={checkboxTargetChecked?"active":""}><input type="radio" name="checkbox-state" checked={checkboxTargetChecked} onChange={()=>setCheckboxTargetChecked(true)}/><span><b>Включить</b><small>Перевести выбранные чекбоксы в активное состояние</small></span></label><label className={!checkboxTargetChecked?"active off":""}><input type="radio" name="checkbox-state" checked={!checkboxTargetChecked} onChange={()=>setCheckboxTargetChecked(false)}/><span><b>Отключить</b><small>Выключить выбранные чекбоксы Additional</small></span></label></div></fieldset>
        <div className="tableFields checkboxFields">
          <label><strong>Лист Excel</strong><select value={checkboxSheet} onChange={e=>void changeCheckboxSheet(e.target.value)} disabled={!checkboxSheets.length}>{!checkboxSheets.length&&<option value="">Оставь пустым для первого листа</option>}{checkboxSheets.map(sheet=><option key={sheet} value={sheet}>{sheet}</option>)}</select></label>
          <label><strong>Колонка названия</strong><input value={checkboxNameColumn} onChange={e=>setCheckboxNameColumn(e.target.value)} placeholder="Авто или B"/></label>
          <label><strong>Колонка провайдера</strong><input value={checkboxProviderColumn} onChange={e=>setCheckboxProviderColumn(e.target.value)} placeholder="Авто или A"/></label>
          <label><strong>Колонка чекбоксов</strong><input value={checkboxValuesColumn} onChange={e=>setCheckboxValuesColumn(e.target.value)} placeholder="Авто или C"/></label>
          <label><strong>Кодировка текста/CSV</strong><input value={checkboxCsvEncoding} onChange={e=>setCheckboxCsvEncoding(e.target.value)} placeholder="Пусто = авто"/></label>
        </div>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={checkboxFileName} onChange={e=>setCheckboxFileName(e.target.value)} placeholder="checkbox_setter.generated.js"/></label>
        <div className="resultGrid checkboxResult"><section className="output gameTypeOutput"><div className="outputHeader"><div><strong>Итог</strong><span>Здесь появится готовый JavaScript.</span></div><div className="outputButtons"><button onClick={copy} disabled={!code}>{copied?"Скопировано":"Копировать"}</button><button onClick={download} disabled={!code}>Скачать</button></div></div><pre><code>{code||"Здесь появится готовый JavaScript"}</code></pre></section>
          <aside className="statusPanel"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||checkboxStatus}</div><pre>{JSON.stringify(code?{rows:checkboxRows.length,sheet:checkboxSheet,mode:"name-and-provider",state:checkboxTargetChecked?"on":"off"}:{},null,2)}</pre></aside></div>
      </div>:active.id==="match-games-icons"?<div className="formArea iconMatcherForm">
        <label className="matcherList"><strong>Список игр</strong><textarea value={matchGameNames} onChange={e=>{setMatchGameNames(e.target.value);setMatchRows([]);}} placeholder={"Одна игра на строку, например:\nWays of Athena\nTutan Kha-boom\nTurning Totems"}/></label>
        <label className="matcherList"><strong>Список названий иконок</strong><textarea value={matchIconNames} onChange={e=>{setMatchIconNames(e.target.value);setMatchRows([]);}} placeholder={"Одно имя файла на строку, например:\nWays of Athena.webp\nToki time.webp\nBangkok Hilton.webp"}/></label>
        <label className="matchScoreField"><strong>Минимальное совпадение (%)</strong><input type="number" min="0" max="100" value={matchMinScore} onChange={e=>{setMatchMinScore(e.target.value);setMatchRows([]);}}/></label>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={matchFileName} onChange={e=>setMatchFileName(e.target.value)} placeholder="icon_match_table.csv"/></label>
        <div className="matcherResultGrid"><section className="matcherPreview"><div className="matcherPreviewHeader"><h3>Предпросмотр</h3><div><button onClick={()=>downloadMatchCsv("missing")} disabled={!matchRows.some(row=>row.status==="Не найдено")}>Скачать отсутствующие</button><button onClick={()=>downloadMatchCsv("matched")} disabled={!matchRows.some(row=>row.status!=="Не найдено")}>Скачать совпавшие</button></div></div>
          {!matchRows.length?<div className="matcherEmpty">Вставьте оба списка и нажмите «Сопоставить».</div>:<><div className="matchStats"><div><b>{matchRows.length}</b><span>игр</span></div><div><b>{matchRows.filter(row=>row.status==="Совпало").length}</b><span>совпало</span></div><div><b>{matchRows.filter(row=>row.status==="Проверить").length}</b><span>проверить</span></div><div><b>{matchRows.filter(row=>row.status==="Не найдено").length}</b><span>не найдено</span></div><div><b>{matchUnusedIcons.length}</b><span>лишних файлов</span></div></div><div className="matcherTableScroll"><table><thead><tr><th>Game Name</th><th>File Path</th><th>Score</th><th>Status</th></tr></thead><tbody>{matchRows.map((row,index)=><tr key={`${row.gameName}-${index}`}><td>{row.gameName}</td><td>{row.filePath||"—"}</td><td>{row.score}</td><td><span className={`matchBadge ${row.status==="Совпало"?"matched":row.status==="Проверить"?"review":"missing"}`}>{row.status}</span></td></tr>)}</tbody></table></div></>}
        </section><aside className="statusPanel matcherStatus"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||matchStatus}</div><pre>{JSON.stringify(matchRows.length?{mode:"icon-name-matcher",outputName:matchFileName,games:matchRows.length,icons:cleanLines(matchIconNames).length,matched:matchRows.filter(row=>row.status==="Совпало").length,review:matchRows.filter(row=>row.status==="Проверить").length,missing:matchRows.filter(row=>row.status==="Не найдено").length,unusedIcons:matchUnusedIcons,minScore:Math.max(0,Math.min(100,Number(matchMinScore)||0))}:{},null,2)}</pre></aside></div>
      </div>:active.id==="json-to-table"?<div className="formArea jsonTableForm">
        <label className="jsonFileDrop fileDrop" onDragOver={event=>event.preventDefault()} onDrop={event=>{event.preventDefault();const files=Array.from(event.dataTransfer.files).filter(file=>file.name.toLocaleLowerCase().endsWith(".json"));setJsonFiles(files);setJsonTableRows([]);setError("");setJsonStatus(files.length?`Выбрано файлов: ${files.length}. Нажмите «Преобразовать».`:"Выберите JSON-файлы.");}}>
          <strong>{jsonFiles.length?jsonFiles.length===1?jsonFiles[0].name:`Выбрано JSON-файлов: ${jsonFiles.length}`:"Перетащи файлы сюда"}</strong><span>{jsonFiles.length?jsonFiles.map(file=>file.name).join(", "):"или нажми, чтобы выбрать несколько файлов"}</span>
          <input type="file" accept=".json,application/json" multiple onChange={event=>{const files=Array.from(event.target.files||[]);setJsonFiles(files);setJsonTableRows([]);setError("");setJsonStatus(files.length?`Выбрано файлов: ${files.length}. Нажмите «Преобразовать».`:"Выберите JSON-файлы.");}}/>
        </label>
        <label className="fileNameField"><strong>Имя готового файла</strong><input value={jsonFileName} onChange={e=>setJsonFileName(e.target.value)} placeholder="json_table.csv"/></label>
        <div className="jsonResultGrid"><section className="jsonPreview"><div className="jsonPreviewHeader"><h3>Предпросмотр</h3><div><button onClick={downloadJsonCsv} disabled={!jsonTableRows.length}>CSV</button><button onClick={downloadJsonExcel} disabled={!jsonTableRows.length}>Excel</button></div></div>
          {!jsonTableRows.length?<div className="jsonEmpty">Загрузите JSON-файл и нажмите «Преобразовать».</div>:<><div className="jsonStats"><div><b>{jsonTableRows.length}</b><span>строк</span></div><div><b>{jsonHeaders.length}</b><span>колонок</span></div><div><b>{jsonFiles.length}</b><span>файлов</span></div></div><div className="jsonTableScroll"><table><thead><tr>{jsonHeaders.map(header=><th key={header}>{header}</th>)}</tr></thead><tbody>{jsonTableRows.slice(0,200).map((row,rowIndex)=><tr key={rowIndex}>{jsonHeaders.map(header=><td key={header}>{String(row[header]??"")}</td>)}</tr>)}</tbody></table></div>{jsonTableRows.length>200&&<div className="jsonPreviewNote">Показаны первые 200 строк. В выгрузку попадут все {jsonTableRows.length} строк.</div>}</>}
        </section><aside className="statusPanel jsonStatus"><h3>Статус</h3><div className={error?"statusBox statusError":"statusBox"}>{error||jsonStatus}</div><pre>{JSON.stringify(jsonTableRows.length?{mode:"json-to-table",files:jsonFiles.length,rows:jsonTableRows.length,columns:jsonHeaders.length,formats:["CSV","Excel"],previewRows:Math.min(jsonTableRows.length,200)}:{},null,2)}</pre></aside></div>
      </div>:<section className="placeholder"><span>JS</span><h3>{active.title}</h3><p>Описание и название скрипта</p></section>}
    </section>
  </main>;
}
