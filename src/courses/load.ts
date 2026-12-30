import type { CourseData } from './format.ts';
import url from './japan.json?url';

let loading: Promise<CourseData> | null = null;

/** コースとリフトのデータを読み込む。全国で 1 つのファイルなので、見ている場所は伝わらない。 */
export function loadCourses(): Promise<CourseData> {
  loading ??= fetch(url)
    .then((res) => {
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return res.json() as Promise<CourseData>;
    })
    .catch((e) => {
      loading = null; // 次の機会に読み直せるようにする
      throw e;
    });
  return loading;
}
