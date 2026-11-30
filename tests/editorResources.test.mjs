import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import ts from 'typescript';

// data URL 모듈에서는 상대 경로를 해석할 수 없어 실제 상수 모듈도 변환해 연결한다.
const moduleUrl = source => `data:text/javascript;base64,${Buffer.from(ts.transpileModule(
    source,
    { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } },
).outputText).toString('base64')}`;
const constantsUrl = moduleUrl(readFileSync(new URL('../src/constants/editor/editor.ts', import.meta.url), 'utf8'));
const { MAX_PROJECT_PIXELS } = await import(constantsUrl);
const source = readFileSync(new URL('../src/utils/editorResources.ts', import.meta.url), 'utf8')
    .replace("'../constants/editor/editor'", JSON.stringify(constantsUrl));
const { resourceError, projectResources, assertResources } = await import(moduleUrl(source));
const canvas = (width, height, counts) => ({ width, height, frames: counts.map((n, i) => ({
    id: `frame-${i}`, layers: Array.from({ length: n }, () => ({ isVisible: false, pixelData: '' }))
})) });
const project = (...args) => projectResources(canvas(...args));

test('counts hidden and empty layers across every frame', () => {
    assert.equal(project(32, 64, [2, 3]).pixelCount, 32 * 64 * 5);
});
test('pixel budget allows the boundary and rejects one layer over', () => {
    assert.equal(resourceError(project(1024, 1024, [16])), null);
    assert.ok(resourceError(project(1024, 1024, [17])));
    assert.equal(project(1024, 1024, [16]).pixelCount, MAX_PROJECT_PIXELS);
});
test('hard limits apply even to a one pixel canvas', () => {
    assert.equal(resourceError(project(1, 1, Array(100).fill(1))), null);
    assert.ok(resourceError(project(1, 1, Array(101).fill(1))));
    assert.equal(resourceError(project(1, 1, [20])), null);
    assert.ok(resourceError(project(1, 1, [21])));
});
test('oversized legacy projects can shrink or edit but cannot grow', () => {
    const old = project(1024, 1024, [22]);
    assert.equal(resourceError(project(1024, 1024, [21]), old), null);
    assert.equal(resourceError(old, old), null);
    assert.ok(resourceError(project(1024, 1024, [23]), old));
});
test('a duplicated frame with too many layers is rejected even if the peak is unchanged', () => {
    const old = project(1, 1, [21]);
    assert.ok(resourceError(project(1, 1, [21, 21]), old));
});
test('sheet expansion includes the cost of resizing existing layers', () => {
    const old = project(32, 32, [20]);
    assert.ok(resourceError(project(1024, 1024, [20, 1]), old));
});

test('aggregates frame-specific counts and handles an empty project', () => {
    assert.deepEqual(project(32, 64, [2, 3]), {
        layerCount: 5, pixelCount: 32 * 64 * 5, frameCount: 2,
        maxLayerCount: 3, layerCountByFrameId: { 'frame-0': 2, 'frame-1': 3 },
    });
    assert.deepEqual(project(1, 1, []), {
        layerCount: 0, pixelCount: 0, frameCount: 0,
        maxLayerCount: 0, layerCountByFrameId: {},
    });
});

test('frame limits allow legacy edits and shrinking but reject growth', () => {
    const baseline = project(1, 1, Array(102).fill(1));
    assert.equal(resourceError(baseline, baseline), null);
    assert.equal(resourceError(project(1, 1, Array(101).fill(1)), baseline), null);
    assert.ok(resourceError(project(1, 1, Array(103).fill(1)), baseline));
});

test('checks each frame even when the largest layer count and total usage stay unchanged', () => {
    const baseline = project(1, 1, [23, 20]);
    assert.ok(resourceError(project(1, 1, [22, 21]), baseline));
});

test('pixel budget allows legacy edits and shrinking but rejects growth', () => {
    const baseline = project(1024, 1024, [18]);
    assert.equal(resourceError(baseline, baseline), null);
    assert.equal(resourceError(project(1024, 1024, [17]), baseline), null);
    assert.ok(resourceError(project(1024, 1024, [19]), baseline));
});

test('assertResources throws only for rejected usage and enforces limits without a baseline', () => {
    const oversized = project(1, 1, Array(101).fill(1));
    assert.doesNotThrow(() => assertResources(oversized, oversized));
    assert.throws(() => assertResources(oversized, undefined), /프레임/);
    assert.doesNotThrow(() => assertResources(project(1, 1, [1])));
});
