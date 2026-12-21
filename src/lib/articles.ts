const API = 'https://fullbleed.basilpot.com/api/v1';
const LIMIT = 100;

export interface Post {
  slug: string;
  title: string;
  description: string;
  bodyHtml: string;
  coverImage?: string;
  category?: string;
  tags: string[];
  published: Date;
  updated?: Date;
}

const apiKey = import.meta.env?.FULLBLEED_API_KEY;

type ApiItem = {
  slug: string;
  title: string;
  bodyHtml: string;
  metaDescription: string | null;
  coverImage: string | null;
  category: { name: string } | null;
  tags: { name: string }[];
  publishedAt: string;
  updatedAt: string;
};

/** The CMS meta description is often left blank, so fall back to the opening of the body. */
export const excerpt = (html: string, max = 160): string => {
  const text = html
    .replace(/<[^>]*>/g, ' ')
    .replace(/&(?:amp|#39|quot|nbsp|lt|gt);/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return text.length <= max ? text : `${text.slice(0, max).replace(/\s+\S*$/, '')}…`;
};

export const toPost = ({
  metaDescription,
  coverImage,
  category,
  tags,
  publishedAt,
  updatedAt,
  ...post
}: ApiItem): Post => {
  const published = new Date(publishedAt);
  // D1 sends timestamps as "YYYY-MM-DD HH:MM:SS" in UTC; other shapes are already valid ISO.
  const updated = new Date(updatedAt.includes('T') ? updatedAt : `${updatedAt.replace(' ', 'T')}Z`);
  return {
    ...post,
    description: metaDescription?.trim() || excerpt(post.bodyHtml),
    ...(coverImage && { coverImage }),
    ...(category && { category: category.name }),
    tags: tags.map(({ name }) => name),
    published,
    ...(updated.valueOf() > published.valueOf() && { updated }),
  };
};

async function fetchPosts(): Promise<Post[]> {
  if (!apiKey) throw new Error('FULLBLEED_API_KEY is not set');

  const posts: Post[] = [];

  for (let page = 1; ; page += 1) {
    const res = await fetch(`${API}/posts?limit=${LIMIT}&page=${page}`, {
      headers: { Authorization: `Bearer ${apiKey}` },
    });
    if (!res.ok) throw new Error(`Fullbleed /posts returned ${res.status}: ${await res.text()}`);

    const { data, meta } = (await res.json()) as { data: ApiItem[]; meta: { total: number } };
    posts.push(...data.map(toPost));
    if (posts.length >= meta.total) return posts;
  }
}

let cached: Promise<Post[]> | undefined;

/** Every page lists posts in its sidebar, so a build fetches them once. Dev refetches each time. */
export const getPosts = () => (import.meta.env?.PROD ? (cached ??= fetchPosts()) : fetchPosts());

const roman = (n: number) =>
  'X'.repeat(Math.floor(n / 10)).replace('XXXXX', 'L').replace('XXXX', 'XL') +
  ['', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX'][n % 10];

/** Time of day in Nepal, on a 12-hour clock, in Roman numerals. A zero minute is left out. */
export const formatTime = (date: Date) => {
  const [hour, minute] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Kathmandu', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' })
    .format(date)
    .split(':')
    .map(Number);
  return [hour % 12 || 12, minute].filter(Boolean).map(roman).join(' : ');
};
