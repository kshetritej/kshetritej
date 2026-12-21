import rss from '@astrojs/rss';
import type { APIRoute } from 'astro';
import { getPosts } from '../lib/articles';

export const GET: APIRoute = async ({ site }) => {
  const base = import.meta.env.BASE_URL.replace(/\/$/, '');
  const posts = await getPosts();

  return rss({
    title: 'tej kshetri',
    description: 'personal essays, observations, technical notes, and things i want to remember.',
    site: new URL(import.meta.env.BASE_URL, site!),
    items: posts.map((post) => ({
      title: post.title.toLowerCase(),
      description: post.description.toLowerCase(),
      pubDate: post.published,
      link: `${base}/${post.slug}/`,
    })),
    customData: '<language>en</language>',
  });
};
