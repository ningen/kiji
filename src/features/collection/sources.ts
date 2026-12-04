import type { SourceKind } from "../../shared/types";

export interface FeedEndpoint {
  label: string;
  url: string;
  languageHint: "en" | "ja";
}

export interface DefaultSourceDefinition {
  id: string;
  name: string;
  kind: SourceKind;
  defaultEnabled: boolean;
  sortOrder: number;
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
    kind: "API",
    defaultEnabled: true,
    sortOrder: 0,
  },
  {
    id: "hatena",
    name: "はてなブックマーク (Tech)",
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 1,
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
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 2,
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
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 3,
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
    kind: "RSS",
    defaultEnabled: true,
    sortOrder: 4,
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
    kind: "Daily",
    defaultEnabled: false,
    sortOrder: 5,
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
