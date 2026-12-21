import { RefreshCw } from "lucide-react";
import type { DigestDto } from "../../shared/digest";
import { formatJstDateLabel, formatJstTime } from "../../shared/time";
import { diagramShortLabel } from "./DigestDiagram";

interface DigestEntryBannerProps {
  digest: DigestDto | null;
  savedUnreadCount: number;
  generating: boolean;
  error: string | null;
  onOpenDigest: () => void;
  onGenerateDigest: () => void;
}

export function DigestEntryBanner({
  digest,
  savedUnreadCount,
  generating,
  error,
  onOpenDigest,
  onGenerateDigest,
}: DigestEntryBannerProps) {
  const hasItems = Boolean(digest) && (digest?.articleCount ?? 0) > 0;

  if (hasItems && digest) {
    const checked = digest.checkedCount;
    const total = digest.articleCount;
    const typeCounts = new Map<string, number>();
    for (const item of digest.items) {
      if (item.diagram.type === "none") continue;
      const label = diagramShortLabel(item.diagram.type);
      typeCounts.set(label, (typeCounts.get(label) ?? 0) + 1);
    }
    const noneCount = digest.items.filter(
      (item) => item.diagram.type === "none",
    ).length;

    return (
      <button
        type="button"
        className="digest-entry-banner"
        onClick={onOpenDigest}
      >
        <div className="digest-entry-banner-top">
          <span className="digest-entry-kicker-pill">
            <span className="digest-status-dot" aria-hidden="true" />
            朝のまとめ号
          </span>
          <span className="digest-entry-time">
            {formatJstTime(digest.generatedAt)} 生成
          </span>
        </div>

        <div>
          <h2 className="digest-entry-banner-title">
            {digest.title}（{total}本）
          </h2>
          <p className="digest-entry-banner-desc">
            今日の地図から関係をつかんで、記事ごとの図解と1行結論でサッと確認できます。
          </p>
        </div>

        <div className="digest-entry-type-row">
          {Array.from(typeCounts.entries()).map(([label, count]) => (
            <span key={label} className="digest-mini-tag">
              {label}
              {count > 1 ? `×${count}` : ""}
            </span>
          ))}
          {noneCount > 0 ? (
            <span className="digest-mini-tag digest-mini-tag--fallback">
              図なし{noneCount}本
            </span>
          ) : null}
        </div>

        <div className="digest-entry-banner-foot">
          <div className="digest-entry-mini-progress">
            <div
              className="digest-entry-mini-segs"
              aria-hidden="true"
            >
              {digest.items.map((item) => (
                <span
                  key={item.articleId}
                  className={`digest-entry-mini-seg${
                    item.isRead ? " done" : ""
                  }`}
                />
              ))}
            </div>
            <span className="digest-entry-mini-label">
              {checked} / {total}
            </span>
          </div>
          <span className="digest-entry-cta">ひらく →</span>
        </div>
        {error ? (
          <p className="digest-error-note" role="alert">
            {error}
          </p>
        ) : null}
      </button>
    );
  }

  return (
    <div className="digest-entry-banner digest-entry-banner--static">
      <div className="digest-entry-banner-top">
        <span className="digest-entry-kicker-pill">
          <span className="digest-status-dot" aria-hidden="true" />
          朝のまとめ号
        </span>
        <span className="digest-entry-time">
          {digest
            ? `${formatJstDateLabel(digest.dateKey)} · ${formatJstTime(
                digest.generatedAt,
              )} 生成`
            : "未生成"}
        </span>
      </div>
      <div>
        <h2 className="digest-entry-banner-title">
          本日のまとめ号はありません
        </h2>
        <p className="digest-entry-banner-desc">
          {savedUnreadCount > 0
            ? `未読の保存記事が${savedUnreadCount}本あります。図解つきのまとめ号を今すぐ生成できます。`
            : "未読の保存記事がたまると、朝6時に「今日の地図」と図解つきのまとめ号が届きます。"}
        </p>
      </div>
      {error ? (
        <p className="digest-error-note" role="alert">
          {error}
        </p>
      ) : null}
      <div className="digest-entry-actions">
        {savedUnreadCount > 0 ? (
          <button
            type="button"
            className="digest-entry-generate-btn"
            onClick={onGenerateDigest}
            disabled={generating}
          >
            <RefreshCw
              size={14}
              strokeWidth={2}
              className={generating ? "spinning" : undefined}
              aria-hidden="true"
            />
            {generating
              ? "生成中…"
              : `まとめ号を生成する（${savedUnreadCount}本）`}
          </button>
        ) : null}
        {digest ? (
          <button
            type="button"
            className="digest-ghost-link-btn"
            onClick={onOpenDigest}
          >
            本日のまとめ号を見る
          </button>
        ) : null}
      </div>
    </div>
  );
}
