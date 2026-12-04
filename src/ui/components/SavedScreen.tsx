import { formatRelativeTime, formatSavedDateGroup } from "../../shared/time";
import type { ArticleCardDto } from "../../shared/types";

interface SavedScreenProps {
  items: ArticleCardDto[];
  loading: boolean;
  onSelect: (article: ArticleCardDto) => void;
}

export function SavedScreen({ items, loading, onSelect }: SavedScreenProps) {
  if (loading && items.length === 0) {
    return (
      <div className="screen">
        <div className="scroll-area">
          <p className="subtle-note">読み込み中…</p>
        </div>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="screen">
        <div className="deck-wrap">
          <div className="empty-deck">保存した記事はまだありません</div>
        </div>
      </div>
    );
  }

  const groups = new Map<string, ArticleCardDto[]>();
  for (const item of items) {
    const label = formatSavedDateGroup(item.decidedAt ?? item.collectedAt);
    const list = groups.get(label) ?? [];
    list.push(item);
    groups.set(label, list);
  }

  return (
    <div className="screen">
      <div className="scroll-area">
        {Array.from(groups.entries()).map(([dateLabel, groupItems]) => (
          <div key={dateLabel}>
            <div className="date-group">{dateLabel}</div>
            {groupItems.map((item) => (
              <div
                key={item.id}
                className="saved-item"
                role="button"
                tabIndex={0}
                onClick={() => onSelect(item)}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    onSelect(item);
                  }
                }}
              >
                <div className="saved-meta">
                  <span>{item.sourceName}</span>
                  <span>{formatRelativeTime(item.publishedAt)}</span>
                </div>
                <h3 className="saved-title">{item.titleJa}</h3>
                <p className="saved-snippet">{item.summaryJa}</p>
                {item.hasDeepNote && (
                  <span className="deep-pill">深掘りメモあり</span>
                )}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}
