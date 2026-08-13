"use client";

import { useState } from "react";
import { generateCategoryScript } from "@/lib/categoryScript";

type TextAreaFieldProps = {
  label: string;
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  description?: string;
  rows?: number;
  required?: boolean;
};

type FileNameFieldProps = {
  value: string;
  onChange: (value: string) => void;
  label?: string;
  placeholder?: string;
  description?: string;
};

type OutputProps = {
  code?: string;
  value?: string;
  generatedCode?: string;
};

function splitLines(value: string): string[] {
  return Array.from(
    new Set(
      value
        .split(/\r?\n/)
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  );
}

export function TextAreaField({
  label,
  value,
  onChange,
  placeholder = "",
  description,
  rows = 6,
  required = false,
}: TextAreaFieldProps) {
  return (
    <label className="field">
      <span>
        {label}
        {required && <b> *</b>}
      </span>

      <textarea
        value={value}
        rows={rows}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />

      {description && <small>{description}</small>}
    </label>
  );
}

export function FileNameField({
  value,
  onChange,
  label = "Название файла",
  placeholder = "generated-script.js",
  description = "Укажите название файла с расширением .js",
}: FileNameFieldProps) {
  return (
    <label className="field">
      <span>{label}</span>

      <input
        className="text-input"
        type="text"
        value={value}
        placeholder={placeholder}
        onChange={(event) => onChange(event.target.value)}
      />

      {description && <small>{description}</small>}
    </label>
  );
}

export function Output({
  code,
  value,
  generatedCode,
}: OutputProps) {
  const output = code ?? value ?? generatedCode ?? "";
  const [copied, setCopied] = useState(false);

  async function handleCopy() {
    if (!output) {
      return;
    }

    await navigator.clipboard.writeText(output);
    setCopied(true);

    window.setTimeout(() => {
      setCopied(false);
    }, 1600);
  }

  function handleDownload() {
    if (!output) {
      return;
    }

    const blob = new Blob([output], {
      type: "text/javascript;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = "generated-script.js";
    link.click();

    URL.revokeObjectURL(url);
  }

  return (
    <section className="panel result-panel">
      <div className="panel-heading result-heading">
        <span className="step">2</span>

        <div>
          <h2>Готовый скрипт</h2>
          <p>Скопируйте скрипт и запустите его в консоли браузера.</p>
        </div>

        <div className="output-actions">
          <button
            type="button"
            className="copy-button"
            disabled={!output}
            onClick={handleCopy}
          >
            {copied ? "Скопировано" : "Копировать"}
          </button>

          <button
            type="button"
            className="copy-button"
            disabled={!output}
            onClick={handleDownload}
          >
            Скачать
          </button>
        </div>
      </div>

      <pre className={`code-output ${output ? "has-code" : ""}`}>
        <code>
          {output ||
            "Здесь появится готовый скрипт после заполнения параметров."}
        </code>
      </pre>
    </section>
  );
}

export default function CategoryGenerator() {
  const [categoriesText, setCategoriesText] = useState("All Slots");
  const [searchByName, setSearchByName] = useState(false);
  const [gameNamesText, setGameNamesText] = useState("");
  const [generatedCode, setGeneratedCode] = useState("");
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  async function handleGenerate() {
    try {
      setIsGenerating(true);
      setError("");

      const categories = splitLines(categoriesText);
      const gameNames = searchByName
        ? splitLines(gameNamesText)
        : [];

      const script = await generateCategoryScript({
        categories,
        gameNames,
      });

      setGeneratedCode(script);
    } catch (caughtError) {
      const message =
        caughtError instanceof Error
          ? caughtError.message
          : "Не удалось сгенерировать скрипт";

      setGeneratedCode("");
      setError(message);
    } finally {
      setIsGenerating(false);
    }
  }

  function handleReset() {
    setCategoriesText("All Slots");
    setSearchByName(false);
    setGameNamesText("");
    setGeneratedCode("");
    setError("");
  }

  return (
    <div className="page-container">
      <header className="page-header">
        <div>
          <p className="eyebrow">ГЕНЕРАТОР СКРИПТА</p>
          <h1>Расставить категорию</h1>

          <p>
            Создаёт готовый скрипт для назначения одной или нескольких
            категорий играм в backoffice.
          </p>
        </div>

        <button
          type="button"
          className="secondary-button"
          onClick={handleReset}
        >
          Сбросить
        </button>
      </header>

      <div className="generator-grid">
        <section className="panel settings-panel">
          <div className="panel-heading">
            <span className="step">1</span>

            <div>
              <h2>Параметры</h2>
              <p>Укажите категории и режим обработки игр.</p>
            </div>
          </div>

          <TextAreaField
            label="Категории"
            value={categoriesText}
            onChange={setCategoriesText}
            placeholder={"All Slots\nPopular\nNew Games"}
            description="Каждая категория вводится с новой строки. Названия должны совпадать с backoffice."
            rows={5}
            required
          />

          <label className="toggle-row">
            <span>
              <strong>Искать игры по названию</strong>

              <small>
                Если выключено, скрипт обработает всю таблицу
              </small>
            </span>

            <input
              type="checkbox"
              checked={searchByName}
              onChange={(event) =>
                setSearchByName(event.target.checked)
              }
            />

            <i aria-hidden="true" />
          </label>

          {searchByName && (
            <TextAreaField
              label="Названия игр"
              value={gameNamesText}
              onChange={setGameNamesText}
              placeholder={
                "Book of Dead\nSweet Bonanza\nGates of Olympus"
              }
              description="Каждое название игры вводится с новой строки."
              rows={9}
            />
          )}

          {error && <div className="error-box">{error}</div>}

          <button
            type="button"
            className="primary-button"
            disabled={isGenerating}
            onClick={handleGenerate}
          >
            {isGenerating
              ? "Создание..."
              : "Сгенерировать скрипт"}
          </button>
        </section>

        <Output code={generatedCode} />
      </div>
    </div>
  );
}