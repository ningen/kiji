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
        <button type="button" className="text-link" onClick={onClose}>
          ← 保存へ戻る
        </button>

        <div className="reader-topbar-right">
          <a
            className="text-link"
            href={article.url}
            target="_blank"
            rel="noreferrer noopener"
          >
            元記事 ↗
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

      <footer className="letter-actions" style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom))" }}>
        <button
          type="button"
          className="letter-act-btn letter-act-btn--accent"
          onClick={() => onToggleRead(article)}
        >
          {article.isRead ? "未読に戻す" : "読了にする"}
        </button>
        <button
          type="button"
          className="letter-act-btn"
          onClick={() => onUnsave(article)}
        >
          保存解除
        </button>
        <a
          className="letter-act-btn"
          href={article.url}
          target="_blank"
          rel="noreferrer noopener"
        >
          元記事 ↗
        </a>
      </footer>
    </div>
  );
}
