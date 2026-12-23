import type { APIRoute } from 'astro';
import { getPosts, type Post } from '../lib/articles';
import { toMarkdown } from '../lib/markdown';

export async function getStaticPaths() {
  return (await getPosts()).map((post) => ({ params: { slug: post.slug }, props: { post } }));
}

export const GET: APIRoute<{ post: Post }> = ({ props, site }) =>
  new Response(toMarkdown(props.post, site!), { headers: { 'Content-Type': 'text/markdown; charset=utf-8' } });
