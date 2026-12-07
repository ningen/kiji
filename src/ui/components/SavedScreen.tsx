import { useState } from "react";
import { formatRelativeTime, formatSavedDateGroup } from "../../shared/time";
import type { ArticleCardDto } from "../../shared/types";

interface SavedScreenProps {
  items: ArticleCardDto[];
  loading: boolean;
  onOpenReader: (article: ArticleCardDto) => void;
}

type SavedFilter = "unread" | "read";

export function SavedScreen({
  items,
  loading,
  onOpenReader,
}: SavedScreenProps) {
  const [filter, setFilter] = useState<SavedFilter>("unread");

  const unreadItems = items.filter((item) => !item.isRead);
  const readItems = items.filter((item) => item.isRead);
  const visibleItems = filter === "unread" ? unreadItems : readItems;

  const groups: Array<{ label: string; items: ArticleCardDto[] }> = [];
  for (const item of visibleItems) {
    const label = formatSavedDateGroup(item.decidedAt ?? item.collectedAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) {
      last.items.push(item);
    } else {
      groups.push({ label, items: [item] });
    }
  }

  return (
    <section className="screen" aria-label="保存した記事">
      <header className="topbar">
        <h1 className="topbar-title">保存</h1>
        <span className="topbar-meta">{items.length}件</span>
      </header>

      <div className="subtabs" role="tablist" aria-label="保存フィルター">
        <button
          type="button"
          role="tab"
          aria-selected={filter === "unread"}
          className={`subtab-btn${filter === "unread" ? " active" : ""}`}
          onClick={() => setFilter("unread")}
        >
          未読 ({unreadItems.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={filter === "read"}
          className={`subtab-btn${filter === "read" ? " active" : ""}`}
          onClick={() => setFilter("read")}
        >
          読了 ({readItems.length})
        </button>
      </div>

      {loading ? (
        <div className="empty-state">
          <p className="empty-state-sub">読み込み中…</p>
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="empty-state">
          <p className="empty-state-sub">
            {filter === "unread"
              ? "未読の保存記事はありません。「今日」から気になる記事を保存できます。"
              : "読了にした記事はまだありません。"}
          </p>
        </div>
      ) : (
        <div className="scroll-area">
          {groups.map((group) => (
            <div key={group.label}>
              <div className="date-group">{group.label}</div>
              {group.items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="article-row"
                  onClick={() => onOpenReader(item)}
                >
                  <div className="article-row-meta">
                    <span>
                      {item.sourceName} · {formatRelativeTime(item.publishedAt)}
                    </span>
                    {item.hasDeepNote && (
                      <span className="article-row-badge">メモあり</span>
                    )}
                  </div>
                  <div className="article-row-title">{item.titleJa}</div>
                  <p className="article-row-summary">{item.summaryJa}</p>
                </button>
              ))}
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
