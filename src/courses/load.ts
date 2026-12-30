import type { CourseData } from './format.ts';

let source: string | CourseData | null = null;
let loading: Promise<CourseData | null> | null = null;

/** データの置き場所(URL)か、データそのものを指定する。 */
export function setCourseSource(next: string | CourseData | null) {
  source = next;
  loading = null;
}

async function load(): Promise<CourseData | null> {
  if (typeof source !== 'string') return source;
  const res = await fetch(source);
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return (await res.json()) as CourseData;
}

/** コースとリフトのデータを読み込む。全国で 1 つのファイルなので、見ている場所は伝わらない。 */
export function loadCourses(): Promise<CourseData | null> {
  loading ??= load().catch((e) => {
    loading = null; // 次の機会に読み直せるようにする
    throw e;
  });
  return loading;
}
