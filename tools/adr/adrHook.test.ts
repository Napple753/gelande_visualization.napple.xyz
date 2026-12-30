import assert from 'node:assert/strict';
import { test } from 'node:test';
import { checkBashCommand, checkNewAdrName } from './adrHook.ts';

/** 末尾が 50 以下の ID をコミット済みと見なす。 */
const committed = (p: string) => Number(/docs\/adr\/(\d{14})/.exec(p)?.[1] ?? 0) <= 20261004120050;

test('checkBashCommand: コミット済み ADR や対象を特定できない書き込みを止める', () => {
  for (const cmd of [
    'sed -i s/a/b/ docs/adr/20261004120031-x.md',
    'cat > docs/adr/20261004120047-x.md <<EOF\nx\nEOF',
    'echo x >> docs/adr/20261004120031-x.md',
    'cd docs/adr && sed -i s/a/b/ 20261004120031-x.md',
    'cd docs/adr && rm 20261004120074-x.md',
    'git checkout -- docs/adr/20261004120031-x.md',
    'mv docs/adr/20261004120031-x.md docs/adr/20261004120031-y.md',
    'mv docs/adr/20261004120074-x.md docs/adr/20261004120046-y.md',
    'rm docs/adr/20261004120074-x.md docs/adr/20261004120031-x.md',
    'rm docs/adr/2026*.md',
    'rm -r docs/adr',
    'echo x > docs/adr/README.md',
    'sed -i s/a/b/ docs/adr/template.md',
  ]) {
    assert.notEqual(checkBashCommand(cmd, committed), null, cmd);
  }
});

test('checkBashCommand: 未コミット ADR だけを対象とする書き込みは通す', () => {
  for (const cmd of [
    'rm docs/adr/20261004120074-x.md',
    'git rm -f docs/adr/20261004120074-x.md',
    'git mv docs/adr/20261004120074-x.md docs/adr/20261004120073-x.md',
    'mv /workspace/docs/adr/20261004120074-x.md /workspace/docs/adr/20261004120075-y.md',
    'git restore --staged docs/adr/20261004120074-x.md',
    'sed -i s/a/b/ docs/adr/20261004120074-x.md docs/adr/20261004120075-y.md',
    'git rm -f docs/adr/20261117053200-x.md',
  ]) {
    assert.equal(checkBashCommand(cmd, committed), null, cmd);
  }
});

test('checkBashCommand: 読み取りや無関係な書き込みは通す', () => {
  for (const cmd of [
    'grep -n Status docs/adr/*.md | head',
    'grep foo docs/adr/*.md > /tmp/out',
    'git diff docs/adr',
    'git add docs/adr/20261004120047-x.md && git commit -m x',
    "sed -i s/a/b/ package.json && cat > x.yml <<'EOF'\n# docs/adr/20261004120046 を参照\nEOF",
    'sed -i s/a/b/ src/a.ts',
    'cd /workspace/docs/adr && ls 2026* >/dev/null 2>&1 && grep -n Status 2026*.md',
  ]) {
    assert.equal(checkBashCommand(cmd, committed), null, cmd);
  }
});

test('checkNewAdrName: 新規 ADR の ID は作成時の UTC の日時', () => {
  const now = new Date('2026-11-17T05:32:00Z');
  const existing = ['20261117050000-y.md', 'template.md'];
  const ok = (name: string) => checkNewAdrName(name, existing, now).length === 0;
  assert.equal(ok('20261117053200-a.md'), true);
  assert.equal(ok('20261117053000-a.md'), true); // 少し前
  assert.equal(ok('20261117053600-a.md'), true); // 時計のずれ(5 分以内)
  assert.equal(ok('20261117054000-a.md'), false); // 未来
  assert.equal(ok('20261115053200-a.md'), false); // 古すぎる(打ち間違い)
  assert.equal(ok('20261117050000-z.md'), false); // 重複
  assert.equal(ok('0230-a.md'), false); // 14 桁でない
  assert.equal(ok('20261317053200-a.md'), false); // 日時として正しくない
  assert.equal(ok('20261117053200-A.md'), false); // slug の形式
  assert.match(checkNewAdrName('0230-a.md', existing, now)[0].message, /20261117053200/);
});
