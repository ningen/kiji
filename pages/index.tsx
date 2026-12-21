import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { formatHeaderDate, formatJstDateKey } from "../src/shared/time";
import type {
  ArticleCardDto,
  ArticleDeepNote,
  InterestPreferences,
  ProfileDto,
  SourceDto,
  TagWeightDto,
} from "../src/shared/types";
import type { DigestDto } from "../src/shared/digest";
import { DigestScreen } from "../src/ui/components/DigestScreen";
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
  const [digest, setDigest] = useState<DigestDto | null>(null);
  const [todayKey, setTodayKey] = useState<string>(() => formatJstDateKey());
  const [savedUnreadCount, setSavedUnreadCount] = useState(0);
  const [digestOpen, setDigestOpen] = useState(false);
  const [digestGenerating, setDigestGenerating] = useState(false);
  const [digestError, setDigestError] = useState<string | null>(null);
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
      const [feedRes, savedRes, profileRes, digestRes] = await Promise.all([
        kijiApi.getFeed(),
        kijiApi.getSaved(),
        kijiApi.getProfile(),
        kijiApi.getDigest(),
      ]);
      setDateLabel(feedRes.dateLabel);
      setCards(feedRes.cards);
      setTotalCount(feedRes.totalCount);
      setCompletedCount(feedRes.completedCount);
      setSavedItems(savedRes.items);
      setDigest(digestRes.digest);
      setTodayKey(digestRes.todayKey);
      setSavedUnreadCount(digestRes.savedUnreadCount);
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
        if (!article.isRead) {
          setSavedUnreadCount((prev) => prev + 1);
        }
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
        if (!article.isRead) {
          setSavedUnreadCount((prev) => Math.max(0, prev - 1));
        }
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
      if (!article.isRead) {
        setSavedUnreadCount((prev) => prev + 1);
      }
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
      setDigest((prev) => {
        if (!prev) return prev;
        const items = prev.items.map((item) =>
          item.articleId === article.id
            ? { ...item, isRead: nextRead }
            : item,
        );
        return {
          ...prev,
          items,
          checkedCount: items.filter((item) => item.isRead).length,
        };
      });
      setSavedUnreadCount((prev) =>
        Math.max(0, prev + (nextRead ? -1 : 1)),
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
      if (!article.isRead) {
        setSavedUnreadCount((prev) => Math.max(0, prev - 1));
      }
      try {
        await kijiApi.swipeArticle(article.id, "unsave");
      } catch {
        void loadAll();
      }
    },
    [loadAll],
  );

  const handleSetDigestRead = useCallback(
    async (articleIds: string[], read: boolean) => {
      if (articleIds.length === 0) return;
      const idSet = new Set(articleIds);
      setDigest((prev) => {
        if (!prev) return prev;
        const items = prev.items.map((item) =>
          idSet.has(item.articleId) ? { ...item, isRead: read } : item,
        );
        return {
          ...prev,
          items,
          checkedCount: items.filter((item) => item.isRead).length,
        };
      });
      setSavedItems((prev) =>
        prev.map((item) =>
          idSet.has(item.id) ? { ...item, isRead: read } : item,
        ),
      );
      try {
        await kijiApi.setDigestRead(articleIds, read);
        const fresh = await kijiApi.getDigest();
        setDigest(fresh.digest);
        setSavedUnreadCount(fresh.savedUnreadCount);
        setTodayKey(fresh.todayKey);
        setDigestError(null);
      } catch (err) {
        setDigestError(
          err instanceof Error ? err.message : "読了状態の更新に失敗しました",
        );
        void loadAll();
      }
    },
    [loadAll],
  );

  const handleGenerateDigest = useCallback(async () => {
    if (digestGenerating) return;
    setDigestGenerating(true);
    setDigestError(null);
    try {
      await kijiApi.generateDigest();
      const fresh = await kijiApi.getDigest();
      setDigest(fresh.digest);
      setSavedUnreadCount(fresh.savedUnreadCount);
      setTodayKey(fresh.todayKey);
    } catch (err) {
      setDigestError(
        err instanceof Error ? err.message : "まとめ号の生成に失敗しました",
      );
    } finally {
      setDigestGenerating(false);
    }
  }, [digestGenerating]);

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

      if (e.key === "Escape" && digestOpen) {
        setDigestOpen(false);
        return;
      }

      if (e.key === "Escape" && readerArticle) {
        setReaderArticle(null);
        return;
      }

      if (tab !== "feed" || readerArticle || digestOpen) return;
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
  }, [tab, cards, readerArticle, digestOpen, handleSwipe]);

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
            digest={digest}
            savedUnreadCount={savedUnreadCount}
            digestGenerating={digestGenerating}
            digestError={digestError}
            onOpenReader={setReaderArticle}
            onOpenDigest={() => {
              setDigestError(null);
              setDigestOpen(true);
            }}
            onGenerateDigest={() => void handleGenerateDigest()}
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

        {digestOpen && (
          <DigestScreen
            digest={digest}
            todayKey={todayKey}
            savedUnreadCount={savedUnreadCount}
            generating={digestGenerating}
            error={digestError}
            onClose={() => setDigestOpen(false)}
            onRegenerate={() => void handleGenerateDigest()}
            onSetRead={handleSetDigestRead}
            onGoFeed={() => {
              setDigestOpen(false);
              setTab("feed");
            }}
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
