import { useEffect, useRef, useState } from "react";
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
  const [lang, setLang] = useState<"en" | "ja">("ja");
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [titleJa, setTitleJa] = useState(article.titleJa);

  const userSelectedLangRef = useRef(false);
  const onTitleTranslatedRef = useRef(onTitleTranslated);
  onTitleTranslatedRef.current = onTitleTranslated;

  useEffect(() => {
    setTitleJa(article.titleJa);
  }, [article.id, article.titleJa]);

  useEffect(() => {
    let cancelled = false;
    userSelectedLangRef.current = false;
    setLoading(true);
    setTranslating(false);
    setTranslateError(null);
    setLang("ja");

    kijiApi
      .getArticleContent(article.id)
      .then(async (data) => {
        if (cancelled) return;
        setContent(data);
        setLoading(false);

        const shouldAutoTranslate =
          article.language === "en" &&
          data.contentStatus === "extracted" &&
          Boolean(data.contentHtml) &&
          !data.translatedHtml;

        if (!shouldAutoTranslate) return;

        setTranslating(true);
        try {
          const res = await kijiApi.translateArticle(article.id);
          if (cancelled) return;
          setContent((prev) =>
            prev ? { ...prev, translatedHtml: res.translatedHtml } : prev,
          );
          if (res.titleJa && res.titleJa.trim() && res.titleJa !== article.titleJa) {
            setTitleJa(res.titleJa);
            onTitleTranslatedRef.current?.(article.id, res.titleJa);
          }
          if (!userSelectedLangRef.current) {
            setLang("ja");
          }
        } catch {
          if (cancelled) return;
          if (!userSelectedLangRef.current) {
            setLang("en");
          }
          setTranslateError("翻訳できなかったため原文を表示しています");
        } finally {
          if (!cancelled) setTranslating(false);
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
  }, [article.id, article.language, article.url]);

  const handleSelectEn = () => {
    userSelectedLangRef.current = true;
    setLang("en");
  };

  const handleSelectJa = async () => {
    userSelectedLangRef.current = true;
    if (!content || content.contentStatus !== "extracted") return;
    if (content.translatedHtml) {
      setTranslateError(null);
      setLang("ja");
      return;
    }

    setLang("ja");
    setTranslating(true);
    setTranslateError(null);
    try {
      const res = await kijiApi.translateArticle(article.id);
      setContent((prev) =>
        prev ? { ...prev, translatedHtml: res.translatedHtml } : prev,
      );
      if (res.titleJa && res.titleJa.trim() && res.titleJa !== titleJa) {
        setTitleJa(res.titleJa);
        onTitleTranslatedRef.current?.(article.id, res.titleJa);
      }
      setLang("ja");
    } catch {
      setLang("en");
      setTranslateError("翻訳できなかったため原文を表示しています");
    } finally {
      setTranslating(false);
    }
  };

  const canToggleLang =
    article.language === "en" &&
    content?.contentStatus === "extracted" &&
    Boolean(content.contentHtml);

  const awaitingJaTranslation =
    article.language === "en" &&
    lang === "ja" &&
    translating &&
    !content?.translatedHtml;

  const displayHtml =
    lang === "ja" && content?.translatedHtml
      ? content.translatedHtml
      : content?.contentHtml ?? null;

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

        {canToggleLang ? (
          <div className="lang-toggle" role="group" aria-label="表示言語">
            <button
              type="button"
              className={`lang-btn${lang === "en" ? " active" : ""}`}
              onClick={handleSelectEn}
            >
              EN
            </button>
            <button
              type="button"
              className={`lang-btn${lang === "ja" ? " active" : ""}`}
              onClick={handleSelectJa}
              disabled={translating}
            >
              {translating ? "…" : "JA"}
            </button>
          </div>
        ) : (
          <div />
        )}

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
        <h1 className="reader-title">
          {lang === "en" && article.language === "en"
            ? article.originalTitle
            : titleJa}
        </h1>

        {translateError && <p className="subtle-note">{translateError}</p>}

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
