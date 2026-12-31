// 利用状況を Google アナリティクスで計測する。滑った場所・日付・ファイル名など、記録に関わる値は送らない。
import { ref } from 'vue';
import type { ErrorCode } from '@/state/messages.ts';
import { isAnalyticsOff, setAnalyticsOff } from './storage.ts';

/** fork や手元のビルドから送らないように、ここでだけ計測する。 */
const HOST = 'yukiato.napple.xyz';

type Outcome = { result: 'ok' } | { result: 'error'; reason: ErrorCode | 'other' };

/** 送ってよいものは、これですべて。値は決まった語だけにし、自由な文字列や数値は足さない。 */
interface Events {
  gpx_open: { mode: 'new' | 'add' } & Outcome;
  map_show: Outcome;
  play_start: undefined;
  save_html: { result: 'ok' | 'error' };
  save_gpx: undefined;
  save_video: { result: 'ok' | 'error' };
  save_image: { result: 'ok' | 'error' };
  app_install: undefined;
}

type Gtag = (...args: unknown[]) => void;
type AnalyticsWindow = Record<string, unknown> & { dataLayer?: unknown[] };
const win = window as unknown as AnalyticsWindow;

/** 利用者が計測を止めていない */
export const allowed = ref(!isAnalyticsOff());
/** 計測するページで startAnalytics を呼んだときの測定 ID */
let id = '';
let gtag: Gtag | null = null;

function load() {
  if (gtag) return;
  const layer = (win.dataLayer ??= []);
  gtag = function () {
    // gtag.js は、配列ではなく arguments だけを命令として扱う。
    // eslint-disable-next-line prefer-rest-params
    layer.push(arguments);
  };
  gtag('consent', 'default', {
    ad_storage: 'denied',
    ad_user_data: 'denied',
    ad_personalization: 'denied',
    analytics_storage: 'granted',
  });
  gtag('js', new Date());
  gtag('config', id, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    // 既定では napple.xyz 全体の Cookie になり、ほかのサイトと混ざる。
    cookie_domain: 'none',
  });
  const script = document.createElement('script');
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${id}`;
  document.head.append(script);
}

/** measurementId は GA4 の測定 ID。無ければ計測しない。 */
export function startAnalytics(measurementId: string | undefined, host = location.hostname) {
  if (!measurementId || host !== HOST) return;
  id = measurementId;
  if (allowed.value) load();
}

/** 計測を止める・再開する。選んだことは端末に残す。 */
export function allowAnalytics(value: boolean) {
  allowed.value = value;
  setAnalyticsOff(!value);
  if (!id) return;
  win[`ga-disable-${id}`] = !value;
  if (value) load();
  else
    for (const name of ['_ga', `_ga_${id.replace(/^G-/, '')}`])
      document.cookie = `${name}=; path=/; max-age=0`;
}

export function track<K extends keyof Events>(
  name: K,
  ...params: Events[K] extends undefined ? [] : [Events[K]]
) {
  if (allowed.value) gtag?.('event', name, ...params);
}
