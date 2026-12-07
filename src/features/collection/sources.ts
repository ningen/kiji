import type { SourceKind } from "../../shared/types";

export interface FeedEndpoint {
  label: string;
  url: string;
  languageHint: "en" | "ja";
}

export interface DefaultSourceDefinition {
  id: string;
  name: string;
  subtitle: string;
  kind: SourceKind;
  defaultEnabled: boolean;
  sortOrder: number;
  languageHint: "en" | "ja" | "auto";
  feeds?: FeedEndpoint[];
}

export const INITIAL_INTEREST_PROFILE = `関心領域:
・Webバックエンドの設計（DB、API、パフォーマンス、運用、Cloudflare周辺）
・AIを活用した開発ワークフロー、コーディングエージェント設計・検証
・AI生成物を評価するためのUI/UXの審美眼、ディレクトリアーキテクチャ設計

避けたいもの:
・入門チュートリアル、単なる資金調達ニュース、煽りタイトルのまとめ`;

export const DEFAULT_SOURCES: DefaultSourceDefinition[] = [
  {
    id: "hn",
    name: "Hacker News",
    subtitle: "英語・事前翻訳あり",
    kind: "API",
    defaultEnabled: true,
    sortOrder: 0,
    languageHint: "en",
  },
  {
    id: "hatena",
    name: "はてなブックマーク (Tech)",
    subtitle: "日本語・ホットエントリ",
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 1,
    languageHint: "ja",
    feeds: [
      {
        label: "はてなブックマーク",
        url: "https://b.hatena.ne.jp/hotentry/it.rss",
        languageHint: "ja",
      },
    ],
  },
  {
    id: "zenn",
    name: "Zenn Trend",
    subtitle: "日本語",
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 2,
    languageHint: "ja",
    feeds: [
      {
        label: "Zenn",
        url: "https://zenn.dev/feed",
        languageHint: "ja",
      },
    ],
  },
  {
    id: "official_infra",
    name: "Cloudflare / Anthropic / Vercel",
    subtitle: "公式技術ブログ・3フィード",
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 3,
    languageHint: "en",
    feeds: [
      {
        label: "Cloudflare Blog",
        url: "https://blog.cloudflare.com/rss/",
        languageHint: "en",
      },
      {
        label: "Anthropic Engineering",
        url: "https://www.anthropic.com/engineering/rss.xml",
        languageHint: "en",
      },
      {
        label: "Vercel Blog",
        url: "https://vercel.com/atom",
        languageHint: "en",
      },
    ],
  },
  {
    id: "official_design",
    name: "Linear / Stripe Design & Eng",
    subtitle: "英語・デザイン＆設計ブログ",
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 4,
    languageHint: "en",
    feeds: [
      {
        label: "Linear Blog",
        url: "https://linear.app/rss.xml",
        languageHint: "en",
      },
      {
        label: "Stripe Blog",
        url: "https://stripe.com/blog/feed.rss",
        languageHint: "en",
      },
    ],
  },
  {
    id: "github_trending",
    name: "GitHub Trending",
    subtitle: "英語・日次トレンド",
    kind: "Daily",
    defaultEnabled: false,
    sortOrder: 5,
    languageHint: "en",
    feeds: [
      {
        label: "GitHub Trending",
        url: "https://mshibanami.github.io/GitHubTrendingRSS/daily/all.xml",
        languageHint: "en",
      },
    ],
  },
];

export const SOURCE_MAP = new Map(DEFAULT_SOURCES.map((s) => [s.id, s]));
