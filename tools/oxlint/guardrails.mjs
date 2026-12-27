const EXTERNAL_URL_RE = /https?:\/\/\S+/u;
const TRIPLE_SLASH_DIRECTIVE_RE = /^\/\s*<reference\b/u;
const TOOL_DIRECTIVE_RE =
  /^\s*\*?\s*(?:@vitest-environment\b|@vite-ignore\b|@jsx(?:ImportSource|Frag|Runtime)?\b|@__PURE__\b|@__NO_SIDE_EFFECTS__\b|webpack[A-Z]\w*\s*:)/u;

function isStaticPropertyName(node, name) {
  if (!node.computed) {
    return node.property.type === "Identifier" && node.property.name === name;
  }
  return node.property.type === "Literal" && node.property.value === name;
}

const noProseCommentsRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Ban prose comments in source files; only allow comments that link an external http(s):// URL (plus optional executable compiler/bundler directives).",
    },
    messages: {
      noProseComment:
        "Prose comments are banned because they drift and justify shortcuts. Delete this comment, express intent through types and names, or include an external https:// URL if documenting an upstream issue or spec.",
    },
    schema: [
      {
        type: "object",
        properties: {
          allowTripleSlash: { type: "boolean" },
          allowToolDirectives: { type: "boolean" },
          allowJSDoc: { type: "boolean" },
        },
        additionalProperties: false,
      },
    ],
  },
  create(context) {
    const options = context.options?.[0] ?? {};
    const allowTripleSlash = options.allowTripleSlash ?? true;
    const allowToolDirectives = options.allowToolDirectives ?? true;
    const allowJSDoc = options.allowJSDoc ?? false;

    return {
      Program() {
        const comments = context.sourceCode.getAllComments();
        for (const comment of comments) {
          if (comment.type === "Shebang") continue;
          const value = comment.value;
          if (EXTERNAL_URL_RE.test(value)) continue;
          if (
            allowTripleSlash &&
            comment.type === "Line" &&
            TRIPLE_SLASH_DIRECTIVE_RE.test(value)
          ) {
            continue;
          }
          if (allowToolDirectives && TOOL_DIRECTIVE_RE.test(value)) {
            continue;
          }
          if (allowJSDoc && comment.type === "Block" && value.startsWith("*")) {
            continue;
          }
          context.report({
            loc: comment.loc,
            messageId: "noProseComment",
          });
        }
      },
    };
  },
};

const noHotPathAllocationsRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid heap allocations inside functions in *.hot.* files to prevent GC pauses on hot loops.",
    },
    messages: {
      noHotAllocation:
        "Avoid {{kind}} inside functions in *.hot.* files. Pre-allocate reusable buffers at module scope or pass a scratch object.",
    },
    schema: [],
  },
  create(context) {
    let functionDepth = 0;
    const reportIfHot = (node, kind) => {
      if (functionDepth > 0) {
        context.report({
          node,
          messageId: "noHotAllocation",
          data: { kind },
        });
      }
    };
    const enterFn = (node) => {
      if (
        functionDepth > 0 &&
        (node.type === "FunctionExpression" ||
          node.type === "ArrowFunctionExpression")
      ) {
        context.report({
          node,
          messageId: "noHotAllocation",
          data: { kind: "closure allocation" },
        });
      }
      functionDepth += 1;
    };
    const exitFn = () => {
      functionDepth -= 1;
    };

    return {
      FunctionDeclaration: enterFn,
      "FunctionDeclaration:exit": exitFn,
      FunctionExpression: enterFn,
      "FunctionExpression:exit": exitFn,
      ArrowFunctionExpression: enterFn,
      "ArrowFunctionExpression:exit": exitFn,
      NewExpression(node) {
        reportIfHot(node, "`new` allocation");
      },
      ObjectExpression(node) {
        reportIfHot(node, "object literal allocation");
      },
      ArrayExpression(node) {
        reportIfHot(node, "array literal allocation");
      },
      SpreadElement(node) {
        const parentType = node.parent?.type;
        if (parentType === "ArrayExpression" || parentType === "ObjectExpression") {
          return;
        }
        reportIfHot(node, "spread allocation");
      },
      TemplateLiteral(node) {
        if (node.expressions.length > 0) {
          reportIfHot(node, "interpolated string allocation");
        }
      },
    };
  },
};

const noDirectProcessEnvRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Forbid reading process.env outside validated environment modules.",
    },
    messages: {
      noDirectProcessEnv:
        "Do not read process.env directly in application code. Import validated variables from a dedicated env.server.ts (or env.ts) module.",
    },
    schema: [],
  },
  create(context) {
    return {
      ImportDeclaration(node) {
        const source = node.source?.value;
        if (source !== "node:process" && source !== "process") return;
        for (const specifier of node.specifiers) {
          if (
            specifier.type === "ImportSpecifier" &&
            specifier.imported.type === "Identifier" &&
            specifier.imported.name === "env"
          ) {
            context.report({
              node: specifier,
              messageId: "noDirectProcessEnv",
            });
          }
        }
      },
      MemberExpression(node) {
        if (!isStaticPropertyName(node, "env")) return;
        const obj = node.object;
        const isProcessIdentifier =
          obj.type === "Identifier" && obj.name === "process";
        const isGlobalProcess =
          obj.type === "MemberExpression" &&
          obj.object.type === "Identifier" &&
          obj.object.name === "globalThis" &&
          isStaticPropertyName(obj, "process");

        if (isProcessIdentifier || isGlobalProcess) {
          context.report({
            node,
            messageId: "noDirectProcessEnv",
          });
        }
      },
    };
  },
};

const noRawUseEffectRule = {
  meta: {
    type: "problem",
    docs: {
      description:
        "Ban raw useEffect calls in product UI components; isolate external subscriptions in dedicated hooks.",
    },
    messages: {
      noRawUseEffect:
        "Raw useEffect is banned in product UI files. Derive state during render, trigger side effects in event handlers, use data hooks, or isolate external subscriptions inside src/hooks/**.",
    },
    schema: [],
  },
  create(context) {
    return {
      CallExpression(node) {
        const callee = node.callee;
        const isDirectCall =
          callee.type === "Identifier" && callee.name === "useEffect";
        const isMemberCall =
          callee.type === "MemberExpression" &&
          callee.object.type === "Identifier" &&
          callee.object.name === "React" &&
          isStaticPropertyName(callee, "useEffect");

        if (isDirectCall || isMemberCall) {
          context.report({
            node,
            messageId: "noRawUseEffect",
          });
        }
      },
    };
  },
};

const guardrailsPlugin = {
  meta: {
    name: "guardrails",
  },
  rules: {
    "no-prose-comments": noProseCommentsRule,
    "no-hot-path-allocations": noHotPathAllocationsRule,
    "no-direct-process-env": noDirectProcessEnvRule,
    "no-raw-use-effect": noRawUseEffectRule,
  },
};

export default guardrailsPlugin;
