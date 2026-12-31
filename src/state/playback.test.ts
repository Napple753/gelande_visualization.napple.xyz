import { effectScope, ref } from 'vue';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { analyse, buildTimeline, type Log } from '@/core/index.ts';
import { Skier } from '@/core/simulate.ts';
import { usePlayback } from './playback.ts';

const log: Log = analyse(new Skier().wait(1).lift().run().lift().run().lift().run().points);
const scope = effectScope();
const create = () => scope.run(() => usePlayback(ref(log), ref(buildTimeline(log))))!;

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

test('区切りは滑走の本数だけあり、すき間なく並ぶ', () => {
  const { chapters } = create();
  expect(chapters.value).toHaveLength(3);
  expect(chapters.value[0].start).toBe(0);
  expect(chapters.value[1].start).toBe(chapters.value[0].end);
  expect(chapters.value[2].end).toBe(buildTimeline(log).playEnd);
});

test('実時間に対する倍率のとおりに進む', () => {
  const run = (rate: number) => {
    const p = create();
    p.rate.value = rate;
    p.toggle();
    vi.advanceTimersByTime(1000);
    p.toggle();
    return p.position.value;
  };
  // 1 コマ分の端数が出る。
  expect(Math.abs(run(25) - 25)).toBeLessThan(1);
  expect(Math.abs(run(100) - 100)).toBeLessThan(4);
});

test('再生中に位置を変えても、再生を続ける。つまんでいる間は進まない', () => {
  const p = create();
  p.toggle();
  p.scrubbing.value = true;
  p.seek(100);
  vi.advanceTimersByTime(500);
  expect(p.position.value).toBe(100);
  p.scrubbing.value = false;
  vi.advanceTimersByTime(500);
  expect(p.playing.value).toBe(true);
  expect(p.position.value).toBeGreaterThan(100);
  p.toggle();
});

test('前後の滑走へ移る。絞り込んだ範囲の外へ移ると、絞り込みを解く', () => {
  const p = create();
  const [a, b, c] = p.chapters.value;
  p.select(2);
  p.seek(b.start);
  expect(p.group.value).toBe(2);
  p.skip(1);
  p.skip(1);
  expect(p.group.value).toBe(0);
  p.seek(c.start + 1);
  p.skip(-1);
  expect(p.position.value).toBeLessThanOrEqual(c.start);
  p.seek(a.end - 1);
  p.skip(-1);
  expect(p.position.value).toBe(0);
});

test('再生の前は最初の位置、終わりまで再生した後は最後の位置で、全体を見せる', () => {
  const p = create();
  const { playEnd } = buildTimeline(log);
  expect([p.position.value, p.full.value]).toEqual([0, true]);
  p.toggle();
  expect(p.full.value).toBe(false);
  p.seek(playEnd - 1);
  vi.advanceTimersByTime(500);
  expect([p.position.value, p.full.value, p.playing.value]).toEqual([playEnd, true, false]);

  // 1 本に絞ったときは、その 1 本の始まりと終わり
  const { start, end } = p.chapters.value[1];
  p.select(2);
  expect([p.position.value, p.full.value]).toEqual([start, true]);
  p.toggle();
  p.seek(end - 1);
  vi.advanceTimersByTime(500);
  expect(p.playing.value).toBe(false);
  expect(p.full.value).toBe(true);
  expect(p.group.value).toBe(2);
  expect(p.position.value).toBeGreaterThan(start);
  expect(p.position.value).toBeLessThanOrEqual(end);
});
