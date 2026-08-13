export type CategoryScriptParams = {
  categories: string[];
  gameNames: string[];
};

function normalizeList(values: string[]): string[] {
  return Array.from(new Set(values.map((value) => value.trim()).filter(Boolean)));
}

export async function generateCategoryScript({ categories, gameNames }: CategoryScriptParams) {
  const normalizedCategories = normalizeList(categories);
  const normalizedGameNames = normalizeList(gameNames);

  if (normalizedCategories.length === 0) {
    throw new Error("Добавьте хотя бы одну категорию");
  }

  const response = await fetch("/scripts/category-template.js", { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`Не удалось загрузить шаблон: HTTP ${response.status}`);
  }

  const template = await response.text();
  if (!template.includes("__CATEGORY_NAMES__") || !template.includes("__TARGET_GAME_NAMES__")) {
    throw new Error("В шаблоне отсутствуют параметры генератора");
  }

  return template
    .replace("__CATEGORY_NAMES__", JSON.stringify(normalizedCategories, null, 4))
    .replace("__TARGET_GAME_NAMES__", JSON.stringify(normalizedGameNames, null, 4));
}
