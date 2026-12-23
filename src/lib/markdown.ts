import TurndownService from 'turndown';
import type { Post } from './articles';

const turndown = new TurndownService({ headingStyle: 'atx', codeBlockStyle: 'fenced', bulletListMarker: '-' });

/** A post as plain markdown, for agents that would rather not parse the page. */
export const toMarkdown = (post: Post, site: URL) =>
  [
    `# ${post.title}`,
    [
      'Author: Tej Kshetri',
      `Published: ${post.published.toISOString()}`,
      post.updated && `Updated: ${post.updated.toISOString()}`,
      post.tags.length > 0 && `Tags: ${post.tags.join(', ')}`,
      `Source: ${new URL(`/${post.slug}/`, site)}`,
    ].filter(Boolean).map((line) => `- ${line}`).join('\n'),
    turndown.turndown(post.bodyHtml),
  ].join('\n\n') + '\n';
