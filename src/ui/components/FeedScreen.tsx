import { useRef, useState } from "react";
import { Check, Undo2, X } from "lucide-react";
import { formatRelativeTime } from "../../shared/time";
import type { ArticleCardDto } from "../../shared/types";

interface FeedScreenProps {
  cards: ArticleCardDto[];
  loading: boolean;
  canUndo: boolean;
  collecting: boolean;
  onSwipe: (article: ArticleCardDto, action: "save" | "skip") => void;
  onUndo: () => void;
  onSelectCard: (article: ArticleCardDto) => void;
  onCollectNow: () => void;
}

export function FeedScreen({
  cards,
  loading,
  canUndo,
  collecting,
  onSwipe,
  onUndo,
  onSelectCard,
  onCollectNow,
}: FeedScreenProps) {
  const [dragState, setDragState] = useState<{
    dx: number;
    dy: number;
    dragging: boolean;
  }>({ dx: 0, dy: 0, dragging: false });
  const [exitingDir, setExitingDir] = useState<"save" | "skip" | null>(null);

  const pointerStart = useRef<{ x: number; y: number; moved: boolean }>({
    x: 0,
    y: 0,
    moved: false,
  });

  const topCard = cards[0] ?? null;
  const secondCard = cards[1] ?? null;

  const commitSwipe = (dir: "save" | "skip") => {
    if (!topCard || exitingDir) return;
    setExitingDir(dir);
    setDragState({ dx: 0, dy: 0, dragging: false });
    window.setTimeout(() => {
      setExitingDir(null);
      onSwipe(topCard, dir);
    }, 180);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLElement>) => {
    if (!topCard || exitingDir) return;
    if ((e.target as HTMLElement).closest("a")) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerStart.current = { x: e.clientX, y: e.clientY, moved: false };
    setDragState({ dx: 0, dy: 0, dragging: true });
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLElement>) => {
    if (!dragState.dragging) return;
    const dx = e.clientX - pointerStart.current.x;
    const dy = e.clientY - pointerStart.current.y;
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      pointerStart.current.moved = true;
    }
    setDragState({ dx, dy, dragging: true });
  };

  const handlePointerUp = () => {
    if (!dragState.dragging || !topCard) return;
    const { dx } = dragState;
    const moved = pointerStart.current.moved;
    setDragState({ dx: 0, dy: 0, dragging: false });

    if (!moved) {
      onSelectCard(topCard);
      return;
    }
    if (dx > 90) {
      commitSwipe("save");
    } else if (dx < -90) {
      commitSwipe("skip");
    }
  };

  const topStyle: React.CSSProperties = exitingDir
    ? {
        transform: `translate3d(${exitingDir === "save" ? 420 : -420}px, 20px, 0) rotate(${exitingDir === "save" ? 13 : -13}deg)`,
        opacity: 0,
      }
    : dragState.dragging
      ? {
          transform: `translate3d(${dragState.dx}px, ${dragState.dy * 0.25}px, 0) rotate(${dragState.dx * 0.04}deg)`,
        }
      : {};

  const stampRatio = Math.min(Math.abs(dragState.dx) / 90, 1);
  const keepStampOpacity =
    exitingDir === "save" ? 1 : dragState.dx > 16 ? stampRatio : 0;
  const skipStampOpacity =
    exitingDir === "skip" ? 1 : dragState.dx < -16 ? stampRatio : 0;

  return (
    <div className="screen">
      <div className="deck-wrap">
        {loading && !topCard ? (
          <div className="empty-deck">読み込み中…</div>
        ) : !topCard ? (
          <div className="empty-deck">
            <div>今日のカードは完了です</div>
            <button
              type="button"
              onClick={onCollectNow}
              disabled={collecting}
            >
              {collecting ? "取得中…" : "今すぐ取得"}
            </button>
          </div>
        ) : (
          <>
            {secondCard && (
              <article className="card behind" aria-hidden="true">
                <div className="card-source">
                  <span>{secondCard.sourceName}</span>
                  <span className="source-dot" />
                  <span>{formatRelativeTime(secondCard.publishedAt)}</span>
                </div>
                <h2 className="card-title">{secondCard.titleJa}</h2>
                <p className="card-summary">{secondCard.summaryJa}</p>
                <div className="card-why">{secondCard.whyJa}</div>
                <div className="card-footer">
                  <div className="tags">
                    {secondCard.tags.slice(0, 3).map((tag) => (
                      <span className="tag" key={tag}>
                        {tag}
                      </span>
                    ))}
                  </div>
                  <span className="card-link">元記事 ↗</span>
                </div>
              </article>
            )}

            <article
              key={topCard.id}
              className={`card${dragState.dragging ? " dragging" : ""}`}
              style={topStyle}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={handlePointerUp}
              onPointerCancel={() =>
                setDragState({ dx: 0, dy: 0, dragging: false })
              }
            >
              <span className="card-bookmark" aria-hidden="true" />
              <div
                className="card-stamp keep"
                style={{ opacity: keepStampOpacity }}
              >
                SAVE
              </div>
              <div
                className="card-stamp skip"
                style={{ opacity: skipStampOpacity }}
              >
                SKIP
              </div>

              <div className="card-source">
                <span>{topCard.sourceName}</span>
                <span className="source-dot" />
                <span>{formatRelativeTime(topCard.publishedAt)}</span>
              </div>
              <h2 className="card-title">{topCard.titleJa}</h2>
              <p className="card-summary">{topCard.summaryJa}</p>
              <div className="card-why">{topCard.whyJa}</div>
              <div className="card-footer">
                <div className="tags">
                  {topCard.tags.slice(0, 3).map((tag) => (
                    <span className="tag" key={tag}>
                      {tag}
                    </span>
                  ))}
                </div>
                <a
                  className="card-link"
                  href={topCard.url}
                  target="_blank"
                  rel="noreferrer noopener"
                >
                  元記事 ↗
                </a>
              </div>
            </article>
          </>
        )}
      </div>

      <div className="actions">
        <button
          type="button"
          className="act-btn skip"
          aria-label="スキップ"
          disabled={!topCard || Boolean(exitingDir)}
          onClick={() => commitSwipe("skip")}
        >
          <X size={20} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className="act-btn small"
          aria-label="元に戻す"
          disabled={!canUndo}
          onClick={onUndo}
        >
          <Undo2 size={16} strokeWidth={1.8} />
        </button>
        <button
          type="button"
          className="act-btn keep"
          aria-label="保存"
          disabled={!topCard || Boolean(exitingDir)}
          onClick={() => commitSwipe("save")}
        >
          <Check size={20} strokeWidth={1.8} />
        </button>
      </div>
    </div>
  );
}
