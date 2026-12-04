import { useCallback, useEffect, useState } from "react";
import { Bookmark, Newspaper, SlidersHorizontal } from "lucide-react";
import { formatHeaderDate, formatJstTime } from "../src/shared/time";
import type {
  ArticleCardDto,
  ArticleDeepNote,
  ProfileDto,
  SourceDto,
} from "../src/shared/types";
import { DetailSheet } from "../src/ui/components/DetailSheet";
import { FeedScreen } from "../src/ui/components/FeedScreen";
import { ProfileScreen } from "../src/ui/components/ProfileScreen";
import { ReaderView } from "../src/ui/components/ReaderView";
import { SavedScreen } from "../src/ui/components/SavedScreen";
import { kijiApi } from "../src/ui/lib/api";
import "../src/ui/styles/app.css";

type TabId = "feed" | "saved" | "profile";

export default function IndexPage() {
  const [tab, setTab] = useState<TabId>("feed");
  const [dateLabel, setDateLabel] = useState<string>(() => formatHeaderDate());
  const [cards, setCards] = useState<ArticleCardDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [savedItems, setSavedItems] = useState<ArticleCardDto[]>([]);
  const [profile, setProfile] = useState<ProfileDto | null>(null);
  const [sources, setSources] = useState<SourceDto[]>([]);
  const [history, setHistory] = useState<
    Array<{ article: ArticleCardDto; action: "save" | "skip" }>
  >([]);

  const [loading, setLoading] = useState(true);
  const [collecting, setCollecting] = useState(false);
  const [collectMessage, setCollectMessage] = useState<string | null>(null);

  const [sheetArticle, setSheetArticle] = useState<ArticleCardDto | null>(null);
  const [readerArticle, setReaderArticle] = useState<ArticleCardDto | null>(
    null,
  );

  const loadAll = useCallback(async () => {
    setLoading(true);
    try {
      const [feedRes, savedRes, profileRes] = await Promise.all([
        kijiApi.getFeed(),
        kijiApi.getSaved(),
        kijiApi.getProfile(),
      ]);
      setDateLabel(feedRes.dateLabel);
      setCards(feedRes.cards);
      setTotalCount(feedRes.totalCount);
      setCompletedCount(feedRes.completedCount);
      setSavedItems(savedRes.items);
      setProfile(profileRes.profile);
      setSources(profileRes.sources);
    } catch {
      // Keep UI quiet; errors surface on explicit actions
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const handleSwipe = useCallback(
    async (article: ArticleCardDto, action: "save" | "skip") => {
      // Optimistic update
      setCards((prev) => prev.filter((c) => c.id !== article.id));
      setCompletedCount((prev) => prev + 1);
      setHistory((prev) => [...prev, { article, action }]);

      if (action === "save") {
        setSavedItems((prev) => {
          if (prev.some((item) => item.id === article.id)) return prev;
          return [
            { ...article, status: "saved", decidedAt: new Date().toISOString() },
            ...prev,
          ];
        });
      } else {
        setSavedItems((prev) => prev.filter((item) => item.id !== article.id));
      }

      try {
        const res = await kijiApi.swipeArticle(article.id, action);
        if (res.profileAutoUpdated) {
          const fresh = await kijiApi.getProfile();
          setProfile(fresh.profile);
        }
      } catch {
        // Reload authoritative state on failure
        void loadAll();
      }
    },
    [loadAll],
  );

  const handleUndo = useCallback(async () => {
    const last = history[history.length - 1];
    if (!last) return;

    setHistory((prev) => prev.slice(0, -1));
    setCards((prev) => [last.article, ...prev]);
    setCompletedCount((prev) => Math.max(0, prev - 1));
    if (last.action === "save") {
      setSavedItems((prev) =>
        prev.filter((item) => item.id !== last.article.id),
      );
    }

    try {
      await kijiApi.swipeArticle(last.article.id, "undo");
    } catch {
      void loadAll();
    }
  }, [history, loadAll]);

  const handleDeepNoteLoaded = useCallback(
    (articleId: string, note: ArticleDeepNote) => {
      const patch = (item: ArticleCardDto): ArticleCardDto =>
        item.id === articleId
          ? { ...item, hasDeepNote: true, deepNote: note }
          : item;

      setCards((prev) => prev.map(patch));
      setSavedItems((prev) => prev.map(patch));
      setSheetArticle((prev) => (prev ? patch(prev) : null));
      setReaderArticle((prev) => (prev ? patch(prev) : null));
    },
    [],
  );

  const handleTitleTranslated = useCallback(
    (articleId: string, nextTitleJa: string) => {
      const patch = (item: ArticleCardDto): ArticleCardDto =>
        item.id === articleId ? { ...item, titleJa: nextTitleJa } : item;

      setCards((prev) => prev.map(patch));
      setSavedItems((prev) => prev.map(patch));
      setSheetArticle((prev) => (prev ? patch(prev) : null));
      setReaderArticle((prev) => (prev ? patch(prev) : null));
    },
    [],
  );

  const handleSaveProfile = useCallback(async (interestText: string) => {
    const res = await kijiApi.updateProfile(interestText);
    setProfile(res.profile);
  }, []);

  const handleToggleSource = useCallback(async (id: string, enabled: boolean) => {
    setSources((prev) =>
      prev.map((s) => (s.id === id ? { ...s, enabled } : s)),
    );
    try {
      const res = await kijiApi.toggleSource(id, enabled);
      setSources(res.sources);
    } catch {
      const fresh = await kijiApi.getProfile();
      setSources(fresh.sources);
    }
  }, []);

  const handleCollectNow = useCallback(async () => {
    if (collecting) return;
    setCollecting(true);
    setCollectMessage(null);
    try {
      const result = await kijiApi.triggerCollect();
      setCollectMessage(
        result.insertedCount > 0
          ? `${result.insertedCount}件を追加しました`
          : "新しい記事はありませんでした",
      );
      await loadAll();
    } catch (err) {
      setCollectMessage(
        err instanceof Error ? err.message : "取得に失敗しました",
      );
    } finally {
      setCollecting(false);
    }
  }, [collecting, loadAll]);

  // Keyboard shortcuts (PC): Left = Skip, Right = Save, Esc = Close overlays
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tagName = (e.target as HTMLElement | null)?.tagName;
      if (tagName === "TEXTAREA" || tagName === "INPUT") return;

      if (e.key === "Escape") {
        if (readerArticle) {
          setReaderArticle(null);
        } else if (sheetArticle) {
          setSheetArticle(null);
        }
        return;
      }

      if (tab !== "feed" || sheetArticle || readerArticle) return;
      const top = cards[0];
      if (!top) return;

      if (e.key === "ArrowRight") {
        e.preventDefault();
        void handleSwipe(top, "save");
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        void handleSwipe(top, "skip");
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [tab, cards, sheetArticle, readerArticle, handleSwipe]);

  const headerTitle =
    tab === "feed" ? dateLabel : tab === "saved" ? "保存した記事" : "設定";

  const headerMeta =
    tab === "feed"
      ? cards.length > 0
        ? `${completedCount + 1} / ${Math.max(totalCount, completedCount + cards.length)}`
        : totalCount > 0
          ? "完了"
          : "0"
      : tab === "saved"
        ? `${savedItems.length}件`
        : profile?.lastCollectedAt
          ? `更新 ${formatJstTime(profile.lastCollectedAt)}`
          : "—";

  return (
    <div className="kiji-shell">
      <div className="app">
        <header className="topbar">
          <div className="topbar-title">{headerTitle}</div>
          <div className="topbar-right">
            {tab === "feed" && history.length > 0 && (
              <button
                type="button"
                className="topbar-undo"
                onClick={() => void handleUndo()}
                aria-label="直前のスワイプを戻す"
              >
                戻す
              </button>
            )}
            <div className="topbar-meta">{headerMeta}</div>
          </div>
        </header>

        {tab === "feed" && (
          <FeedScreen
            cards={cards}
            loading={loading}
            collecting={collecting}
            onSwipe={handleSwipe}
            onSelectCard={setSheetArticle}
            onCollectNow={handleCollectNow}
          />
        )}

        {tab === "saved" && (
          <SavedScreen
            items={savedItems}
            loading={loading}
            onSelect={setSheetArticle}
          />
        )}

        {tab === "profile" && (
          <ProfileScreen
            profile={profile}
            sources={sources}
            collecting={collecting}
            collectMessage={collectMessage}
            onSaveProfile={handleSaveProfile}
            onToggleSource={handleToggleSource}
            onCollectNow={handleCollectNow}
          />
        )}

        <DetailSheet
          article={sheetArticle}
          onClose={() => setSheetArticle(null)}
          onOpenReader={(article) => {
            setSheetArticle(null);
            setReaderArticle(article);
          }}
          onDeepNoteLoaded={handleDeepNoteLoaded}
        />

        {readerArticle && (
          <ReaderView
            article={readerArticle}
            onClose={() => setReaderArticle(null)}
            onDecision={(article, action) => {
              setReaderArticle(null);
              void handleSwipe(article, action);
            }}
            onTitleTranslated={handleTitleTranslated}
          />
        )}

        <nav className="nav" aria-label="ナビゲーション">
          <button
            type="button"
            className={`nav-btn${tab === "feed" ? " active" : ""}`}
            onClick={() => setTab("feed")}
          >
            <Newspaper size={20} strokeWidth={1.75} />
            <span>今日</span>
          </button>
          <button
            type="button"
            className={`nav-btn${tab === "saved" ? " active" : ""}`}
            onClick={() => setTab("saved")}
          >
            <Bookmark size={20} strokeWidth={1.75} />
            <span>保存</span>
          </button>
          <button
            type="button"
            className={`nav-btn${tab === "profile" ? " active" : ""}`}
            onClick={() => setTab("profile")}
          >
            <SlidersHorizontal size={20} strokeWidth={1.75} />
            <span>設定</span>
          </button>
        </nav>
      </div>
    </div>
  );
}
