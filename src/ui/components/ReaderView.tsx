import { ArrowLeft, ExternalLink } from "lucide-react";
import type {
  ArticleCardDto,
  ArticleDeepNote,
  TagWeightDto,
} from "../../shared/types";
import { ArticleBodySection } from "./ArticleBodySection";

interface ReaderViewProps {
  article: ArticleCardDto;
  translateEnglishByDefault: boolean;
  onClose: () => void;
  onToggleRead: (article: ArticleCardDto) => void;
  onUnsave: (article: ArticleCardDto) => void;
  onTitleTranslated: (articleId: string, titleJa: string) => void;
  onDeepNoteLoaded: (articleId: string, note: ArticleDeepNote) => void;
  onTagWeightsUpdated: (tagWeights: TagWeightDto[]) => void;
}

export function ReaderView({
  article,
  translateEnglishByDefault,
  onClose,
  onToggleRead,
  onUnsave,
  onTitleTranslated,
  onDeepNoteLoaded,
  onTagWeightsUpdated,
}: ReaderViewProps) {
  return (
    <div className="reader-overlay" role="region" aria-label="保存記事リーダー">
      <header className="reader-topbar">
        <button type="button" className="pill-btn" onClick={onClose}>
          <ArrowLeft size={14} strokeWidth={2} aria-hidden="true" />
          <span>保存へ戻る</span>
        </button>

        <div className="reader-topbar-right">
          <a
            className="pill-btn"
            href={article.url}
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
          article={article}
          translateEnglishByDefault={translateEnglishByDefault}
          onTitleTranslated={onTitleTranslated}
          onDeepNoteLoaded={onDeepNoteLoaded}
          onTagWeightsUpdated={onTagWeightsUpdated}
        />
      </div>

      <footer className="reader-actionbar">
        <button
          type="button"
          className="letter-act-btn letter-act-btn--ghost"
          onClick={() => onUnsave(article)}
        >
          保存解除
        </button>
        <a
          className="letter-act-btn letter-act-btn--origin"
          href={article.url}
          target="_blank"
          rel="noreferrer noopener"
        >
          <span>元記事</span>
          <ExternalLink size={12} strokeWidth={2} aria-hidden="true" />
        </a>
        <button
          type="button"
          className={`letter-act-btn ${article.isRead ? "letter-act-btn--ghost" : "letter-act-btn--save"}`}
          onClick={() => onToggleRead(article)}
        >
          {article.isRead ? "未読に戻す" : "読了にする"}
        </button>
      </footer>
    </div>
  );
}
