import { useEffect, useRef, useState } from "react";
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Check,
  ChevronDown,
  ExternalLink,
  RefreshCw,
  X,
} from "lucide-react";
import { formatRelativeTime } from "../../shared/time";
import type {
  ArticleCardDto,
  ArticleDeepNote,
  TagWeightDto,
} from "../../shared/types";
import { ArticleBodySection } from "./ArticleBodySection";

interface FeedScreenProps {
  dateLabel: string;
  cards: ArticleCardDto[];
  totalCount: number;
  completedCount: number;
  loading: boolean;
  collecting: boolean;
  translateEnglishByDefault: boolean;
  savedIds: Set<string>;
  onSwipe: (article: ArticleCardDto, action: "save" | "skip") => void;
  onSaveInline: (article: ArticleCardDto) => void;
  onJumpToArticle: (articleId: string) => void;
  onCollectNow: () => void;
  onGoToSaved: () => void;
  onTitleTranslated: (articleId: string, titleJa: string) => void;
  onDeepNoteLoaded: (articleId: string, note: ArticleDeepNote) => void;
  onTagWeightsUpdated: (tagWeights: TagWeightDto[]) => void;
}

type ListFilter = "all" | "blog" | "curated";

export function FeedScreen({
  dateLabel,
  cards,
  totalCount,
  completedCount,
  loading,
  collecting,
  translateEnglishByDefault,
  savedIds,
  onSwipe,
  onSaveInline,
  onJumpToArticle,
  onCollectNow,
  onGoToSaved,
  onTitleTranslated,
  onDeepNoteLoaded,
  onTagWeightsUpdated,
}: FeedScreenProps) {
  const [expanded, setExpanded] = useState(false);
  const [listOpen, setListOpen] = useState(false);
  const [listFilter, setListFilter] = useState<ListFilter>("all");

  // Horizontal swipe state (summary mode only)
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const pointerStartRef = useRef<{ x: number; y: number; locked: "x" | "y" | null } | null>(
    null,
  );
  const activeArticle = cards[0] ?? null;

  // Collapse inline reader whenever the active article changes
  useEffect(() => {
    setExpanded(false);
    setDragX(0);
    setDragging(false);
  }, [activeArticle?.id]);

  // Escape closes inline reader or list overlay
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      if (listOpen) {
        setListOpen(false);
      } else if (expanded) {
        setExpanded(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded, listOpen]);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (expanded || !activeArticle) return;
    if ((e.target as HTMLElement).closest("a, button")) return;
    pointerStartRef.current = { x: e.clientX, y: e.clientY, locked: null };
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const start = pointerStartRef.current;
    if (!start || expanded) return;
    const dx = e.clientX - start.x;
    const dy = e.clientY - start.y;

    if (!start.locked) {
      if (Math.abs(dx) < 10 && Math.abs(dy) < 10) return;
      start.locked = Math.abs(dx) > Math.abs(dy) * 1.2 ? "x" : "y";
    }
    if (start.locked !== "x") return;

    setDragging(true);
    setDragX(dx);
  };

  const handlePointerEnd = () => {
    const start = pointerStartRef.current;
    pointerStartRef.current = null;
    if (!start || start.locked !== "x" || !activeArticle) {
      setDragging(false);
      setDragX(0);
      return;
    }

    const threshold = 90;
    if (dragX > threshold) {
      setDragging(false);
      setDragX(0);
      onSwipe(activeArticle, "save");
    } else if (dragX < -threshold) {
      setDragging(false);
      setDragX(0);
      onSwipe(activeArticle, "skip");
    } else {
      setDragging(false);
      setDragX(0);
    }
  };

  const progressText =
    cards.length > 0
      ? `${completedCount + 1} / ${Math.max(totalCount, completedCount + cards.length)}`
      : totalCount > 0
        ? "完了"
        : "0";

  const filteredList = cards.filter((item) => {
    if (listFilter === "blog") return item.isCustomSource;
    if (listFilter === "curated") return !item.isCustomSource;
    return true;
  });

  const isSavedCurrent = activeArticle
    ? savedIds.has(activeArticle.id) || activeArticle.status === "saved"
    : false;

  const metaBadge = activeArticle
    ? activeArticle.isCustomSource
      ? activeArticle.language === "en"
        ? "購読ブログ · 日本語訳"
        : "購読ブログ"
      : activeArticle.language === "en"
        ? activeArticle.hasTranslatedHtml
          ? "日本語翻訳済み"
          : "英語・日本語訳対応"
        : null
    : null;

  // Inline Full-Text Expansion Mode
  if (expanded && activeArticle) {
    return (
      <section className="reader-overlay" aria-label="本文リーダー">
        <header className="reader-topbar">
          <button
            type="button"
            className="pill-btn"
            onClick={() => setExpanded(false)}
          >
            <ArrowUp size={14} strokeWidth={2} aria-hidden="true" />
            <span>要約へ戻す</span>
          </button>

          <div className="reader-topbar-right">
            <button
              type="button"
              className={`pill-btn${isSavedCurrent ? " pill-btn--accent" : ""}`}
              onClick={() => onSaveInline(activeArticle)}
            >
              {isSavedCurrent ? (
                <>
                  <Check size={13} strokeWidth={2.5} aria-hidden="true" />
                  <span>保存済み</span>
                </>
              ) : (
                <span>保存する</span>
              )}
            </button>
            <a
              className="pill-btn"
              href={activeArticle.url}
              target="_blank"
              rel="noreferrer noopener"
            >
              <span>元記事</span>
              <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
            </a>
          </div>
        </header>

        <div className="reader-scroll">
          <ArticleBodySection
            article={activeArticle}
            translateEnglishByDefault={translateEnglishByDefault}
            onTitleTranslated={onTitleTranslated}
            onDeepNoteLoaded={onDeepNoteLoaded}
            onTagWeightsUpdated={onTagWeightsUpdated}
          />
        </div>

        <footer className="reader-bottombar">
          <span className="reader-bottombar-note">読み終えたら</span>
          <button
            type="button"
            className="pill-btn pill-btn--primary"
            onClick={() => {
              setExpanded(false);
              onSwipe(activeArticle, isSavedCurrent ? "save" : "skip");
            }}
          >
            <span>次の記事へ</span>
          </button>
        </footer>
      </section>
    );
  }

  const swipeRatio = Math.min(1, Math.abs(dragX) / 85);
  const swipeDir: "save" | "skip" | null =
    dragX > 12 ? "save" : dragX < -12 ? "skip" : null;

  return (
    <section className="screen" aria-label="今日の記事">
      <header className="topbar">
        <h1 className="topbar-title">{dateLabel}</h1>
        <div className="topbar-right">
          <button
            type="button"
            className="icon-quiet-btn"
            onClick={onCollectNow}
            disabled={collecting}
            aria-label="最新を取得"
            title="最新を取得"
          >
            <RefreshCw
              size={16}
              strokeWidth={1.9}
              className={collecting ? "spinning" : undefined}
              aria-hidden="true"
            />
          </button>
          <span className="topbar-pill">{progressText}</span>
          {cards.length > 0 && (
            <button
              type="button"
              className="pill-btn"
              onClick={() => setListOpen(true)}
            >
              一覧
            </button>
          )}
        </div>
      </header>

      {loading ? (
        <div className="empty-state">
          <p className="empty-state-sub">読み込み中…</p>
        </div>
      ) : !activeArticle ? (
        <div className="empty-state">
          <div className="empty-state-card">
            <h2 className="empty-state-title">
              {totalCount > 0
                ? "今日の記事はすべて読み終えました"
                : "まだ記事が届いていません"}
            </h2>
            <p className="empty-state-sub">
              {totalCount > 0
                ? "落ち着いた時間に、保存した記事をじっくり読み返せます。"
                : "購読ソースから最新の技術記事を集められます。"}
            </p>
            <div className="empty-state-actions">
              <button
                type="button"
                className="solid-btn solid-btn--full"
                disabled={collecting}
                onClick={onCollectNow}
              >
                {collecting ? "最新を取得中…" : "最新を取得"}
              </button>
              <button
                type="button"
                className="ghost-pill-btn"
                onClick={onGoToSaved}
              >
                保存した記事を見る
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div
          className="letter-stage"
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerEnd}
          onPointerCancel={handlePointerEnd}
        >
          <div className="letter-swipe-hints" aria-hidden="true">
            <span
              className={`letter-swipe-hint letter-swipe-hint--skip${
                swipeDir === "skip" ? " is-active" : ""
              }`}
            >
              <ArrowLeft size={12} strokeWidth={2.2} />
              スキップ
            </span>
            <span
              className={`letter-swipe-hint letter-swipe-hint--save${
                swipeDir === "save" ? " is-active" : ""
              }`}
            >
              保存
              <ArrowRight size={12} strokeWidth={2.2} />
            </span>
          </div>

          <div className="letter-card-stack">
            {cards.length > 1 && (
              <div className="letter-card-underlay" aria-hidden="true" />
            )}

            <article
              className={`letter-card${dragging ? " dragging" : ""}${
                swipeDir === "save"
                  ? " is-swiping-save"
                  : swipeDir === "skip"
                    ? " is-swiping-skip"
                    : ""
              }`}
              style={
                dragX !== 0
                  ? {
                      transform: `translateX(${dragX * 0.65}px) rotate(${(dragX * 0.032).toFixed(2)}deg)`,
                    }
                  : undefined
              }
            >
              {swipeDir && (
                <>
                  <div
                    className={`letter-swipe-scrim letter-swipe-scrim--${swipeDir}`}
                    style={{ opacity: Math.min(1, swipeRatio * 1.05) }}
                    aria-hidden="true"
                  />
                  <span
                    className={`letter-swipe-stamp letter-swipe-stamp--${swipeDir}`}
                    style={{
                      opacity: Math.min(1, 0.35 + swipeRatio * 0.85),
                      transform: `scale(${0.92 + swipeRatio * 0.08})`,
                    }}
                    aria-hidden="true"
                  >
                    {swipeDir === "save" ? (
                      <>
                        <Check size={16} strokeWidth={2.8} />
                        保存
                      </>
                    ) : (
                      <>
                        <X size={16} strokeWidth={2.8} />
                        スキップ
                      </>
                    )}
                  </span>
                </>
              )}

              <div className="letter-scroll">
                <div className="letter-meta-row">
                  <span className="letter-meta">
                    {activeArticle.sourceName} ·{" "}
                    {formatRelativeTime(activeArticle.publishedAt)}
                  </span>
                  {metaBadge ? (
                    <span className="letter-meta-badge">{metaBadge}</span>
                  ) : null}
                </div>

                <h2 className="letter-title">{activeArticle.titleJa}</h2>

                <p className="letter-summary">{activeArticle.summaryJa}</p>

                {activeArticle.tags.length > 0 && (
                  <div className="letter-tags">
                    {activeArticle.tags.slice(0, 4).map((tag) => (
                      <span key={tag} className="letter-tag-pill">
                        #{tag}
                      </span>
                    ))}
                  </div>
                )}

                <div className="letter-why-box">
                  <span className="letter-why-label">
                    {activeArticle.deliveryMode === "always"
                      ? "購読ブログ"
                      : "選定理由"}
                  </span>
                  <p className="letter-why">{activeArticle.whyJa}</p>
                </div>

                <button
                  type="button"
                  className="letter-expand-btn"
                  onClick={() => setExpanded(true)}
                >
                  <span>
                    このまま本文を読む（約{activeArticle.estimatedReadMinutes}分）
                  </span>
                  <ChevronDown size={16} strokeWidth={2} aria-hidden="true" />
                </button>
              </div>
            </article>
          </div>

          <div className="letter-actions">
            <button
              type="button"
              className="letter-act-btn letter-act-btn--skip"
              onClick={() => onSwipe(activeArticle, "skip")}
            >
              <X size={16} strokeWidth={2.4} aria-hidden="true" />
              <span>スキップ</span>
            </button>
            <a
              className="letter-act-btn letter-act-btn--origin"
              href={activeArticle.url}
              target="_blank"
              rel="noreferrer noopener"
            >
              <span>元記事</span>
              <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
            </a>
            <button
              type="button"
              className={`letter-act-btn ${isSavedCurrent ? "letter-act-btn--saved" : "letter-act-btn--save"}`}
              onClick={() => onSwipe(activeArticle, "save")}
            >
              <Check size={16} strokeWidth={2.5} aria-hidden="true" />
              <span>{isSavedCurrent ? "保存済み" : "保存する"}</span>
            </button>
          </div>
        </div>
      )}

      {/* 「一覧で見る」List Overlay */}
      {listOpen && (
        <div className="list-overlay" role="dialog" aria-label="今日の記事一覧">
          <header className="topbar">
            <h2 className="topbar-title">{dateLabel}の一覧</h2>
            <button
              type="button"
              className="pill-btn"
              onClick={() => setListOpen(false)}
            >
              閉じる
            </button>
          </header>

          <div className="subtabs" role="tablist" aria-label="記事フィルター">
            <button
              type="button"
              role="tab"
              aria-selected={listFilter === "all"}
              className={`subtab-btn${listFilter === "all" ? " active" : ""}`}
              onClick={() => setListFilter("all")}
            >
              すべて ({cards.length})
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={listFilter === "blog"}
              className={`subtab-btn${listFilter === "blog" ? " active" : ""}`}
              onClick={() => setListFilter("blog")}
            >
              購読ブログ
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={listFilter === "curated"}
              className={`subtab-btn${listFilter === "curated" ? " active" : ""}`}
              onClick={() => setListFilter("curated")}
            >
              厳選
            </button>
          </div>

          <div className="scroll-area">
            {filteredList.length === 0 ? (
              <p className="subtle-note">該当する記事はありません。</p>
            ) : (
              filteredList.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className="article-row"
                  onClick={() => {
                    onJumpToArticle(item.id);
                    setListOpen(false);
                  }}
                >
                  <div className="article-row-meta">
                    <span>
                      {item.sourceName} · {formatRelativeTime(item.publishedAt)}
                    </span>
                    {item.isCustomSource && (
                      <span className="article-row-badge">購読ブログ</span>
                    )}
                  </div>
                  <div className="article-row-title">{item.titleJa}</div>
                  <p className="article-row-summary">{item.summaryJa}</p>
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}
