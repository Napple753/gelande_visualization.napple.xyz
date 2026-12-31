import type { AreaData, CourseData, RoadData } from './format.ts';

/** データの置き場所(URL) */
interface Urls {
  courses: string;
  roads: string;
  areas: string;
}

let source: Urls | CourseData | null = null;
let loading: Promise<CourseData | null> | null = null;

/** データの置き場所か、データそのものを指定する。 */
export function setCourseSource(next: Urls | CourseData | null) {
  source = next;
  loading = null;
}

async function get<T>(url: string): Promise<T> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as T;
}

async function load(): Promise<CourseData | null> {
  if (!source || !('courses' in source)) return source;
  const [courses, roads, areas] = await Promise.all([
    get<CourseData>(source.courses),
    // 道路や湖が読み込めなくても、コースとリフトは出す。
    get<RoadData>(source.roads).catch((e) => console.warn(e)),
    get<AreaData>(source.areas).catch((e) => console.warn(e)),
  ]);
  return { ...courses, roads: roads?.roads, water: areas?.water, parking: areas?.parking };
}

/** コース・リフト・道路などのデータを読み込む。全国で 1 組のファイルなので、見ている場所は伝わらない。 */
export function loadCourses(): Promise<CourseData | null> {
  loading ??= load().catch((e) => {
    loading = null; // 次の機会に読み直せるようにする
    throw e;
  });
  return loading;
}
