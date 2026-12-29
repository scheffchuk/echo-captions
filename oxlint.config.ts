import { defineConfig } from "oxlint";

export default defineConfig({
	plugins: ["typescript", "react", "jsx-a11y", "import", "unicorn", "oxc"],
	categories: {
		correctness: "error",
	},
	env: {
		builtin: true,
		browser: true,
		node: true,
	},
	ignorePatterns: [
		".agent/**",
		".agents/**",
		".claude/**",
		".codex/**",
		".continue/**",
		".cursor/**",
		".gemini/**",
		".opencode/**",
		".output/**",
		".pi/**",
		".roo/**",
		".windsurf/**",
		"components/ui/**",
		"convex/_generated/**",
		"dist/**",
		"lib/block-caret.ts",
		"lib/chosen-item.ts",
		"lib/haptics.ts",
		"lib/input-modality.ts",
		"lib/install.ts",
		"lib/safari-tabbing.ts",
		"lib/sound.ts",
		"playwright-report/**",
		"src/components/ui/**",
		"src/routeTree.gen.ts",
		"**/*.gen.ts",
		"test-results/**",
		"tools/oxlint/**",
	],
	jsPlugins: [
		{ name: "anti-slop", specifier: "./tools/oxlint/anti-slop/index.ts" },
		{
			name: "anti-slop-effect",
			specifier: "./tools/oxlint/anti-slop/effect/index.ts",
		},
		{ name: "guardrails", specifier: "./tools/oxlint/guardrails.mjs" },
	],
	rules: {
		"jsx-a11y/no-autofocus": "off",
		"oxc/no-accumulating-spread": "error",
		"typescript/ban-ts-comment": [
			"error",
			{
				"ts-expect-error": true,
				"ts-ignore": true,
				"ts-nocheck": true,
			},
		],
		"typescript/no-explicit-any": "error",
		"guardrails/no-prose-comments": "error",
		"guardrails/no-direct-process-env": "error",
		"anti-slop/no-array-filter-map": "error",
		"anti-slop/no-reduce-accumulator-copy": "error",
		"anti-slop/no-chained-type-assertions": "error",
		"anti-slop/no-conditional-empty-object-spread": "error",
		"anti-slop/no-known-value-widening": "error",
		"anti-slop/no-module-mocking": "error",
		"anti-slop/no-object-parameters": "error",
		"anti-slop/no-reflect-apply": "error",
		"anti-slop/no-reflect-get": "error",
		"anti-slop/no-runtime-typeof": "error",
		"anti-slop/no-shape-in-symbol-names": "error",
		"anti-slop/no-unknown-parameters": "error",
		"anti-slop/no-unknown-returns": "error",
		"anti-slop/no-unknown-type-aliases": "error",
		"anti-slop/no-unsafe-dictionary-type": "error",
		"anti-slop/no-widen-then-assert": "error",
		"anti-slop/require-readable-spacing": "error",
		"anti-slop-effect/no-manual-effect-error-tag": "error",
		"anti-slop-effect/no-manual-tag-comparison": "error",
		"anti-slop-effect/no-manual-tagged-construction": "error",
		"anti-slop-effect/no-service-constructor-imports": "error",
		"anti-slop-effect/prefer-effect-match": "error",
	},
	overrides: [
		{
			files: [
				"**/*.client.{ts,tsx}",
				"components/**/*.{ts,tsx}",
				"src/components/**/*.{ts,tsx}",
				"hooks/**/*.{ts,tsx}",
				"src/hooks/**/*.{ts,tsx}",
			],
			rules: {
				"eslint/no-restricted-imports": [
					"error",
					{
						paths: [
							{
								name: "fs",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "path",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "crypto",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "child_process",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "os",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "net",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "tls",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "http",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "https",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "dns",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "stream",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "worker_threads",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "vm",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "zlib",
								message: "Client code must not import Node built-ins.",
							},
							{
								name: "process",
								message: "Client code must not import Node built-ins.",
							},
						],
						patterns: [
							{
								group: [
									"**/*.server",
									"**/*.server.*",
									"**/server",
									"**/server/**",
									"node:*",
									"fs/*",
									"path/*",
									"crypto/*",
									"stream/*",
								],
								message:
									"Client code must not import server-only modules or Node built-ins.",
							},
						],
					},
				],
			},
		},
		{
			files: ["**/*.server.{ts,tsx}"],
			rules: {
				"eslint/no-restricted-imports": "off",
			},
		},
		{
			files: [
				"src/routes/**/*.{ts,tsx}",
				"src/components/**/*.{ts,tsx}",
				"components/**/*.{ts,tsx}",
			],
			rules: {
				"guardrails/no-raw-use-effect": "error",
			},
		},
		{
			files: ["**/*.hot.{ts,tsx,js,mjs}"],
			rules: {
				"guardrails/no-hot-path-allocations": "error",
			},
		},
		{
			files: [
				"**/env.ts",
				"**/env.mjs",
				"**/env.server.ts",
				"**/env.client.ts",
				"**/*.config.{ts,js,mjs,cjs}",
				"scripts/**",
				"convex/**",
			],
			rules: {
				"guardrails/no-direct-process-env": "off",
			},
		},
		{
			files: [
				"e2e/**",
				"tests/**",
				"test/**",
				"**/*.test.{ts,tsx}",
				"**/*.spec.{ts,tsx}",
			],
			rules: {
				"eslint/no-restricted-imports": "off",
				"guardrails/no-direct-process-env": "off",
				"guardrails/no-raw-use-effect": "off",
			},
		},
	],
});
