import { mkdirSync, mkdtempSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';

import {
	codexPlatformPackageName,
	codexTargetTriple,
	mergeCodexSpawnEnv,
	preferAsarUnpackedPath,
	resolveCodexBinary,
} from './resolveCodexBinary.js';

let roots: string[] = [];

afterEach(() => {
	for (const root of roots.splice(0)) {
		rmSync(root, { recursive: true, force: true });
	}
});

function makeRoot(): string {
	// realpathSync so macOS /var -> /private/var matches createRequire/resolve paths.
	const root = realpathSync(mkdtempSync(path.join(tmpdir(), 'async-codex-bin-')));
	roots.push(root);
	return root;
}

function writePkg(dir: string, pkg: Record<string, unknown>): void {
	mkdirSync(dir, { recursive: true });
	writeFileSync(path.join(dir, 'package.json'), JSON.stringify(pkg, null, 2));
}

function touch(filePath: string): void {
	mkdirSync(path.dirname(filePath), { recursive: true });
	writeFileSync(filePath, '');
}

function installCodexTree(
	root: string,
	opts: {
		platform: 'win32' | 'darwin' | 'linux';
		arch: 'x64' | 'arm64';
		withNative?: boolean;
		withShim?: boolean;
	}
): { requireRoot: string; nativePath: string; shimPath: string; metaRoot: string } {
	const metaRoot = path.join(root, 'node_modules', '@openai', 'codex');
	writePkg(root, { name: 'fixture-app', private: true });
	writePkg(metaRoot, {
		name: '@openai/codex',
		version: '0.174.0',
		bin: { codex: 'bin/codex.js' },
	});

	const shimPath = path.join(metaRoot, 'bin', 'codex.js');
	if (opts.withShim !== false) {
		touch(shimPath);
	}

	const triple = codexTargetTriple(opts.platform, opts.arch)!;
	const platformPkg = codexPlatformPackageName(opts.platform, opts.arch)!;
	const shortName = platformPkg.replace('@openai/', '');
	const platformRoot = path.join(root, 'node_modules', '@openai', shortName);
	writePkg(platformRoot, {
		name: '@openai/codex',
		version: `0.174.0-${opts.platform}-${opts.arch}`,
	});

	const nativeName = opts.platform === 'win32' ? 'codex.exe' : 'codex';
	const nativePath = path.join(platformRoot, 'vendor', triple, 'bin', nativeName);
	if (opts.withNative !== false) {
		touch(nativePath);
	}

	return {
		requireRoot: path.join(root, 'package.json'),
		nativePath,
		shimPath,
		metaRoot,
	};
}

describe('codexTargetTriple / platform package', () => {
	it('maps win32 x64 and arm64 to the vendor triples and npm packages', () => {
		expect(codexTargetTriple('win32', 'x64')).toBe('x86_64-pc-windows-msvc');
		expect(codexTargetTriple('win32', 'arm64')).toBe('aarch64-pc-windows-msvc');
		expect(codexPlatformPackageName('win32', 'x64')).toBe('@openai/codex-win32-x64');
		expect(codexPlatformPackageName('win32', 'arm64')).toBe('@openai/codex-win32-arm64');
	});

	it('maps darwin and linux arches used by the npm shim', () => {
		expect(codexPlatformPackageName('darwin', 'arm64')).toBe('@openai/codex-darwin-arm64');
		expect(codexPlatformPackageName('linux', 'x64')).toBe('@openai/codex-linux-x64');
	});
});

describe('resolveCodexBinary', () => {
	it('prefers the native win32-x64 codex.exe over the JS shim', () => {
		const root = makeRoot();
		const { requireRoot, nativePath, metaRoot } = installCodexTree(root, {
			platform: 'win32',
			arch: 'x64',
		});

		const resolved = resolveCodexBinary({
			platform: 'win32',
			arch: 'x64',
			requireRoots: [requireRoot],
			env: {},
			execPath: '/fake/electron.exe',
		});

		expect(resolved.command).toBe(nativePath);
		expect(resolved.argsPrefix).toEqual([]);
		expect(resolved.env).toEqual({
			CODEX_MANAGED_PACKAGE_ROOT: metaRoot,
			CODEX_MANAGED_BY_NPM: '1',
		});
		expect(resolved.command.endsWith(`${path.sep}codex.exe`)).toBe(true);
		expect(resolved.command).not.toContain('codex.js');
	});

	it('prefers the native win32-arm64 codex.exe over the JS shim', () => {
		const root = makeRoot();
		const { requireRoot, nativePath } = installCodexTree(root, {
			platform: 'win32',
			arch: 'arm64',
		});

		const resolved = resolveCodexBinary({
			platform: 'win32',
			arch: 'arm64',
			requireRoots: [requireRoot],
			env: {},
		});

		expect(resolved.command).toBe(nativePath);
		expect(resolved.argsPrefix).toEqual([]);
		expect(resolved.command.endsWith('codex.exe')).toBe(true);
	});

	it('prefers the native linux binary (no node + codex.js argv)', () => {
		const root = makeRoot();
		const { requireRoot, nativePath, metaRoot } = installCodexTree(root, {
			platform: 'linux',
			arch: 'x64',
		});

		const resolved = resolveCodexBinary({
			platform: 'linux',
			arch: 'x64',
			requireRoots: [requireRoot],
			env: {},
			execPath: '/usr/bin/node',
		});

		expect(resolved).toEqual({
			command: nativePath,
			argsPrefix: [],
			env: {
				CODEX_MANAGED_PACKAGE_ROOT: metaRoot,
				CODEX_MANAGED_BY_NPM: '1',
			},
		});
	});

	it('falls back to ASYNC_CODEX_BIN when the native binary is missing', () => {
		const root = makeRoot();
		const { requireRoot } = installCodexTree(root, {
			platform: 'win32',
			arch: 'x64',
			withNative: false,
			withShim: false,
		});
		const override = path.join(root, 'custom-codex.exe');
		touch(override);

		const resolved = resolveCodexBinary({
			platform: 'win32',
			arch: 'x64',
			requireRoots: [requireRoot],
			env: { ASYNC_CODEX_BIN: override },
		});

		expect(resolved).toEqual({ command: override, argsPrefix: [] });
	});

	it('falls back to the JS shim when native is missing and ASYNC_CODEX_BIN is unset', () => {
		const root = makeRoot();
		const { requireRoot, shimPath, metaRoot } = installCodexTree(root, {
			platform: 'win32',
			arch: 'x64',
			withNative: false,
			withShim: true,
		});

		const resolved = resolveCodexBinary({
			platform: 'win32',
			arch: 'x64',
			requireRoots: [requireRoot],
			env: {},
			execPath: 'C:\\Async\\Async IDE.exe',
		});

		expect(resolved.command).toBe('C:\\Async\\Async IDE.exe');
		expect(resolved.argsPrefix).toEqual([shimPath]);
		expect(resolved.env?.CODEX_MANAGED_PACKAGE_ROOT).toBe(metaRoot);
	});

	it('falls back to PATH codex when nothing is installed', () => {
		const root = makeRoot();
		writePkg(root, { name: 'empty-app', private: true });

		const resolved = resolveCodexBinary({
			platform: 'win32',
			arch: 'x64',
			requireRoots: [path.join(root, 'package.json')],
			env: {},
		});

		expect(resolved).toEqual({ command: 'codex', argsPrefix: [] });
	});

	it('ignores a missing ASYNC_CODEX_BIN path and continues to PATH', () => {
		const root = makeRoot();
		writePkg(root, { name: 'empty-app', private: true });

		const resolved = resolveCodexBinary({
			platform: 'linux',
			arch: 'x64',
			requireRoots: [path.join(root, 'package.json')],
			env: { ASYNC_CODEX_BIN: path.join(root, 'does-not-exist') },
		});

		expect(resolved.command).toBe('codex');
	});
});

describe('preferAsarUnpackedPath', () => {
	it('rewrites app.asar paths when the unpacked file exists', () => {
		const root = makeRoot();
		const asarPath = path.join(root, 'app.asar', 'node_modules', '@openai', 'codex-win32-x64', 'vendor', 'bin', 'codex.exe');
		const unpackedPath = path.join(
			root,
			'app.asar.unpacked',
			'node_modules',
			'@openai',
			'codex-win32-x64',
			'vendor',
			'bin',
			'codex.exe'
		);
		touch(unpackedPath);

		expect(preferAsarUnpackedPath(asarPath)).toBe(unpackedPath);
	});

	it('keeps the original path when unpacked is absent', () => {
		const asarPath = path.join('/app', 'resources', 'app.asar', 'vendor', 'bin', 'codex.exe');
		expect(preferAsarUnpackedPath(asarPath)).toBe(asarPath);
	});
});

describe('mergeCodexSpawnEnv', () => {
	it('sets managed flags and clears other package-manager managed-by markers', () => {
		const merged = mergeCodexSpawnEnv(
			{
				PATH: '/usr/bin',
				CODEX_MANAGED_BY_BUN: '1',
				CODEX_MANAGED_BY_PNPM: '1',
			},
			{
				CODEX_MANAGED_PACKAGE_ROOT: '/pkg',
				CODEX_MANAGED_BY_NPM: '1',
			}
		);
		expect(merged.PATH).toBe('/usr/bin');
		expect(merged.CODEX_MANAGED_PACKAGE_ROOT).toBe('/pkg');
		expect(merged.CODEX_MANAGED_BY_NPM).toBe('1');
		expect(merged.CODEX_MANAGED_BY_BUN).toBeUndefined();
		expect(merged.CODEX_MANAGED_BY_PNPM).toBeUndefined();
	});
});
