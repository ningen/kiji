import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ArticleCardDto,
  ArticleContentDto,
  ArticleDeepNote,
  TagWeightDto,
} from "../../shared/types";
import { kijiApi } from "../lib/api";

interface ArticleBodySectionProps {
  article: ArticleCardDto;
  translateEnglishByDefault: boolean;
  onTitleTranslated?: (articleId: string, titleJa: string) => void;
  onDeepNoteLoaded?: (articleId: string, note: ArticleDeepNote) => void;
  onTagWeightsUpdated?: (tagWeights: TagWeightDto[]) => void;
}

export function ArticleBodySection({
  article,
  translateEnglishByDefault,
  onTitleTranslated,
  onDeepNoteLoaded,
  onTagWeightsUpdated,
}: ArticleBodySectionProps) {
  const [content, setContent] = useState<ArticleContentDto | null>(null);
  const [loading, setLoading] = useState(true);
  const [translating, setTranslating] = useState(false);
  const [translateError, setTranslateError] = useState<string | null>(null);
  const [showOriginalEn, setShowOriginalEn] = useState(
    !translateEnglishByDefault,
  );
  const [titleJa, setTitleJa] = useState(article.titleJa);

  // Collapsible deep note
  const [deepOpen, setDeepOpen] = useState(false);
  const [deepLoading, setDeepLoading] = useState(false);
  const [deepError, setDeepError] = useState<string | null>(null);

  // Bottom 1-tap topic feedback
  const [feedbackSent, setFeedbackSent] = useState<"more" | "less" | null>(
    null,
  );
  const [feedbackBusy, setFeedbackBusy] = useState(false);

  const onTitleTranslatedRef = useRef(onTitleTranslated);
  onTitleTranslatedRef.current = onTitleTranslated;

  useEffect(() => {
    setTitleJa(article.titleJa);
    setDeepOpen(false);
    setDeepError(null);
    setFeedbackSent(null);
    setShowOriginalEn(!translateEnglishByDefault);
  }, [article.id, article.titleJa, translateEnglishByDefault]);

  const runOnDemandTranslate = useCallback(
    async (
      articleId: string,
      currentTitle: string,
      isCancelled?: () => boolean,
    ) => {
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
          translateEnglishByDefault &&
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
  }, [
    article.id,
    article.language,
    article.titleJa,
    article.url,
    translateEnglishByDefault,
    runOnDemandTranslate,
  ]);

  const handleDeepNoteClick = async () => {
    if (article.deepNote) {
      setDeepOpen((prev) => !prev);
      return;
    }
    if (deepLoading) return;
    setDeepLoading(true);
    setDeepError(null);
    try {
      const res = await kijiApi.generateDeepNote(article.id);
      onDeepNoteLoaded?.(article.id, res.deepNote);
      setDeepOpen(true);
    } catch (err) {
      setDeepError(
        err instanceof Error ? err.message : "深掘りメモの生成に失敗しました",
      );
    } finally {
      setDeepLoading(false);
    }
  };

  const handleTopicFeedback = async (sentiment: "more" | "less") => {
    if (feedbackBusy) return;
    setFeedbackBusy(true);
    try {
      const res = await kijiApi.sendTopicFeedback(article.id, sentiment, false);
      setFeedbackSent(sentiment);
      onTagWeightsUpdated?.(res.tagWeights);
    } catch {
      // keep quiet
    } finally {
      setFeedbackBusy(false);
    }
  };

  const handleUndoFeedback = async () => {
    if (!feedbackSent || feedbackBusy) return;
    setFeedbackBusy(true);
    try {
      const res = await kijiApi.sendTopicFeedback(
        article.id,
        feedbackSent,
        true,
      );
      setFeedbackSent(null);
      onTagWeightsUpdated?.(res.tagWeights);
    } catch {
      // keep quiet
    } finally {
      setFeedbackBusy(false);
    }
  };

  const isEnglish = article.language === "en";
  const awaitingJaTranslation =
    isEnglish && !showOriginalEn && translating && !content?.translatedHtml;

  const displayHtml = isEnglish
    ? showOriginalEn
      ? content?.contentHtml ?? null
      : content?.translatedHtml ?? null
    : content?.contentHtml ?? null;

  const canRetryTranslation =
    isEnglish &&
    !showOriginalEn &&
    content?.contentStatus === "extracted" &&
    Boolean(content.contentHtml) &&
    !content.translatedHtml &&
    !translating;

  return (
    <div>
      <h1 className="reader-title">
        {isEnglish && showOriginalEn ? article.originalTitle : titleJa}
      </h1>
      <p className="reader-lead">{article.summaryJa}</p>

      {/* Collapsible Deep Note (要点と持ち帰りメモ) */}
      <div className="deep-note-box">
        <button
          type="button"
          className="deep-note-trigger"
          disabled={deepLoading}
          onClick={() => void handleDeepNoteClick()}
          aria-expanded={deepOpen}
        >
          <span>
            {deepLoading
              ? "要点と持ち帰りメモを生成中…"
              : article.deepNote
                ? "要点と持ち帰りメモ"
                : "深掘りメモを生成（要点と持ち帰り）"}
          </span>
          <span style={{ color: "var(--ink-meta)", fontSize: 12 }}>
            {article.deepNote ? (deepOpen ? "閉じる" : "開く") : ""}
          </span>
        </button>

        {deepError && (
          <p className="subtle-note" style={{ color: "var(--error)", margin: "0 0 8px" }}>
            {deepError}
          </p>
        )}

        {deepOpen && article.deepNote && (
          <div className="deep-note-body">
            <div className="deep-note-label">要点</div>
            <p className="deep-note-text">{article.deepNote.core}</p>
            <div className="deep-note-label">設計・実務への持ち帰り</div>
            <p className="deep-note-text">{article.deepNote.takeaway}</p>
          </div>
        )}
      </div>

      <div className="body-separator">
        {isEnglish
          ? showOriginalEn
            ? "ここから本文（原文）"
            : "ここから本文（日本語訳）"
          : "ここから本文"}
      </div>

      {isEnglish && content?.contentHtml && (
        <div className="reader-lang-toggle">
          <button
            type="button"
            className="text-link text-link--underline"
            style={{ minHeight: 34, padding: "4px 0", fontSize: 12 }}
            onClick={() => {
              const nextOriginal = !showOriginalEn;
              setShowOriginalEn(nextOriginal);
              if (
                !nextOriginal &&
                !content.translatedHtml &&
                !translating
              ) {
                void runOnDemandTranslate(article.id, titleJa);
              }
            }}
          >
            {showOriginalEn ? "日本語訳で読む" : "英語原文を見る"}
          </button>
        </div>
      )}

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
            <p className="subtle-note" style={{ color: "var(--error)" }}>
              {translateError}
            </p>
          )}
          <p className="subtle-note">
            この記事はサイト側の仕様により本文を直接抽出できませんでした。元記事でお読みいただけます。
          </p>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginTop: 12 }}>
            {canRetryTranslation && (
              <button
                type="button"
                className="text-link text-link--accent text-link--underline"
                onClick={() => void runOnDemandTranslate(article.id, titleJa)}
              >
                翻訳を再試行
              </button>
            )}
            <a
              className="text-link text-link--accent text-link--underline"
              href={article.url}
              target="_blank"
              rel="noreferrer noopener"
            >
              元記事を開く ↗
            </a>
          </div>
        </div>
      )}

      {/* 1-tap topic learning at bottom of article */}
      <div className="topic-feedback">
        {feedbackSent ? (
          <>
            <span>
              {feedbackSent === "more"
                ? "この話題を優先するよう学習しました"
                : "この話題を控えめにするよう学習しました"}
            </span>
            <button
              type="button"
              className="text-link text-link--underline"
              style={{ minHeight: 36, padding: "4px 0" }}
              disabled={feedbackBusy}
              onClick={() => void handleUndoFeedback()}
            >
              元に戻す
            </button>
          </>
        ) : (
          <>
            <span>この話題について：</span>
            <div className="topic-feedback-actions">
              <button
                type="button"
                className="text-link text-link--accent"
                style={{ minHeight: 36, padding: "4px 0" }}
                disabled={feedbackBusy}
                onClick={() => void handleTopicFeedback("more")}
              >
                もっと読みたい
              </button>
              <button
                type="button"
                className="text-link"
                style={{ minHeight: 36, padding: "4px 0" }}
                disabled={feedbackBusy}
                onClick={() => void handleTopicFeedback("less")}
              >
                興味なし
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
