import { useEffect, useState } from "react";
import { formatRelativeTime } from "../../shared/time";
import type { ArticleCardDto, ArticleDeepNote } from "../../shared/types";
import { kijiApi } from "../lib/api";

interface DetailSheetProps {
  article: ArticleCardDto | null;
  onClose: () => void;
  onOpenReader: (article: ArticleCardDto) => void;
  onDeepNoteLoaded: (articleId: string, note: ArticleDeepNote) => void;
}

export function DetailSheet({
  article,
  onClose,
  onOpenReader,
  onDeepNoteLoaded,
}: DetailSheetProps) {
  const [loadingNote, setLoadingNote] = useState(false);
  const [noteError, setNoteError] = useState<string | null>(null);

  useEffect(() => {
    if (!article) return;
    if (article.deepNote) {
      setLoadingNote(false);
      setNoteError(null);
      return;
    }

    let cancelled = false;
    setLoadingNote(true);
    setNoteError(null);

    kijiApi
      .generateDeepNote(article.id)
      .then((res) => {
        if (cancelled) return;
        onDeepNoteLoaded(article.id, res.deepNote);
      })
      .catch((err) => {
        if (cancelled) return;
        setNoteError(
          err instanceof Error ? err.message : "深掘りメモを生成できませんでした",
        );
      })
      .finally(() => {
        if (!cancelled) setLoadingNote(false);
      });

    return () => {
      cancelled = true;
    };
  }, [article?.id]);

  const isOpen = Boolean(article);

  return (
    <>
      <div
        className={`sheet-backdrop${isOpen ? " open" : ""}`}
        onClick={onClose}
      />
      <div
        className={`sheet${isOpen ? " open" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-hidden={!isOpen}
      >
        <div className="sheet-handle" />
        {article && (
          <div className="sheet-body">
            <div className="sheet-source">
              {article.sourceName} · {formatRelativeTime(article.publishedAt)}
            </div>
            <h3 className="sheet-title">{article.titleJa}</h3>

            {article.deepNote ? (
              <>
                <div className="sheet-section-label">要点</div>
                <p className="sheet-text">{article.deepNote.core}</p>
                <div className="sheet-section-label">
                  設計・実務への持ち帰り
                </div>
                <p className="sheet-text">{article.deepNote.takeaway}</p>
              </>
            ) : loadingNote ? (
              <>
                <div className="sheet-section-label">要点</div>
                <p className="sheet-text">{article.summaryJa}</p>
                <p className="subtle-note">深掘りメモを生成中…</p>
              </>
            ) : (
              <>
                <div className="sheet-section-label">要約</div>
                <p className="sheet-text">{article.summaryJa}</p>
                {noteError && <p className="subtle-note">{noteError}</p>}
              </>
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
