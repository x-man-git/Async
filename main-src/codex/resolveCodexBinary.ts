import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';

/**
 * Resolve a `codex` CLI binary for spawning `codex app-server` / login.
 *
 * Prefers the platform-native binary from `@openai/codex-<platform>` (or the
 * vendor tree next to `@openai/codex`) so Windows Electron does not go through
 * the npm JS shim. That shim cannot `execve` on Windows and `spawn`s
 * `codex.exe` (console subsystem) without `windowsHide`, which allocates a
 * visible console when the parent is a GUI process.
 *
 * Then `ASYNC_CODEX_BIN`, then PATH (`codex`).
 */

export type ResolvedCodexBinary = {
	command: string;
	argsPrefix: string[];
	/**
	 * Env the npm JS shim would set for a managed install. Merge into the
	 * spawn env when launching the native binary directly.
	 */
	env?: NodeJS.ProcessEnv;
};

export type ResolveCodexBinaryOptions = {
	platform?: NodeJS.Platform;
	arch?: string;
	env?: NodeJS.ProcessEnv;
	/** Absolute paths to package.json files used as createRequire roots. */
	requireRoots?: string[];
	execPath?: string;
};

const PLATFORM_PACKAGE_BY_TARGET: Record<string, string> = {
	'x86_64-unknown-linux-musl': '@openai/codex-linux-x64',
	'aarch64-unknown-linux-musl': '@openai/codex-linux-arm64',
	'x86_64-apple-darwin': '@openai/codex-darwin-x64',
	'aarch64-apple-darwin': '@openai/codex-darwin-arm64',
	'x86_64-pc-windows-msvc': '@openai/codex-win32-x64',
	'aarch64-pc-windows-msvc': '@openai/codex-win32-arm64',
};

const MANAGED_BY_FLAGS = [
	'CODEX_MANAGED_BY_NPM',
	'CODEX_MANAGED_BY_BUN',
	'CODEX_MANAGED_BY_PNPM',
	'CODEX_MANAGED_BY_VITE_PLUS',
] as const;

/** Map Node platform/arch to the Codex vendor target triple (same as bin/codex.js). */
export function codexTargetTriple(
	platform: NodeJS.Platform | string = process.platform,
	arch: string = process.arch
): string | null {
	switch (platform) {
		case 'linux':
		case 'android':
			if (arch === 'x64') return 'x86_64-unknown-linux-musl';
			if (arch === 'arm64') return 'aarch64-unknown-linux-musl';
			return null;
		case 'darwin':
			if (arch === 'x64') return 'x86_64-apple-darwin';
			if (arch === 'arm64') return 'aarch64-apple-darwin';
			return null;
		case 'win32':
			if (arch === 'x64') return 'x86_64-pc-windows-msvc';
			if (arch === 'arm64') return 'aarch64-pc-windows-msvc';
			return null;
		default:
			return null;
	}
}

export function codexPlatformPackageName(
	platform: NodeJS.Platform | string = process.platform,
	arch: string = process.arch
): string | null {
	const triple = codexTargetTriple(platform, arch);
	return triple ? (PLATFORM_PACKAGE_BY_TARGET[triple] ?? null) : null;
}

/**
 * Rewrite `app.asar/...` → `app.asar.unpacked/...` when the unpacked file exists.
 * Native binaries inside asar cannot be executed.
 */
export function preferAsarUnpackedPath(filePath: string): string {
	const marker = `${path.sep}app.asar${path.sep}`;
	const unpackedMarker = `${path.sep}app.asar.unpacked${path.sep}`;
	if (!filePath.includes(marker) || filePath.includes(unpackedMarker)) {
		return filePath;
	}
	const unpacked = filePath.replace(marker, unpackedMarker);
	return existsSync(unpacked) ? unpacked : filePath;
}

/** Merge base env with managed-package flags the npm shim would set. */
export function mergeCodexSpawnEnv(
	base: NodeJS.ProcessEnv = process.env,
	managed?: NodeJS.ProcessEnv
): NodeJS.ProcessEnv {
	if (!managed || Object.keys(managed).length === 0) {
		return { ...base };
	}
	const env: NodeJS.ProcessEnv = { ...base, ...managed };
	for (const flag of MANAGED_BY_FLAGS) {
		if (!(flag in managed)) {
			delete env[flag];
		}
	}
	return env;
}

function managedPackageEnv(packageRoot: string): NodeJS.ProcessEnv {
	return {
		CODEX_MANAGED_PACKAGE_ROOT: packageRoot,
		CODEX_MANAGED_BY_NPM: '1',
	};
}

function nativeBinaryName(platform: string): string {
	return platform === 'win32' ? 'codex.exe' : 'codex';
}

function tryCreateRequire(filename: string): NodeRequire | null {
	try {
		return createRequire(filename);
	} catch {
		return null;
	}
}

function resolveNativeFromRequire(
	req: NodeRequire,
	platform: string,
	arch: string
): ResolvedCodexBinary | null {
	const triple = codexTargetTriple(platform, arch);
	const platformPackage = codexPlatformPackageName(platform, arch);
	if (!triple || !platformPackage) {
		return null;
	}

	let metaRoot: string | null = null;
	try {
		metaRoot = path.dirname(req.resolve('@openai/codex/package.json'));
	} catch {
		metaRoot = null;
	}

	const vendorRoots: string[] = [];
	try {
		const platformPkgJson = req.resolve(`${platformPackage}/package.json`);
		vendorRoots.push(path.join(path.dirname(platformPkgJson), 'vendor'));
	} catch {
		/* optional dep may be absent */
	}
	if (metaRoot) {
		vendorRoots.push(path.join(metaRoot, 'vendor'));
	}

	const binaryRel = path.join(triple, 'bin', nativeBinaryName(platform));
	for (const vendorRoot of vendorRoots) {
		const candidate = preferAsarUnpackedPath(path.join(vendorRoot, binaryRel));
		if (existsSync(candidate)) {
			return {
				command: candidate,
				argsPrefix: [],
				env: managedPackageEnv(metaRoot ?? path.dirname(vendorRoot)),
			};
		}
	}
	return null;
}

export function resolveCodexBinary(options: ResolveCodexBinaryOptions = {}): ResolvedCodexBinary {
	const platform = options.platform ?? process.platform;
	const arch = options.arch ?? process.arch;
	const env = options.env ?? process.env;
	const execPath = options.execPath ?? process.execPath;

	const requireRootPaths =
		options.requireRoots ??
		[
			path.join(process.cwd(), 'package.json'),
			path.join(__dirname, '..', '..', 'package.json'),
			typeof __filename === 'string' ? __filename : '',
		].filter(Boolean);

	const requires = requireRootPaths
		.map((root) => tryCreateRequire(root))
		.filter((req): req is NodeRequire => !!req);

	for (const req of requires) {
		const native = resolveNativeFromRequire(req, platform, arch);
		if (native) {
			return native;
		}
	}

	const override = env.ASYNC_CODEX_BIN?.trim();
	if (override && existsSync(override)) {
		return { command: override, argsPrefix: [] };
	}

	// Last resort: npm JS shim (Node runs it; on Windows the shim may still
	// spawn a visible console for the native grandchild — prefer native above).
	for (const req of requires) {
		try {
			const pkgJson = req.resolve('@openai/codex/package.json');
			const root = path.dirname(pkgJson);
			const bins = [
				path.join(root, 'bin', 'codex.js'),
				path.join(root, 'bin', 'codex'),
				path.join(root, 'codex.js'),
			];
			for (const c of bins) {
				const candidate = preferAsarUnpackedPath(c);
				if (!existsSync(candidate)) {
					continue;
				}
				if (candidate.endsWith('.js')) {
					return {
						command: execPath,
						argsPrefix: [candidate],
						env: managedPackageEnv(root),
					};
				}
				return {
					command: candidate,
					argsPrefix: [],
					env: managedPackageEnv(root),
				};
			}
		} catch {
			/* try next */
		}
	}

	return { command: 'codex', argsPrefix: [] };
}
