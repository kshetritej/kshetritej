import type { APIRoute } from 'astro';
import { CONTACT, EMAIL, WHATSAPP, elsewhere, work } from '../data/site';
import { getPosts } from '../lib/articles';

export const GET: APIRoute = async ({ site }) => {
  const at = (path: string) => new URL(path, site!).href;
  const posts = await getPosts();

  const text = `# Tej Kshetri

> Fullstack developer in Pokhara, Nepal, working at Basilpot (https://basilpot.com). Builds and ships web products, and writes essays and technical notes.

Every post is also available as markdown: replace the trailing slash of its URL with \`.md\`. Usage preferences for crawlers are in ${at('/robots.txt')}.

## Work

${work.map((item) => `- [${item.name}](${item.url}): ${item.line}`).join('\n')}

## Writing

${posts.map((post) => `- [${post.title}](${at(`/${post.slug}.md`)}): ${post.description.replace(/\s+/g, ' ')}`).join('\n')}

## Contact

- [Book a 15 minute call](${CONTACT})
- [Message on WhatsApp](${WHATSAPP})
- [Email ${EMAIL}](mailto:${EMAIL})
${elsewhere.map((item) => `- [${item.name}](${item.url})`).join('\n')}

## Optional

- [For agents](${at('/agents/')}): this information as a web page
- [RSS feed](${at('/rss.xml')})
- [Sitemap](${at('/sitemap-index.xml')})
`;

  return new Response(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
};
