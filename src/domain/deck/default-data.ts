// Provides default deck data used on first launch.

import type { SavedLinkIcon } from './icon-types'
import type { Category, DeckDocument, PersistedAppState, SavedLink } from './types'
import { createDefaultCategory } from './categories'
import type { AppLanguage } from '../settings/language'

type DefaultLinkSeed = Pick<SavedLink, 'id' | 'categoryId' | 'name' | 'url' | 'order'> & {
  icon: Extract<SavedLinkIcon, { type: 'builtin' }>
}

const DEFAULT_LINKS: DefaultLinkSeed[] = [
  {
    id: 'google',
    categoryId: 'default',
    name: 'Google',
    url: 'https://www.google.com/',
    order: 1,
    icon: { type: 'builtin', slug: 'material-icon-theme:google', title: 'Google', hex: '000000' },
  },
  {
    id: 'gmail',
    categoryId: 'default',
    name: 'Gmail',
    url: 'https://mail.google.com/',
    order: 2,
    icon: { type: 'builtin', slug: 'simple-icons:gmail', title: 'Gmail', hex: 'EA4335' },
  },
  {
    id: 'gemini',
    categoryId: 'default',
    name: 'Gemini',
    url: 'https://gemini.google.com/',
    order: 3,
    icon: { type: 'builtin', slug: 'simple-icons:googlegemini', title: 'Gemini', hex: '3186FF' },
  },
  {
    id: 'github',
    categoryId: 'default',
    name: 'GitHub',
    url: 'https://github.com/',
    order: 4,
    icon: { type: 'builtin', slug: 'simple-icons:github', title: 'GitHub', hex: '181717' },
  },
  {
    id: 'chatgpt',
    categoryId: 'default',
    name: 'ChatGPT',
    url: 'https://chatgpt.com/',
    order: 5,
    icon: { type: 'builtin', slug: 'logos:openai-icon', title: 'ChatGPT', hex: '000000' },
  },
  {
    id: 'feishu',
    categoryId: 'tools',
    name: '飞书',
    url: 'https://my.feishu.cn/',
    order: 1,
    icon: { type: 'builtin', slug: 'custom:feishu', title: 'Feishu', hex: '3370FF' },
  },
  {
    id: 'notion',
    categoryId: 'tools',
    name: 'Notion',
    url: 'https://www.notion.so/',
    order: 2,
    icon: { type: 'builtin', slug: 'simple-icons:notion', title: 'Notion', hex: '000000' },
  },
  {
    id: 'figma',
    categoryId: 'tools',
    name: 'Figma',
    url: 'https://www.figma.com/',
    order: 3,
    icon: { type: 'builtin', slug: 'simple-icons:figma', title: 'Figma', hex: 'F24E1E' },
  },
  {
    id: 'canva',
    categoryId: 'tools',
    name: 'Canva',
    url: 'https://www.canva.com/',
    order: 4,
    icon: { type: 'builtin', slug: 'devicon:canva', title: 'Canva', hex: '000000' },
  },
  {
    id: 'excalidraw',
    categoryId: 'tools',
    name: 'Excalidraw',
    url: 'https://excalidraw.com/',
    order: 5,
    icon: { type: 'builtin', slug: 'simple-icons:excalidraw', title: 'Excalidraw', hex: '6965DB' },
  },
  {
    id: 'x',
    categoryId: 'social',
    name: 'X',
    url: 'https://x.com/',
    order: 1,
    icon: { type: 'builtin', slug: 'simple-icons:x', title: 'X', hex: '000000' },
  },
  {
    id: 'instagram',
    categoryId: 'social',
    name: 'Instagram',
    url: 'https://www.instagram.com/',
    order: 2,
    icon: { type: 'builtin', slug: 'simple-icons:instagram', title: 'Instagram', hex: 'FF0069' },
  },
  {
    id: 'xiaohongshu',
    categoryId: 'social',
    name: '小红书',
    url: 'https://www.xiaohongshu.com/',
    order: 3,
    icon: { type: 'builtin', slug: 'simple-icons:xiaohongshu', title: 'Xiaohongshu', hex: 'FF2442' },
  },
  {
    id: 'reddit',
    categoryId: 'social',
    name: 'Reddit',
    url: 'https://www.reddit.com/',
    order: 4,
    icon: { type: 'builtin', slug: 'simple-icons:reddit', title: 'Reddit', hex: 'FF4500' },
  },
  {
    id: 'discord',
    categoryId: 'social',
    name: 'Discord',
    url: 'https://discord.com/',
    order: 5,
    icon: { type: 'builtin', slug: 'simple-icons:discord', title: 'Discord', hex: '5865F2' },
  },
  {
    id: 'youtube',
    categoryId: 'video',
    name: 'YouTube',
    url: 'https://www.youtube.com/',
    order: 1,
    icon: { type: 'builtin', slug: 'simple-icons:youtube', title: 'YouTube', hex: 'FF0000' },
  },
  {
    id: 'netflix',
    categoryId: 'video',
    name: 'Netflix',
    url: 'https://www.netflix.com/',
    order: 2,
    icon: { type: 'builtin', slug: 'simple-icons:netflix', title: 'Netflix', hex: 'E50914' },
  },
  {
    id: 'twitch',
    categoryId: 'video',
    name: 'Twitch',
    url: 'https://www.twitch.tv/',
    order: 3,
    icon: { type: 'builtin', slug: 'simple-icons:twitch', title: 'Twitch', hex: '9146FF' },
  },
  {
    id: 'bilibili',
    categoryId: 'video',
    name: '哔哩哔哩',
    url: 'https://www.bilibili.com/',
    order: 4,
    icon: { type: 'builtin', slug: 'simple-icons:bilibili', title: 'Bilibili', hex: '00A1D6' },
  },
  {
    id: 'douyin',
    categoryId: 'video',
    name: '抖音',
    url: 'https://www.douyin.com/',
    order: 5,
    icon: { type: 'builtin', slug: 'custom:douyin-tiktok', title: 'Douyin / TikTok', hex: '000000' },
  },
  {
    id: 'hacker-news',
    categoryId: 'discovery',
    name: 'Hacker News',
    url: 'https://news.ycombinator.com/',
    order: 1,
    icon: { type: 'builtin', slug: 'fa6-brands:hacker-news', title: 'Hacker News', hex: 'FF6600' },
  },
  {
    id: 'product-hunt',
    categoryId: 'discovery',
    name: 'Product Hunt',
    url: 'https://www.producthunt.com/',
    order: 2,
    icon: { type: 'builtin', slug: 'simple-icons:producthunt', title: 'Product Hunt', hex: 'DA552F' },
  },
  {
    id: 'medium',
    categoryId: 'discovery',
    name: 'Medium',
    url: 'https://medium.com/',
    order: 3,
    icon: { type: 'builtin', slug: 'simple-icons:medium', title: 'Medium', hex: '000000' },
  },
  {
    id: 'pinterest',
    categoryId: 'discovery',
    name: 'Pinterest',
    url: 'https://www.pinterest.com/',
    order: 4,
    icon: { type: 'builtin', slug: 'simple-icons:pinterest', title: 'Pinterest', hex: 'BD081C' },
  },
  {
    id: 'sspai',
    categoryId: 'discovery',
    name: '少数派',
    url: 'https://sspai.com/',
    order: 5,
    icon: { type: 'builtin', slug: 'custom:sspai', title: 'Sspai', hex: 'DA282A' },
  },
]

type DefaultCategorySeed = {
  id: string
  name: string
  order: number
}

type DefaultDeckSeed = {
  deckName: string
  defaultCategoryName: string
  emptyDeckName: string
  categories: DefaultCategorySeed[]
}

const DEFAULT_DECK_SEEDS: Record<AppLanguage, DefaultDeckSeed> = {
  en: {
    deckName: 'Default Deck',
    defaultCategoryName: 'Default',
    emptyDeckName: 'Local Deck',
    categories: [
      { id: 'tools', name: 'Tools', order: 2 },
      { id: 'social', name: 'Social', order: 3 },
      { id: 'video', name: 'Video', order: 4 },
      { id: 'discovery', name: 'Discovery', order: 5 },
    ],
  },
  zh: {
    deckName: '默认链接面板',
    defaultCategoryName: '默认',
    emptyDeckName: '本地链接面板',
    categories: [
      { id: 'tools', name: '工具', order: 2 },
      { id: 'social', name: '社交', order: 3 },
      { id: 'video', name: '视频', order: 4 },
      { id: 'discovery', name: '发现', order: 5 },
    ],
  },
}

/** Creates a default deck document with a fresh timestamp on every call. */
export function createDefaultDeck(language: AppLanguage = 'en'): DeckDocument {
  const now = new Date().toISOString()
  const seed = DEFAULT_DECK_SEEDS[language]
  const categories: Category[] = [
    createDefaultCategory(now, 1, seed.defaultCategoryName),
    ...seed.categories.map(category => createCategory(category.id, category.name, category.order, now)),
  ]
  const links = DEFAULT_LINKS.map(link => ({
    ...link,
    icon: { ...link.icon },
    createdAt: now,
    updatedAt: now,
  }))

  return {
    id: 'default',
    name: seed.deckName,
    categories,
    links,
    iconFiles: [],
    createdAt: now,
    updatedAt: now,
  }
}

/** Creates the default persisted deck state. */
export function createDefaultPersistedDeck(language: AppLanguage = 'en'): PersistedAppState {
  return createDefaultDeck(language)
}

/** Creates an empty persisted deck with one usable default category. */
export function createEmptyPersistedDeck(
  language: AppLanguage = 'en',
  now = new Date().toISOString(),
): PersistedAppState {
  const seed = DEFAULT_DECK_SEEDS[language]

  return {
    id: 'local',
    name: seed.emptyDeckName,
    categories: [createDefaultCategory(now, 1, seed.defaultCategoryName)],
    links: [],
    iconFiles: [],
    createdAt: now,
    updatedAt: now,
  }
}

/** Creates a default category with a shared timestamp. */
function createCategory(id: string, name: string, order: number, now: string): Category {
  return {
    id,
    name,
    order,
    createdAt: now,
    updatedAt: now,
  }
}
