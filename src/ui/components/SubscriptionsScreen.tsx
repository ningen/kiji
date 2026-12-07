import { useState } from "react";
import { formatJstTime, formatRelativeTime } from "../../shared/time";
import type {
  DiscoveredFeedDto,
  InterestPreferences,
  ProfileDto,
  SourceDeliveryMode,
  SourceDto,
  TagWeightDto,
  TopicLevel,
} from "../../shared/types";
import {
  createTopicId,
  PRESET_MUTED_SUGGESTIONS,
} from "../../features/personalization/preferences";
import { kijiApi } from "../lib/api";

interface SubscriptionsScreenProps {
  profile: ProfileDto | null;
  sources: SourceDto[];
  tagWeights: TagWeightDto[];
  collecting: boolean;
  collectMessage: string | null;
  onUpdatePreferences: (prefs: InterestPreferences) => Promise<void>;
  onTagAction: (params: {
    action: "pin" | "unpin" | "reset" | "mute" | "reset_all";
    tag?: string;
  }) => Promise<void>;
  onSourcesChanged: (sources: SourceDto[], reloadFeed?: boolean) => void;
  onCollectNow: () => void;
}

type SubTab = "sources" | "tuning";

function describeCustomSource(source: SourceDto): string {
  const parts: string[] = [];
  const host = (() => {
    try {
      return new URL(source.feedUrl || source.siteUrl || "").hostname;
    } catch {
      return "";
    }
  })();

  if (
    host.includes("hatenablog") ||
    host.includes("hateblo.jp") ||
    host.includes("hatenadiary")
  ) {
    parts.push("はてなブログ");
  }
  parts.push(
    source.deliveryMode === "always" ? "新着すべて表示" : "AI厳選に含める",
  );
  if (source.languageHint === "en") {
    parts.push("EN→JA");
  }
  if (source.lastFetchedAt) {
    parts.push(formatRelativeTime(source.lastFetchedAt));
  }
  return parts.join(" · ");
}

function buildFallbackLearningSummary(tagWeights: TagWeightDto[]): string {
  const top = tagWeights
    .filter((t) => t.weight > 0.5)
    .sort((a, b) => b.weight - a.weight)
    .slice(0, 2);
  if (top.length >= 2) {
    return `最近は「${top[0]!.tag}」と「${top[1]!.tag}」をよく保存しています。`;
  }
  if (top.length === 1) {
    return `最近は「${top[0]!.tag}」の記事をよく保存しています。`;
  }
  return "記事の保存やスキップを重ねると、ここに最近の読書傾向が静かに記録されます。";
}

export function SubscriptionsScreen({
  profile,
  sources,
  tagWeights,
  collecting,
  collectMessage,
  onUpdatePreferences,
  onTagAction,
  onSourcesChanged,
  onCollectNow,
}: SubscriptionsScreenProps) {
  const [subTab, setSubTab] = useState<SubTab>("sources");
  const [learningLogOpen, setLearningLogOpen] = useState(false);

  // Add Blog Sheet state
  const [addSheetOpen, setAddSheetOpen] = useState(false);
  const [urlInput, setUrlInput] = useState("");
  const [discovering, setDiscovering] = useState(false);
  const [discoverError, setDiscoverError] = useState<string | null>(null);
  const [discovered, setDiscovered] = useState<DiscoveredFeedDto | null>(null);
  const [customName, setCustomName] = useState("");
  const [deliveryMode, setDeliveryMode] =
    useState<SourceDeliveryMode>("always");
  const [subscribing, setSubscribing] = useState(false);

  // Inline custom source edit & retry state
  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [editMode, setEditMode] = useState<SourceDeliveryMode>("always");
  const [retryingId, setRetryingId] = useState<string | null>(null);

  // Interest tuning inline add states
  const [addingTopic, setAddingTopic] = useState(false);
  const [newTopicLabel, setNewTopicLabel] = useState("");
  const [addingBoost, setAddingBoost] = useState(false);
  const [newBoostKeyword, setNewBoostKeyword] = useState("");
  const [addingMuted, setAddingMuted] = useState(false);
  const [newMutedTopic, setNewMutedTopic] = useState("");

  const customSources = sources.filter((s) => s.isCustom);
  const presetSources = sources.filter((s) => !s.isCustom);
  const prefs = profile?.preferences ?? null;

  const openAddSheet = () => {
    setUrlInput("");
    setDiscoverError(null);
    setDiscovered(null);
    setCustomName("");
    setDeliveryMode("always");
    setAddSheetOpen(true);
  };

  const handleDiscover = async () => {
    const trimmed = urlInput.trim();
    if (!trimmed || discovering) return;
    setDiscovering(true);
    setDiscoverError(null);
    setDiscovered(null);
    try {
      const res = await kijiApi.discoverSource(trimmed);
      setDiscovered(res);
      setCustomName(res.siteName);
      setDeliveryMode("always");
    } catch (err) {
      setDiscoverError(
        err instanceof Error
          ? err.message
          : "RSS フィードを検出できませんでした",
      );
    } finally {
      setDiscovering(false);
    }
  };

  const handleSubscribe = async () => {
    if (!discovered || subscribing) return;
    setSubscribing(true);
    setDiscoverError(null);
    try {
      const res = await kijiApi.addCustomSource({
        name: customName.trim() || discovered.siteName,
        feedUrl: discovered.feedUrl,
        siteUrl: discovered.siteUrl,
        deliveryMode,
        languageHint: discovered.languageHint,
      });
      onSourcesChanged(res.sources, true);
      setAddSheetOpen(false);
    } catch (err) {
      setDiscoverError(
        err instanceof Error ? err.message : "購読の登録に失敗しました",
      );
    } finally {
      setSubscribing(false);
    }
  };

  const handleToggleSource = async (source: SourceDto) => {
    const nextEnabled = !source.enabled;
    onSourcesChanged(
      sources.map((s) =>
        s.id === source.id ? { ...s, enabled: nextEnabled } : s,
      ),
    );
    try {
      const res = await kijiApi.updateSource(source.id, {
        enabled: nextEnabled,
      });
      onSourcesChanged(res.sources);
    } catch {
      onSourcesChanged(sources);
    }
  };

  const handleRetrySource = async (sourceId: string) => {
    if (retryingId) return;
    setRetryingId(sourceId);
    try {
      const res = await kijiApi.retrySource(sourceId);
      onSourcesChanged(res.sources, res.insertedCount > 0);
    } catch {
      // keep existing state
    } finally {
      setRetryingId(null);
    }
  };

  const handleSaveEditSource = async (sourceId: string) => {
    const trimmed = editName.trim();
    if (!trimmed) return;
    try {
      const res = await kijiApi.updateSource(sourceId, {
        name: trimmed,
        deliveryMode: editMode,
      });
      onSourcesChanged(res.sources);
      setEditingSourceId(null);
    } catch {
      // ignore
    }
  };

  const handleDeleteSource = async (sourceId: string) => {
    try {
      const res = await kijiApi.deleteSource(sourceId);
      onSourcesChanged(res.sources);
      setEditingSourceId(null);
    } catch {
      // ignore
    }
  };

  // Interest Preferences updaters
  const commitPrefs = (next: InterestPreferences) => {
    void onUpdatePreferences(next);
  };

  const handleTopicLevelChange = (topicId: string, level: TopicLevel) => {
    if (!prefs) return;
    commitPrefs({
      ...prefs,
      topics: prefs.topics.map((t) =>
        t.id === topicId ? { ...t, level } : t,
      ),
    });
  };

  const handleAddTopic = () => {
    if (!prefs) return;
    const label = newTopicLabel.trim();
    if (!label) return;
    commitPrefs({
      ...prefs,
      topics: [
        ...prefs.topics,
        { id: createTopicId(label), label, level: "high" },
      ],
    });
    setNewTopicLabel("");
    setAddingTopic(false);
  };

  const handleRemoveTopic = (topicId: string) => {
    if (!prefs) return;
    commitPrefs({
      ...prefs,
      topics: prefs.topics.filter((t) => t.id !== topicId),
    });
  };

  const handleAddBoostKeyword = () => {
    if (!prefs) return;
    const kw = newBoostKeyword.trim().replace(/^#+/, "");
    if (!kw) return;
    commitPrefs({
      ...prefs,
      boostKeywords: [...prefs.boostKeywords, kw],
    });
    setNewBoostKeyword("");
    setAddingBoost(false);
  };

  const handleRemoveBoostKeyword = (kw: string) => {
    if (!prefs) return;
    commitPrefs({
      ...prefs,
      boostKeywords: prefs.boostKeywords.filter((k) => k !== kw),
    });
  };

  const handleAddMutedTopic = (raw?: string) => {
    if (!prefs) return;
    const term = (raw ?? newMutedTopic).trim();
    if (!term) return;
    commitPrefs({
      ...prefs,
      mutedTopics: [...prefs.mutedTopics, term],
    });
    if (!raw) {
      setNewMutedTopic("");
      setAddingMuted(false);
    }
  };

  const handleRemoveMutedTopic = (term: string) => {
    if (!prefs) return;
    commitPrefs({
      ...prefs,
      mutedTopics: prefs.mutedTopics.filter((m) => m !== term),
    });
  };

  // Learning Log Overlay View (matches right phone of kiji-mock-interest-profile.png)
  if (learningLogOpen && prefs) {
    const positiveTags = tagWeights
      .filter((t) => t.weight > 0)
      .sort((a, b) => b.weight - a.weight)
      .slice(0, 8);
    const negativeTags = tagWeights
      .filter((t) => t.weight < 0)
      .sort((a, b) => a.weight - b.weight)
      .slice(0, 6);
    const maxAbs = Math.max(
      1,
      ...tagWeights.map((t) => Math.abs(t.weight)),
    );
    const summaryText =
      profile?.learningSummary?.trim() ||
      buildFallbackLearningSummary(tagWeights);

    return (
      <section className="full-sheet" aria-label="最近の学習傾向">
        <header className="sheet-topbar sheet-topbar--split">
          <button
            type="button"
            className="text-link"
            onClick={() => setLearningLogOpen(false)}
          >
            ← 興味チューニング
          </button>
          <span className="sheet-topbar-title">最近の学習傾向</span>
        </header>

        <div className="scroll-area">
          <p className="learning-hero">{summaryText}</p>
          <p className="learning-caption">直近30件の読書・保存履歴から自動推定</p>

          <div className="section-block">
            <div className="section-head">
              <span className="section-label">よく保存しているタグ</span>
              {tagWeights.length > 0 && (
                <button
                  type="button"
                  className="text-link"
                  style={{ minHeight: 32, padding: 0, fontSize: 12 }}
                  onClick={() => void onTagAction({ action: "reset_all" })}
                >
                  リセット
                </button>
              )}
            </div>

            {positiveTags.length === 0 ? (
              <p className="subtle-note">まだ保存傾向のデータがありません。</p>
            ) : (
              positiveTags.map((item) => {
                const pct = Math.min(
                  100,
                  Math.max(12, Math.round((Math.abs(item.weight) / maxAbs) * 100)),
                );
                return (
                  <div key={item.tag} className="tag-stat-row">
                    <div className="tag-stat-left">
                      <div className="tag-stat-name">{item.tag}</div>
                      <div className="tag-bar-wrap">
                        <div className="tag-bar-track">
                          <div
                            className="tag-bar-fill tag-bar-fill--pos"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="tag-stat-val">
                          +{item.weight.toFixed(1)}
                        </span>
                      </div>
                    </div>
                    <div className="tag-stat-actions">
                      <button
                        type="button"
                        className={`tag-action-btn${item.pinned ? " tag-action-btn--pinned" : ""}`}
                        onClick={() =>
                          void onTagAction({
                            action: item.pinned ? "unpin" : "pin",
                            tag: item.tag,
                          })
                        }
                      >
                        {item.pinned ? "固定済" : "固定"}
                      </button>
                      <button
                        type="button"
                        className="tag-action-btn"
                        onClick={() =>
                          void onTagAction({ action: "reset", tag: item.tag })
                        }
                      >
                        戻す
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="section-block">
            <div className="section-head">
              <span className="section-label">スキップ傾向が強いタグ</span>
            </div>

            {negativeTags.length === 0 ? (
              <p className="subtle-note">スキップ傾向が強いタグはまだありません。</p>
            ) : (
              negativeTags.map((item) => {
                const pct = Math.min(
                  100,
                  Math.max(12, Math.round((Math.abs(item.weight) / maxAbs) * 100)),
                );
                return (
                  <div key={item.tag} className="tag-stat-row">
                    <div className="tag-stat-left">
                      <div className="tag-stat-name">{item.tag}</div>
                      <div className="tag-bar-wrap">
                        <div className="tag-bar-track">
                          <div
                            className="tag-bar-fill tag-bar-fill--neg"
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="tag-stat-val">
                          {item.weight.toFixed(1)}
                        </span>
                      </div>
                    </div>
                    <div className="tag-stat-actions">
                      <button
                        type="button"
                        className="tag-action-btn tag-action-btn--mute"
                        onClick={() =>
                          void onTagAction({ action: "mute", tag: item.tag })
                        }
                      >
                        ミュートへ
                      </button>
                      <button
                        type="button"
                        className="tag-action-btn"
                        onClick={() =>
                          void onTagAction({ action: "reset", tag: item.tag })
                        }
                      >
                        戻す
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <div className="section-block">
            <div className="section-head">
              <span className="section-label">記事の深さ・トーン</span>
            </div>

            <div className="pref-toggle-row">
              <span>一次情報・設計トレードオフ重視</span>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.depthPreference === "deep_primary"}
                className={`toggle-switch${prefs.depthPreference === "deep_primary" ? " on" : ""}`}
                onClick={() =>
                  commitPrefs({
                    ...prefs,
                    depthPreference:
                      prefs.depthPreference === "deep_primary"
                        ? "balanced"
                        : "deep_primary",
                  })
                }
              />
            </div>

            <div className="pref-toggle-row">
              <span>海外記事は日本語タイトル・本文で表示</span>
              <button
                type="button"
                role="switch"
                aria-checked={prefs.translateEnglishByDefault}
                className={`toggle-switch${prefs.translateEnglishByDefault ? " on" : ""}`}
                onClick={() =>
                  commitPrefs({
                    ...prefs,
                    translateEnglishByDefault: !prefs.translateEnglishByDefault,
                  })
                }
              />
            </div>
          </div>
        </div>
      </section>
    );
  }

  return (
    <section className="screen" aria-label="購読と興味">
      <header className="topbar">
        <h1 className="topbar-title">購読と興味</h1>
        {subTab === "sources" ? (
          <button
            type="button"
            className="text-link text-link--accent"
            onClick={openAddSheet}
          >
            ＋ ブログを追加
          </button>
        ) : (
          <button
            type="button"
            className="text-link"
            onClick={() => setLearningLogOpen(true)}
          >
            学習ログ →
          </button>
        )}
      </header>

      <div className="subtabs" role="tablist" aria-label="購読と興味の切替">
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "sources"}
          className={`subtab-btn${subTab === "sources" ? " active" : ""}`}
          onClick={() => setSubTab("sources")}
        >
          購読ソース
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={subTab === "tuning"}
          className={`subtab-btn${subTab === "tuning" ? " active" : ""}`}
          onClick={() => setSubTab("tuning")}
        >
          興味チューニング
        </button>
      </div>

      {subTab === "sources" ? (
        <div className="scroll-area">
          {/* Custom Personal Blogs */}
          <div className="section-block">
            <div className="section-head">
              <span className="section-label">
                購読ブログ ({customSources.length})
              </span>
              <span className="section-hint">新着を優先表示</span>
            </div>

            {customSources.length === 0 ? (
              <p className="subtle-note">
                個人ブログやはてなブログの URL を追加すると、AI足切りなしで新着を「今日」に届けます。
              </p>
            ) : (
              customSources.map((src) => {
                const isEditing = editingSourceId === src.id;
                // Add Blog / RSS Full-Screen Sheet (covers bottom nav cleanly)
  if (addSheetOpen) {
    return (
      <div className="full-sheet" role="dialog" aria-label="ブログ・RSSを追加">
        <header className="sheet-topbar">
          <button
            type="button"
            className="text-link"
            style={{ justifySelf: "start" }}
            onClick={() => setAddSheetOpen(false)}
          >
            キャンセル
          </button>
          <span className="sheet-topbar-title">ブログ・RSSを追加</span>
          <span />
        </header>

        <div className="scroll-area" style={{ paddingTop: 22 }}>
          <label
            htmlFor="rss-url-input"
            className="section-label"
            style={{ display: "block" }}
          >
            ブログのURL（はてなブログ・個人サイト対応）
          </label>

          <form
            className="underline-input-wrap"
            onSubmit={(e) => {
              e.preventDefault();
              void handleDiscover();
            }}
          >
            <input
              id="rss-url-input"
              type="url"
              inputMode="url"
              className="underline-input"
              placeholder="https://example.hatenablog.com"
              value={urlInput}
              onChange={(e) => setUrlInput(e.target.value)}
              autoFocus
            />
            <button
              type="submit"
              className="text-link text-link--accent"
              style={{ minHeight: 36, padding: "0 4px" }}
              disabled={discovering || !urlInput.trim()}
            >
              {discovering ? "検出中…" : "検出"}
            </button>
          </form>

          {discoverError && (
            <p className="discover-status discover-status--error">
              {discoverError}
            </p>
          )}

          {discovered && (
            <>
              <p className="discover-status">
                ✓ RSSフィードを自動検出しました（{discovered.detectedPathLabel}）
              </p>

              <div className="preview-block">
                <div className="preview-site-row">
                  <span className="preview-monogram" aria-hidden="true">
                    {(customName || discovered.siteName).slice(0, 1) || "記"}
                  </span>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <input
                      type="text"
                      className="underline-input preview-site-name"
                      style={{ padding: 0, width: "100%" }}
                      value={customName}
                      onChange={(e) => setCustomName(e.target.value)}
                      aria-label="ブログ表示名"
                    />
                    <div className="preview-site-meta">
                      {discovered.feedUrl.replace(/^https?:\/\//, "")} ·{" "}
                      {discovered.languageHint === "ja"
                        ? "日本語"
                        : "英語（日本語訳あり）"}
                    </div>
                  </div>
                </div>

                {discovered.previewArticles.length > 0 && (
                  <div style={{ marginTop: 18 }}>
                    <div className="section-label">最新の記事プレビュー</div>
                    <ul className="preview-articles">
                      {discovered.previewArticles.map((art) => (
                        <li key={art.url}>・{art.title}</li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>

              <div className="radio-group">
                <div className="section-label" style={{ marginBottom: 6 }}>
                  フィードへの出し方
                </div>

                <label className="radio-option">
                  <input
                    type="radio"
                    name="deliveryMode"
                    checked={deliveryMode === "always"}
                    onChange={() => setDeliveryMode("always")}
                  />
                  <div>
                    <div className="radio-title">
                      新着をすべて表示（個人ブログ向け）
                    </div>
                    <div className="radio-desc">
                      AIフィルタで落とさず、更新されたら確実に「今日」へ届ける
                    </div>
                  </div>
                </label>

                <label className="radio-option">
                  <input
                    type="radio"
                    name="deliveryMode"
                    checked={deliveryMode === "curated"}
                    onChange={() => setDeliveryMode("curated")}
                  />
                  <div>
                    <div className="radio-title">
                      AI厳選に含める（更新が多いメディア向け）
                    </div>
                    <div className="radio-desc">
                      興味プロファイルに合う記事だけを上位抽出する
                    </div>
                  </div>
                </label>
              </div>
            </>
          )}
        </div>

        <footer className="sheet-footer">
          <button
            type="button"
            className="solid-btn solid-btn--full"
            disabled={!discovered || subscribing}
            onClick={() => void handleSubscribe()}
          >
            {subscribing ? "登録中…" : "このブログを購読する"}
          </button>
        </footer>
      </div>
    );
  }

  return (
                  <div key={src.id}>
                    <div className="source-row">
                      <div className="source-row-main">
                        <button
                          type="button"
                          className="source-name-btn"
                          onClick={() => {
                            if (isEditing) {
                              setEditingSourceId(null);
                            } else {
                              setEditingSourceId(src.id);
                              setEditName(src.name);
                              setEditMode(src.deliveryMode);
                            }
                          }}
                        >
                          {src.name}
                        </button>
                        <div className="source-sub">
                          {src.lastError ? (
                            <>
                              <button
                                type="button"
                                className="source-retry-btn"
                                disabled={retryingId === src.id}
                                onClick={() => void handleRetrySource(src.id)}
                              >
                                {retryingId === src.id
                                  ? "再取得中…"
                                  : "取得失敗（再試行）"}
                              </button>
                              {src.languageHint === "en" && (
                                <span>· EN→JA</span>
                              )}
                            </>
                          ) : (
                            <span>{describeCustomSource(src)}</span>
                          )}
                        </div>
                      </div>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={src.enabled}
                        aria-label={`${src.name} の購読切替`}
                        className={`toggle-switch${src.enabled ? " on" : ""}`}
                        onClick={() => void handleToggleSource(src)}
                      />
                    </div>

                    {isEditing && (
                      <div className="source-edit-drawer">
                        <div className="inline-add-form" style={{ marginTop: 0 }}>
                          <input
                            type="text"
                            className="inline-add-input"
                            value={editName}
                            onChange={(e) => setEditName(e.target.value)}
                            aria-label="表示名"
                          />
                        </div>
                        <div style={{ display: "flex", gap: 14, flexWrap: "wrap" }}>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                            <input
                              type="radio"
                              checked={editMode === "always"}
                              onChange={() => setEditMode("always")}
                            />
                            新着すべて表示
                          </label>
                          <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                            <input
                              type="radio"
                              checked={editMode === "curated"}
                              onChange={() => setEditMode("curated")}
                            />
                            AI厳選に含める
                          </label>
                        </div>
                        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                          <div style={{ display: "flex", gap: 14 }}>
                            <button
                              type="button"
                              className="text-link text-link--accent"
                              style={{ minHeight: 36, padding: 0 }}
                              onClick={() => void handleSaveEditSource(src.id)}
                            >
                              保存
                            </button>
                            <button
                              type="button"
                              className="text-link"
                              style={{ minHeight: 36, padding: 0 }}
                              onClick={() => void handleRetrySource(src.id)}
                            >
                              今すぐ再取得
                            </button>
                          </div>
                          <button
                            type="button"
                            className="text-link text-link--error"
                            style={{ minHeight: 36, padding: 0 }}
                            onClick={() => void handleDeleteSource(src.id)}
                          >
                            削除
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>

          {/* Preset AI-Curated Sources */}
          <div className="section-block">
            <div className="section-head">
              <span className="section-label">プリセット（AI厳選）</span>
              <span className="section-hint">興味に合わせて抽出</span>
            </div>

            {presetSources.map((src) => (
              <div key={src.id} className="source-row">
                <div className="source-row-main">
                  <div className="source-name-static">{src.name}</div>
                  <div className="source-sub">
                    <span>{src.subtitle || src.kind}</span>
                  </div>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={src.enabled}
                  aria-label={`${src.name} の切替`}
                  className={`toggle-switch${src.enabled ? " on" : ""}`}
                  onClick={() => void handleToggleSource(src)}
                />
              </div>
            ))}
          </div>

          {/* Quiet manual collection footer */}
          <div className="section-block" style={{ paddingTop: 12, borderTop: "1px solid var(--hairline)" }}>
            <div className="section-head">
              <span className="section-hint">
                最終取得：
                {profile?.lastCollectedAt
                  ? formatJstTime(profile.lastCollectedAt)
                  : "未取得"}
              </span>
              <button
                type="button"
                className="text-link text-link--accent text-link--underline"
                style={{ minHeight: 36, padding: 0 }}
                disabled={collecting}
                onClick={onCollectNow}
              >
                {collecting ? "取得中…" : "今すぐ最新を取得"}
              </button>
            </div>
            {collectMessage && (
              <p className="subtle-note" style={{ marginTop: 4 }}>
                {collectMessage}
              </p>
            )}
          </div>
        </div>
      ) : (
        /* Interest Tuning Sub-tab (non-textarea) */
        <div className="scroll-area">
          <p className="tuning-lead">
            記事の保存・スキップから自動で精度が上がります。軸だけここで微調整できます。
          </p>

          {prefs && (
            <>
              {/* Topics with 3-level control */}
              <div className="section-block" style={{ marginTop: 0 }}>
                <div className="section-head">
                  <span className="section-label">関心テーマ</span>
                  <button
                    type="button"
                    className="text-link text-link--accent"
                    style={{ minHeight: 34, padding: 0, fontSize: 12.5 }}
                    onClick={() => setAddingTopic((v) => !v)}
                  >
                    ＋ テーマを追加
                  </button>
                </div>

                {addingTopic && (
                  <form
                    className="inline-add-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddTopic();
                    }}
                  >
                    <input
                      type="text"
                      className="inline-add-input"
                      placeholder="例: 分散システム・Rust"
                      value={newTopicLabel}
                      onChange={(e) => setNewTopicLabel(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="text-link text-link--accent"
                      style={{ minHeight: 36, padding: "0 4px" }}
                    >
                      追加
                    </button>
                  </form>
                )}

                {prefs.topics.map((topic) => (
                  <div key={topic.id} className="topic-row">
                    <div className="topic-label-wrap">
                      <span className="topic-label">{topic.label}</span>
                      {prefs.topics.length > 1 && (
                        <button
                          type="button"
                          className="topic-remove-btn"
                          aria-label={`${topic.label} を削除`}
                          onClick={() => handleRemoveTopic(topic.id)}
                        >
                          ×
                        </button>
                      )}
                    </div>
                    <div className="level-group" role="radiogroup" aria-label={`${topic.label} の関心度`}>
                      <button
                        type="button"
                        className={`level-btn${topic.level === "high" ? " active-high" : ""}`}
                        onClick={() => handleTopicLevelChange(topic.id, "high")}
                      >
                        強く
                      </button>
                      <button
                        type="button"
                        className={`level-btn${topic.level === "normal" ? " active-normal" : ""}`}
                        onClick={() => handleTopicLevelChange(topic.id, "normal")}
                      >
                        標準
                      </button>
                      <button
                        type="button"
                        className={`level-btn${topic.level === "low" ? " active-low" : ""}`}
                        onClick={() => handleTopicLevelChange(topic.id, "low")}
                      >
                        控える
                      </button>
                    </div>
                  </div>
                ))}
              </div>

              {/* Boost keywords */}
              <div className="section-block">
                <div className="section-head">
                  <span className="section-label">ブーストするキーワード</span>
                </div>

                <div className="token-flow">
                  {prefs.boostKeywords.map((kw) => (
                    <button
                      key={kw}
                      type="button"
                      className="token-item"
                      onClick={() => handleRemoveBoostKeyword(kw)}
                      aria-label={`${kw} を削除`}
                    >
                      <span>#{kw}</span>
                      <span style={{ color: "var(--ink-meta)", fontSize: 12 }}>×</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="token-add-btn"
                    onClick={() => setAddingBoost((v) => !v)}
                  >
                    + 追加
                  </button>
                </div>

                {addingBoost && (
                  <form
                    className="inline-add-form"
                    onSubmit={(e) => {
                      e.preventDefault();
                      handleAddBoostKeyword();
                    }}
                  >
                    <input
                      type="text"
                      className="inline-add-input"
                      placeholder="例: TypeScript, Nix, Workers"
                      value={newBoostKeyword}
                      onChange={(e) => setNewBoostKeyword(e.target.value)}
                      autoFocus
                    />
                    <button
                      type="submit"
                      className="text-link text-link--accent"
                      style={{ minHeight: 36, padding: "0 4px" }}
                    >
                      追加
                    </button>
                  </form>
                )}
              </div>

              {/* Muted noise */}
              <div className="section-block">
                <div className="section-head">
                  <span className="section-label">避けたいノイズ（ミュート）</span>
                </div>

                <div className="token-flow">
                  {prefs.mutedTopics.map((term) => (
                    <button
                      key={term}
                      type="button"
                      className="token-item token-item--muted"
                      onClick={() => handleRemoveMutedTopic(term)}
                      aria-label={`${term} のミュートを解除`}
                    >
                      <span>{term}</span>
                      <span style={{ textDecoration: "none", fontSize: 12 }}>×</span>
                    </button>
                  ))}
                  <button
                    type="button"
                    className="token-add-btn"
                    onClick={() => setAddingMuted((v) => !v)}
                  >
                    + 追加
                  </button>
                </div>

                {addingMuted && (
                  <>
                    <form
                      className="inline-add-form"
                      onSubmit={(e) => {
                        e.preventDefault();
                        handleAddMutedTopic();
                      }}
                    >
                      <input
                        type="text"
                        className="inline-add-input"
                        placeholder="例: プレスリリース, 煽り記事"
                        value={newMutedTopic}
                        onChange={(e) => setNewMutedTopic(e.target.value)}
                        autoFocus
                      />
                      <button
                        type="submit"
                        className="text-link text-link--accent"
                        style={{ minHeight: 36, padding: "0 4px" }}
                      >
                        追加
                      </button>
                    </form>
                    <div className="preset-suggestions">
                      {PRESET_MUTED_SUGGESTIONS.filter(
                        (s) => !prefs.mutedTopics.includes(s),
                      ).map((suggestion) => (
                        <button
                          key={suggestion}
                          type="button"
                          className="preset-suggestion-btn"
                          onClick={() => handleAddMutedTopic(suggestion)}
                        >
                          + {suggestion}
                        </button>
                      ))}
                    </div>
                  </>
                )}
              </div>
            </>
          )}
        </div>
      )}
    </section>
  );
}
