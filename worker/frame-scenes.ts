import type { Env } from './types';

export interface ExtraFrameScene {
  id: string; movie_id: string; image_url: string; hint: string; brightness: number | null;
}
export interface FrameScene { id: string; url: string; hint: string; brightness: number | null; crop: boolean }

// Persistently unavailable in the production image proxy and its upstream
// on this release's image audit. Suppress this exact URL in Unlimited only;
// the scheduled title and existing Daily/Archive assets remain unchanged.
const KNOWN_BROKEN = new Set(['https://www.doblu.com/wp-content/uploads/2017/02/doctorstrange11903.jpg']);
function usable(url: unknown): url is string {
  if (typeof url !== 'string' || KNOWN_BROKEN.has(url)) return false;
  try { return ['https:', 'http:'].includes(new URL(url).protocol); } catch { return false; }
}
export async function extraScenes(env: Env, movieId?: string): Promise<ExtraFrameScene[]> {
  const q = env.DB.prepare('SELECT id,movie_id,image_url,hint,brightness FROM content_frame_scenes WHERE active=1' + (movieId ? ' AND movie_id=?' : '') + ' ORDER BY id');
  return (await (movieId ? q.bind(movieId) : q).all<ExtraFrameScene>()).results || [];
}
export function scenesFor(movie: any, extras: ExtraFrameScene[]): FrameScene[] {
  const options: FrameScene[] = [
    { id:'base1', url:movie.frame1_url, hint:movie.frame1_hint, brightness:movie.frame1_brightness ?? null, crop:!!movie.frame1_contains_title_character },
    { id:'base2', url:movie.frame2_url, hint:movie.frame2_hint, brightness:movie.frame2_brightness ?? null, crop:movie.frame2_contains_title_character !== 0 },
    ...extras.filter(row=>row.movie_id===movie.id).map(row=>({id:'extra:'+row.id,url:row.image_url,hint:row.hint,brightness:row.brightness,crop:false})),
  ];
  const used = new Set<string>();
  return options.filter(scene=>usable(scene.url)&&!used.has(scene.url)&&(used.add(scene.url),true));
}
