import path from 'node:path';

/** リポジトリルート(このファイルは <root>/tools/adr/ にある)。 */
export const REPO_ROOT = path.resolve(import.meta.dirname, '../..');
