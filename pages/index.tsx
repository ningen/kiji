import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatHeaderDate } from "../src/shared/time";
import type {
  ArticleCardDto,
  ArticleDeepNote,
  InterestPreferences,
  ProfileDto,
  SourceDto,
  TagWeightDto,
} from "../src/shared/types";
import { FeedScreen } from "../src/ui/components/FeedScreen";
import { ReaderView } from "../src/ui/components/ReaderView";
import { SavedScreen } from "../src/ui/components/SavedScreen";
import { SubscriptionsScreen } from "../src/ui/components/SubscriptionsScreen";
import { kijiApi } from "../src/ui/lib/api";
import "../src/ui/styles/app.css";

type TabId = "feed" | "saved" | "subscriptions";

export default function IndexPage() {
  const [tab, setTab] = useState<TabId>("feed");
  const [dateLabel, setDateLabel] = useState<string>(() => formatHeaderDate());
  const [cards, setCards] = useState<ArticleCardDto[]>([]);
  const [totalCount, setTotalCount] = useState(0);
  const [completedCount, setCompletedCount] = useState(0);
  const [savedItems, setSavedItems] = useState<ArticleCardDto[]>([]);
  const [profile, setProfile] = useState<ProfileDto | null>(null);
  const [sources, setSources] = useState<SourceDto[]>([]);
  const [tagWeights, setTagWeights] = useState<TagWeightDto[]>([]);

  // Skip undo toast
  const [undoItem, setUndoItem] = useState<{
    article: ArticleCardDto;
    action: "save" | "skip";
  } | null>(null);
  const undoTimerRef = useRef<number | null>(null);

  const [loading, setLoading] = useState(true);
  const [collecting, setCollecting] = useState(false);
  const [collectMessage, setCollectMessage] = useState<string | null>(null);

  // Fullscreen Reader for Saved tab
  const [readerArticle, setReaderArticle] = useState<ArticleCardDto | null>(
    null,
  );

  const savedIds = useMemo(
    () => new Set(savedItems.map((item) => item.id)),
    [savedItems],
  );

  const translateEnglishByDefault =
    profile?.preferences.translateEnglishByDefault ?? true;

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
      setTagWeights(profileRes.tagWeights);
    } catch {
      // Keep UI quiet; errors surface on explicit actions
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  const showUndoToast = useCallback(
    (article: ArticleCardDto, action: "save" | "skip") => {
      if (undoTimerRef.current) {
        window.clearTimeout(undoTimerRef.current);
      }
      setUndoItem({ article, action });
      undoTimerRef.current = window.setTimeout(() => {
        setUndoItem(null);
      }, 4500);
    },
    [],
  );

  const handleSwipe = useCallback(
    async (article: ArticleCardDto, action: "save" | "skip") => {
      setCards((prev) => prev.filter((c) => c.id !== article.id));
      setCompletedCount((prev) => prev + 1);

      if (action === "save") {
        setSavedItems((prev) => {
          if (prev.some((item) => item.id === article.id)) return prev;
          return [
            {
              ...article,
              status: "saved",
              isRead: false,
              decidedAt: new Date().toISOString(),
            },
            ...prev,
          ];
        });
      } else {
        setSavedItems((prev) => prev.filter((item) => item.id !== article.id));
        showUndoToast(article, "skip");
      }

      try {
        const res = await kijiApi.swipeArticle(article.id, action);
        if (res.profileAutoUpdated) {
          const fresh = await kijiApi.getProfile();
          setProfile(fresh.profile);
          setTagWeights(fresh.tagWeights);
        }
      } catch {
        void loadAll();
      }
    },
    [loadAll, showUndoToast],
  );

  // Save while staying inside inline reader (marks saved without advancing yet)
  const handleSaveInline = useCallback(
    async (article: ArticleCardDto) => {
      const alreadySaved = savedIds.has(article.id);
      if (alreadySaved) {
        setSavedItems((prev) => prev.filter((item) => item.id !== article.id));
        try {
          await kijiApi.swipeArticle(article.id, "undo");
        } catch {
          void loadAll();
        }
        return;
      }

      setSavedItems((prev) => [
        {
          ...article,
          status: "saved",
          isRead: false,
          decidedAt: new Date().toISOString(),
        },
        ...prev,
      ]);
      try {
        await kijiApi.swipeArticle(article.id, "save");
      } catch {
        void loadAll();
      }
    },
    [savedIds, loadAll],
  );

  const handleUndoSkip = useCallback(async () => {
    if (!undoItem) return;
    if (undoTimerRef.current) {
      window.clearTimeout(undoTimerRef.current);
    }
    const target = undoItem;
    setUndoItem(null);
    setCards((prev) => [target.article, ...prev]);
    setCompletedCount((prev) => Math.max(0, prev - 1));

    try {
      await kijiApi.swipeArticle(target.article.id, "undo");
    } catch {
      void loadAll();
    }
  }, [undoItem, loadAll]);

  const handleJumpToArticle = useCallback((articleId: string) => {
    setCards((prev) => {
      const idx = prev.findIndex((c) => c.id === articleId);
      if (idx <= 0) return prev;
      const target = prev[idx]!;
      return [target, ...prev.slice(0, idx), ...prev.slice(idx + 1)];
    });
  }, []);

  const handleToggleSavedRead = useCallback(
    async (article: ArticleCardDto) => {
      const nextRead = !article.isRead;
      setSavedItems((prev) =>
        prev.map((item) =>
          item.id === article.id ? { ...item, isRead: nextRead } : item,
        ),
      );
      setReaderArticle((prev) =>
        prev && prev.id === article.id ? { ...prev, isRead: nextRead } : prev,
      );
      try {
        await kijiApi.swipeArticle(
          article.id,
          nextRead ? "mark_read" : "mark_unread",
        );
      } catch {
        void loadAll();
      }
    },
    [loadAll],
  );

  const handleUnsaveArticle = useCallback(
    async (article: ArticleCardDto) => {
      setReaderArticle(null);
      setSavedItems((prev) => prev.filter((item) => item.id !== article.id));
      try {
        await kijiApi.swipeArticle(article.id, "unsave");
      } catch {
        void loadAll();
      }
    },
    [loadAll],
  );

  const handleDeepNoteLoaded = useCallback(
    (articleId: string, note: ArticleDeepNote) => {
      const patch = (item: ArticleCardDto): ArticleCardDto =>
        item.id === articleId
          ? { ...item, hasDeepNote: true, deepNote: note }
          : item;

      setCards((prev) => prev.map(patch));
      setSavedItems((prev) => prev.map(patch));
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
      setReaderArticle((prev) => (prev ? patch(prev) : null));
    },
    [],
  );

  const handleUpdatePreferences = useCallback(
    async (nextPrefs: InterestPreferences) => {
      setProfile((prev) => (prev ? { ...prev, preferences: nextPrefs } : prev));
      try {
        const res = await kijiApi.updatePreferences(nextPrefs);
        setProfile(res.profile);
        setTagWeights(res.tagWeights);
      } catch {
        void loadAll();
      }
    },
    [loadAll],
  );

  const handleTagAction = useCallback(
    async (params: {
      action: "pin" | "unpin" | "reset" | "mute" | "reset_all";
      tag?: string;
    }) => {
      try {
        const res = await kijiApi.updateTagAction(params);
        setProfile(res.profile);
        setTagWeights(res.tagWeights);
      } catch {
        void loadAll();
      }
    },
    [loadAll],
  );

  const handleSourcesChanged = useCallback(
    (nextSources: SourceDto[], reloadFeed = false) => {
      setSources(nextSources);
      if (reloadFeed) {
        void loadAll();
      }
    },
    [loadAll],
  );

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

  // Keyboard shortcuts (PC): Left = Skip, Right = Save, Esc = Close saved reader
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tagName = (e.target as HTMLElement | null)?.tagName;
      if (tagName === "TEXTAREA" || tagName === "INPUT") return;

      if (e.key === "Escape" && readerArticle) {
        setReaderArticle(null);
        return;
      }

      if (tab !== "feed" || readerArticle) return;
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
  }, [tab, cards, readerArticle, handleSwipe]);

  return (
    <div className="kiji-shell">
      <div className="app">
        {tab === "feed" && (
          <FeedScreen
            dateLabel={dateLabel}
            cards={cards}
            totalCount={totalCount}
            completedCount={completedCount}
            loading={loading}
            collecting={collecting}
            translateEnglishByDefault={translateEnglishByDefault}
            savedIds={savedIds}
            onSwipe={handleSwipe}
            onSaveInline={handleSaveInline}
            onJumpToArticle={handleJumpToArticle}
            onCollectNow={handleCollectNow}
            onGoToSaved={() => setTab("saved")}
            onTitleTranslated={handleTitleTranslated}
            onDeepNoteLoaded={handleDeepNoteLoaded}
            onTagWeightsUpdated={setTagWeights}
          />
        )}

        {tab === "saved" && (
          <SavedScreen
            items={savedItems}
            loading={loading}
            onOpenReader={setReaderArticle}
          />
        )}

        {tab === "subscriptions" && (
          <SubscriptionsScreen
            profile={profile}
            sources={sources}
            tagWeights={tagWeights}
            collecting={collecting}
            collectMessage={collectMessage}
            onUpdatePreferences={handleUpdatePreferences}
            onTagAction={handleTagAction}
            onSourcesChanged={handleSourcesChanged}
            onCollectNow={handleCollectNow}
          />
        )}

        {readerArticle && (
          <ReaderView
            article={readerArticle}
            translateEnglishByDefault={translateEnglishByDefault}
            onClose={() => setReaderArticle(null)}
            onToggleRead={(art) => void handleToggleSavedRead(art)}
            onUnsave={(art) => void handleUnsaveArticle(art)}
            onTitleTranslated={handleTitleTranslated}
            onDeepNoteLoaded={handleDeepNoteLoaded}
            onTagWeightsUpdated={setTagWeights}
          />
        )}

        {undoItem && (
          <div className="undo-toast" role="status" aria-live="polite">
            <span>スキップしました</span>
            <button
              type="button"
              className="undo-toast-btn"
              onClick={() => void handleUndoSkip()}
            >
              元に戻す
            </button>
          </div>
        )}

        <nav className="nav" aria-label="ナビゲーション">
          <button
            type="button"
            className={`nav-btn${tab === "feed" ? " active" : ""}`}
            onClick={() => setTab("feed")}
          >
            <span>今日</span>
            <span className="nav-dot" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`nav-btn${tab === "saved" ? " active" : ""}`}
            onClick={() => setTab("saved")}
          >
            <span>保存</span>
            <span className="nav-dot" aria-hidden="true" />
          </button>
          <button
            type="button"
            className={`nav-btn${tab === "subscriptions" ? " active" : ""}`}
            onClick={() => setTab("subscriptions")}
          >
            <span>購読・興味</span>
            <span className="nav-dot" aria-hidden="true" />
          </button>
        </nav>
      </div>
    </div>
  );
}
