"use client";

import { useState } from "react";
import {
  FileNameField,
  Output,
  TextAreaField,
} from "./CategoryGenerator";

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

export default function GameTypeCategoryGenerator() {
  const [categoryNames, setCategoryNames] = useState("All Slots");
  const [gameTypes, setGameTypes] = useState("");
  const [fileName, setFileName] = useState(
    "category-by-game-type.js",
  );
  const [generatedCode, setGeneratedCode] = useState("");
  const [error, setError] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);

  async function handleGenerate() {
    try {
      setIsGenerating(true);
      setError("");

      const categories = splitLines(categoryNames);
      const types = splitLines(gameTypes);

      if (categories.length === 0) {
        throw new Error("Добавьте хотя бы одну категорию");
      }

      if (types.length === 0) {
        throw new Error("Добавьте хотя бы один GameType");
      }

      const response = await fetch(
        "/scripts/category-by-game-type-template.js",
        {
          cache: "no-store",
        },
      );

      if (!response.ok) {
        throw new Error(
          `Не удалось загрузить шаблон: HTTP ${response.status}`,
        );
      }

      const template = await response.text();

      if (!template.includes("__CATEGORY_NAMES__")) {
        throw new Error(
          "В шаблоне отсутствует параметр __CATEGORY_NAMES__",
        );
      }

      if (!template.includes("__GAME_TYPES__")) {
        throw new Error(
          "В шаблоне отсутствует параметр __GAME_TYPES__",
        );
      }

      const script = template
        .replace(
          "__CATEGORY_NAMES__",
          JSON.stringify(categories, null, 4),
        )
        .replace(
          "__GAME_TYPES__",
          JSON.stringify(types, null, 4),
        );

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
    setCategoryNames("All Slots");
    setGameTypes("");
    setFileName("category-by-game-type.js");
    setGeneratedCode("");
    setError("");
  }

  function handleDownload() {
    if (!generatedCode) {
      return;
    }

    const normalizedFileName = fileName.trim().endsWith(".js")
      ? fileName.trim()
      : `${fileName.trim() || "category-by-game-type"}.js`;

    const blob = new Blob([generatedCode], {
      type: "text/javascript;charset=utf-8",
    });

    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");

    link.href = url;
    link.download = normalizedFileName;
    link.click();

    URL.revokeObjectURL(url);
  }

  return (
    <div className="page-container">
      <header className="page-header">
        <div>
          <p className="eyebrow">ГЕНЕРАТОР СКРИПТА</p>

          <h1>Расставить категорию за GameType</h1>

          <p>
            Создаёт скрипт для назначения категорий играм на
            основании их GameType.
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

              <p>
                Укажите категории и GameType, которые должен
                обработать скрипт.
              </p>
            </div>
          </div>

          <TextAreaField
            label="Категории"
            value={categoryNames}
            onChange={setCategoryNames}
            placeholder={"All Slots\nPopular\nNew Games"}
            description="Каждая категория вводится с новой строки."
            rows={5}
            required
          />

          <TextAreaField
            label="GameType"
            value={gameTypes}
            onChange={setGameTypes}
            placeholder={"Slots\nLive Casino\nTable Games"}
            description="Каждый GameType вводится с новой строки."
            rows={8}
            required
          />

          <FileNameField
            value={fileName}
            onChange={setFileName}
            label="Название файла"
            placeholder="category-by-game-type.js"
            description="Название файла, который будет скачан."
          />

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

          {generatedCode && (
            <button
              type="button"
              className="secondary-button download-button"
              onClick={handleDownload}
            >
              Скачать скрипт
            </button>
          )}
        </section>

        <Output code={generatedCode} />
      </div>
    </div>
  );
}