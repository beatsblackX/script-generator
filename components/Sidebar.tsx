export type SectionId =
  | "category"
  | "category-game-type"
  | "category-table"
  | "activate-provider-game-id"
  | "add-games"
  | "provider-game-type"
  | "checkbox-list"
  | "checkboxes"
  | "export-images"
  | "insert-images"
  | "providers";

type SidebarProps = {
  activeSection: SectionId;
  onSectionChange: (section: SectionId) => void;
};

const sections: Array<{ id: SectionId; title: string; icon: string }> = [
  { id: "category", title: "Расставить категорию", icon: "▦" },
  { id: "category-game-type", title: "Категория за GameType", icon: "⌁" },
  { id: "category-table", title: "Категории из таблицы", icon: "▤" },
  { id: "activate-provider-game-id", title: "Активировать по Provider Game ID", icon: "✓" },
  { id: "add-games", title: "Добавить игры", icon: "+" },
  { id: "provider-game-type", title: "Provider GameType", icon: "◇" },
  { id: "checkbox-list", title: "Список чекбоксов", icon: "☷" },
  { id: "checkboxes", title: "Чекбоксы", icon: "☑" },
  { id: "export-images", title: "Экспорт изображений", icon: "⇩" },
  { id: "insert-images", title: "Вставить изображения", icon: "▧" },
  { id: "providers", title: "Провайдеры", icon: "♙" },
];

export default function Sidebar({ activeSection, onSectionChange }: SidebarProps) {
  return (
    <aside className="sidebar">
      <div className="brand">
        <div className="brand-mark">SG</div>
        <div>
          <strong>Script Generator</strong>
          <span>Backoffice tools</span>
        </div>
      </div>
      <nav className="sidebar-nav">
        <p className="nav-caption">СКРИПТЫ</p>
        {sections.map((section) => (
          <button
            key={section.id}
            type="button"
            className={`nav-item ${activeSection === section.id ? "active" : ""}`}
            onClick={() => onSectionChange(section.id)}
          >
            <span className="nav-icon">{section.icon}</span>
            <span>{section.title}</span>
          </button>
        ))}
      </nav>
      <div className="sidebar-footer">v1.0</div>
    </aside>
  );
}
