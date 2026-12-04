import { useEffect, useRef, useState } from "react";
import { Sparkles, X } from "lucide-react";
import { formatRelativeTime } from "../../shared/time";
import type { ArticleCardDto, ArticleDeepNote } from "../../shared/types";
import { kijiApi } from "../lib/api";

interface DetailSheetProps {
  article: ArticleCardDto | null;
  onClose: () => void;
  onOpenReader: (article: ArticleCardDto) => void;
  onDeepNoteLoaded: (articleId: string, note: ArticleDeepNote) => void;
}

const DISMISS_THRESHOLD_PX = 68;

export function DetailSheet({
  article,
  onClose,
  onOpenReader,
  onDeepNoteLoaded,
}: DetailSheetProps) {
  const [loadingNote, setLoadingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [dragY, setDragY] = useState(0);
  const [dragging, setDragging] = useState(false);

  const activeArticleIdRef = useRef<string | null>(null);
  const sheetBodyRef = useRef<HTMLDivElement | null>(null);
  const pointerDragRef = useRef<{
    active: boolean;
    startY: number;
    moved: boolean;
    fromHandle: boolean;
  }>({
    active: false,
    startY: 0,
    moved: false,
    fromHandle: false,
  });
  const bodyTouchRef = useRef<{
    active: boolean;
    startY: number;
    pulling: boolean;
  }>({
    active: false,
    startY: 0,
    pulling: false,
  });

  useEffect(() => {
    activeArticleIdRef.current = article?.id ?? null;
    setLoadingNote(false);
    setNoteError(null);
    setDragY(0);
    setDragging(false);
    if (sheetBodyRef.current) {
      sheetBodyRef.current.scrollTop = 0;
    }
  }, [article?.id]);

  const handleGenerateDeepNote = async () => {
    if (!article || loadingNote || article.deepNote) return;
    const targetId = article.id;
    setLoadingNote(true);
    setNoteError(null);
    try {
      const res = await kijiApi.generateDeepNote(targetId);
      if (activeArticleIdRef.current !== targetId) return;
      onDeepNoteLoaded(targetId, res.deepNote);
    } catch (err) {
      if (activeArticleIdRef.current !== targetId) return;
      setNoteError(
        err instanceof Error ? err.message : "深掘りメモを生成できませんでした",
      );
    } finally {
      if (activeArticleIdRef.current === targetId) {
        setLoadingNote(false);
      }
    }
  };

  // Header & handle pointer drag / tap to close
  const handleHeaderPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!article) return;
    if ((e.target as HTMLElement).closest(".sheet-close-btn")) return;
    const fromHandle = Boolean(
      (e.target as HTMLElement).closest(".sheet-handle-btn"),
    );
    e.currentTarget.setPointerCapture(e.pointerId);
    pointerDragRef.current = {
      active: true,
      startY: e.clientY,
      moved: false,
      fromHandle,
    };
    setDragging(true);
    setDragY(0);
  };

  const handleHeaderPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointerDragRef.current.active) return;
    const dy = Math.max(0, e.clientY - pointerDragRef.current.startY);
    if (dy > 6) {
      pointerDragRef.current.moved = true;
    }
    setDragY(dy);
  };

  const handleHeaderPointerEnd = () => {
    if (!pointerDragRef.current.active) return;
    const { moved, fromHandle } = pointerDragRef.current;
    const finalDy = dragY;
    pointerDragRef.current.active = false;
    setDragging(false);
    setDragY(0);

    if (finalDy >= DISMISS_THRESHOLD_PX || (!moved && fromHandle)) {
      onClose();
    }
  };

  // Pull down from top of sheet-body on touch devices
  const handleBodyTouchStart = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!article || e.touches.length !== 1) return;
    const scrollTop = sheetBodyRef.current?.scrollTop ?? 0;
    if (scrollTop <= 0) {
      bodyTouchRef.current = {
        active: true,
        startY: e.touches[0]!.clientY,
        pulling: false,
      };
    } else {
      bodyTouchRef.current.active = false;
    }
  };

  const handleBodyTouchMove = (e: React.TouchEvent<HTMLDivElement>) => {
    if (!bodyTouchRef.current.active || e.touches.length !== 1) return;
    const dy = e.touches[0]!.clientY - bodyTouchRef.current.startY;
    const scrollTop = sheetBodyRef.current?.scrollTop ?? 0;
    if (dy > 8 && scrollTop <= 0) {
      bodyTouchRef.current.pulling = true;
      setDragging(true);
      setDragY(dy);
    } else if (dy <= 0 && !bodyTouchRef.current.pulling) {
      bodyTouchRef.current.active = false;
    }
  };

  const handleBodyTouchEnd = () => {
    if (!bodyTouchRef.current.active) return;
    const wasPulling = bodyTouchRef.current.pulling;
    const finalDy = dragY;
    bodyTouchRef.current = { active: false, startY: 0, pulling: false };
    if (wasPulling) {
      setDragging(false);
      setDragY(0);
      if (finalDy >= DISMISS_THRESHOLD_PX) {
        onClose();
      }
    }
  };

  const isOpen = Boolean(article);
  const sheetStyle: React.CSSProperties | undefined =
    isOpen && dragging
      ? { transform: `translateY(${dragY}px)` }
      : undefined;

  return (
    <>
      <div
        className={`sheet-backdrop${isOpen ? " open" : ""}`}
        onClick={onClose}
        aria-hidden="true"
      />
      <div
        className={`sheet${isOpen ? " open" : ""}${dragging ? " dragging" : ""}`}
        style={sheetStyle}
        role="dialog"
        aria-modal="true"
        aria-hidden={!isOpen}
      >
        <div
          className="sheet-header"
          onPointerDown={handleHeaderPointerDown}
          onPointerMove={handleHeaderPointerMove}
          onPointerUp={handleHeaderPointerEnd}
          onPointerCancel={handleHeaderPointerEnd}
        >
          <div className="sheet-header-spacer" aria-hidden="true" />
          <button
            type="button"
            className="sheet-handle-btn"
            aria-label="下にスワイプまたはタップして閉じる"
            onKeyDown={(e) => {
              if (e.key === "Enter" || e.key === " ") {
                e.preventDefault();
                onClose();
              }
            }}
          >
            <span className="sheet-handle" />
          </button>
          <button
            type="button"
            className="sheet-close-btn"
            onClick={onClose}
            aria-label="閉じる"
          >
            <X size={15} strokeWidth={1.9} />
            <span>閉じる</span>
          </button>
        </div>

        {article && (
          <div
            ref={sheetBodyRef}
            className="sheet-body"
            onTouchStart={handleBodyTouchStart}
            onTouchMove={handleBodyTouchMove}
            onTouchEnd={handleBodyTouchEnd}
            onTouchCancel={handleBodyTouchEnd}
          >
            <div className="sheet-source">
              {article.sourceName} · {formatRelativeTime(article.publishedAt)}
            </div>
            <h3 className="sheet-title">{article.titleJa}</h3>

            <div className="sheet-section-label">要約</div>
            <p className="sheet-text">{article.summaryJa}</p>

            {article.whyJa && (
              <>
                <div className="sheet-section-label">選定理由</div>
                <p className="sheet-text sheet-why-text">{article.whyJa}</p>
              </>
            )}

            {article.deepNote ? (
              <div className="sheet-deep-block">
                <div className="sheet-section-label">要点</div>
                <p className="sheet-text">{article.deepNote.core}</p>
                <div className="sheet-section-label">
                  設計・実務への持ち帰り
                </div>
                <p className="sheet-text">{article.deepNote.takeaway}</p>
              </div>
            ) : (
              <div className="sheet-deep-trigger">
                <button
                  type="button"
                  className="btn-deep-note"
                  onClick={() => void handleGenerateDeepNote()}
                  disabled={loadingNote}
                >
                  <Sparkles size={14} strokeWidth={1.8} />
                  <span>
                    {loadingNote ? "深掘りメモを作成中…" : "深掘りメモを作る"}
                  </span>
                </button>
                {noteError && <p className="subtle-note">{noteError}</p>}
              </div>
            )}

            <div className="sheet-cta">
              <button
                type="button"
                className="btn-primary"
                onClick={() => onOpenReader(article)}
              >
                本文を読む
              </button>
              <a
                className="btn-secondary"
                href={article.url}
                target="_blank"
                rel="noreferrer noopener"
              >
                元記事 ↗
              </a>
            </div>
          </div>
        )}
      </div>
    </>
  );
}
