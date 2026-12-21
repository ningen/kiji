import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowDown,
  BookOpen,
  Check,
  ChevronDown,
  ExternalLink,
  Map as MapIcon,
  RefreshCw,
} from "lucide-react";
import type {
  DigestDto,
  DigestItemDto,
  DigestMapRelation,
} from "../../shared/digest";
import {
  formatJstDateLabel,
  formatJstTime,
  formatRelativeTime,
} from "../../shared/time";
import {
  DigestDiagramView,
  diagramFullLabel,
  diagramShortLabel,
  typePillTone,
} from "./DigestDiagram";

interface DigestScreenProps {
  digest: DigestDto | null;
  todayKey: string;
  savedUnreadCount: number;
  generating: boolean;
  error: string | null;
  onClose: () => void;
  onRegenerate: () => void;
  onSetRead: (articleIds: string[], read: boolean) => Promise<void>;
  onGoFeed: () => void;
}

const RELATION_LABEL: Record<DigestMapRelation["kind"], string> = {
  followup: "続報",
  conflict: "対立",
  related: "関連",
};

const RELATION_CLASS: Record<DigestMapRelation["kind"], string> = {
  followup: " digest-rel-badge--followup",
  conflict: " digest-rel-badge--conflict",
  related: " digest-rel-badge--related",
};

function positionLabel(position: number): string {
  return String(position + 1).padStart(2, "0");
}

export function DigestScreen({
  digest,
  todayKey,
  savedUnreadCount,
  generating,
  error,
  onClose,
  onRegenerate,
  onSetRead,
  onGoFeed,
}: DigestScreenProps) {
  const [expandedOverrides, setExpandedOverrides] = useState<
    Record<string, boolean>
  >({});
  const [highlightId, setHighlightId] = useState<string | null>(null);
  const [jumpRequest, setJumpRequest] = useState<{
    id: string;
    nonce: number;
  } | null>(null);
  const [updating, setUpdating] = useState(false);
  const highlightTimerRef = useRef<number | null>(null);

  const items = digest?.items ?? [];
  const total = items.length;
  const checkedCount = items.filter((item) => item.isRead).length;
  const remaining = total - checkedCount;
  const allRead = total > 0 && remaining === 0;

  const itemById = useMemo(
    () => new Map(items.map((item) => [item.articleId, item])),
    [items],
  );

  useEffect(() => {
    setExpandedOverrides({});
  }, [digest?.id, digest?.updatedAt]);

  useEffect(() => {
    if (!jumpRequest) return;
    const target = document.getElementById(
      `digest-art-${jumpRequest.id}`,
    );
    if (!target) return;
    target.scrollIntoView({ behavior: "smooth", block: "start" });
    setHighlightId(jumpRequest.id);
    if (highlightTimerRef.current) {
      window.clearTimeout(highlightTimerRef.current);
    }
    highlightTimerRef.current = window.setTimeout(() => {
      setHighlightId((current) =>
        current === jumpRequest.id ? null : current,
      );
    }, 1800);
    return () => {
      if (highlightTimerRef.current) {
        window.clearTimeout(highlightTimerRef.current);
      }
    };
  }, [jumpRequest]);

  const jumpToArticle = (articleId: string) => {
    setExpandedOverrides((prev) => ({ ...prev, [articleId]: true }));
    setJumpRequest({ id: articleId, nonce: Date.now() });
  };

  const handleToggleItem = async (item: DigestItemDto) => {
    if (updating) return;
    const nextRead = !item.isRead;
    setExpandedOverrides((prev) => ({
      ...prev,
      [item.articleId]: !nextRead,
    }));
    setUpdating(true);
    try {
      await onSetRead([item.articleId], nextRead);
    } finally {
      setUpdating(false);
    }
  };

  const handleBulkToggle = async () => {
    if (updating || total === 0) return;
    const nextRead = !allRead;
    setExpandedOverrides({});
    setUpdating(true);
    try {
      await onSetRead(
        items.map((item) => item.articleId),
        nextRead,
      );
    } finally {
      setUpdating(false);
    }
  };

  const estimatedMinutes = Math.max(1, Math.round(total * 0.7));
  const hasDigestItems = Boolean(digest) && total > 0;

  return (
    <section className="digest-overlay" aria-label="まとめ号">
      <header className="digest-header">
        <div className="digest-header-row">
          <button type="button" className="digest-pill-btn" onClick={onClose}>
            ← 保存へ
          </button>
          <span className="digest-issue-meta">
            {digest
              ? `${formatJstDateLabel(digest.dateKey)} · ${formatJstTime(digest.generatedAt)} 生成`
              : "まとめ号 · 未生成"}
          </span>
          <span
            className={`digest-progress-pill${
              allRead ? " is-complete" : ""
            }`}
          >
            {checkedCount} / {total}
          </span>
        </div>
        {hasDigestItems ? (
          <div className="digest-progress-segments" aria-label="確認進捗">
            {items.map((item) => (
              <span
                key={item.articleId}
                className={`digest-progress-seg${
                  item.isRead ? " checked" : ""
                }`}
              />
            ))}
          </div>
        ) : null}
      </header>

      {!hasDigestItems ? (
        <div className="digest-empty-wrap">
          <div className="digest-empty-card">
            <div className="digest-empty-illust" aria-hidden="true">
              <BookOpen size={44} strokeWidth={1.4} />
            </div>
            <p className="digest-empty-badge">
              {formatJstDateLabel(digest?.dateKey ?? todayKey)} · おやすみ号
            </p>
            <h1 className="digest-empty-title">
              本日のまとめ号はありません
            </h1>
            <p className="digest-empty-desc">
              {savedUnreadCount > 0
                ? `未読の保存記事が${savedUnreadCount}本あります。まとめ号を生成すると、「今日の地図」と図解つきで確認できます。`
                : "朝6時の生成時点で、未読の保存記事がありませんでした。「今日」から気になる記事を残しておくと、翌朝「今日の地図」と図解つきで届きます。"}
            </p>
            <p className="digest-empty-meta-pill">
              最終確認{" "}
              {digest ? `${formatJstTime(digest.generatedAt)} 生成` : "—"} ·
              対象 0本
            </p>
            {error ? (
              <p className="digest-error-note" role="alert">
                {error}
              </p>
            ) : null}
            <div className="digest-empty-actions">
              {savedUnreadCount > 0 ? (
                <button
                  type="button"
                  className="digest-primary-btn digest-primary-btn--full"
                  onClick={onRegenerate}
                  disabled={generating}
                >
                  <RefreshCw
                    size={15}
                    strokeWidth={2}
                    className={generating ? "spinning" : undefined}
                    aria-hidden="true"
                  />
                  {generating
                    ? "まとめ号を生成中…"
                    : `まとめ号を生成する（${savedUnreadCount}本）`}
                </button>
              ) : null}
              <button
                type="button"
                className={
                  savedUnreadCount > 0
                    ? "digest-ghost-link-btn"
                    : "digest-primary-btn digest-primary-btn--full"
                }
                onClick={onGoFeed}
              >
                今日の記事を見る
              </button>
              {savedUnreadCount > 0 ? (
                <button
                  type="button"
                  className="digest-ghost-link-btn"
                  onClick={onClose}
                >
                  保存した記事を見る
                </button>
              ) : null}
            </div>
          </div>
        </div>
      ) : (
        <>
          <div className="digest-scroll">
            <div className="digest-hero">
              <div className="digest-hero-eyebrow">
                <span className="digest-eyebrow-pill">
                  <span className="digest-status-dot" aria-hidden="true" />
                  まとめ号 · 朝のダイジェスト
                </span>
                <span className="digest-eyebrow-date">
                  {formatJstDateLabel(digest!.dateKey)} · 約
                  {estimatedMinutes}分
                </span>
                <button
                  type="button"
                  className="digest-regenerate-btn"
                  onClick={onRegenerate}
                  disabled={generating}
                >
                  <RefreshCw
                    size={13}
                    strokeWidth={2}
                    className={generating ? "spinning" : undefined}
                    aria-hidden="true"
                  />
                  {generating ? "生成中…" : "再生成"}
                </button>
              </div>
              <h1 className="digest-hero-title">{digest!.title}</h1>
              <p className="digest-hero-sub">
                最初に「今日の地図」で全体像と関係をつかみ、記事ごとに構造に合った図解1枚と1行結論で読み進めます。
              </p>
              {error ? (
                <p className="digest-error-note" role="alert">
                  {error}
                </p>
              ) : null}
            </div>

            <section className="digest-map-card" aria-label="今日の地図">
              <div className="digest-map-header">
                <div className="digest-map-title-wrap">
                  <span className="digest-map-icon" aria-hidden="true">
                    <MapIcon size={15} strokeWidth={1.8} />
                  </span>
                  <h2 className="digest-map-title">今日の地図</h2>
                </div>
                <span className="digest-map-hint">タップで記事へ</span>
              </div>

              {digest!.map.groups.map((group, groupIndex) => {
                const groupItems = group.articleIds
                  .map((id) => itemById.get(id))
                  .filter((item): item is DigestItemDto => Boolean(item));
                if (groupItems.length === 0) return null;
                return (
                  <div
                    key={`${group.name}-${groupIndex}`}
                    className="digest-map-group"
                  >
                    <div className="digest-map-group-head">
                      <span className="digest-map-group-name">
                        <span
                          className={`digest-map-group-dot${
                            group.tone === "coral"
                              ? " digest-map-group-dot--coral"
                              : group.tone === "gray"
                                ? " digest-map-group-dot--gray"
                                : ""
                          }`}
                          aria-hidden="true"
                        />
                        {group.name}（{groupItems.length}）
                      </span>
                    </div>
                    <div className="digest-map-list">
                      {groupItems.map((item) => (
                        <a
                          key={item.articleId}
                          className="digest-map-item"
                          href={`#digest-art-${item.articleId}`}
                          onClick={(event) => {
                            event.preventDefault();
                            jumpToArticle(item.articleId);
                          }}
                        >
                          <span className="digest-map-item-num">
                            {positionLabel(item.position)}
                          </span>
                          <span className="digest-map-item-text">
                            {item.titleJa}
                          </span>
                          <span
                            className={`digest-map-item-type${
                              item.diagram.type === "none"
                                ? " digest-map-item-type--fallback"
                                : ""
                            }`}
                          >
                            {diagramShortLabel(item.diagram.type)}
                          </span>
                        </a>
                      ))}
                    </div>
                  </div>
                );
              })}

              {digest!.map.relations.length > 0 ? (
                <div className="digest-map-relations">
                  <p className="digest-map-relations-title">
                    記事どうしの関係
                  </p>
                  <div className="digest-rel-list">
                    {digest!.map.relations.map((relation, index) => {
                      const from = itemById.get(relation.fromArticleId);
                      const to = itemById.get(relation.toArticleId);
                      if (!from || !to) return null;
                      return (
                        <a
                          key={`${relation.fromArticleId}-${relation.toArticleId}-${index}`}
                          className="digest-rel-row"
                          href={`#digest-art-${relation.toArticleId}`}
                          onClick={(event) => {
                            event.preventDefault();
                            jumpToArticle(relation.toArticleId);
                          }}
                        >
                          <span
                            className={`digest-rel-badge${RELATION_CLASS[relation.kind]}`}
                          >
                            {RELATION_LABEL[relation.kind]}
                          </span>
                          <span className="digest-rel-text">
                            <span className="digest-rel-nums">
                              {positionLabel(from.position)}
                              {relation.kind === "conflict" ? " ↔ " : " → "}
                              {positionLabel(to.position)}
                            </span>{" "}
                            {relation.description}
                          </span>
                          <ArrowDown
                            className="digest-rel-arrow"
                            size={12}
                            strokeWidth={1.8}
                            aria-hidden="true"
                          />
                        </a>
                      );
                    })}
                  </div>
                </div>
              ) : null}
            </section>

            <div className="digest-feed-divider">
              <span className="digest-feed-divider-title">
                記事ごとの図解と結論
              </span>
              <span className="digest-feed-divider-count">
                01 — {String(total).padStart(2, "0")}
              </span>
            </div>

            {items.map((item) => {
              const isExpanded =
                expandedOverrides[item.articleId] ?? !item.isRead;
              const isCollapsed = item.isRead && !isExpanded;
              const typeLabel = diagramFullLabel(
                item.diagram,
                item.articleTypeLabel,
              );
              return (
                <article
                  key={item.articleId}
                  id={`digest-art-${item.articleId}`}
                  className={`digest-article-card${
                    item.isRead ? " is-checked" : ""
                  }${
                    item.diagram.type === "none"
                      ? " digest-article-card--fallback"
                      : ""
                  }${
                    highlightId === item.articleId
                      ? " is-highlighted"
                      : ""
                  }`}
                >
                  <div className="digest-card-top">
                    <div className="digest-card-badges">
                      <span className="digest-num-pill">
                        {positionLabel(item.position)}
                      </span>
                      <span
                        className={`digest-type-pill${typePillTone(
                          item.diagram.type,
                        )}`}
                      >
                        {typeLabel}
                      </span>
                    </div>
                    <button
                      type="button"
                      className="digest-card-check-btn"
                      aria-pressed={item.isRead}
                      onClick={() => void handleToggleItem(item)}
                      disabled={updating}
                    >
                      <span
                        className="digest-check-circle"
                        aria-hidden="true"
                      >
                        {item.isRead ? (
                          <Check size={11} strokeWidth={2.6} />
                        ) : null}
                      </span>
                      <span>{item.isRead ? "確認済" : "確認"}</span>
                    </button>
                  </div>

                  <p className="digest-card-source">
                    {item.sourceName}
                    {item.publishedAt
                      ? ` · ${formatRelativeTime(item.publishedAt)}`
                      : ""}
                  </p>
                  <h2 className="digest-card-title">{item.titleJa}</h2>

                  {isCollapsed ? (
                    <>
                      <div
                        className={`digest-conclusion digest-conclusion--compact${
                          item.diagram.type === "none"
                            ? " digest-conclusion--neutral"
                            : ""
                        }`}
                      >
                        <span className="digest-conclusion-label">
                          {item.diagram.type === "none" ? "ひとこと" : "結論"}
                        </span>
                        <p className="digest-conclusion-text">
                          {item.conclusion}
                        </p>
                      </div>
                      <div className="digest-collapsed-foot">
                        <button
                          type="button"
                          className="digest-card-expand-btn"
                          onClick={() =>
                            setExpandedOverrides((prev) => ({
                              ...prev,
                              [item.articleId]: true,
                            }))
                          }
                        >
                          <span>図解と要約をひらく</span>
                          <ChevronDown size={16} strokeWidth={1.8} />
                        </button>
                        <a
                          className="digest-origin-link"
                          href={item.url}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          元記事
                          <ExternalLink size={12} strokeWidth={2} />
                        </a>
                      </div>
                    </>
                  ) : (
                    <>
                      <DigestDiagramView diagram={item.diagram} />

                      <div
                        className={`digest-conclusion${
                          item.diagram.type === "none"
                            ? " digest-conclusion--neutral"
                            : ""
                        }`}
                      >
                        <span className="digest-conclusion-label">
                          {item.diagram.type === "none" ? "ひとこと" : "結論"}
                        </span>
                        <p className="digest-conclusion-text">
                          {item.conclusion}
                        </p>
                      </div>

                      {item.summaryLines.length > 0 ? (
                        <details className="digest-summary-details">
                          <summary>
                            <span>3行要約をひらく</span>
                            <ChevronDown
                              className="digest-summary-chevron"
                              size={16}
                              strokeWidth={1.7}
                              aria-hidden="true"
                            />
                          </summary>
                          <ul className="digest-summary-lines">
                            {item.summaryLines.map((line, index) => (
                              <li key={`${line}-${index}`}>{line}</li>
                            ))}
                          </ul>
                        </details>
                      ) : null}

                      {item.isRead ? (
                        <button
                          type="button"
                          className="digest-card-expand-btn digest-card-collapse-btn"
                          onClick={() =>
                            setExpandedOverrides((prev) => ({
                              ...prev,
                              [item.articleId]: false,
                            }))
                          }
                        >
                          <span>カードをたたむ</span>
                          <ChevronDown
                            size={16}
                            strokeWidth={1.8}
                            style={{ transform: "rotate(180deg)" }}
                          />
                        </button>
                      ) : null}

                      <div className="digest-card-foot">
                        <div className="digest-card-tags">
                          {item.tags.map((tag) => (
                            <span key={tag}>#{tag}</span>
                          ))}
                        </div>
                        <a
                          className="digest-origin-link"
                          href={item.url}
                          target="_blank"
                          rel="noreferrer noopener"
                        >
                          元記事
                          <ExternalLink size={12} strokeWidth={2} />
                        </a>
                      </div>
                    </>
                  )}
                </article>
              );
            })}

            <div
              className={`digest-complete-banner${
                allRead ? " visible" : ""
              }`}
              aria-live="polite"
            >
              {allRead ? `${total}本すべての確認が完了しました` : ""}
            </div>
          </div>

          <footer className="digest-footer">
            <div className="digest-footer-meta">
              <span className="digest-status-pace">
                <span
                  className="digest-status-pace-dot"
                  aria-hidden="true"
                />
                <span>
                  {allRead
                    ? `全${total}本 確認完了`
                    : `残り ${remaining}本 / 全${total}本`}
                </span>
              </span>
              <span>読了後は「保存 › 読了」へ</span>
            </div>
            <button
              type="button"
              className={`digest-primary-btn digest-primary-btn--full${
                allRead ? " digest-primary-btn--done" : ""
              }`}
              onClick={() => void handleBulkToggle()}
              disabled={updating}
            >
              {allRead
                ? `${total}本を読了にしました（元に戻す）`
                : checkedCount === 0
                  ? `${total}本をまとめて読了にする`
                  : `残り${remaining}本もまとめて読了にする`}
            </button>
          </footer>
        </>
      )}
    </section>
  );
}
