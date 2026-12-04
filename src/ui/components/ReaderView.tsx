import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowUpRight, Check, X } from "lucide-react";
import { formatRelativeTime } from "../../shared/time";
import type { ArticleCardDto, ArticleContentDto } from "../../shared/types";
import { kijiApi } from "../lib/api";

interface ReaderViewProps {
  article: ArticleCardDto;
  onClose: () => void;
  onDecision: (article: ArticleCardDto, action: "save" | "skip") => void;
  onTitleTranslated?: (articleId: string, titleJa: string) => void;
}

export function ReaderView({
  article,
  onClose,
  onDecision,
  onTitleTranslated,
}: ReaderViewProps) {
  const [content, setContent] = useState<ArticleContentDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [titleJa, setTitleJa] = useState(article.titleJa);

  const onTitleTranslatedRef = useRef(onTitleTranslated);
  onTitleTranslatedRef.current = onTitleTranslated;

  useEffect(() => {
    setTitleJa(article.titleJa);
  }, [article.id, article.titleJa]);

  const runOnDemandTranslate = useCallback(
    async (articleId: string, currentTitle: string, isCancelled?: () => boolean) => {
      setTranslating(true);
      setTranslateError(null);
      try {
        const res = await kijiApi.translateArticle(articleId);
        if (isCancelled?.()) return;
        setContent((prev) =>
          prev ? { ...prev, translatedHtml: res.translatedHtml } : prev,
        );
        if (res.titleJa && res.titleJa.trim() && res.titleJa !== currentTitle) {
          setTitleJa(res.titleJa);
          onTitleTranslatedRef.current?.(articleId, res.titleJa);
        }
      } catch {
        if (isCancelled?.()) return;
        setTranslateError("本文の日本語翻訳に失敗しました");
      } finally {
        if (!isCancelled?.()) setTranslating(false);
      }
    },
    [],
  );

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setTranslating(false);
    setTranslateError(null);

    kijiApi
      .getArticleContent(article.id)
      .then(async (data) => {
        if (cancelled) return;
        setContent(data);
        setLoading(false);

        const needsOnDemandTranslation =
          article.language === "en" &&
          data.contentStatus === "extracted" &&
          Boolean(data.contentHtml) &&
          !data.translatedHtml;

        if (needsOnDemandTranslation) {
          await runOnDemandTranslate(
            article.id,
            article.titleJa,
            () => cancelled,
          );
        }
      })
      .catch(() => {
        if (cancelled) return;
        setContent({
          id: article.id,
          url: article.url,
          language: article.language,
          contentStatus: "fallback",
          contentHtml: null,
          translatedHtml: null,
        });
        setLoading(false);
      });

    return () => {
      cancelled = true;
    };
  }, [article.id, article.language, article.titleJa, article.url, runOnDemandTranslate]);

  const awaitingJaTranslation =
    article.language === "en" && translating && !content?.translatedHtml;

  const displayHtml =
    article.language === "en"
      ? content?.translatedHtml ?? null
      : content?.contentHtml ?? null;

  const canRetryTranslation =
    article.language === "en" &&
    content?.contentStatus === "extracted" &&
    Boolean(content.contentHtml) &&
    !content.translatedHtml &&
    !translating;

  return (
    <div className="reader-overlay" role="region" aria-label="本文リーダー">
      <header className="reader-header">
        <button
          type="button"
          className="reader-icon-btn"
          aria-label="戻る"
          onClick={onClose}
        >
          <ArrowLeft size={19} strokeWidth={1.8} />
        </button>

        <div className="reader-header-source">{article.sourceName}</div>

        <a
          className="reader-icon-btn"
          href={article.url}
          target="_blank"
          rel="noreferrer noopener"
          aria-label="元記事を開く"
        >
          <ArrowUpRight size={19} strokeWidth={1.8} />
        </a>
      </header>

      <div className="reader-scroll">
        <div className="reader-meta">
          {article.sourceName} · {formatRelativeTime(article.publishedAt)}
        </div>
        <h1 className="reader-title">{titleJa}</h1>

        {loading ? (
          <p className="subtle-note">本文を読み込み中…</p>
        ) : awaitingJaTranslation ? (
          <p className="subtle-note">日本語に翻訳中…</p>
        ) : displayHtml ? (
          <div
            className="reader-prose"
            dangerouslySetInnerHTML={{ __html: displayHtml }}
          />
        ) : (
          <div className="reader-fallback">
            {translateError && (
              <p className="subtle-note" style={{ marginTop: 0, marginBottom: 12 }}>
                {translateError}
              </p>
            )}
            <div className="reader-fallback-label">要約</div>
            <p className="sheet-text">{article.summaryJa}</p>
            {article.deepNote && (
              <>
                <div className="sheet-section-label">要点</div>
                <p className="sheet-text">{article.deepNote.core}</p>
                <div className="sheet-section-label">
                  設計・実務への持ち帰り
                </div>
                <p className="sheet-text">{article.deepNote.takeaway}</p>
              </>
            )}
            <div className="sheet-cta">
              {canRetryTranslation && (
                <button
                  type="button"
                  className="btn-secondary"
                  onClick={() => void runOnDemandTranslate(article.id, titleJa)}
                >
                  翻訳を再試行
                </button>
              )}
              <a
                className="btn-primary"
                href={article.url}
                target="_blank"
                rel="noreferrer noopener"
              >
                元記事を開く ↗
              </a>
            </div>
          </div>
        )}
      </div>

      <footer className="reader-footer">
        <button
          type="button"
          className="reader-act skip"
          onClick={() => onDecision(article, "skip")}
        >
          <X size={16} strokeWidth={1.9} />
          <span>スキップ</span>
        </button>
        <button
          type="button"
          className="reader-act keep"
          onClick={() => onDecision(article, "save")}
        >
          <Check size={16} strokeWidth={1.9} />
          <span>保存</span>
        </button>
      </footer>
    </div>
  );
}
