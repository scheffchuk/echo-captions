#!/usr/bin/env node
import { execFileSync } from "node:child_process";

const ALLOWED_EXACT = new Set([
	"README.md",
	"AGENTS.md",
	"CLAUDE.md",
	"PRINCIPLES.md",
	"PRODUCT.md",
	"DESIGN.md",
	"SECURITY.md",
	"CHANGELOG.md",
	"CONTRIBUTING.md",
	"LICENSE.md",
]);

const ALLOWED_PREFIXES = ["docs/", ".github/", "skills/"];

function isAllowedMarkdown(filePath) {
	if (!/\.mdx?$/i.test(filePath)) return true;

	if (ALLOWED_EXACT.has(filePath)) return true;

	return ALLOWED_PREFIXES.some((prefix) => filePath.startsWith(prefix));
}

function git(args, cwd) {
	return execFileSync("git", args, { cwd, encoding: "utf8" });
}

function refExists(ref, cwd) {
	try {
		execFileSync(
			"git",
			["rev-parse", "--verify", "--quiet", `${ref}^{commit}`],
			{
				cwd,
				stdio: "ignore",
			},
		);

		return true;
	} catch {
		return false;
	}
}

function hasMergeBase(baseRef, cwd) {
	try {
		execFileSync("git", ["merge-base", baseRef, "HEAD"], {
			cwd,
			stdio: "ignore",
		});

		return true;
	} catch {
		return false;
	}
}

function resolveRepoRoot() {
	return execFileSync("git", ["rev-parse", "--show-toplevel"], {
		encoding: "utf8",
	}).trim();
}

function resolveBaseRef(explicitBase, cwd) {
	if (explicitBase !== undefined) {
		if (!refExists(explicitBase, cwd) || !hasMergeBase(explicitBase, cwd)) {
			console.error(
				`Invalid or unreachable --base ref "${explicitBase}" (ensure git history is fetched with fetch-depth: 0).`,
			);
			process.exit(1);
		}

		return explicitBase;
	}

	const candidates = [];

	if (process.env.GITHUB_BASE_REF) {
		candidates.push(
			`origin/${process.env.GITHUB_BASE_REF}`,
			process.env.GITHUB_BASE_REF,
		);
	}

	candidates.push("origin/main", "origin/master", "main", "master");

	for (const candidate of candidates) {
		if (refExists(candidate, cwd) && hasMergeBase(candidate, cwd)) {
			return candidate;
		}
	}

	if (process.env.CI || process.env.GITHUB_BASE_REF) {
		console.error(
			"Could not resolve a merge-base ref in CI. Configure actions/checkout with fetch-depth: 0 or pass --base <ref>.",
		);
		process.exit(1);
	}

	return null;
}

function parseNullDelimited(output) {
	return output.split("\0").filter((entry) => entry.length > 0);
}

function listAddedFiles(baseRef, cwd) {
	const files = new Set();

	if (baseRef) {
		const out = git(
			[
				"diff",
				"--name-only",
				"--no-renames",
				"--diff-filter=A",
				"-z",
				`${baseRef}...HEAD`,
			],
			cwd,
		);

		for (const filePath of parseNullDelimited(out)) {
			files.add(filePath);
		}
	}

	const staged = git(
		[
			"diff",
			"--cached",
			"--name-only",
			"--no-renames",
			"--diff-filter=A",
			"-z",
		],
		cwd,
	);

	for (const filePath of parseNullDelimited(staged)) {
		files.add(filePath);
	}

	const untracked = git(
		["ls-files", "--others", "--exclude-standard", "-z"],
		cwd,
	);

	for (const filePath of parseNullDelimited(untracked)) {
		files.add(filePath);
	}

	return [...files].sort();
}

const args = process.argv.slice(2);

let explicitBase;

for (let i = 0; i < args.length; i += 1) {
	if (args[i] === "--base") {
		const next = args[i + 1];

		if (!next || next.startsWith("--")) {
			console.error("Missing value for --base <ref>.");
			process.exit(1);
		}

		explicitBase = next;
		i += 1;
	} else {
		console.error(`Unknown argument: ${args[i]}`);
		process.exit(1);
	}
}

const repoRoot = resolveRepoRoot();

const baseRef = resolveBaseRef(explicitBase, repoRoot);

const addedFiles = listAddedFiles(baseRef, repoRoot);

const violations = addedFiles.filter(
	(filePath) => !isAllowedMarkdown(filePath),
);

if (violations.length > 0) {
	console.error("Unsolicited markdown files detected outside allowlist:");

	for (const filePath of violations) {
		console.error(`  - ${filePath}`);
	}

	console.error(
		"Move intentional documentation under docs/ or remove stray agent notes before shipping.",
	);
	process.exit(1);
}

console.log(
	`Markdown allowlist clean (${addedFiles.length} added/untracked files checked${baseRef ? ` against ${baseRef}` : ""}).`,
);
