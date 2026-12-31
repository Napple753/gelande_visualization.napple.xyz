import { fileURLToPath, URL } from 'node:url';
import { readFileSync } from 'node:fs';
import vue from '@vitejs/plugin-vue';
import { build, type Plugin } from 'vite';

const path = (p: string) => fileURLToPath(new URL(p, import.meta.url));
const FILE = 'saved.html';

/** HTML で保存するページのひな形を作る。JS・CSS・書体をすべて埋め込み、通信なしで開けるようにする。 */
async function buildSavedPage(): Promise<string> {
  const result = await build({
    configFile: false,
    root: path('.'),
    logLevel: 'warn',
    publicDir: false,
    plugins: [vue()],
    resolve: { alias: { '@': path('./src') } },
    define: { 'import.meta.env.SAVED_PAGE': 'true' },
    build: {
      write: false,
      // 1 つのファイルにまとめるので、分割したファイルの先読みは要らない。
      modulePreload: false,
      cssCodeSplit: false,
      assetsInlineLimit: Infinity,
      chunkSizeWarningLimit: Infinity,
      rolldownOptions: {
        input: path('./src/saved/main.ts'),
        // Vite の先読みの処理に残る import.meta は、1 つのファイルでは使われない。
        transform: {
          define: { 'import.meta.resolve': 'undefined', 'import.meta.url': '""' },
        },
        output: { format: 'iife', codeSplitting: false },
      },
    },
  });
  const outputs = (Array.isArray(result) ? result : [result]).flatMap((r) =>
    'output' in r ? r.output : []
  );
  let js = '';
  let css = '';
  for (const o of outputs) {
    if (o.type === 'chunk') js += o.code;
    else if (o.fileName.endsWith('.css')) css += o.source;
    else throw new Error(`保存用のページに埋め込めないファイルがある: ${o.fileName}`);
  }
  // HTML の中の script が途中で終わったと解釈されないようにする。
  const safe = js.replace(/<\/script/gi, '<\\/script').replaceAll('<!--', '<\\!--');
  const licenses = readFileSync(path('./public/licenses.txt'), 'utf8');
  return `<!doctype html>
<html lang="ja">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<meta name="theme-color" content="#ffffff" data-scheme="light" media="(prefers-color-scheme: light)" />
<meta name="theme-color" content="#1a1a40" data-scheme="dark" media="(prefers-color-scheme: dark)" />
<title>YUKIATO — 滑った跡を、立体に。</title>
<script type="application/json" id="saved">null</script>
<script type="text/plain" id="licenses">
${licenses}</script>
<style>${css}</style>
</head>
<body>
<div id="app"></div>
<script>${safe}</script>
</body>
</html>
`;
}

/** 保存用のページのひな形を、本番では dist/saved.html に、開発サーバーでは /saved.html に出す。 */
export function savedPage(): Plugin {
  return {
    name: 'saved-page',
    async generateBundle() {
      this.emitFile({ type: 'asset', fileName: FILE, source: await buildSavedPage() });
    },
    configureServer(server) {
      server.middlewares.use(`/${FILE}`, (_req, res, next) => {
        buildSavedPage().then((html) => {
          res.setHeader('Content-Type', 'text/html; charset=utf-8');
          res.end(html);
        }, next);
      });
    },
  };
}
