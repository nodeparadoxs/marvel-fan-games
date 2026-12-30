import type { Env } from './types';

export interface ExtraFrameScene {
  id: string; movie_id: string; image_url: string; hint: string; brightness: number | null;
}
export interface FrameScene { id: string; url: string; hint: string; brightness: number | null; crop: boolean }

// Persistently unavailable in the production image proxy and its upstream
// on this release's image audit. Suppress this exact URL in Unlimited only;
// the scheduled title and existing Daily/Archive assets remain unchanged.
const KNOWN_BROKEN = new Set(['https://www.doblu.com/wp-content/uploads/2017/02/doctorstrange11903.jpg']);
// Render audit, 2026-12-30: inaccessible or particularly dark scenes.
// Only new Unlimited/Incursion rounds are affected; Daily and saved guesses remain valid.
export const UNLIMITED_FRAME_QUARANTINE = new Set<string>([
  "https://comicbook.com/wp-content/uploads/sites/4/2026/01/Agatha-all-Along.jpg?resize=2000,1125", // agatha base2 render failed
  "https://mculocationscout.com/wp-content/uploads/2021/02/ant-man_023-sanfrancisco.jpg", // ant-man-1 base1 mean luminance 20.1
  "https://highdefdiscnews.com/wp-content/uploads/2018/10/ant-man_and_the_wasp_01.png", // ant-man-2 base1 mean luminance 19.7
  "https://imageio.forbes.com/blogs-images/johnarcher/files/2018/10/AntmanAndTheWaspFlyingHeroes.jpg?format=jpg&height=900&width=1600&fit=bounds", // ant-man-2 base2 render failed
  "https://mculocationscout.com/wp-content/uploads/2023/04/ant-man-quantumania-42-restaurant.jpg", // ant-man-3 base1 mean luminance 20.5
  "https://www.superherohype.com/wp-content/uploads/sites/4/2023/02/Ant-Man-and-the-Wasp-Quantumania-featured.jpg?resize=1200,630", // ant-man-3 base2 render failed
  "https://i0.wp.com/bloody-disgusting.com/wp-content/uploads/2015/04/avengers-age-of-ultron-team-shot.jpg?fit=2158%2C898&ssl=1", // avengers-2 base2 render failed
  "https://ew.com/thmb/F98GJBtwYbMjn0TUsBJTBRfwbqI=/1500x0/filters:no_upscale():max_bytes(150000):strip_icc()/screen-shot-2016-08-24-at-8-04-09-am-ef552ec8e19d48759bf7bfb378c66e81.jpg", // cap-3 base2 render failed
  "https://www.avsforum.com/attachments/doctor-strange-header-jpg.3307121/", // doctor-strange-2 base2 render failed
  "https://www.avsforum.com/attachments/eternals-header-jpg.3234589/", // eternals base2 render failed
  "https://images.complex.com/complex/image/upload/ar_1.91,c_fill,g_auto,q_auto/v1723892958/sanity-new/tmp-name-3-636-1670596872-47_16x9-6606259", // gotg-1 base2 render failed
  "https://www.pluggedin.com/wp-content/uploads/2021/06/loki-1.jpg", // loki base2 render failed
  "https://mculocationscout.com/wp-content/uploads/2022/06/msmarvel-s01e04-008-establishingkarachistreet.jpg", // ms-marvel base1 mean luminance 23.5
  "https://cdn.marvel.com/content/2x/fury_1.webp", // secret-invasion base2 render failed
]);
function usable(url: unknown): url is string {
  if (typeof url !== 'string' || KNOWN_BROKEN.has(url)) return false;
  try { return ['https:', 'http:'].includes(new URL(url).protocol); } catch { return false; }
}
export async function extraScenes(env: Env, movieId?: string): Promise<ExtraFrameScene[]> {
  const q = env.DB.prepare('SELECT id,movie_id,image_url,hint,brightness FROM content_frame_scenes WHERE active=1' + (movieId ? ' AND movie_id=?' : '') + ' ORDER BY id');
  return (await (movieId ? q.bind(movieId) : q).all<ExtraFrameScene>()).results || [];
}
export function scenesFor(movie: any, extras: ExtraFrameScene[], includeQuarantined = false): FrameScene[] {
  const options: FrameScene[] = [
    { id:'base1', url:movie.frame1_url, hint:movie.frame1_hint, brightness:movie.frame1_brightness ?? null, crop:!!movie.frame1_contains_title_character },
    { id:'base2', url:movie.frame2_url, hint:movie.frame2_hint, brightness:movie.frame2_brightness ?? null, crop:movie.frame2_contains_title_character !== 0 },
    ...extras.filter(row=>row.movie_id===movie.id).map(row=>({id:'extra:'+row.id,url:row.image_url,hint:row.hint,brightness:row.brightness,crop:false})),
  ];
  const used = new Set<string>();
  return options.filter(scene=>usable(scene.url)&&(includeQuarantined||!UNLIMITED_FRAME_QUARANTINE.has(scene.url))&&!used.has(scene.url)&&(used.add(scene.url),true));
}
