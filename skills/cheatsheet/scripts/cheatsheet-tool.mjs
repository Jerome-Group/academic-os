#!/usr/bin/env node
import { createRequire } from "node:module"; const require = createRequire(import.meta.url);
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __require = /* @__PURE__ */ ((x) => typeof require !== "undefined" ? require : typeof Proxy !== "undefined" ? new Proxy(x, {
  get: (a, b) => (typeof require !== "undefined" ? require : a)[b]
}) : x)(function(x) {
  if (typeof require !== "undefined") return require.apply(this, arguments);
  throw Error('Dynamic require of "' + x + '" is not supported');
});
var __esm = (fn, res) => function __init() {
  return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
};
var __commonJS = (cb, mod) => function __require2() {
  return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
};
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/identity.js
var require_identity = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/identity.js"(exports) {
    "use strict";
    var ALIAS = Symbol.for("yaml.alias");
    var DOC = Symbol.for("yaml.document");
    var MAP = Symbol.for("yaml.map");
    var PAIR = Symbol.for("yaml.pair");
    var SCALAR = Symbol.for("yaml.scalar");
    var SEQ = Symbol.for("yaml.seq");
    var NODE_TYPE = Symbol.for("yaml.node.type");
    var isAlias2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === ALIAS;
    var isDocument = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === DOC;
    var isMap = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === MAP;
    var isPair2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === PAIR;
    var isScalar2 = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SCALAR;
    var isSeq = (node) => !!node && typeof node === "object" && node[NODE_TYPE] === SEQ;
    function isCollection(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case MAP:
          case SEQ:
            return true;
        }
      return false;
    }
    function isNode(node) {
      if (node && typeof node === "object")
        switch (node[NODE_TYPE]) {
          case ALIAS:
          case MAP:
          case SCALAR:
          case SEQ:
            return true;
        }
      return false;
    }
    var hasAnchor = (node) => (isScalar2(node) || isCollection(node)) && !!node.anchor;
    exports.ALIAS = ALIAS;
    exports.DOC = DOC;
    exports.MAP = MAP;
    exports.NODE_TYPE = NODE_TYPE;
    exports.PAIR = PAIR;
    exports.SCALAR = SCALAR;
    exports.SEQ = SEQ;
    exports.hasAnchor = hasAnchor;
    exports.isAlias = isAlias2;
    exports.isCollection = isCollection;
    exports.isDocument = isDocument;
    exports.isMap = isMap;
    exports.isNode = isNode;
    exports.isPair = isPair2;
    exports.isScalar = isScalar2;
    exports.isSeq = isSeq;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/visit.js
var require_visit = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/visit.js"(exports) {
    "use strict";
    var identity = require_identity();
    var BREAK = Symbol("break visit");
    var SKIP = Symbol("skip children");
    var REMOVE = Symbol("remove node");
    function visit2(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = visit_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        visit_(null, node, visitor_, Object.freeze([]));
    }
    visit2.BREAK = BREAK;
    visit2.SKIP = SKIP;
    visit2.REMOVE = REMOVE;
    function visit_(key, node, visitor, path) {
      const ctrl = callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visit_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = visit_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = visit_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = visit_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    async function visitAsync(node, visitor) {
      const visitor_ = initVisitor(visitor);
      if (identity.isDocument(node)) {
        const cd = await visitAsync_(null, node.contents, visitor_, Object.freeze([node]));
        if (cd === REMOVE)
          node.contents = null;
      } else
        await visitAsync_(null, node, visitor_, Object.freeze([]));
    }
    visitAsync.BREAK = BREAK;
    visitAsync.SKIP = SKIP;
    visitAsync.REMOVE = REMOVE;
    async function visitAsync_(key, node, visitor, path) {
      const ctrl = await callVisitor(key, node, visitor, path);
      if (identity.isNode(ctrl) || identity.isPair(ctrl)) {
        replaceNode(key, path, ctrl);
        return visitAsync_(key, ctrl, visitor, path);
      }
      if (typeof ctrl !== "symbol") {
        if (identity.isCollection(node)) {
          path = Object.freeze(path.concat(node));
          for (let i = 0; i < node.items.length; ++i) {
            const ci = await visitAsync_(i, node.items[i], visitor, path);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              node.items.splice(i, 1);
              i -= 1;
            }
          }
        } else if (identity.isPair(node)) {
          path = Object.freeze(path.concat(node));
          const ck = await visitAsync_("key", node.key, visitor, path);
          if (ck === BREAK)
            return BREAK;
          else if (ck === REMOVE)
            node.key = null;
          const cv = await visitAsync_("value", node.value, visitor, path);
          if (cv === BREAK)
            return BREAK;
          else if (cv === REMOVE)
            node.value = null;
        }
      }
      return ctrl;
    }
    function initVisitor(visitor) {
      if (typeof visitor === "object" && (visitor.Collection || visitor.Node || visitor.Value)) {
        return Object.assign({
          Alias: visitor.Node,
          Map: visitor.Node,
          Scalar: visitor.Node,
          Seq: visitor.Node
        }, visitor.Value && {
          Map: visitor.Value,
          Scalar: visitor.Value,
          Seq: visitor.Value
        }, visitor.Collection && {
          Map: visitor.Collection,
          Seq: visitor.Collection
        }, visitor);
      }
      return visitor;
    }
    function callVisitor(key, node, visitor, path) {
      if (typeof visitor === "function")
        return visitor(key, node, path);
      if (identity.isMap(node))
        return visitor.Map?.(key, node, path);
      if (identity.isSeq(node))
        return visitor.Seq?.(key, node, path);
      if (identity.isPair(node))
        return visitor.Pair?.(key, node, path);
      if (identity.isScalar(node))
        return visitor.Scalar?.(key, node, path);
      if (identity.isAlias(node))
        return visitor.Alias?.(key, node, path);
      return void 0;
    }
    function replaceNode(key, path, node) {
      const parent = path[path.length - 1];
      if (identity.isCollection(parent)) {
        parent.items[key] = node;
      } else if (identity.isPair(parent)) {
        if (key === "key")
          parent.key = node;
        else
          parent.value = node;
      } else if (identity.isDocument(parent)) {
        parent.contents = node;
      } else {
        const pt = identity.isAlias(parent) ? "alias" : "scalar";
        throw new Error(`Cannot replace node with ${pt} parent`);
      }
    }
    exports.visit = visit2;
    exports.visitAsync = visitAsync;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/directives.js
var require_directives = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/directives.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit2 = require_visit();
    var escapeChars = {
      "!": "%21",
      ",": "%2C",
      "[": "%5B",
      "]": "%5D",
      "{": "%7B",
      "}": "%7D"
    };
    var escapeTagName = (tn) => tn.replace(/[!,[\]{}]/g, (ch) => escapeChars[ch]);
    var Directives = class _Directives {
      constructor(yaml, tags) {
        this.docStart = null;
        this.docEnd = false;
        this.yaml = Object.assign({}, _Directives.defaultYaml, yaml);
        this.tags = Object.assign({}, _Directives.defaultTags, tags);
      }
      clone() {
        const copy = new _Directives(this.yaml, this.tags);
        copy.docStart = this.docStart;
        return copy;
      }
      /**
       * During parsing, get a Directives instance for the current document and
       * update the stream state according to the current version's spec.
       */
      atDocument() {
        const res = new _Directives(this.yaml, this.tags);
        switch (this.yaml.version) {
          case "1.1":
            this.atNextDocument = true;
            break;
          case "1.2":
            this.atNextDocument = false;
            this.yaml = {
              explicit: _Directives.defaultYaml.explicit,
              version: "1.2"
            };
            this.tags = Object.assign({}, _Directives.defaultTags);
            break;
        }
        return res;
      }
      /**
       * @param onError - May be called even if the action was successful
       * @returns `true` on success
       */
      add(line, onError) {
        if (this.atNextDocument) {
          this.yaml = { explicit: _Directives.defaultYaml.explicit, version: "1.1" };
          this.tags = Object.assign({}, _Directives.defaultTags);
          this.atNextDocument = false;
        }
        const parts = line.trim().split(/[ \t]+/);
        const name = parts.shift();
        switch (name) {
          case "%TAG": {
            if (parts.length !== 2) {
              onError(0, "%TAG directive should contain exactly two parts");
              if (parts.length < 2)
                return false;
            }
            const [handle, prefix] = parts;
            this.tags[handle] = prefix;
            return true;
          }
          case "%YAML": {
            this.yaml.explicit = true;
            if (parts.length !== 1) {
              onError(0, "%YAML directive should contain exactly one part");
              return false;
            }
            const [version] = parts;
            if (version === "1.1" || version === "1.2") {
              this.yaml.version = version;
              return true;
            } else {
              const isValid = /^\d+\.\d+$/.test(version);
              onError(6, `Unsupported YAML version ${version}`, isValid);
              return false;
            }
          }
          default:
            onError(0, `Unknown directive ${name}`, true);
            return false;
        }
      }
      /**
       * Resolves a tag, matching handles to those defined in %TAG directives.
       *
       * @returns Resolved tag, which may also be the non-specific tag `'!'` or a
       *   `'!local'` tag, or `null` if unresolvable.
       */
      tagName(source, onError) {
        if (source === "!")
          return "!";
        if (source[0] !== "!") {
          onError(`Not a valid tag: ${source}`);
          return null;
        }
        if (source[1] === "<") {
          const verbatim = source.slice(2, -1);
          if (verbatim === "!" || verbatim === "!!") {
            onError(`Verbatim tags aren't resolved, so ${source} is invalid.`);
            return null;
          }
          if (source[source.length - 1] !== ">")
            onError("Verbatim tags must end with a >");
          return verbatim;
        }
        const [, handle, suffix] = source.match(/^(.*!)([^!]*)$/s);
        if (!suffix)
          onError(`The ${source} tag has no suffix`);
        const prefix = this.tags[handle];
        if (prefix) {
          try {
            return prefix + decodeURIComponent(suffix);
          } catch (error) {
            onError(String(error));
            return null;
          }
        }
        if (handle === "!")
          return source;
        onError(`Could not resolve tag: ${source}`);
        return null;
      }
      /**
       * Given a fully resolved tag, returns its printable string form,
       * taking into account current tag prefixes and defaults.
       */
      tagString(tag) {
        for (const [handle, prefix] of Object.entries(this.tags)) {
          if (tag.startsWith(prefix))
            return handle + escapeTagName(tag.substring(prefix.length));
        }
        return tag[0] === "!" ? tag : `!<${tag}>`;
      }
      toString(doc) {
        const lines = this.yaml.explicit ? [`%YAML ${this.yaml.version || "1.2"}`] : [];
        const tagEntries = Object.entries(this.tags);
        let tagNames;
        if (doc && tagEntries.length > 0 && identity.isNode(doc.contents)) {
          const tags = {};
          visit2.visit(doc.contents, (_key, node) => {
            if (identity.isNode(node) && node.tag)
              tags[node.tag] = true;
          });
          tagNames = Object.keys(tags);
        } else
          tagNames = [];
        for (const [handle, prefix] of tagEntries) {
          if (handle === "!!" && prefix === "tag:yaml.org,2002:")
            continue;
          if (!doc || tagNames.some((tn) => tn.startsWith(prefix)))
            lines.push(`%TAG ${handle} ${prefix}`);
        }
        return lines.join("\n");
      }
    };
    Directives.defaultYaml = { explicit: false, version: "1.2" };
    Directives.defaultTags = { "!!": "tag:yaml.org,2002:" };
    exports.Directives = Directives;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/anchors.js
var require_anchors = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/anchors.js"(exports) {
    "use strict";
    var identity = require_identity();
    var visit2 = require_visit();
    function anchorIsValid(anchor) {
      if (/[\x00-\x19\s,[\]{}]/.test(anchor)) {
        const sa = JSON.stringify(anchor);
        const msg = `Anchor must not contain whitespace or control characters: ${sa}`;
        throw new Error(msg);
      }
      return true;
    }
    function anchorNames(root) {
      const anchors = /* @__PURE__ */ new Set();
      visit2.visit(root, {
        Value(_key, node) {
          if (node.anchor)
            anchors.add(node.anchor);
        }
      });
      return anchors;
    }
    function findNewAnchor(prefix, exclude) {
      for (let i = 1; true; ++i) {
        const name = `${prefix}${i}`;
        if (!exclude.has(name))
          return name;
      }
    }
    function createNodeAnchors(doc, prefix) {
      const aliasObjects = [];
      const sourceObjects = /* @__PURE__ */ new Map();
      let prevAnchors = null;
      return {
        onAnchor: (source) => {
          aliasObjects.push(source);
          prevAnchors ?? (prevAnchors = anchorNames(doc));
          const anchor = findNewAnchor(prefix, prevAnchors);
          prevAnchors.add(anchor);
          return anchor;
        },
        /**
         * With circular references, the source node is only resolved after all
         * of its child nodes are. This is why anchors are set only after all of
         * the nodes have been created.
         */
        setAnchors: () => {
          for (const source of aliasObjects) {
            const ref = sourceObjects.get(source);
            if (typeof ref === "object" && ref.anchor && (identity.isScalar(ref.node) || identity.isCollection(ref.node))) {
              ref.node.anchor = ref.anchor;
            } else {
              const error = new Error("Failed to resolve repeated object (this should not happen)");
              error.source = source;
              throw error;
            }
          }
        },
        sourceObjects
      };
    }
    exports.anchorIsValid = anchorIsValid;
    exports.anchorNames = anchorNames;
    exports.createNodeAnchors = createNodeAnchors;
    exports.findNewAnchor = findNewAnchor;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/applyReviver.js
var require_applyReviver = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/applyReviver.js"(exports) {
    "use strict";
    function applyReviver(reviver, obj, key, val) {
      if (val && typeof val === "object") {
        if (Array.isArray(val)) {
          for (let i = 0, len = val.length; i < len; ++i) {
            const v0 = val[i];
            const v1 = applyReviver(reviver, val, String(i), v0);
            if (v1 === void 0)
              delete val[i];
            else if (v1 !== v0)
              val[i] = v1;
          }
        } else if (val instanceof Map) {
          for (const k of Array.from(val.keys())) {
            const v0 = val.get(k);
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              val.delete(k);
            else if (v1 !== v0)
              val.set(k, v1);
          }
        } else if (val instanceof Set) {
          for (const v0 of Array.from(val)) {
            const v1 = applyReviver(reviver, val, v0, v0);
            if (v1 === void 0)
              val.delete(v0);
            else if (v1 !== v0) {
              val.delete(v0);
              val.add(v1);
            }
          }
        } else {
          for (const [k, v0] of Object.entries(val)) {
            const v1 = applyReviver(reviver, val, k, v0);
            if (v1 === void 0)
              delete val[k];
            else if (v1 !== v0)
              val[k] = v1;
          }
        }
      }
      return reviver.call(obj, key, val);
    }
    exports.applyReviver = applyReviver;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/toJS.js
var require_toJS = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/toJS.js"(exports) {
    "use strict";
    var identity = require_identity();
    function toJS(value, arg, ctx) {
      if (Array.isArray(value))
        return value.map((v, i) => toJS(v, String(i), ctx));
      if (value && typeof value.toJSON === "function") {
        if (!ctx || !identity.hasAnchor(value))
          return value.toJSON(arg, ctx);
        const data = { aliasCount: 0, count: 1, res: void 0 };
        ctx.anchors.set(value, data);
        ctx.onCreate = (res2) => {
          data.res = res2;
          delete ctx.onCreate;
        };
        const res = value.toJSON(arg, ctx);
        if (ctx.onCreate)
          ctx.onCreate(res);
        return res;
      }
      if (typeof value === "bigint" && !ctx?.keep)
        return Number(value);
      return value;
    }
    exports.toJS = toJS;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Node.js
var require_Node = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Node.js"(exports) {
    "use strict";
    var applyReviver = require_applyReviver();
    var identity = require_identity();
    var toJS = require_toJS();
    var NodeBase = class {
      constructor(type) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: type });
      }
      /** Create a copy of this node.  */
      clone() {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** A plain JavaScript representation of this node. */
      toJS(doc, { mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        if (!identity.isDocument(doc))
          throw new TypeError("A document argument is required");
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc,
          keep: true,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this, "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
    };
    exports.NodeBase = NodeBase;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Alias.js
var require_Alias = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Alias.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var visit2 = require_visit();
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var Alias = class extends Node.NodeBase {
      constructor(source) {
        super(identity.ALIAS);
        this.source = source;
        Object.defineProperty(this, "tag", {
          set() {
            throw new Error("Alias nodes cannot have tags");
          }
        });
      }
      /**
       * Resolve the value of this alias within `doc`, finding the last
       * instance of the `source` anchor before this node.
       */
      resolve(doc, ctx) {
        if (ctx?.maxAliasCount === 0)
          throw new ReferenceError("Alias resolution is disabled");
        let nodes;
        if (ctx?.aliasResolveCache) {
          nodes = ctx.aliasResolveCache;
        } else {
          nodes = [];
          visit2.visit(doc, {
            Node: (_key, node) => {
              if (identity.isAlias(node) || identity.hasAnchor(node))
                nodes.push(node);
            }
          });
          if (ctx)
            ctx.aliasResolveCache = nodes;
        }
        let found = void 0;
        for (const node of nodes) {
          if (node === this)
            break;
          if (node.anchor === this.source)
            found = node;
        }
        return found;
      }
      toJSON(_arg, ctx) {
        if (!ctx)
          return { source: this.source };
        const { anchors: anchors2, doc, maxAliasCount } = ctx;
        const source = this.resolve(doc, ctx);
        if (!source) {
          const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
          throw new ReferenceError(msg);
        }
        let data = anchors2.get(source);
        if (!data) {
          toJS.toJS(source, null, ctx);
          data = anchors2.get(source);
        }
        if (data?.res === void 0) {
          const msg = "This should not happen: Alias anchor was not resolved?";
          throw new ReferenceError(msg);
        }
        if (maxAliasCount >= 0) {
          data.count += 1;
          if (data.aliasCount === 0)
            data.aliasCount = getAliasCount(doc, source, anchors2);
          if (data.count * data.aliasCount > maxAliasCount) {
            const msg = "Excessive alias count indicates a resource exhaustion attack";
            throw new ReferenceError(msg);
          }
        }
        return data.res;
      }
      toString(ctx, _onComment, _onChompKeep) {
        const src = `*${this.source}`;
        if (ctx) {
          anchors.anchorIsValid(this.source);
          if (ctx.options.verifyAliasOrder && !ctx.anchors.has(this.source)) {
            const msg = `Unresolved alias (the anchor must be set before the alias): ${this.source}`;
            throw new Error(msg);
          }
          if (ctx.implicitKey)
            return `${src} `;
        }
        return src;
      }
    };
    function getAliasCount(doc, node, anchors2) {
      if (identity.isAlias(node)) {
        const source = node.resolve(doc);
        const anchor = anchors2 && source && anchors2.get(source);
        return anchor ? anchor.count * anchor.aliasCount : 0;
      } else if (identity.isCollection(node)) {
        let count = 0;
        for (const item of node.items) {
          const c = getAliasCount(doc, item, anchors2);
          if (c > count)
            count = c;
        }
        return count;
      } else if (identity.isPair(node)) {
        const kc = getAliasCount(doc, node.key, anchors2);
        const vc = getAliasCount(doc, node.value, anchors2);
        return Math.max(kc, vc);
      }
      return 1;
    }
    exports.Alias = Alias;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Scalar.js
var require_Scalar = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Node = require_Node();
    var toJS = require_toJS();
    var isScalarValue = (value) => !value || typeof value !== "function" && typeof value !== "object";
    var Scalar = class extends Node.NodeBase {
      constructor(value) {
        super(identity.SCALAR);
        this.value = value;
      }
      toJSON(arg, ctx) {
        return ctx?.keep ? this.value : toJS.toJS(this.value, arg, ctx);
      }
      toString() {
        return String(this.value);
      }
    };
    Scalar.BLOCK_FOLDED = "BLOCK_FOLDED";
    Scalar.BLOCK_LITERAL = "BLOCK_LITERAL";
    Scalar.PLAIN = "PLAIN";
    Scalar.QUOTE_DOUBLE = "QUOTE_DOUBLE";
    Scalar.QUOTE_SINGLE = "QUOTE_SINGLE";
    exports.Scalar = Scalar;
    exports.isScalarValue = isScalarValue;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/createNode.js
var require_createNode = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/createNode.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var defaultTagPrefix = "tag:yaml.org,2002:";
    function findTagObject(value, tagName, tags) {
      if (tagName) {
        const match = tags.filter((t) => t.tag === tagName);
        const tagObj = match.find((t) => !t.format) ?? match[0];
        if (!tagObj)
          throw new Error(`Tag ${tagName} not found`);
        return tagObj;
      }
      return tags.find((t) => t.identify?.(value) && !t.format);
    }
    function createNode(value, tagName, ctx) {
      if (identity.isDocument(value))
        value = value.contents;
      if (identity.isNode(value))
        return value;
      if (identity.isPair(value)) {
        const map = ctx.schema[identity.MAP].createNode?.(ctx.schema, null, ctx);
        map.items.push(value);
        return map;
      }
      if (value instanceof String || value instanceof Number || value instanceof Boolean || typeof BigInt !== "undefined" && value instanceof BigInt) {
        value = value.valueOf();
      }
      const { aliasDuplicateObjects, onAnchor, onTagObj, schema, sourceObjects } = ctx;
      let ref = void 0;
      if (aliasDuplicateObjects && value && typeof value === "object") {
        ref = sourceObjects.get(value);
        if (ref) {
          ref.anchor ?? (ref.anchor = onAnchor(value));
          return new Alias.Alias(ref.anchor);
        } else {
          ref = { anchor: null, node: null };
          sourceObjects.set(value, ref);
        }
      }
      if (tagName?.startsWith("!!"))
        tagName = defaultTagPrefix + tagName.slice(2);
      let tagObj = findTagObject(value, tagName, schema.tags);
      if (!tagObj) {
        if (value && typeof value.toJSON === "function") {
          value = value.toJSON();
        }
        if (!value || typeof value !== "object") {
          const node2 = new Scalar.Scalar(value);
          if (ref)
            ref.node = node2;
          return node2;
        }
        tagObj = value instanceof Map ? schema[identity.MAP] : Symbol.iterator in Object(value) ? schema[identity.SEQ] : schema[identity.MAP];
      }
      if (onTagObj) {
        onTagObj(tagObj);
        delete ctx.onTagObj;
      }
      const node = tagObj?.createNode ? tagObj.createNode(ctx.schema, value, ctx) : typeof tagObj?.nodeClass?.from === "function" ? tagObj.nodeClass.from(ctx.schema, value, ctx) : new Scalar.Scalar(value);
      if (tagName)
        node.tag = tagName;
      else if (!tagObj.default)
        node.tag = tagObj.tag;
      if (ref)
        ref.node = node;
      return node;
    }
    exports.createNode = createNode;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Collection.js
var require_Collection = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Collection.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var identity = require_identity();
    var Node = require_Node();
    function collectionFromPath(schema, path, value) {
      let v = value;
      for (let i = path.length - 1; i >= 0; --i) {
        const k = path[i];
        if (typeof k === "number" && Number.isInteger(k) && k >= 0) {
          const a = [];
          a[k] = v;
          v = a;
        } else {
          v = /* @__PURE__ */ new Map([[k, v]]);
        }
      }
      return createNode.createNode(v, void 0, {
        aliasDuplicateObjects: false,
        keepUndefined: false,
        onAnchor: () => {
          throw new Error("This should not happen, please report a bug.");
        },
        schema,
        sourceObjects: /* @__PURE__ */ new Map()
      });
    }
    var isEmptyPath = (path) => path == null || typeof path === "object" && !!path[Symbol.iterator]().next().done;
    var Collection = class extends Node.NodeBase {
      constructor(type, schema) {
        super(type);
        Object.defineProperty(this, "schema", {
          value: schema,
          configurable: true,
          enumerable: false,
          writable: true
        });
      }
      /**
       * Create a copy of this collection.
       *
       * @param schema - If defined, overwrites the original's schema
       */
      clone(schema) {
        const copy = Object.create(Object.getPrototypeOf(this), Object.getOwnPropertyDescriptors(this));
        if (schema)
          copy.schema = schema;
        copy.items = copy.items.map((it) => identity.isNode(it) || identity.isPair(it) ? it.clone(schema) : it);
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /**
       * Adds a value to the collection. For `!!map` and `!!omap` the value must
       * be a Pair instance or a `{ key, value }` object, which may not have a key
       * that already exists in the map.
       */
      addIn(path, value) {
        if (isEmptyPath(path))
          this.add(value);
        else {
          const [key, ...rest] = path;
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.addIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
      /**
       * Removes a value from the collection.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.delete(key);
        const node = this.get(key, true);
        if (identity.isCollection(node))
          return node.deleteIn(rest);
        else
          throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        const [key, ...rest] = path;
        const node = this.get(key, true);
        if (rest.length === 0)
          return !keepScalar && identity.isScalar(node) ? node.value : node;
        else
          return identity.isCollection(node) ? node.getIn(rest, keepScalar) : void 0;
      }
      hasAllNullValues(allowScalar) {
        return this.items.every((node) => {
          if (!identity.isPair(node))
            return false;
          const n = node.value;
          return n == null || allowScalar && identity.isScalar(n) && n.value == null && !n.commentBefore && !n.comment && !n.tag;
        });
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       */
      hasIn(path) {
        const [key, ...rest] = path;
        if (rest.length === 0)
          return this.has(key);
        const node = this.get(key, true);
        return identity.isCollection(node) ? node.hasIn(rest) : false;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        const [key, ...rest] = path;
        if (rest.length === 0) {
          this.set(key, value);
        } else {
          const node = this.get(key, true);
          if (identity.isCollection(node))
            node.setIn(rest, value);
          else if (node === void 0 && this.schema)
            this.set(key, collectionFromPath(this.schema, rest, value));
          else
            throw new Error(`Expected YAML collection at ${key}. Remaining path: ${rest}`);
        }
      }
    };
    exports.Collection = Collection;
    exports.collectionFromPath = collectionFromPath;
    exports.isEmptyPath = isEmptyPath;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyComment.js
var require_stringifyComment = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyComment.js"(exports) {
    "use strict";
    var stringifyComment = (str) => str.replace(/^(?!$)(?: $)?/gm, "#");
    function indentComment(comment, indent) {
      if (/^\n+$/.test(comment))
        return comment.substring(1);
      return indent ? comment.replace(/^(?! *$)/gm, indent) : comment;
    }
    var lineComment = (str, indent, comment) => str.endsWith("\n") ? indentComment(comment, indent) : comment.includes("\n") ? "\n" + indentComment(comment, indent) : (str.endsWith(" ") ? "" : " ") + comment;
    exports.indentComment = indentComment;
    exports.lineComment = lineComment;
    exports.stringifyComment = stringifyComment;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/foldFlowLines.js
var require_foldFlowLines = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/foldFlowLines.js"(exports) {
    "use strict";
    var FOLD_FLOW = "flow";
    var FOLD_BLOCK = "block";
    var FOLD_QUOTED = "quoted";
    function foldFlowLines(text2, indent, mode = "flow", { indentAtStart, lineWidth = 80, minContentWidth = 20, onFold, onOverflow } = {}) {
      if (!lineWidth || lineWidth < 0)
        return text2;
      if (lineWidth < minContentWidth)
        minContentWidth = 0;
      const endStep = Math.max(1 + minContentWidth, 1 + lineWidth - indent.length);
      if (text2.length <= endStep)
        return text2;
      const folds = [];
      const escapedFolds = {};
      let end = lineWidth - indent.length;
      if (typeof indentAtStart === "number") {
        if (indentAtStart > lineWidth - Math.max(2, minContentWidth))
          folds.push(0);
        else
          end = lineWidth - indentAtStart;
      }
      let split = void 0;
      let prev = void 0;
      let overflow = false;
      let i = -1;
      let escStart = -1;
      let escEnd = -1;
      if (mode === FOLD_BLOCK) {
        i = consumeMoreIndentedLines(text2, i, indent.length);
        if (i !== -1)
          end = i + endStep;
      }
      for (let ch; ch = text2[i += 1]; ) {
        if (mode === FOLD_QUOTED && ch === "\\") {
          escStart = i;
          switch (text2[i + 1]) {
            case "x":
              i += 3;
              break;
            case "u":
              i += 5;
              break;
            case "U":
              i += 9;
              break;
            default:
              i += 1;
          }
          escEnd = i;
        }
        if (ch === "\n") {
          if (mode === FOLD_BLOCK)
            i = consumeMoreIndentedLines(text2, i, indent.length);
          end = i + indent.length + endStep;
          split = void 0;
        } else {
          if (ch === " " && prev && prev !== " " && prev !== "\n" && prev !== "	") {
            const next = text2[i + 1];
            if (next && next !== " " && next !== "\n" && next !== "	")
              split = i;
          }
          if (i >= end) {
            if (split) {
              folds.push(split);
              end = split + endStep;
              split = void 0;
            } else if (mode === FOLD_QUOTED) {
              while (prev === " " || prev === "	") {
                prev = ch;
                ch = text2[i += 1];
                overflow = true;
              }
              const j = i > escEnd + 1 ? i - 2 : escStart - 1;
              if (escapedFolds[j])
                return text2;
              folds.push(j);
              escapedFolds[j] = true;
              end = j + endStep;
              split = void 0;
            } else {
              overflow = true;
            }
          }
        }
        prev = ch;
      }
      if (overflow && onOverflow)
        onOverflow();
      if (folds.length === 0)
        return text2;
      if (onFold)
        onFold();
      let res = text2.slice(0, folds[0]);
      for (let i2 = 0; i2 < folds.length; ++i2) {
        const fold = folds[i2];
        const end2 = folds[i2 + 1] || text2.length;
        if (fold === 0)
          res = `
${indent}${text2.slice(0, end2)}`;
        else {
          if (mode === FOLD_QUOTED && escapedFolds[fold])
            res += `${text2[fold]}\\`;
          res += `
${indent}${text2.slice(fold + 1, end2)}`;
        }
      }
      return res;
    }
    function consumeMoreIndentedLines(text2, i, indent) {
      let end = i;
      let start = i + 1;
      let ch = text2[start];
      while (ch === " " || ch === "	") {
        if (i < start + indent) {
          ch = text2[++i];
        } else {
          do {
            ch = text2[++i];
          } while (ch && ch !== "\n");
          end = i;
          start = i + 1;
          ch = text2[start];
        }
      }
      return end;
    }
    exports.FOLD_BLOCK = FOLD_BLOCK;
    exports.FOLD_FLOW = FOLD_FLOW;
    exports.FOLD_QUOTED = FOLD_QUOTED;
    exports.foldFlowLines = foldFlowLines;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyString.js
var require_stringifyString = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyString.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var foldFlowLines = require_foldFlowLines();
    var getFoldOptions = (ctx, isBlock) => ({
      indentAtStart: isBlock ? ctx.indent.length : ctx.indentAtStart,
      lineWidth: ctx.options.lineWidth,
      minContentWidth: ctx.options.minContentWidth
    });
    var containsDocumentMarker = (str) => /^(%|---|\.\.\.)/m.test(str);
    function lineLengthOverLimit(str, lineWidth, indentLength) {
      if (!lineWidth || lineWidth < 0)
        return false;
      const limit = lineWidth - indentLength;
      const strLen = str.length;
      if (strLen <= limit)
        return false;
      for (let i = 0, start = 0; i < strLen; ++i) {
        if (str[i] === "\n") {
          if (i - start > limit)
            return true;
          start = i + 1;
          if (strLen - start <= limit)
            return false;
        }
      }
      return true;
    }
    function doubleQuotedString(value, ctx) {
      const json = JSON.stringify(value);
      if (ctx.options.doubleQuotedAsJSON)
        return json;
      const { implicitKey } = ctx;
      const minMultiLineLength = ctx.options.doubleQuotedMinMultiLineLength;
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      let str = "";
      let start = 0;
      for (let i = 0, ch = json[i]; ch; ch = json[++i]) {
        if (ch === " " && json[i + 1] === "\\" && json[i + 2] === "n") {
          str += json.slice(start, i) + "\\ ";
          i += 1;
          start = i;
          ch = "\\";
        }
        if (ch === "\\")
          switch (json[i + 1]) {
            case "u":
              {
                str += json.slice(start, i);
                const code = json.substr(i + 2, 4);
                switch (code) {
                  case "0000":
                    str += "\\0";
                    break;
                  case "0007":
                    str += "\\a";
                    break;
                  case "000b":
                    str += "\\v";
                    break;
                  case "001b":
                    str += "\\e";
                    break;
                  case "0085":
                    str += "\\N";
                    break;
                  case "00a0":
                    str += "\\_";
                    break;
                  case "2028":
                    str += "\\L";
                    break;
                  case "2029":
                    str += "\\P";
                    break;
                  default:
                    if (code.substr(0, 2) === "00")
                      str += "\\x" + code.substr(2);
                    else
                      str += json.substr(i, 6);
                }
                i += 5;
                start = i + 1;
              }
              break;
            case "n":
              if (implicitKey || json[i + 2] === '"' || json.length < minMultiLineLength) {
                i += 1;
              } else {
                str += json.slice(start, i) + "\n\n";
                while (json[i + 2] === "\\" && json[i + 3] === "n" && json[i + 4] !== '"') {
                  str += "\n";
                  i += 2;
                }
                str += indent;
                if (json[i + 2] === " ")
                  str += "\\";
                i += 1;
                start = i + 1;
              }
              break;
            default:
              i += 1;
          }
      }
      str = start ? str + json.slice(start) : json;
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_QUOTED, getFoldOptions(ctx, false));
    }
    function singleQuotedString(value, ctx) {
      if (ctx.options.singleQuote === false || ctx.implicitKey && value.includes("\n") || /[ \t]\n|\n[ \t]/.test(value))
        return doubleQuotedString(value, ctx);
      const indent = ctx.indent || (containsDocumentMarker(value) ? "  " : "");
      const res = "'" + value.replace(/'/g, "''").replace(/\n+/g, `$&
${indent}`) + "'";
      return ctx.implicitKey ? res : foldFlowLines.foldFlowLines(res, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function quotedString(value, ctx) {
      const { singleQuote } = ctx.options;
      let qs;
      if (singleQuote === false)
        qs = doubleQuotedString;
      else {
        const hasDouble = value.includes('"');
        const hasSingle = value.includes("'");
        if (hasDouble && !hasSingle)
          qs = singleQuotedString;
        else if (hasSingle && !hasDouble)
          qs = doubleQuotedString;
        else
          qs = singleQuote ? singleQuotedString : doubleQuotedString;
      }
      return qs(value, ctx);
    }
    var blockEndNewlines;
    try {
      blockEndNewlines = new RegExp("(^|(?<!\n))\n+(?!\n|$)", "g");
    } catch {
      blockEndNewlines = /\n+(?!\n|$)/g;
    }
    function blockString({ comment, type, value }, ctx, onComment, onChompKeep) {
      const { blockQuote, commentString, lineWidth } = ctx.options;
      if (!blockQuote || /\n[\t ]+$/.test(value)) {
        return quotedString(value, ctx);
      }
      const indent = ctx.indent || (ctx.forceBlockIndent || containsDocumentMarker(value) ? "  " : "");
      const literal = blockQuote === "literal" ? true : blockQuote === "folded" || type === Scalar.Scalar.BLOCK_FOLDED ? false : type === Scalar.Scalar.BLOCK_LITERAL ? true : !lineLengthOverLimit(value, lineWidth, indent.length);
      if (!value)
        return literal ? "|\n" : ">\n";
      let chomp;
      let endStart;
      for (endStart = value.length; endStart > 0; --endStart) {
        const ch = value[endStart - 1];
        if (ch !== "\n" && ch !== "	" && ch !== " ")
          break;
      }
      let end = value.substring(endStart);
      const endNlPos = end.indexOf("\n");
      if (endNlPos === -1) {
        chomp = "-";
      } else if (value === end || endNlPos !== end.length - 1) {
        chomp = "+";
        if (onChompKeep)
          onChompKeep();
      } else {
        chomp = "";
      }
      if (end) {
        value = value.slice(0, -end.length);
        if (end[end.length - 1] === "\n")
          end = end.slice(0, -1);
        end = end.replace(blockEndNewlines, `$&${indent}`);
      }
      let startWithSpace = false;
      let startEnd;
      let startNlPos = -1;
      for (startEnd = 0; startEnd < value.length; ++startEnd) {
        const ch = value[startEnd];
        if (ch === " ")
          startWithSpace = true;
        else if (ch === "\n")
          startNlPos = startEnd;
        else
          break;
      }
      let start = value.substring(0, startNlPos < startEnd ? startNlPos + 1 : startEnd);
      if (start) {
        value = value.substring(start.length);
        start = start.replace(/\n+/g, `$&${indent}`);
      }
      const indentSize = indent ? "2" : "1";
      let header = (startWithSpace ? indentSize : "") + chomp;
      if (comment) {
        header += " " + commentString(comment.replace(/ ?[\r\n]+/g, " "));
        if (onComment)
          onComment();
      }
      if (!literal) {
        const foldedValue = value.replace(/\n+/g, "\n$&").replace(/(?:^|\n)([\t ].*)(?:([\n\t ]*)\n(?![\n\t ]))?/g, "$1$2").replace(/\n+/g, `$&${indent}`);
        let literalFallback = false;
        const foldOptions = getFoldOptions(ctx, true);
        if (blockQuote !== "folded" && type !== Scalar.Scalar.BLOCK_FOLDED) {
          foldOptions.onOverflow = () => {
            literalFallback = true;
          };
        }
        const body = foldFlowLines.foldFlowLines(`${start}${foldedValue}${end}`, indent, foldFlowLines.FOLD_BLOCK, foldOptions);
        if (!literalFallback)
          return `>${header}
${indent}${body}`;
      }
      value = value.replace(/\n+/g, `$&${indent}`);
      return `|${header}
${indent}${start}${value}${end}`;
    }
    function plainString(item, ctx, onComment, onChompKeep) {
      const { type, value } = item;
      const { actualString, implicitKey, indent, indentStep, inFlow } = ctx;
      if (implicitKey && value.includes("\n") || inFlow && /[[\]{},]/.test(value)) {
        return quotedString(value, ctx);
      }
      if (/^[\n\t ,[\]{}#&*!|>'"%@`]|^[?-]$|^[?-][ \t]|[\n:][ \t]|[ \t]\n|[\n\t ]#|[\n\t :]$/.test(value)) {
        return implicitKey || inFlow || !value.includes("\n") ? quotedString(value, ctx) : blockString(item, ctx, onComment, onChompKeep);
      }
      if (!implicitKey && !inFlow && type !== Scalar.Scalar.PLAIN && value.includes("\n")) {
        return blockString(item, ctx, onComment, onChompKeep);
      }
      if (containsDocumentMarker(value)) {
        if (indent === "") {
          ctx.forceBlockIndent = true;
          return blockString(item, ctx, onComment, onChompKeep);
        } else if (implicitKey && indent === indentStep) {
          return quotedString(value, ctx);
        }
      }
      const str = value.replace(/\n+/g, `$&
${indent}`);
      if (actualString) {
        const test = (tag) => tag.default && tag.tag !== "tag:yaml.org,2002:str" && tag.test?.test(str);
        const { compat, tags } = ctx.doc.schema;
        if (tags.some(test) || compat?.some(test))
          return quotedString(value, ctx);
      }
      return implicitKey ? str : foldFlowLines.foldFlowLines(str, indent, foldFlowLines.FOLD_FLOW, getFoldOptions(ctx, false));
    }
    function stringifyString(item, ctx, onComment, onChompKeep) {
      const { implicitKey, inFlow } = ctx;
      const ss = typeof item.value === "string" ? item : Object.assign({}, item, { value: String(item.value) });
      let { type } = item;
      if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
        if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u{D800}-\u{DFFF}]/u.test(ss.value))
          type = Scalar.Scalar.QUOTE_DOUBLE;
      }
      const _stringify = (_type) => {
        switch (_type) {
          case Scalar.Scalar.BLOCK_FOLDED:
          case Scalar.Scalar.BLOCK_LITERAL:
            return implicitKey || inFlow ? quotedString(ss.value, ctx) : blockString(ss, ctx, onComment, onChompKeep);
          case Scalar.Scalar.QUOTE_DOUBLE:
            return doubleQuotedString(ss.value, ctx);
          case Scalar.Scalar.QUOTE_SINGLE:
            return singleQuotedString(ss.value, ctx);
          case Scalar.Scalar.PLAIN:
            return plainString(ss, ctx, onComment, onChompKeep);
          default:
            return null;
        }
      };
      let res = _stringify(type);
      if (res === null) {
        const { defaultKeyType, defaultStringType } = ctx.options;
        const t = implicitKey && defaultKeyType || defaultStringType;
        res = _stringify(t);
        if (res === null)
          throw new Error(`Unsupported default string type ${t}`);
      }
      return res;
    }
    exports.stringifyString = stringifyString;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringify.js
var require_stringify = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringify.js"(exports) {
    "use strict";
    var anchors = require_anchors();
    var identity = require_identity();
    var stringifyComment = require_stringifyComment();
    var stringifyString = require_stringifyString();
    function createStringifyContext(doc, options) {
      const opt = Object.assign({
        blockQuote: true,
        commentString: stringifyComment.stringifyComment,
        defaultKeyType: null,
        defaultStringType: "PLAIN",
        directives: null,
        doubleQuotedAsJSON: false,
        doubleQuotedMinMultiLineLength: 40,
        falseStr: "false",
        flowCollectionPadding: true,
        indentSeq: true,
        lineWidth: 80,
        minContentWidth: 20,
        nullStr: "null",
        simpleKeys: false,
        singleQuote: null,
        trailingComma: false,
        trueStr: "true",
        verifyAliasOrder: true
      }, doc.schema.toStringOptions, options);
      let inFlow;
      switch (opt.collectionStyle) {
        case "block":
          inFlow = false;
          break;
        case "flow":
          inFlow = true;
          break;
        default:
          inFlow = null;
      }
      return {
        anchors: /* @__PURE__ */ new Set(),
        doc,
        flowCollectionPadding: opt.flowCollectionPadding ? " " : "",
        indent: "",
        indentStep: typeof opt.indent === "number" ? " ".repeat(opt.indent) : "  ",
        inFlow,
        options: opt
      };
    }
    function getTagObject(tags, item) {
      if (item.tag) {
        const match = tags.filter((t) => t.tag === item.tag);
        if (match.length > 0)
          return match.find((t) => t.format === item.format) ?? match[0];
      }
      let tagObj = void 0;
      let obj;
      if (identity.isScalar(item)) {
        obj = item.value;
        let match = tags.filter((t) => t.identify?.(obj));
        if (match.length > 1) {
          const testMatch = match.filter((t) => t.test);
          if (testMatch.length > 0)
            match = testMatch;
        }
        tagObj = match.find((t) => t.format === item.format) ?? match.find((t) => !t.format);
      } else {
        obj = item;
        tagObj = tags.find((t) => t.nodeClass && obj instanceof t.nodeClass);
      }
      if (!tagObj) {
        const name = obj?.constructor?.name ?? (obj === null ? "null" : typeof obj);
        throw new Error(`Tag not resolved for ${name} value`);
      }
      return tagObj;
    }
    function stringifyProps(node, tagObj, { anchors: anchors$1, doc }) {
      if (!doc.directives)
        return "";
      const props = [];
      const anchor = (identity.isScalar(node) || identity.isCollection(node)) && node.anchor;
      if (anchor && anchors.anchorIsValid(anchor)) {
        anchors$1.add(anchor);
        props.push(`&${anchor}`);
      }
      const tag = node.tag ?? (tagObj.default ? null : tagObj.tag);
      if (tag)
        props.push(doc.directives.tagString(tag));
      return props.join(" ");
    }
    function stringify(item, ctx, onComment, onChompKeep) {
      if (identity.isPair(item))
        return item.toString(ctx, onComment, onChompKeep);
      if (identity.isAlias(item)) {
        if (ctx.doc.directives)
          return item.toString(ctx);
        if (ctx.resolvedAliases?.has(item)) {
          throw new TypeError(`Cannot stringify circular structure without alias nodes`);
        } else {
          if (ctx.resolvedAliases)
            ctx.resolvedAliases.add(item);
          else
            ctx.resolvedAliases = /* @__PURE__ */ new Set([item]);
          item = item.resolve(ctx.doc);
        }
      }
      let tagObj = void 0;
      const node = identity.isNode(item) ? item : ctx.doc.createNode(item, { onTagObj: (o) => tagObj = o });
      tagObj ?? (tagObj = getTagObject(ctx.doc.schema.tags, node));
      const props = stringifyProps(node, tagObj, ctx);
      if (props.length > 0)
        ctx.indentAtStart = (ctx.indentAtStart ?? 0) + props.length + 1;
      const str = typeof tagObj.stringify === "function" ? tagObj.stringify(node, ctx, onComment, onChompKeep) : identity.isScalar(node) ? stringifyString.stringifyString(node, ctx, onComment, onChompKeep) : node.toString(ctx, onComment, onChompKeep);
      if (!props)
        return str;
      return identity.isScalar(node) || str[0] === "{" || str[0] === "[" ? `${props} ${str}` : `${props}
${ctx.indent}${str}`;
    }
    exports.createStringifyContext = createStringifyContext;
    exports.stringify = stringify;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyPair.js
var require_stringifyPair = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyPair.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyPair({ key, value }, ctx, onComment, onChompKeep) {
      const { allNullValues, doc, indent, indentStep, options: { commentString, indentSeq, simpleKeys } } = ctx;
      let keyComment = identity.isNode(key) && key.comment || null;
      if (simpleKeys) {
        if (keyComment) {
          throw new Error("With simple keys, key nodes cannot have comments");
        }
        if (identity.isCollection(key) || !identity.isNode(key) && typeof key === "object") {
          const msg = "With simple keys, collection cannot be used as a key value";
          throw new Error(msg);
        }
      }
      let explicitKey = !simpleKeys && (!key || keyComment && value == null && !ctx.inFlow || identity.isCollection(key) || (identity.isScalar(key) ? key.type === Scalar.Scalar.BLOCK_FOLDED || key.type === Scalar.Scalar.BLOCK_LITERAL : typeof key === "object"));
      ctx = Object.assign({}, ctx, {
        allNullValues: false,
        implicitKey: !explicitKey && (simpleKeys || !allNullValues),
        indent: indent + indentStep
      });
      let keyCommentDone = false;
      let chompKeep = false;
      let str = stringify.stringify(key, ctx, () => keyCommentDone = true, () => chompKeep = true);
      if (!explicitKey && !ctx.inFlow && str.length > 1024) {
        if (simpleKeys)
          throw new Error("With simple keys, single line scalar must not span more than 1024 characters");
        explicitKey = true;
      }
      if (ctx.inFlow) {
        if (allNullValues || value == null) {
          if (keyCommentDone && onComment)
            onComment();
          return str === "" ? "?" : explicitKey ? `? ${str}` : str;
        }
      } else if (allNullValues && !simpleKeys || value == null && explicitKey) {
        str = `? ${str}`;
        if (keyComment && !keyCommentDone) {
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        } else if (chompKeep && onChompKeep)
          onChompKeep();
        return str;
      }
      if (keyCommentDone)
        keyComment = null;
      if (explicitKey) {
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
        str = `? ${str}
${indent}:`;
      } else {
        str = `${str}:`;
        if (keyComment)
          str += stringifyComment.lineComment(str, ctx.indent, commentString(keyComment));
      }
      let vsb, vcb, valueComment;
      if (identity.isNode(value)) {
        vsb = !!value.spaceBefore;
        vcb = value.commentBefore;
        valueComment = value.comment;
      } else {
        vsb = false;
        vcb = null;
        valueComment = null;
        if (value && typeof value === "object")
          value = doc.createNode(value);
      }
      ctx.implicitKey = false;
      if (!explicitKey && !keyComment && identity.isScalar(value))
        ctx.indentAtStart = str.length + 1;
      chompKeep = false;
      if (!indentSeq && indentStep.length >= 2 && !ctx.inFlow && !explicitKey && identity.isSeq(value) && !value.flow && !value.tag && !value.anchor) {
        ctx.indent = ctx.indent.substring(2);
      }
      let valueCommentDone = false;
      const valueStr = stringify.stringify(value, ctx, () => valueCommentDone = true, () => chompKeep = true);
      let ws = " ";
      if (keyComment || vsb || vcb) {
        ws = vsb ? "\n" : "";
        if (vcb) {
          const cs = commentString(vcb);
          ws += `
${stringifyComment.indentComment(cs, ctx.indent)}`;
        }
        if (valueStr === "" && !ctx.inFlow) {
          if (ws === "\n" && valueComment)
            ws = "\n\n";
        } else {
          ws += `
${ctx.indent}`;
        }
      } else if (!explicitKey && identity.isCollection(value)) {
        const vs0 = valueStr[0];
        const nl0 = valueStr.indexOf("\n");
        const hasNewline = nl0 !== -1;
        const flow = ctx.inFlow ?? value.flow ?? value.items.length === 0;
        if (hasNewline || !flow) {
          let hasPropsLine = false;
          if (hasNewline && (vs0 === "&" || vs0 === "!")) {
            let sp0 = valueStr.indexOf(" ");
            if (vs0 === "&" && sp0 !== -1 && sp0 < nl0 && valueStr[sp0 + 1] === "!") {
              sp0 = valueStr.indexOf(" ", sp0 + 1);
            }
            if (sp0 === -1 || nl0 < sp0)
              hasPropsLine = true;
          }
          if (!hasPropsLine)
            ws = `
${ctx.indent}`;
        }
      } else if (valueStr === "" || valueStr[0] === "\n") {
        ws = "";
      }
      str += ws + valueStr;
      if (ctx.inFlow) {
        if (valueCommentDone && onComment)
          onComment();
      } else if (valueComment && !valueCommentDone) {
        str += stringifyComment.lineComment(str, ctx.indent, commentString(valueComment));
      } else if (chompKeep && onChompKeep) {
        onChompKeep();
      }
      return str;
    }
    exports.stringifyPair = stringifyPair;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/log.js
var require_log = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/log.js"(exports) {
    "use strict";
    var node_process = __require("process");
    function debug(logLevel, ...messages) {
      if (logLevel === "debug")
        console.log(...messages);
    }
    function warn(logLevel, warning) {
      if (logLevel === "debug" || logLevel === "warn") {
        if (typeof node_process.emitWarning === "function")
          node_process.emitWarning(warning);
        else
          console.warn(warning);
      }
    }
    exports.debug = debug;
    exports.warn = warn;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/merge.js
var require_merge = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/merge.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var MERGE_KEY = "<<";
    var merge = {
      identify: (value) => value === MERGE_KEY || typeof value === "symbol" && value.description === MERGE_KEY,
      default: "key",
      tag: "tag:yaml.org,2002:merge",
      test: /^<<$/,
      resolve: () => Object.assign(new Scalar.Scalar(Symbol(MERGE_KEY)), {
        addToJSMap: addMergeToJSMap
      }),
      stringify: () => MERGE_KEY
    };
    var isMergeKey = (ctx, key) => (merge.identify(key) || identity.isScalar(key) && (!key.type || key.type === Scalar.Scalar.PLAIN) && merge.identify(key.value)) && ctx?.doc.schema.tags.some((tag) => tag.tag === merge.tag && tag.default);
    function addMergeToJSMap(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (identity.isSeq(source))
        for (const it of source.items)
          mergeValue(ctx, map, it);
      else if (Array.isArray(source))
        for (const it of source)
          mergeValue(ctx, map, it);
      else
        mergeValue(ctx, map, source);
    }
    function mergeValue(ctx, map, value) {
      const source = resolveAliasValue(ctx, value);
      if (!identity.isMap(source))
        throw new Error("Merge sources must be maps or map aliases");
      const srcMap = source.toJSON(null, ctx, Map);
      for (const [key, value2] of srcMap) {
        if (map instanceof Map) {
          if (!map.has(key))
            map.set(key, value2);
        } else if (map instanceof Set) {
          map.add(key);
        } else if (!Object.prototype.hasOwnProperty.call(map, key)) {
          Object.defineProperty(map, key, {
            value: value2,
            writable: true,
            enumerable: true,
            configurable: true
          });
        }
      }
      return map;
    }
    function resolveAliasValue(ctx, value) {
      return ctx && identity.isAlias(value) ? value.resolve(ctx.doc, ctx) : value;
    }
    exports.addMergeToJSMap = addMergeToJSMap;
    exports.isMergeKey = isMergeKey;
    exports.merge = merge;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/addPairToJSMap.js
var require_addPairToJSMap = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/addPairToJSMap.js"(exports) {
    "use strict";
    var log = require_log();
    var merge = require_merge();
    var stringify = require_stringify();
    var identity = require_identity();
    var toJS = require_toJS();
    function addPairToJSMap(ctx, map, { key, value }) {
      if (identity.isNode(key) && key.addToJSMap)
        key.addToJSMap(ctx, map, value);
      else if (merge.isMergeKey(ctx, key))
        merge.addMergeToJSMap(ctx, map, value);
      else {
        const jsKey = toJS.toJS(key, "", ctx);
        if (map instanceof Map) {
          map.set(jsKey, toJS.toJS(value, jsKey, ctx));
        } else if (map instanceof Set) {
          map.add(jsKey);
        } else {
          const stringKey = stringifyKey(key, jsKey, ctx);
          const jsValue = toJS.toJS(value, stringKey, ctx);
          if (stringKey in map)
            Object.defineProperty(map, stringKey, {
              value: jsValue,
              writable: true,
              enumerable: true,
              configurable: true
            });
          else
            map[stringKey] = jsValue;
        }
      }
      return map;
    }
    function stringifyKey(key, jsKey, ctx) {
      if (jsKey === null)
        return "";
      if (typeof jsKey !== "object")
        return String(jsKey);
      if (identity.isNode(key) && ctx?.doc) {
        const strCtx = stringify.createStringifyContext(ctx.doc, {});
        strCtx.anchors = /* @__PURE__ */ new Set();
        for (const node of ctx.anchors.keys())
          strCtx.anchors.add(node.anchor);
        strCtx.inFlow = true;
        strCtx.inStringifyKey = true;
        const strKey = key.toString(strCtx);
        if (!ctx.mapKeyWarned) {
          let jsonStr = JSON.stringify(strKey);
          if (jsonStr.length > 40)
            jsonStr = jsonStr.substring(0, 36) + '..."';
          log.warn(ctx.doc.options.logLevel, `Keys with collection values will be stringified due to JS Object restrictions: ${jsonStr}. Set mapAsMap: true to use object keys.`);
          ctx.mapKeyWarned = true;
        }
        return strKey;
      }
      return JSON.stringify(jsKey);
    }
    exports.addPairToJSMap = addPairToJSMap;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Pair.js
var require_Pair = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/Pair.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyPair = require_stringifyPair();
    var addPairToJSMap = require_addPairToJSMap();
    var identity = require_identity();
    function createPair(key, value, ctx) {
      const k = createNode.createNode(key, void 0, ctx);
      const v = createNode.createNode(value, void 0, ctx);
      return new Pair(k, v);
    }
    var Pair = class _Pair {
      constructor(key, value = null) {
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.PAIR });
        this.key = key;
        this.value = value;
      }
      clone(schema) {
        let { key, value } = this;
        if (identity.isNode(key))
          key = key.clone(schema);
        if (identity.isNode(value))
          value = value.clone(schema);
        return new _Pair(key, value);
      }
      toJSON(_, ctx) {
        const pair = ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        return addPairToJSMap.addPairToJSMap(ctx, pair, this);
      }
      toString(ctx, onComment, onChompKeep) {
        return ctx?.doc ? stringifyPair.stringifyPair(this, ctx, onComment, onChompKeep) : JSON.stringify(this);
      }
    };
    exports.Pair = Pair;
    exports.createPair = createPair;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyCollection.js
var require_stringifyCollection = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyCollection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyCollection(collection, ctx, options) {
      const flow = ctx.inFlow ?? collection.flow;
      const stringify2 = flow ? stringifyFlowCollection : stringifyBlockCollection;
      return stringify2(collection, ctx, options);
    }
    function stringifyBlockCollection({ comment, items }, ctx, { blockItemPrefix, flowChars, itemIndent, onChompKeep, onComment }) {
      const { indent, options: { commentString } } = ctx;
      const itemCtx = Object.assign({}, ctx, { indent: itemIndent, type: null });
      let chompKeep = false;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment2 = null;
        if (identity.isNode(item)) {
          if (!chompKeep && item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, chompKeep);
          if (item.comment)
            comment2 = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (!chompKeep && ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, chompKeep);
          }
        }
        chompKeep = false;
        let str2 = stringify.stringify(item, itemCtx, () => comment2 = null, () => chompKeep = true);
        if (comment2)
          str2 += stringifyComment.lineComment(str2, itemIndent, commentString(comment2));
        if (chompKeep && comment2)
          chompKeep = false;
        lines.push(blockItemPrefix + str2);
      }
      let str;
      if (lines.length === 0) {
        str = flowChars.start + flowChars.end;
      } else {
        str = lines[0];
        for (let i = 1; i < lines.length; ++i) {
          const line = lines[i];
          str += line ? `
${indent}${line}` : "\n";
        }
      }
      if (comment) {
        str += "\n" + stringifyComment.indentComment(commentString(comment), indent);
        if (onComment)
          onComment();
      } else if (chompKeep && onChompKeep)
        onChompKeep();
      return str;
    }
    function stringifyFlowCollection({ items }, ctx, { flowChars, itemIndent }) {
      const { indent, indentStep, flowCollectionPadding: fcPadding, options: { commentString } } = ctx;
      itemIndent += indentStep;
      const itemCtx = Object.assign({}, ctx, {
        indent: itemIndent,
        inFlow: true,
        type: null
      });
      let reqNewline = false;
      let linesAtValue = 0;
      const lines = [];
      for (let i = 0; i < items.length; ++i) {
        const item = items[i];
        let comment = null;
        if (identity.isNode(item)) {
          if (item.spaceBefore)
            lines.push("");
          addCommentBefore(ctx, lines, item.commentBefore, false);
          if (item.comment)
            comment = item.comment;
        } else if (identity.isPair(item)) {
          const ik = identity.isNode(item.key) ? item.key : null;
          if (ik) {
            if (ik.spaceBefore)
              lines.push("");
            addCommentBefore(ctx, lines, ik.commentBefore, false);
            if (ik.comment)
              reqNewline = true;
          }
          const iv = identity.isNode(item.value) ? item.value : null;
          if (iv) {
            if (iv.comment)
              comment = iv.comment;
            if (iv.commentBefore)
              reqNewline = true;
          } else if (item.value == null && ik?.comment) {
            comment = ik.comment;
          }
        }
        if (comment)
          reqNewline = true;
        let str = stringify.stringify(item, itemCtx, () => comment = null);
        reqNewline || (reqNewline = lines.length > linesAtValue || str.includes("\n"));
        if (i < items.length - 1) {
          str += ",";
        } else if (ctx.options.trailingComma) {
          if (ctx.options.lineWidth > 0) {
            reqNewline || (reqNewline = lines.reduce((sum, line) => sum + line.length + 2, 2) + (str.length + 2) > ctx.options.lineWidth);
          }
          if (reqNewline) {
            str += ",";
          }
        }
        if (comment)
          str += stringifyComment.lineComment(str, itemIndent, commentString(comment));
        lines.push(str);
        linesAtValue = lines.length;
      }
      const { start, end } = flowChars;
      if (lines.length === 0) {
        return start + end;
      } else {
        if (!reqNewline) {
          const len = lines.reduce((sum, line) => sum + line.length + 2, 2);
          reqNewline = ctx.options.lineWidth > 0 && len > ctx.options.lineWidth;
        }
        if (reqNewline) {
          let str = start;
          for (const line of lines)
            str += line ? `
${indentStep}${indent}${line}` : "\n";
          return `${str}
${indent}${end}`;
        } else {
          return `${start}${fcPadding}${lines.join(" ")}${fcPadding}${end}`;
        }
      }
    }
    function addCommentBefore({ indent, options: { commentString } }, lines, comment, chompKeep) {
      if (comment && chompKeep)
        comment = comment.replace(/^\n+/, "");
      if (comment) {
        const ic = stringifyComment.indentComment(commentString(comment), indent);
        lines.push(ic.trimStart());
      }
    }
    exports.stringifyCollection = stringifyCollection;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/YAMLMap.js
var require_YAMLMap = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/YAMLMap.js"(exports) {
    "use strict";
    var stringifyCollection = require_stringifyCollection();
    var addPairToJSMap = require_addPairToJSMap();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    function findPair(items, key) {
      const k = identity.isScalar(key) ? key.value : key;
      for (const it of items) {
        if (identity.isPair(it)) {
          if (it.key === key || it.key === k)
            return it;
          if (identity.isScalar(it.key) && it.key.value === k)
            return it;
        }
      }
      return void 0;
    }
    var YAMLMap2 = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:map";
      }
      constructor(schema) {
        super(identity.MAP, schema);
        this.items = [];
      }
      /**
       * A generic collection parsing method that can be extended
       * to other node classes that inherit from YAMLMap
       */
      static from(schema, obj, ctx) {
        const { keepUndefined, replacer } = ctx;
        const map = new this(schema);
        const add = (key, value) => {
          if (typeof replacer === "function")
            value = replacer.call(obj, key, value);
          else if (Array.isArray(replacer) && !replacer.includes(key))
            return;
          if (value !== void 0 || keepUndefined)
            map.items.push(Pair.createPair(key, value, ctx));
        };
        if (obj instanceof Map) {
          for (const [key, value] of obj)
            add(key, value);
        } else if (obj && typeof obj === "object") {
          for (const key of Object.keys(obj))
            add(key, obj[key]);
        }
        if (typeof schema.sortMapEntries === "function") {
          map.items.sort(schema.sortMapEntries);
        }
        return map;
      }
      /**
       * Adds a value to the collection.
       *
       * @param overwrite - If not set `true`, using a key that is already in the
       *   collection will throw. Otherwise, overwrites the previous value.
       */
      add(pair, overwrite) {
        let _pair;
        if (identity.isPair(pair))
          _pair = pair;
        else if (!pair || typeof pair !== "object" || !("key" in pair)) {
          _pair = new Pair.Pair(pair, pair?.value);
        } else
          _pair = new Pair.Pair(pair.key, pair.value);
        const prev = findPair(this.items, _pair.key);
        const sortEntries = this.schema?.sortMapEntries;
        if (prev) {
          if (!overwrite)
            throw new Error(`Key ${_pair.key} already set`);
          if (identity.isScalar(prev.value) && Scalar.isScalarValue(_pair.value))
            prev.value.value = _pair.value;
          else
            prev.value = _pair.value;
        } else if (sortEntries) {
          const i = this.items.findIndex((item) => sortEntries(_pair, item) < 0);
          if (i === -1)
            this.items.push(_pair);
          else
            this.items.splice(i, 0, _pair);
        } else {
          this.items.push(_pair);
        }
      }
      delete(key) {
        const it = findPair(this.items, key);
        if (!it)
          return false;
        const del = this.items.splice(this.items.indexOf(it), 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const it = findPair(this.items, key);
        const node = it?.value;
        return (!keepScalar && identity.isScalar(node) ? node.value : node) ?? void 0;
      }
      has(key) {
        return !!findPair(this.items, key);
      }
      set(key, value) {
        this.add(new Pair.Pair(key, value), true);
      }
      /**
       * @param ctx - Conversion context, originally set in Document#toJS()
       * @param {Class} Type - If set, forces the returned collection type
       * @returns Instance of Type, Map, or Object
       */
      toJSON(_, ctx, Type) {
        const map = Type ? new Type() : ctx?.mapAsMap ? /* @__PURE__ */ new Map() : {};
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const item of this.items)
          addPairToJSMap.addPairToJSMap(ctx, map, item);
        return map;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        for (const item of this.items) {
          if (!identity.isPair(item))
            throw new Error(`Map items must all be pairs; found ${JSON.stringify(item)} instead`);
        }
        if (!ctx.allNullValues && this.hasAllNullValues(false))
          ctx = Object.assign({}, ctx, { allNullValues: true });
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "",
          flowChars: { start: "{", end: "}" },
          itemIndent: ctx.indent || "",
          onChompKeep,
          onComment
        });
      }
    };
    exports.YAMLMap = YAMLMap2;
    exports.findPair = findPair;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/map.js
var require_map = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/map.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLMap2 = require_YAMLMap();
    var map = {
      collection: "map",
      default: true,
      nodeClass: YAMLMap2.YAMLMap,
      tag: "tag:yaml.org,2002:map",
      resolve(map2, onError) {
        if (!identity.isMap(map2))
          onError("Expected a mapping for this tag");
        return map2;
      },
      createNode: (schema, obj, ctx) => YAMLMap2.YAMLMap.from(schema, obj, ctx)
    };
    exports.map = map;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/YAMLSeq.js
var require_YAMLSeq = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/nodes/YAMLSeq.js"(exports) {
    "use strict";
    var createNode = require_createNode();
    var stringifyCollection = require_stringifyCollection();
    var Collection = require_Collection();
    var identity = require_identity();
    var Scalar = require_Scalar();
    var toJS = require_toJS();
    var YAMLSeq = class extends Collection.Collection {
      static get tagName() {
        return "tag:yaml.org,2002:seq";
      }
      constructor(schema) {
        super(identity.SEQ, schema);
        this.items = [];
      }
      add(value) {
        this.items.push(value);
      }
      /**
       * Removes a value from the collection.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       *
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return false;
        const del = this.items.splice(idx, 1);
        return del.length > 0;
      }
      get(key, keepScalar) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          return void 0;
        const it = this.items[idx];
        return !keepScalar && identity.isScalar(it) ? it.value : it;
      }
      /**
       * Checks if the collection includes a value with the key `key`.
       *
       * `key` must contain a representation of an integer for this to succeed.
       * It may be wrapped in a `Scalar`.
       */
      has(key) {
        const idx = asItemIndex(key);
        return typeof idx === "number" && idx < this.items.length;
      }
      /**
       * Sets a value in this collection. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       *
       * If `key` does not contain a representation of an integer, this will throw.
       * It may be wrapped in a `Scalar`.
       */
      set(key, value) {
        const idx = asItemIndex(key);
        if (typeof idx !== "number")
          throw new Error(`Expected a valid index, not ${key}.`);
        const prev = this.items[idx];
        if (identity.isScalar(prev) && Scalar.isScalarValue(value))
          prev.value = value;
        else
          this.items[idx] = value;
      }
      toJSON(_, ctx) {
        const seq = [];
        if (ctx?.onCreate)
          ctx.onCreate(seq);
        let i = 0;
        for (const item of this.items)
          seq.push(toJS.toJS(item, String(i++), ctx));
        return seq;
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        return stringifyCollection.stringifyCollection(this, ctx, {
          blockItemPrefix: "- ",
          flowChars: { start: "[", end: "]" },
          itemIndent: (ctx.indent || "") + "  ",
          onChompKeep,
          onComment
        });
      }
      static from(schema, obj, ctx) {
        const { replacer } = ctx;
        const seq = new this(schema);
        if (obj && Symbol.iterator in Object(obj)) {
          let i = 0;
          for (let it of obj) {
            if (typeof replacer === "function") {
              const key = obj instanceof Set ? it : String(i++);
              it = replacer.call(obj, key, it);
            }
            seq.items.push(createNode.createNode(it, void 0, ctx));
          }
        }
        return seq;
      }
    };
    function asItemIndex(key) {
      let idx = identity.isScalar(key) ? key.value : key;
      if (idx && typeof idx === "string")
        idx = Number(idx);
      return typeof idx === "number" && Number.isInteger(idx) && idx >= 0 ? idx : null;
    }
    exports.YAMLSeq = YAMLSeq;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/seq.js
var require_seq = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/seq.js"(exports) {
    "use strict";
    var identity = require_identity();
    var YAMLSeq = require_YAMLSeq();
    var seq = {
      collection: "seq",
      default: true,
      nodeClass: YAMLSeq.YAMLSeq,
      tag: "tag:yaml.org,2002:seq",
      resolve(seq2, onError) {
        if (!identity.isSeq(seq2))
          onError("Expected a sequence for this tag");
        return seq2;
      },
      createNode: (schema, obj, ctx) => YAMLSeq.YAMLSeq.from(schema, obj, ctx)
    };
    exports.seq = seq;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/string.js
var require_string = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/string.js"(exports) {
    "use strict";
    var stringifyString = require_stringifyString();
    var string = {
      identify: (value) => typeof value === "string",
      default: true,
      tag: "tag:yaml.org,2002:str",
      resolve: (str) => str,
      stringify(item, ctx, onComment, onChompKeep) {
        ctx = Object.assign({ actualString: true }, ctx);
        return stringifyString.stringifyString(item, ctx, onComment, onChompKeep);
      }
    };
    exports.string = string;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/null.js
var require_null = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/common/null.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var nullTag = {
      identify: (value) => value == null,
      createNode: () => new Scalar.Scalar(null),
      default: true,
      tag: "tag:yaml.org,2002:null",
      test: /^(?:~|[Nn]ull|NULL)?$/,
      resolve: () => new Scalar.Scalar(null),
      stringify: ({ source }, ctx) => typeof source === "string" && nullTag.test.test(source) ? source : ctx.options.nullStr
    };
    exports.nullTag = nullTag;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/bool.js
var require_bool = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var boolTag = {
      identify: (value) => typeof value === "boolean",
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:[Tt]rue|TRUE|[Ff]alse|FALSE)$/,
      resolve: (str) => new Scalar.Scalar(str[0] === "t" || str[0] === "T"),
      stringify({ source, value }, ctx) {
        if (source && boolTag.test.test(source)) {
          const sv = source[0] === "t" || source[0] === "T";
          if (value === sv)
            return source;
        }
        return value ? ctx.options.trueStr : ctx.options.falseStr;
      }
    };
    exports.boolTag = boolTag;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyNumber.js
var require_stringifyNumber = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyNumber.js"(exports) {
    "use strict";
    function stringifyNumber({ format, minFractionDigits, tag, value }) {
      if (typeof value === "bigint")
        return String(value);
      const num = typeof value === "number" ? value : Number(value);
      if (!isFinite(num))
        return isNaN(num) ? ".nan" : num < 0 ? "-.inf" : ".inf";
      let n = Object.is(value, -0) ? "-0" : JSON.stringify(value);
      if (!format && minFractionDigits && (!tag || tag === "tag:yaml.org,2002:float") && /^-?\d/.test(n) && !n.includes("e")) {
        let i = n.indexOf(".");
        if (i < 0) {
          i = n.length;
          n += ".";
        }
        let d = minFractionDigits - (n.length - i - 1);
        while (d-- > 0)
          n += "0";
      }
      return n;
    }
    exports.stringifyNumber = stringifyNumber;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/float.js
var require_float = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+(?:\.[0-9]*)?)[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:\.[0-9]+|[0-9]+\.[0-9]*)$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str));
        const dot = str.indexOf(".");
        if (dot !== -1 && str[str.length - 1] === "0")
          node.minFractionDigits = str.length - dot - 1;
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/int.js
var require_int = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    var intResolve = (str, offset, radix, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str.substring(offset), radix);
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value) && value >= 0)
        return prefix + value.toString(radix);
      return stringifyNumber.stringifyNumber(node);
    }
    var intOct = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^0o[0-7]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 8, opt),
      stringify: (node) => intStringify(node, 8, "0o")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: (value) => intIdentify(value) && value >= 0,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^0x[0-9a-fA-F]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/schema.js
var require_schema = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/core/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.boolTag,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float
    ];
    exports.schema = schema;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/json/schema.js
var require_schema2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/json/schema.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var map = require_map();
    var seq = require_seq();
    function intIdentify(value) {
      return typeof value === "bigint" || Number.isInteger(value);
    }
    var stringifyJSON = ({ value }) => JSON.stringify(value);
    var jsonScalars = [
      {
        identify: (value) => typeof value === "string",
        default: true,
        tag: "tag:yaml.org,2002:str",
        resolve: (str) => str,
        stringify: stringifyJSON
      },
      {
        identify: (value) => value == null,
        createNode: () => new Scalar.Scalar(null),
        default: true,
        tag: "tag:yaml.org,2002:null",
        test: /^null$/,
        resolve: () => null,
        stringify: stringifyJSON
      },
      {
        identify: (value) => typeof value === "boolean",
        default: true,
        tag: "tag:yaml.org,2002:bool",
        test: /^true$|^false$/,
        resolve: (str) => str === "true",
        stringify: stringifyJSON
      },
      {
        identify: intIdentify,
        default: true,
        tag: "tag:yaml.org,2002:int",
        test: /^-?(?:0|[1-9][0-9]*)$/,
        resolve: (str, _onError, { intAsBigInt }) => intAsBigInt ? BigInt(str) : parseInt(str, 10),
        stringify: ({ value }) => intIdentify(value) ? value.toString() : JSON.stringify(value)
      },
      {
        identify: (value) => typeof value === "number",
        default: true,
        tag: "tag:yaml.org,2002:float",
        test: /^-?(?:0|[1-9][0-9]*)(?:\.[0-9]*)?(?:[eE][-+]?[0-9]+)?$/,
        resolve: (str) => parseFloat(str),
        stringify: stringifyJSON
      }
    ];
    var jsonError = {
      default: true,
      tag: "",
      test: /^/,
      resolve(str, onError) {
        onError(`Unresolved plain scalar ${JSON.stringify(str)}`);
        return str;
      }
    };
    var schema = [map.map, seq.seq].concat(jsonScalars, jsonError);
    exports.schema = schema;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/binary.js
var require_binary = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/binary.js"(exports) {
    "use strict";
    var node_buffer = __require("buffer");
    var Scalar = require_Scalar();
    var stringifyString = require_stringifyString();
    var binary = {
      identify: (value) => value instanceof Uint8Array,
      // Buffer inherits from Uint8Array
      default: false,
      tag: "tag:yaml.org,2002:binary",
      /**
       * Returns a Buffer in node and an Uint8Array in browsers
       *
       * To use the resulting buffer as an image, you'll want to do something like:
       *
       *   const blob = new Blob([buffer], { type: 'image/jpeg' })
       *   document.querySelector('#photo').src = URL.createObjectURL(blob)
       */
      resolve(src, onError) {
        if (typeof node_buffer.Buffer === "function") {
          return node_buffer.Buffer.from(src, "base64");
        } else if (typeof atob === "function") {
          const str = atob(src.replace(/[\n\r]/g, ""));
          const buffer = new Uint8Array(str.length);
          for (let i = 0; i < str.length; ++i)
            buffer[i] = str.charCodeAt(i);
          return buffer;
        } else {
          onError("This environment does not support reading binary tags; either Buffer or atob is required");
          return src;
        }
      },
      stringify({ comment, type, value }, ctx, onComment, onChompKeep) {
        if (!value)
          return "";
        const buf = value;
        let str;
        if (typeof node_buffer.Buffer === "function") {
          str = buf instanceof node_buffer.Buffer ? buf.toString("base64") : node_buffer.Buffer.from(buf.buffer).toString("base64");
        } else if (typeof btoa === "function") {
          let s = "";
          for (let i = 0; i < buf.length; ++i)
            s += String.fromCharCode(buf[i]);
          str = btoa(s);
        } else {
          throw new Error("This environment does not support writing binary tags; either Buffer or btoa is required");
        }
        type ?? (type = Scalar.Scalar.BLOCK_LITERAL);
        if (type !== Scalar.Scalar.QUOTE_DOUBLE) {
          const lineWidth = Math.max(ctx.options.lineWidth - ctx.indent.length, ctx.options.minContentWidth);
          const n = Math.ceil(str.length / lineWidth);
          const lines = new Array(n);
          for (let i = 0, o = 0; i < n; ++i, o += lineWidth) {
            lines[i] = str.substr(o, lineWidth);
          }
          str = lines.join(type === Scalar.Scalar.BLOCK_LITERAL ? "\n" : " ");
        }
        return stringifyString.stringifyString({ comment, type, value: str }, ctx, onComment, onChompKeep);
      }
    };
    exports.binary = binary;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/pairs.js
var require_pairs = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/pairs.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLSeq = require_YAMLSeq();
    function resolvePairs(seq, onError) {
      if (identity.isSeq(seq)) {
        for (let i = 0; i < seq.items.length; ++i) {
          let item = seq.items[i];
          if (identity.isPair(item))
            continue;
          else if (identity.isMap(item)) {
            if (item.items.length > 1)
              onError("Each pair must have its own sequence indicator");
            const pair = item.items[0] || new Pair.Pair(new Scalar.Scalar(null));
            if (item.commentBefore)
              pair.key.commentBefore = pair.key.commentBefore ? `${item.commentBefore}
${pair.key.commentBefore}` : item.commentBefore;
            if (item.comment) {
              const cn = pair.value ?? pair.key;
              cn.comment = cn.comment ? `${item.comment}
${cn.comment}` : item.comment;
            }
            item = pair;
          }
          seq.items[i] = identity.isPair(item) ? item : new Pair.Pair(item);
        }
      } else
        onError("Expected a sequence for this tag");
      return seq;
    }
    function createPairs(schema, iterable, ctx) {
      const { replacer } = ctx;
      const pairs2 = new YAMLSeq.YAMLSeq(schema);
      pairs2.tag = "tag:yaml.org,2002:pairs";
      let i = 0;
      if (iterable && Symbol.iterator in Object(iterable))
        for (let it of iterable) {
          if (typeof replacer === "function")
            it = replacer.call(iterable, String(i++), it);
          let key, value;
          if (Array.isArray(it)) {
            if (it.length === 2) {
              key = it[0];
              value = it[1];
            } else
              throw new TypeError(`Expected [key, value] tuple: ${it}`);
          } else if (it && it instanceof Object) {
            const keys = Object.keys(it);
            if (keys.length === 1) {
              key = keys[0];
              value = it[key];
            } else {
              throw new TypeError(`Expected tuple with one key, not ${keys.length} keys`);
            }
          } else {
            key = it;
          }
          pairs2.items.push(Pair.createPair(key, value, ctx));
        }
      return pairs2;
    }
    var pairs = {
      collection: "seq",
      default: false,
      tag: "tag:yaml.org,2002:pairs",
      resolve: resolvePairs,
      createNode: createPairs
    };
    exports.createPairs = createPairs;
    exports.pairs = pairs;
    exports.resolvePairs = resolvePairs;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/omap.js
var require_omap = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/omap.js"(exports) {
    "use strict";
    var identity = require_identity();
    var toJS = require_toJS();
    var YAMLMap2 = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var pairs = require_pairs();
    var YAMLOMap = class _YAMLOMap extends YAMLSeq.YAMLSeq {
      constructor() {
        super();
        this.add = YAMLMap2.YAMLMap.prototype.add.bind(this);
        this.delete = YAMLMap2.YAMLMap.prototype.delete.bind(this);
        this.get = YAMLMap2.YAMLMap.prototype.get.bind(this);
        this.has = YAMLMap2.YAMLMap.prototype.has.bind(this);
        this.set = YAMLMap2.YAMLMap.prototype.set.bind(this);
        this.tag = _YAMLOMap.tag;
      }
      /**
       * If `ctx` is given, the return type is actually `Map<unknown, unknown>`,
       * but TypeScript won't allow widening the signature of a child method.
       */
      toJSON(_, ctx) {
        if (!ctx)
          return super.toJSON(_);
        const map = /* @__PURE__ */ new Map();
        if (ctx?.onCreate)
          ctx.onCreate(map);
        for (const pair of this.items) {
          let key, value;
          if (identity.isPair(pair)) {
            key = toJS.toJS(pair.key, "", ctx);
            value = toJS.toJS(pair.value, key, ctx);
          } else {
            key = toJS.toJS(pair, "", ctx);
          }
          if (map.has(key))
            throw new Error("Ordered maps must not include duplicate keys");
          map.set(key, value);
        }
        return map;
      }
      static from(schema, iterable, ctx) {
        const pairs$1 = pairs.createPairs(schema, iterable, ctx);
        const omap2 = new this();
        omap2.items = pairs$1.items;
        return omap2;
      }
    };
    YAMLOMap.tag = "tag:yaml.org,2002:omap";
    var omap = {
      collection: "seq",
      identify: (value) => value instanceof Map,
      nodeClass: YAMLOMap,
      default: false,
      tag: "tag:yaml.org,2002:omap",
      resolve(seq, onError) {
        const pairs$1 = pairs.resolvePairs(seq, onError);
        const seenKeys = [];
        for (const { key } of pairs$1.items) {
          if (identity.isScalar(key)) {
            if (seenKeys.includes(key.value)) {
              onError(`Ordered maps must not include duplicate keys: ${key.value}`);
            } else {
              seenKeys.push(key.value);
            }
          }
        }
        return Object.assign(new YAMLOMap(), pairs$1);
      },
      createNode: (schema, iterable, ctx) => YAMLOMap.from(schema, iterable, ctx)
    };
    exports.YAMLOMap = YAMLOMap;
    exports.omap = omap;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/bool.js
var require_bool2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/bool.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function boolStringify({ value, source }, ctx) {
      const boolObj = value ? trueTag : falseTag;
      if (source && boolObj.test.test(source))
        return source;
      return value ? ctx.options.trueStr : ctx.options.falseStr;
    }
    var trueTag = {
      identify: (value) => value === true,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:Y|y|[Yy]es|YES|[Tt]rue|TRUE|[Oo]n|ON)$/,
      resolve: () => new Scalar.Scalar(true),
      stringify: boolStringify
    };
    var falseTag = {
      identify: (value) => value === false,
      default: true,
      tag: "tag:yaml.org,2002:bool",
      test: /^(?:N|n|[Nn]o|NO|[Ff]alse|FALSE|[Oo]ff|OFF)$/,
      resolve: () => new Scalar.Scalar(false),
      stringify: boolStringify
    };
    exports.falseTag = falseTag;
    exports.trueTag = trueTag;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/float.js
var require_float2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/float.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var stringifyNumber = require_stringifyNumber();
    var floatNaN = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^(?:[-+]?\.(?:inf|Inf|INF)|\.nan|\.NaN|\.NAN)$/,
      resolve: (str) => str.slice(-3).toLowerCase() === "nan" ? NaN : str[0] === "-" ? Number.NEGATIVE_INFINITY : Number.POSITIVE_INFINITY,
      stringify: stringifyNumber.stringifyNumber
    };
    var floatExp = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "EXP",
      test: /^[-+]?(?:[0-9][0-9_]*)?(?:\.[0-9_]*)?[eE][-+]?[0-9]+$/,
      resolve: (str) => parseFloat(str.replace(/_/g, "")),
      stringify(node) {
        const num = Number(node.value);
        return isFinite(num) ? num.toExponential() : stringifyNumber.stringifyNumber(node);
      }
    };
    var float = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      test: /^[-+]?(?:[0-9][0-9_]*)?\.[0-9_]*$/,
      resolve(str) {
        const node = new Scalar.Scalar(parseFloat(str.replace(/_/g, "")));
        const dot = str.indexOf(".");
        if (dot !== -1) {
          const f = str.substring(dot + 1).replace(/_/g, "");
          if (f[f.length - 1] === "0")
            node.minFractionDigits = f.length;
        }
        return node;
      },
      stringify: stringifyNumber.stringifyNumber
    };
    exports.float = float;
    exports.floatExp = floatExp;
    exports.floatNaN = floatNaN;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/int.js
var require_int2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/int.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    var intIdentify = (value) => typeof value === "bigint" || Number.isInteger(value);
    function intResolve(str, offset, radix, { intAsBigInt }) {
      const sign = str[0];
      if (sign === "-" || sign === "+")
        offset += 1;
      str = str.substring(offset).replace(/_/g, "");
      if (intAsBigInt) {
        switch (radix) {
          case 2:
            str = `0b${str}`;
            break;
          case 8:
            str = `0o${str}`;
            break;
          case 16:
            str = `0x${str}`;
            break;
        }
        const n2 = BigInt(str);
        return sign === "-" ? BigInt(-1) * n2 : n2;
      }
      const n = parseInt(str, radix);
      return sign === "-" ? -1 * n : n;
    }
    function intStringify(node, radix, prefix) {
      const { value } = node;
      if (intIdentify(value)) {
        const str = value.toString(radix);
        return value < 0 ? "-" + prefix + str.substr(1) : prefix + str;
      }
      return stringifyNumber.stringifyNumber(node);
    }
    var intBin = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "BIN",
      test: /^[-+]?0b[0-1_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 2, opt),
      stringify: (node) => intStringify(node, 2, "0b")
    };
    var intOct = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "OCT",
      test: /^[-+]?0[0-7_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 1, 8, opt),
      stringify: (node) => intStringify(node, 8, "0")
    };
    var int = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      test: /^[-+]?[0-9][0-9_]*$/,
      resolve: (str, _onError, opt) => intResolve(str, 0, 10, opt),
      stringify: stringifyNumber.stringifyNumber
    };
    var intHex = {
      identify: intIdentify,
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "HEX",
      test: /^[-+]?0x[0-9a-fA-F_]+$/,
      resolve: (str, _onError, opt) => intResolve(str, 2, 16, opt),
      stringify: (node) => intStringify(node, 16, "0x")
    };
    exports.int = int;
    exports.intBin = intBin;
    exports.intHex = intHex;
    exports.intOct = intOct;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/set.js
var require_set = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/set.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap2 = require_YAMLMap();
    var YAMLSet = class _YAMLSet extends YAMLMap2.YAMLMap {
      constructor(schema) {
        super(schema);
        this.tag = _YAMLSet.tag;
      }
      add(key) {
        let pair;
        if (identity.isPair(key))
          pair = key;
        else if (key && typeof key === "object" && "key" in key && "value" in key && key.value === null)
          pair = new Pair.Pair(key.key, null);
        else
          pair = new Pair.Pair(key, null);
        const prev = YAMLMap2.findPair(this.items, pair.key);
        if (!prev)
          this.items.push(pair);
      }
      /**
       * If `keepPair` is `true`, returns the Pair matching `key`.
       * Otherwise, returns the value of that Pair's key.
       */
      get(key, keepPair) {
        const pair = YAMLMap2.findPair(this.items, key);
        return !keepPair && identity.isPair(pair) ? identity.isScalar(pair.key) ? pair.key.value : pair.key : pair;
      }
      set(key, value) {
        if (typeof value !== "boolean")
          throw new Error(`Expected boolean value for set(key, value) in a YAML set, not ${typeof value}`);
        const prev = YAMLMap2.findPair(this.items, key);
        if (prev && !value) {
          this.items.splice(this.items.indexOf(prev), 1);
        } else if (!prev && value) {
          this.items.push(new Pair.Pair(key));
        }
      }
      toJSON(_, ctx) {
        return super.toJSON(_, ctx, Set);
      }
      toString(ctx, onComment, onChompKeep) {
        if (!ctx)
          return JSON.stringify(this);
        if (this.hasAllNullValues(true))
          return super.toString(Object.assign({}, ctx, { allNullValues: true }), onComment, onChompKeep);
        else
          throw new Error("Set items must all have null values");
      }
      static from(schema, iterable, ctx) {
        const { replacer } = ctx;
        const set2 = new this(schema);
        if (iterable && Symbol.iterator in Object(iterable))
          for (let value of iterable) {
            if (typeof replacer === "function")
              value = replacer.call(iterable, value, value);
            set2.items.push(Pair.createPair(value, null, ctx));
          }
        return set2;
      }
    };
    YAMLSet.tag = "tag:yaml.org,2002:set";
    var set = {
      collection: "map",
      identify: (value) => value instanceof Set,
      nodeClass: YAMLSet,
      default: false,
      tag: "tag:yaml.org,2002:set",
      createNode: (schema, iterable, ctx) => YAMLSet.from(schema, iterable, ctx),
      resolve(map, onError) {
        if (identity.isMap(map)) {
          if (map.hasAllNullValues(true))
            return Object.assign(new YAMLSet(), map);
          else
            onError("Set items must all have null values");
        } else
          onError("Expected a mapping for this tag");
        return map;
      }
    };
    exports.YAMLSet = YAMLSet;
    exports.set = set;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js
var require_timestamp = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/timestamp.js"(exports) {
    "use strict";
    var stringifyNumber = require_stringifyNumber();
    function parseSexagesimal(str, asBigInt) {
      const sign = str[0];
      const parts = sign === "-" || sign === "+" ? str.substring(1) : str;
      const num = (n) => asBigInt ? BigInt(n) : Number(n);
      const res = parts.replace(/_/g, "").split(":").reduce((res2, p) => res2 * num(60) + num(p), num(0));
      return sign === "-" ? num(-1) * res : res;
    }
    function stringifySexagesimal(node) {
      let { value } = node;
      let num = (n) => n;
      if (typeof value === "bigint")
        num = (n) => BigInt(n);
      else if (isNaN(value) || !isFinite(value))
        return stringifyNumber.stringifyNumber(node);
      let sign = "";
      if (value < 0) {
        sign = "-";
        value *= num(-1);
      }
      const _60 = num(60);
      const parts = [value % _60];
      if (value < 60) {
        parts.unshift(0);
      } else {
        value = (value - parts[0]) / _60;
        parts.unshift(value % _60);
        if (value >= 60) {
          value = (value - parts[0]) / _60;
          parts.unshift(value);
        }
      }
      return sign + parts.map((n) => String(n).padStart(2, "0")).join(":").replace(/000000\d*$/, "");
    }
    var intTime = {
      identify: (value) => typeof value === "bigint" || Number.isInteger(value),
      default: true,
      tag: "tag:yaml.org,2002:int",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+$/,
      resolve: (str, _onError, { intAsBigInt }) => parseSexagesimal(str, intAsBigInt),
      stringify: stringifySexagesimal
    };
    var floatTime = {
      identify: (value) => typeof value === "number",
      default: true,
      tag: "tag:yaml.org,2002:float",
      format: "TIME",
      test: /^[-+]?[0-9][0-9_]*(?::[0-5]?[0-9])+\.[0-9_]*$/,
      resolve: (str) => parseSexagesimal(str, false),
      stringify: stringifySexagesimal
    };
    var timestamp = {
      identify: (value) => value instanceof Date,
      default: true,
      tag: "tag:yaml.org,2002:timestamp",
      // If the time zone is omitted, the timestamp is assumed to be specified in UTC. The time part
      // may be omitted altogether, resulting in a date format. In such a case, the time part is
      // assumed to be 00:00:00Z (start of day, UTC).
      test: RegExp("^([0-9]{4})-([0-9]{1,2})-([0-9]{1,2})(?:(?:t|T|[ \\t]+)([0-9]{1,2}):([0-9]{1,2}):([0-9]{1,2}(\\.[0-9]+)?)(?:[ \\t]*(Z|[-+][012]?[0-9](?::[0-9]{2})?))?)?$"),
      resolve(str) {
        const match = str.match(timestamp.test);
        if (!match)
          throw new Error("!!timestamp expects a date, starting with yyyy-mm-dd");
        const [, year, month, day, hour, minute, second] = match.map(Number);
        const millisec = match[7] ? Number((match[7] + "00").substr(1, 3)) : 0;
        let date = Date.UTC(year, month - 1, day, hour || 0, minute || 0, second || 0, millisec);
        const tz = match[8];
        if (tz && tz !== "Z") {
          let d = parseSexagesimal(tz, false);
          if (Math.abs(d) < 30)
            d *= 60;
          date -= 6e4 * d;
        }
        return new Date(date);
      },
      stringify: ({ value }) => value?.toISOString().replace(/(T00:00:00)?\.000Z$/, "") ?? ""
    };
    exports.floatTime = floatTime;
    exports.intTime = intTime;
    exports.timestamp = timestamp;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/schema.js
var require_schema3 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/yaml-1.1/schema.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var binary = require_binary();
    var bool = require_bool2();
    var float = require_float2();
    var int = require_int2();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var set = require_set();
    var timestamp = require_timestamp();
    var schema = [
      map.map,
      seq.seq,
      string.string,
      _null.nullTag,
      bool.trueTag,
      bool.falseTag,
      int.intBin,
      int.intOct,
      int.int,
      int.intHex,
      float.floatNaN,
      float.floatExp,
      float.float,
      binary.binary,
      merge.merge,
      omap.omap,
      pairs.pairs,
      set.set,
      timestamp.intTime,
      timestamp.floatTime,
      timestamp.timestamp
    ];
    exports.schema = schema;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/tags.js
var require_tags = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/tags.js"(exports) {
    "use strict";
    var map = require_map();
    var _null = require_null();
    var seq = require_seq();
    var string = require_string();
    var bool = require_bool();
    var float = require_float();
    var int = require_int();
    var schema = require_schema();
    var schema$1 = require_schema2();
    var binary = require_binary();
    var merge = require_merge();
    var omap = require_omap();
    var pairs = require_pairs();
    var schema$2 = require_schema3();
    var set = require_set();
    var timestamp = require_timestamp();
    var schemas = /* @__PURE__ */ new Map([
      ["core", schema.schema],
      ["failsafe", [map.map, seq.seq, string.string]],
      ["json", schema$1.schema],
      ["yaml11", schema$2.schema],
      ["yaml-1.1", schema$2.schema]
    ]);
    var tagsByName = {
      binary: binary.binary,
      bool: bool.boolTag,
      float: float.float,
      floatExp: float.floatExp,
      floatNaN: float.floatNaN,
      floatTime: timestamp.floatTime,
      int: int.int,
      intHex: int.intHex,
      intOct: int.intOct,
      intTime: timestamp.intTime,
      map: map.map,
      merge: merge.merge,
      null: _null.nullTag,
      omap: omap.omap,
      pairs: pairs.pairs,
      seq: seq.seq,
      set: set.set,
      timestamp: timestamp.timestamp
    };
    var coreKnownTags = {
      "tag:yaml.org,2002:binary": binary.binary,
      "tag:yaml.org,2002:merge": merge.merge,
      "tag:yaml.org,2002:omap": omap.omap,
      "tag:yaml.org,2002:pairs": pairs.pairs,
      "tag:yaml.org,2002:set": set.set,
      "tag:yaml.org,2002:timestamp": timestamp.timestamp
    };
    function getTags(customTags, schemaName, addMergeTag) {
      const schemaTags = schemas.get(schemaName);
      if (schemaTags && !customTags) {
        return addMergeTag && !schemaTags.includes(merge.merge) ? schemaTags.concat(merge.merge) : schemaTags.slice();
      }
      let tags = schemaTags;
      if (!tags) {
        if (Array.isArray(customTags))
          tags = [];
        else {
          const keys = Array.from(schemas.keys()).filter((key) => key !== "yaml11").map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown schema "${schemaName}"; use one of ${keys} or define customTags array`);
        }
      }
      if (Array.isArray(customTags)) {
        for (const tag of customTags)
          tags = tags.concat(tag);
      } else if (typeof customTags === "function") {
        tags = customTags(tags.slice());
      }
      if (addMergeTag)
        tags = tags.concat(merge.merge);
      return tags.reduce((tags2, tag) => {
        const tagObj = typeof tag === "string" ? tagsByName[tag] : tag;
        if (!tagObj) {
          const tagName = JSON.stringify(tag);
          const keys = Object.keys(tagsByName).map((key) => JSON.stringify(key)).join(", ");
          throw new Error(`Unknown custom tag ${tagName}; use one of ${keys}`);
        }
        if (!tags2.includes(tagObj))
          tags2.push(tagObj);
        return tags2;
      }, []);
    }
    exports.coreKnownTags = coreKnownTags;
    exports.getTags = getTags;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/Schema.js
var require_Schema = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/schema/Schema.js"(exports) {
    "use strict";
    var identity = require_identity();
    var map = require_map();
    var seq = require_seq();
    var string = require_string();
    var tags = require_tags();
    var sortMapEntriesByKey = (a, b) => a.key < b.key ? -1 : a.key > b.key ? 1 : 0;
    var Schema = class _Schema {
      constructor({ compat, customTags, merge, resolveKnownTags, schema, sortMapEntries, toStringDefaults }) {
        this.compat = Array.isArray(compat) ? tags.getTags(compat, "compat") : compat ? tags.getTags(null, compat) : null;
        this.name = typeof schema === "string" && schema || "core";
        this.knownTags = resolveKnownTags ? tags.coreKnownTags : {};
        this.tags = tags.getTags(customTags, this.name, merge);
        this.toStringOptions = toStringDefaults ?? null;
        Object.defineProperty(this, identity.MAP, { value: map.map });
        Object.defineProperty(this, identity.SCALAR, { value: string.string });
        Object.defineProperty(this, identity.SEQ, { value: seq.seq });
        this.sortMapEntries = typeof sortMapEntries === "function" ? sortMapEntries : sortMapEntries === true ? sortMapEntriesByKey : null;
      }
      clone() {
        const copy = Object.create(_Schema.prototype, Object.getOwnPropertyDescriptors(this));
        copy.tags = this.tags.slice();
        return copy;
      }
    };
    exports.Schema = Schema;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyDocument.js
var require_stringifyDocument = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/stringify/stringifyDocument.js"(exports) {
    "use strict";
    var identity = require_identity();
    var stringify = require_stringify();
    var stringifyComment = require_stringifyComment();
    function stringifyDocument(doc, options) {
      const lines = [];
      let hasDirectives = options.directives === true;
      if (options.directives !== false && doc.directives) {
        const dir = doc.directives.toString(doc);
        if (dir) {
          lines.push(dir);
          hasDirectives = true;
        } else if (doc.directives.docStart)
          hasDirectives = true;
      }
      if (hasDirectives)
        lines.push("---");
      const ctx = stringify.createStringifyContext(doc, options);
      const { commentString } = ctx.options;
      if (doc.commentBefore) {
        if (lines.length !== 1)
          lines.unshift("");
        const cs = commentString(doc.commentBefore);
        lines.unshift(stringifyComment.indentComment(cs, ""));
      }
      let chompKeep = false;
      let contentComment = null;
      if (doc.contents) {
        if (identity.isNode(doc.contents)) {
          if (doc.contents.spaceBefore && hasDirectives)
            lines.push("");
          if (doc.contents.commentBefore) {
            const cs = commentString(doc.contents.commentBefore);
            lines.push(stringifyComment.indentComment(cs, ""));
          }
          ctx.forceBlockIndent = !!doc.comment;
          contentComment = doc.contents.comment;
        }
        const onChompKeep = contentComment ? void 0 : () => chompKeep = true;
        let body = stringify.stringify(doc.contents, ctx, () => contentComment = null, onChompKeep);
        if (contentComment)
          body += stringifyComment.lineComment(body, "", commentString(contentComment));
        if ((body[0] === "|" || body[0] === ">") && lines[lines.length - 1] === "---") {
          lines[lines.length - 1] = `--- ${body}`;
        } else
          lines.push(body);
      } else {
        lines.push(stringify.stringify(doc.contents, ctx));
      }
      if (doc.directives?.docEnd) {
        if (doc.comment) {
          const cs = commentString(doc.comment);
          if (cs.includes("\n")) {
            lines.push("...");
            lines.push(stringifyComment.indentComment(cs, ""));
          } else {
            lines.push(`... ${cs}`);
          }
        } else {
          lines.push("...");
        }
      } else {
        let dc = doc.comment;
        if (dc && chompKeep)
          dc = dc.replace(/^\n+/, "");
        if (dc) {
          if ((!chompKeep || contentComment) && lines[lines.length - 1] !== "")
            lines.push("");
          lines.push(stringifyComment.indentComment(commentString(dc), ""));
        }
      }
      return lines.join("\n") + "\n";
    }
    exports.stringifyDocument = stringifyDocument;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/Document.js
var require_Document = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/doc/Document.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var Collection = require_Collection();
    var identity = require_identity();
    var Pair = require_Pair();
    var toJS = require_toJS();
    var Schema = require_Schema();
    var stringifyDocument = require_stringifyDocument();
    var anchors = require_anchors();
    var applyReviver = require_applyReviver();
    var createNode = require_createNode();
    var directives = require_directives();
    var Document = class _Document {
      constructor(value, replacer, options) {
        this.commentBefore = null;
        this.comment = null;
        this.errors = [];
        this.warnings = [];
        Object.defineProperty(this, identity.NODE_TYPE, { value: identity.DOC });
        let _replacer = null;
        if (typeof replacer === "function" || Array.isArray(replacer)) {
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const opt = Object.assign({
          intAsBigInt: false,
          keepSourceTokens: false,
          logLevel: "warn",
          prettyErrors: true,
          strict: true,
          stringKeys: false,
          uniqueKeys: true,
          version: "1.2"
        }, options);
        this.options = opt;
        let { version } = opt;
        if (options?._directives) {
          this.directives = options._directives.atDocument();
          if (this.directives.yaml.explicit)
            version = this.directives.yaml.version;
        } else
          this.directives = new directives.Directives({ version });
        this.setSchema(version, options);
        this.contents = value === void 0 ? null : this.createNode(value, _replacer, options);
      }
      /**
       * Create a deep copy of this Document and its contents.
       *
       * Custom Node values that inherit from `Object` still refer to their original instances.
       */
      clone() {
        const copy = Object.create(_Document.prototype, {
          [identity.NODE_TYPE]: { value: identity.DOC }
        });
        copy.commentBefore = this.commentBefore;
        copy.comment = this.comment;
        copy.errors = this.errors.slice();
        copy.warnings = this.warnings.slice();
        copy.options = Object.assign({}, this.options);
        if (this.directives)
          copy.directives = this.directives.clone();
        copy.schema = this.schema.clone();
        copy.contents = identity.isNode(this.contents) ? this.contents.clone(copy.schema) : this.contents;
        if (this.range)
          copy.range = this.range.slice();
        return copy;
      }
      /** Adds a value to the document. */
      add(value) {
        if (assertCollection(this.contents))
          this.contents.add(value);
      }
      /** Adds a value to the document. */
      addIn(path, value) {
        if (assertCollection(this.contents))
          this.contents.addIn(path, value);
      }
      /**
       * Create a new `Alias` node, ensuring that the target `node` has the required anchor.
       *
       * If `node` already has an anchor, `name` is ignored.
       * Otherwise, the `node.anchor` value will be set to `name`,
       * or if an anchor with that name is already present in the document,
       * `name` will be used as a prefix for a new unique anchor.
       * If `name` is undefined, the generated anchor will use 'a' as a prefix.
       */
      createAlias(node, name) {
        if (!node.anchor) {
          const prev = anchors.anchorNames(this);
          node.anchor = // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          !name || prev.has(name) ? anchors.findNewAnchor(name || "a", prev) : name;
        }
        return new Alias.Alias(node.anchor);
      }
      createNode(value, replacer, options) {
        let _replacer = void 0;
        if (typeof replacer === "function") {
          value = replacer.call({ "": value }, "", value);
          _replacer = replacer;
        } else if (Array.isArray(replacer)) {
          const keyToStr = (v) => typeof v === "number" || v instanceof String || v instanceof Number;
          const asStr = replacer.filter(keyToStr).map(String);
          if (asStr.length > 0)
            replacer = replacer.concat(asStr);
          _replacer = replacer;
        } else if (options === void 0 && replacer) {
          options = replacer;
          replacer = void 0;
        }
        const { aliasDuplicateObjects, anchorPrefix, flow, keepUndefined, onTagObj, tag } = options ?? {};
        const { onAnchor, setAnchors, sourceObjects } = anchors.createNodeAnchors(
          this,
          // eslint-disable-next-line @typescript-eslint/prefer-nullish-coalescing
          anchorPrefix || "a"
        );
        const ctx = {
          aliasDuplicateObjects: aliasDuplicateObjects ?? true,
          keepUndefined: keepUndefined ?? false,
          onAnchor,
          onTagObj,
          replacer: _replacer,
          schema: this.schema,
          sourceObjects
        };
        const node = createNode.createNode(value, tag, ctx);
        if (flow && identity.isCollection(node))
          node.flow = true;
        setAnchors();
        return node;
      }
      /**
       * Convert a key and a value into a `Pair` using the current schema,
       * recursively wrapping all values as `Scalar` or `Collection` nodes.
       */
      createPair(key, value, options = {}) {
        const k = this.createNode(key, null, options);
        const v = this.createNode(value, null, options);
        return new Pair.Pair(k, v);
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      delete(key) {
        return assertCollection(this.contents) ? this.contents.delete(key) : false;
      }
      /**
       * Removes a value from the document.
       * @returns `true` if the item was found and removed.
       */
      deleteIn(path) {
        if (Collection.isEmptyPath(path)) {
          if (this.contents == null)
            return false;
          this.contents = null;
          return true;
        }
        return assertCollection(this.contents) ? this.contents.deleteIn(path) : false;
      }
      /**
       * Returns item at `key`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      get(key, keepScalar) {
        return identity.isCollection(this.contents) ? this.contents.get(key, keepScalar) : void 0;
      }
      /**
       * Returns item at `path`, or `undefined` if not found. By default unwraps
       * scalar values from their surrounding node; to disable set `keepScalar` to
       * `true` (collections are always returned intact).
       */
      getIn(path, keepScalar) {
        if (Collection.isEmptyPath(path))
          return !keepScalar && identity.isScalar(this.contents) ? this.contents.value : this.contents;
        return identity.isCollection(this.contents) ? this.contents.getIn(path, keepScalar) : void 0;
      }
      /**
       * Checks if the document includes a value with the key `key`.
       */
      has(key) {
        return identity.isCollection(this.contents) ? this.contents.has(key) : false;
      }
      /**
       * Checks if the document includes a value at `path`.
       */
      hasIn(path) {
        if (Collection.isEmptyPath(path))
          return this.contents !== void 0;
        return identity.isCollection(this.contents) ? this.contents.hasIn(path) : false;
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      set(key, value) {
        if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, [key], value);
        } else if (assertCollection(this.contents)) {
          this.contents.set(key, value);
        }
      }
      /**
       * Sets a value in this document. For `!!set`, `value` needs to be a
       * boolean to add/remove the item from the set.
       */
      setIn(path, value) {
        if (Collection.isEmptyPath(path)) {
          this.contents = value;
        } else if (this.contents == null) {
          this.contents = Collection.collectionFromPath(this.schema, Array.from(path), value);
        } else if (assertCollection(this.contents)) {
          this.contents.setIn(path, value);
        }
      }
      /**
       * Change the YAML version and schema used by the document.
       * A `null` version disables support for directives, explicit tags, anchors, and aliases.
       * It also requires the `schema` option to be given as a `Schema` instance value.
       *
       * Overrides all previously set schema options.
       */
      setSchema(version, options = {}) {
        if (typeof version === "number")
          version = String(version);
        let opt;
        switch (version) {
          case "1.1":
            if (this.directives)
              this.directives.yaml.version = "1.1";
            else
              this.directives = new directives.Directives({ version: "1.1" });
            opt = { resolveKnownTags: false, schema: "yaml-1.1" };
            break;
          case "1.2":
          case "next":
            if (this.directives)
              this.directives.yaml.version = version;
            else
              this.directives = new directives.Directives({ version });
            opt = { resolveKnownTags: true, schema: "core" };
            break;
          case null:
            if (this.directives)
              delete this.directives;
            opt = null;
            break;
          default: {
            const sv = JSON.stringify(version);
            throw new Error(`Expected '1.1', '1.2' or null as first argument, but found: ${sv}`);
          }
        }
        if (options.schema instanceof Object)
          this.schema = options.schema;
        else if (opt)
          this.schema = new Schema.Schema(Object.assign(opt, options));
        else
          throw new Error(`With a null YAML version, the { schema: Schema } option is required`);
      }
      // json & jsonArg are only used from toJSON()
      toJS({ json, jsonArg, mapAsMap, maxAliasCount, onAnchor, reviver } = {}) {
        const ctx = {
          anchors: /* @__PURE__ */ new Map(),
          doc: this,
          keep: !json,
          mapAsMap: mapAsMap === true,
          mapKeyWarned: false,
          maxAliasCount: typeof maxAliasCount === "number" ? maxAliasCount : 100
        };
        const res = toJS.toJS(this.contents, jsonArg ?? "", ctx);
        if (typeof onAnchor === "function")
          for (const { count, res: res2 } of ctx.anchors.values())
            onAnchor(res2, count);
        return typeof reviver === "function" ? applyReviver.applyReviver(reviver, { "": res }, "", res) : res;
      }
      /**
       * A JSON representation of the document `contents`.
       *
       * @param jsonArg Used by `JSON.stringify` to indicate the array index or
       *   property name.
       */
      toJSON(jsonArg, onAnchor) {
        return this.toJS({ json: true, jsonArg, mapAsMap: false, onAnchor });
      }
      /** A YAML representation of the document. */
      toString(options = {}) {
        if (this.errors.length > 0)
          throw new Error("Document with errors cannot be stringified");
        if ("indent" in options && (!Number.isInteger(options.indent) || Number(options.indent) <= 0)) {
          const s = JSON.stringify(options.indent);
          throw new Error(`"indent" option must be a positive integer, not ${s}`);
        }
        return stringifyDocument.stringifyDocument(this, options);
      }
    };
    function assertCollection(contents) {
      if (identity.isCollection(contents))
        return true;
      throw new Error("Expected a YAML collection as document contents");
    }
    exports.Document = Document;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/errors.js
var require_errors = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/errors.js"(exports) {
    "use strict";
    var YAMLError = class extends Error {
      constructor(name, pos, code, message) {
        super();
        this.name = name;
        this.code = code;
        this.message = message;
        this.pos = pos;
      }
    };
    var YAMLParseError = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLParseError", pos, code, message);
      }
    };
    var YAMLWarning = class extends YAMLError {
      constructor(pos, code, message) {
        super("YAMLWarning", pos, code, message);
      }
    };
    var prettifyError = (src, lc) => (error) => {
      if (error.pos[0] === -1)
        return;
      error.linePos = error.pos.map((pos) => lc.linePos(pos));
      const { line, col } = error.linePos[0];
      error.message += ` at line ${line}, column ${col}`;
      let ci = col - 1;
      let lineStr = src.substring(lc.lineStarts[line - 1], lc.lineStarts[line]).replace(/[\n\r]+$/, "");
      if (ci >= 60 && lineStr.length > 80) {
        const trimStart = Math.min(ci - 39, lineStr.length - 79);
        lineStr = "\u2026" + lineStr.substring(trimStart);
        ci -= trimStart - 1;
      }
      if (lineStr.length > 80)
        lineStr = lineStr.substring(0, 79) + "\u2026";
      if (line > 1 && /^ *$/.test(lineStr.substring(0, ci))) {
        let prev = src.substring(lc.lineStarts[line - 2], lc.lineStarts[line - 1]);
        if (prev.length > 80)
          prev = prev.substring(0, 79) + "\u2026\n";
        lineStr = prev + lineStr;
      }
      if (/[^ ]/.test(lineStr)) {
        let count = 1;
        const end = error.linePos[1];
        if (end?.line === line && end.col > col) {
          count = Math.max(1, Math.min(end.col - col, 80 - ci));
        }
        const pointer = " ".repeat(ci) + "^".repeat(count);
        error.message += `:

${lineStr}
${pointer}
`;
      }
    };
    exports.YAMLError = YAMLError;
    exports.YAMLParseError = YAMLParseError;
    exports.YAMLWarning = YAMLWarning;
    exports.prettifyError = prettifyError;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-props.js
var require_resolve_props = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-props.js"(exports) {
    "use strict";
    function resolveProps(tokens, { flow, indicator, next, offset, onError, parentIndent, startOnNewline }) {
      let spaceBefore = false;
      let atNewline = startOnNewline;
      let hasSpace = startOnNewline;
      let comment = "";
      let commentSep = "";
      let hasNewline = false;
      let reqSpace = false;
      let tab = null;
      let anchor = null;
      let tag = null;
      let newlineAfterProp = null;
      let comma = null;
      let found = null;
      let start = null;
      for (const token of tokens) {
        if (reqSpace) {
          if (token.type !== "space" && token.type !== "newline" && token.type !== "comma")
            onError(token.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
          reqSpace = false;
        }
        if (tab) {
          if (atNewline && token.type !== "comment" && token.type !== "newline") {
            onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
          }
          tab = null;
        }
        switch (token.type) {
          case "space":
            if (!flow && (indicator !== "doc-start" || next?.type !== "flow-collection") && token.source.includes("	")) {
              tab = token;
            }
            hasSpace = true;
            break;
          case "comment": {
            if (!hasSpace)
              onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
            const cb = token.source.substring(1) || " ";
            if (!comment)
              comment = cb;
            else
              comment += commentSep + cb;
            commentSep = "";
            atNewline = false;
            break;
          }
          case "newline":
            if (atNewline) {
              if (comment)
                comment += token.source;
              else if (!found || indicator !== "seq-item-ind")
                spaceBefore = true;
            } else
              commentSep += token.source;
            atNewline = true;
            hasNewline = true;
            if (anchor || tag)
              newlineAfterProp = token;
            hasSpace = true;
            break;
          case "anchor":
            if (anchor)
              onError(token, "MULTIPLE_ANCHORS", "A node can have at most one anchor");
            if (token.source.endsWith(":"))
              onError(token.offset + token.source.length - 1, "BAD_ALIAS", "Anchor ending in : is ambiguous", true);
            anchor = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          case "tag": {
            if (tag)
              onError(token, "MULTIPLE_TAGS", "A node can have at most one tag");
            tag = token;
            start ?? (start = token.offset);
            atNewline = false;
            hasSpace = false;
            reqSpace = true;
            break;
          }
          case indicator:
            if (anchor || tag)
              onError(token, "BAD_PROP_ORDER", `Anchors and tags must be after the ${token.source} indicator`);
            if (found)
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.source} in ${flow ?? "collection"}`);
            found = token;
            atNewline = indicator === "seq-item-ind" || indicator === "explicit-key-ind";
            hasSpace = false;
            break;
          case "comma":
            if (flow) {
              if (comma)
                onError(token, "UNEXPECTED_TOKEN", `Unexpected , in ${flow}`);
              comma = token;
              atNewline = false;
              hasSpace = false;
              break;
            }
          // else fallthrough
          default:
            onError(token, "UNEXPECTED_TOKEN", `Unexpected ${token.type} token`);
            atNewline = false;
            hasSpace = false;
        }
      }
      const last = tokens[tokens.length - 1];
      const end = last ? last.offset + last.source.length : offset;
      if (reqSpace && next && next.type !== "space" && next.type !== "newline" && next.type !== "comma" && (next.type !== "scalar" || next.source !== "")) {
        onError(next.offset, "MISSING_CHAR", "Tags and anchors must be separated from the next token by white space");
      }
      if (tab && (atNewline && tab.indent <= parentIndent || next?.type === "block-map" || next?.type === "block-seq"))
        onError(tab, "TAB_AS_INDENT", "Tabs are not allowed as indentation");
      return {
        comma,
        found,
        spaceBefore,
        comment,
        hasNewline,
        anchor,
        tag,
        newlineAfterProp,
        end,
        start: start ?? end
      };
    }
    exports.resolveProps = resolveProps;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-contains-newline.js
var require_util_contains_newline = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-contains-newline.js"(exports) {
    "use strict";
    function containsNewline(key) {
      if (!key)
        return null;
      switch (key.type) {
        case "alias":
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          if (key.source.includes("\n"))
            return true;
          if (key.end) {
            for (const st of key.end)
              if (st.type === "newline")
                return true;
          }
          return false;
        case "flow-collection":
          for (const it of key.items) {
            for (const st of it.start)
              if (st.type === "newline")
                return true;
            if (it.sep) {
              for (const st of it.sep)
                if (st.type === "newline")
                  return true;
            }
            if (containsNewline(it.key) || containsNewline(it.value))
              return true;
          }
          return false;
        default:
          return true;
      }
    }
    exports.containsNewline = containsNewline;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-flow-indent-check.js
var require_util_flow_indent_check = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-flow-indent-check.js"(exports) {
    "use strict";
    var utilContainsNewline = require_util_contains_newline();
    function flowIndentCheck(indent, fc, onError) {
      if (fc?.type === "flow-collection") {
        const end = fc.end[0];
        if (end.indent === indent && (end.source === "]" || end.source === "}") && utilContainsNewline.containsNewline(fc)) {
          const msg = "Flow end indicator should be more indented than parent";
          onError(end, "BAD_INDENT", msg, true);
        }
      }
    }
    exports.flowIndentCheck = flowIndentCheck;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-map-includes.js
var require_util_map_includes = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-map-includes.js"(exports) {
    "use strict";
    var identity = require_identity();
    function mapIncludes(ctx, items, search) {
      const { uniqueKeys } = ctx.options;
      if (uniqueKeys === false)
        return false;
      const isEqual = typeof uniqueKeys === "function" ? uniqueKeys : (a, b) => a === b || identity.isScalar(a) && identity.isScalar(b) && a.value === b.value;
      return items.some((pair) => isEqual(pair.key, search));
    }
    exports.mapIncludes = mapIncludes;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-block-map.js
var require_resolve_block_map = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-block-map.js"(exports) {
    "use strict";
    var Pair = require_Pair();
    var YAMLMap2 = require_YAMLMap();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    var utilMapIncludes = require_util_map_includes();
    var startColMsg = "All mapping items must start at the same column";
    function resolveBlockMap({ composeNode, composeEmptyNode }, ctx, bm, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLMap2.YAMLMap;
      const map = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      let offset = bm.offset;
      let commentEnd = null;
      for (const collItem of bm.items) {
        const { start, key, sep: sep4, value } = collItem;
        const keyProps = resolveProps.resolveProps(start, {
          indicator: "explicit-key-ind",
          next: key ?? sep4?.[0],
          offset,
          onError,
          parentIndent: bm.indent,
          startOnNewline: true
        });
        const implicitKey = !keyProps.found;
        if (implicitKey) {
          if (key) {
            if (key.type === "block-seq")
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "A block sequence may not be used as an implicit map key");
            else if ("indent" in key && key.indent !== bm.indent)
              onError(offset, "BAD_INDENT", startColMsg);
          }
          if (!keyProps.anchor && !keyProps.tag && !sep4) {
            commentEnd = keyProps.end;
            if (keyProps.comment) {
              if (map.comment)
                map.comment += "\n" + keyProps.comment;
              else
                map.comment = keyProps.comment;
            }
            continue;
          }
          if (keyProps.newlineAfterProp || utilContainsNewline.containsNewline(key)) {
            onError(key ?? start[start.length - 1], "MULTILINE_IMPLICIT_KEY", "Implicit keys need to be on a single line");
          }
        } else if (keyProps.found?.indent !== bm.indent) {
          onError(offset, "BAD_INDENT", startColMsg);
        }
        ctx.atKey = true;
        const keyStart = keyProps.end;
        const keyNode = key ? composeNode(ctx, key, keyProps, onError) : composeEmptyNode(ctx, keyStart, start, null, keyProps, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bm.indent, key, onError);
        ctx.atKey = false;
        if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
          onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
        const valueProps = resolveProps.resolveProps(sep4 ?? [], {
          indicator: "map-value-ind",
          next: value,
          offset: keyNode.range[2],
          onError,
          parentIndent: bm.indent,
          startOnNewline: !key || key.type === "block-scalar"
        });
        offset = valueProps.end;
        if (valueProps.found) {
          if (implicitKey) {
            if (value?.type === "block-map" && !valueProps.hasNewline)
              onError(offset, "BLOCK_AS_IMPLICIT_KEY", "Nested mappings are not allowed in compact mappings");
            if (ctx.options.strict && keyProps.start < valueProps.found.offset - 1024)
              onError(keyNode.range, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit block mapping key");
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : composeEmptyNode(ctx, offset, sep4, null, valueProps, onError);
          if (ctx.schema.compat)
            utilFlowIndentCheck.flowIndentCheck(bm.indent, value, onError);
          offset = valueNode.range[2];
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        } else {
          if (implicitKey)
            onError(keyNode.range, "MISSING_CHAR", "Implicit map keys need to be followed by map values");
          if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          map.items.push(pair);
        }
      }
      if (commentEnd && commentEnd < offset)
        onError(commentEnd, "IMPOSSIBLE", "Map comment with trailing content");
      map.range = [bm.offset, offset, commentEnd ?? offset];
      return map;
    }
    exports.resolveBlockMap = resolveBlockMap;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-block-seq.js
var require_resolve_block_seq = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-block-seq.js"(exports) {
    "use strict";
    var YAMLSeq = require_YAMLSeq();
    var resolveProps = require_resolve_props();
    var utilFlowIndentCheck = require_util_flow_indent_check();
    function resolveBlockSeq({ composeNode, composeEmptyNode }, ctx, bs, onError, tag) {
      const NodeClass = tag?.nodeClass ?? YAMLSeq.YAMLSeq;
      const seq = new NodeClass(ctx.schema);
      if (ctx.atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = bs.offset;
      let commentEnd = null;
      for (const { start, value } of bs.items) {
        const props = resolveProps.resolveProps(start, {
          indicator: "seq-item-ind",
          next: value,
          offset,
          onError,
          parentIndent: bs.indent,
          startOnNewline: true
        });
        if (!props.found) {
          if (props.anchor || props.tag || value) {
            if (value?.type === "block-seq")
              onError(props.end, "BAD_INDENT", "All sequence items must start at the same column");
            else
              onError(offset, "MISSING_CHAR", "Sequence item without - indicator");
          } else {
            commentEnd = props.end;
            if (props.comment)
              seq.comment = props.comment;
            continue;
          }
        }
        const node = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, start, null, props, onError);
        if (ctx.schema.compat)
          utilFlowIndentCheck.flowIndentCheck(bs.indent, value, onError);
        offset = node.range[2];
        seq.items.push(node);
      }
      seq.range = [bs.offset, offset, commentEnd ?? offset];
      return seq;
    }
    exports.resolveBlockSeq = resolveBlockSeq;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-end.js
var require_resolve_end = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-end.js"(exports) {
    "use strict";
    function resolveEnd(end, offset, reqSpace, onError) {
      let comment = "";
      if (end) {
        let hasSpace = false;
        let sep4 = "";
        for (const token of end) {
          const { source, type } = token;
          switch (type) {
            case "space":
              hasSpace = true;
              break;
            case "comment": {
              if (reqSpace && !hasSpace)
                onError(token, "MISSING_CHAR", "Comments must be separated from other tokens by white space characters");
              const cb = source.substring(1) || " ";
              if (!comment)
                comment = cb;
              else
                comment += sep4 + cb;
              sep4 = "";
              break;
            }
            case "newline":
              if (comment)
                sep4 += source;
              hasSpace = true;
              break;
            default:
              onError(token, "UNEXPECTED_TOKEN", `Unexpected ${type} at node end`);
          }
          offset += source.length;
        }
      }
      return { comment, offset };
    }
    exports.resolveEnd = resolveEnd;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-flow-collection.js
var require_resolve_flow_collection = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-flow-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Pair = require_Pair();
    var YAMLMap2 = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    var utilContainsNewline = require_util_contains_newline();
    var utilMapIncludes = require_util_map_includes();
    var blockMsg = "Block collections are not allowed within flow collections";
    var isBlock = (token) => token && (token.type === "block-map" || token.type === "block-seq");
    function resolveFlowCollection({ composeNode, composeEmptyNode }, ctx, fc, onError, tag) {
      const isMap = fc.start.source === "{";
      const fcName = isMap ? "flow map" : "flow sequence";
      const NodeClass = tag?.nodeClass ?? (isMap ? YAMLMap2.YAMLMap : YAMLSeq.YAMLSeq);
      const coll = new NodeClass(ctx.schema);
      coll.flow = true;
      const atRoot = ctx.atRoot;
      if (atRoot)
        ctx.atRoot = false;
      if (ctx.atKey)
        ctx.atKey = false;
      let offset = fc.offset + fc.start.source.length;
      for (let i = 0; i < fc.items.length; ++i) {
        const collItem = fc.items[i];
        const { start, key, sep: sep4, value } = collItem;
        const props = resolveProps.resolveProps(start, {
          flow: fcName,
          indicator: "explicit-key-ind",
          next: key ?? sep4?.[0],
          offset,
          onError,
          parentIndent: fc.indent,
          startOnNewline: false
        });
        if (!props.found) {
          if (!props.anchor && !props.tag && !sep4 && !value) {
            if (i === 0 && props.comma)
              onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
            else if (i < fc.items.length - 1)
              onError(props.start, "UNEXPECTED_TOKEN", `Unexpected empty item in ${fcName}`);
            if (props.comment) {
              if (coll.comment)
                coll.comment += "\n" + props.comment;
              else
                coll.comment = props.comment;
            }
            offset = props.end;
            continue;
          }
          if (!isMap && ctx.options.strict && utilContainsNewline.containsNewline(key))
            onError(
              key,
              // checked by containsNewline()
              "MULTILINE_IMPLICIT_KEY",
              "Implicit keys of flow sequence pairs need to be on a single line"
            );
        }
        if (i === 0) {
          if (props.comma)
            onError(props.comma, "UNEXPECTED_TOKEN", `Unexpected , in ${fcName}`);
        } else {
          if (!props.comma)
            onError(props.start, "MISSING_CHAR", `Missing , between ${fcName} items`);
          if (props.comment) {
            let prevItemComment = "";
            loop: for (const st of start) {
              switch (st.type) {
                case "comma":
                case "space":
                  break;
                case "comment":
                  prevItemComment = st.source.substring(1);
                  break loop;
                default:
                  break loop;
              }
            }
            if (prevItemComment) {
              let prev = coll.items[coll.items.length - 1];
              if (identity.isPair(prev))
                prev = prev.value ?? prev.key;
              if (prev.comment)
                prev.comment += "\n" + prevItemComment;
              else
                prev.comment = prevItemComment;
              props.comment = props.comment.substring(prevItemComment.length + 1);
            }
          }
        }
        if (!isMap && !sep4 && !props.found) {
          const valueNode = value ? composeNode(ctx, value, props, onError) : composeEmptyNode(ctx, props.end, sep4, null, props, onError);
          coll.items.push(valueNode);
          offset = valueNode.range[2];
          if (isBlock(value))
            onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
        } else {
          ctx.atKey = true;
          const keyStart = props.end;
          const keyNode = key ? composeNode(ctx, key, props, onError) : composeEmptyNode(ctx, keyStart, start, null, props, onError);
          if (isBlock(key))
            onError(keyNode.range, "BLOCK_IN_FLOW", blockMsg);
          ctx.atKey = false;
          const valueProps = resolveProps.resolveProps(sep4 ?? [], {
            flow: fcName,
            indicator: "map-value-ind",
            next: value,
            offset: keyNode.range[2],
            onError,
            parentIndent: fc.indent,
            startOnNewline: false
          });
          if (valueProps.found) {
            if (!isMap && !props.found && ctx.options.strict) {
              if (sep4)
                for (const st of sep4) {
                  if (st === valueProps.found)
                    break;
                  if (st.type === "newline") {
                    onError(st, "MULTILINE_IMPLICIT_KEY", "Implicit keys of flow sequence pairs need to be on a single line");
                    break;
                  }
                }
              if (props.start < valueProps.found.offset - 1024)
                onError(valueProps.found, "KEY_OVER_1024_CHARS", "The : indicator must be at most 1024 chars after the start of an implicit flow sequence key");
            }
          } else if (value) {
            if ("source" in value && value.source?.[0] === ":")
              onError(value, "MISSING_CHAR", `Missing space after : in ${fcName}`);
            else
              onError(valueProps.start, "MISSING_CHAR", `Missing , or : between ${fcName} items`);
          }
          const valueNode = value ? composeNode(ctx, value, valueProps, onError) : valueProps.found ? composeEmptyNode(ctx, valueProps.end, sep4, null, valueProps, onError) : null;
          if (valueNode) {
            if (isBlock(value))
              onError(valueNode.range, "BLOCK_IN_FLOW", blockMsg);
          } else if (valueProps.comment) {
            if (keyNode.comment)
              keyNode.comment += "\n" + valueProps.comment;
            else
              keyNode.comment = valueProps.comment;
          }
          const pair = new Pair.Pair(keyNode, valueNode);
          if (ctx.options.keepSourceTokens)
            pair.srcToken = collItem;
          if (isMap) {
            const map = coll;
            if (utilMapIncludes.mapIncludes(ctx, map.items, keyNode))
              onError(keyStart, "DUPLICATE_KEY", "Map keys must be unique");
            map.items.push(pair);
          } else {
            const map = new YAMLMap2.YAMLMap(ctx.schema);
            map.flow = true;
            map.items.push(pair);
            const endRange = (valueNode ?? keyNode).range;
            map.range = [keyNode.range[0], endRange[1], endRange[2]];
            coll.items.push(map);
          }
          offset = valueNode ? valueNode.range[2] : valueProps.end;
        }
      }
      const expectedEnd = isMap ? "}" : "]";
      const [ce, ...ee] = fc.end;
      let cePos = offset;
      if (ce?.source === expectedEnd)
        cePos = ce.offset + ce.source.length;
      else {
        const name = fcName[0].toUpperCase() + fcName.substring(1);
        const msg = atRoot ? `${name} must end with a ${expectedEnd}` : `${name} in block collection must be sufficiently indented and end with a ${expectedEnd}`;
        onError(offset, atRoot ? "MISSING_CHAR" : "BAD_INDENT", msg);
        if (ce && ce.source.length !== 1)
          ee.unshift(ce);
      }
      if (ee.length > 0) {
        const end = resolveEnd.resolveEnd(ee, cePos, ctx.options.strict, onError);
        if (end.comment) {
          if (coll.comment)
            coll.comment += "\n" + end.comment;
          else
            coll.comment = end.comment;
        }
        coll.range = [fc.offset, cePos, end.offset];
      } else {
        coll.range = [fc.offset, cePos, cePos];
      }
      return coll;
    }
    exports.resolveFlowCollection = resolveFlowCollection;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-collection.js
var require_compose_collection = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-collection.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var YAMLMap2 = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var resolveBlockMap = require_resolve_block_map();
    var resolveBlockSeq = require_resolve_block_seq();
    var resolveFlowCollection = require_resolve_flow_collection();
    function resolveCollection(CN, ctx, token, onError, tagName, tag) {
      const coll = token.type === "block-map" ? resolveBlockMap.resolveBlockMap(CN, ctx, token, onError, tag) : token.type === "block-seq" ? resolveBlockSeq.resolveBlockSeq(CN, ctx, token, onError, tag) : resolveFlowCollection.resolveFlowCollection(CN, ctx, token, onError, tag);
      const Coll = coll.constructor;
      if (tagName === "!" || tagName === Coll.tagName) {
        coll.tag = Coll.tagName;
        return coll;
      }
      if (tagName)
        coll.tag = tagName;
      return coll;
    }
    function composeCollection(CN, ctx, token, props, onError) {
      const tagToken = props.tag;
      const tagName = !tagToken ? null : ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg));
      if (token.type === "block-seq") {
        const { anchor, newlineAfterProp: nl } = props;
        const lastProp = anchor && tagToken ? anchor.offset > tagToken.offset ? anchor : tagToken : anchor ?? tagToken;
        if (lastProp && (!nl || nl.offset < lastProp.offset)) {
          const message = "Missing newline after block sequence props";
          onError(lastProp, "MISSING_CHAR", message);
        }
      }
      const expType = token.type === "block-map" ? "map" : token.type === "block-seq" ? "seq" : token.start.source === "{" ? "map" : "seq";
      if (!tagToken || !tagName || tagName === "!" || tagName === YAMLMap2.YAMLMap.tagName && expType === "map" || tagName === YAMLSeq.YAMLSeq.tagName && expType === "seq") {
        return resolveCollection(CN, ctx, token, onError, tagName);
      }
      let tag = ctx.schema.tags.find((t) => t.tag === tagName && t.collection === expType);
      if (!tag) {
        const kt = ctx.schema.knownTags[tagName];
        if (kt?.collection === expType) {
          ctx.schema.tags.push(Object.assign({}, kt, { default: false }));
          tag = kt;
        } else {
          if (kt) {
            onError(tagToken, "BAD_COLLECTION_TYPE", `${kt.tag} used for ${expType} collection, but expects ${kt.collection ?? "scalar"}`, true);
          } else {
            onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, true);
          }
          return resolveCollection(CN, ctx, token, onError, tagName);
        }
      }
      const coll = resolveCollection(CN, ctx, token, onError, tagName, tag);
      const res = tag.resolve?.(coll, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg), ctx.options) ?? coll;
      const node = identity.isNode(res) ? res : new Scalar.Scalar(res);
      node.range = coll.range;
      node.tag = tagName;
      if (tag?.format)
        node.format = tag.format;
      return node;
    }
    exports.composeCollection = composeCollection;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-block-scalar.js
var require_resolve_block_scalar = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-block-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    function resolveBlockScalar(ctx, scalar, onError) {
      const start = scalar.offset;
      const header = parseBlockScalarHeader(scalar, ctx.options.strict, onError);
      if (!header)
        return { value: "", type: null, comment: "", range: [start, start, start] };
      const type = header.mode === ">" ? Scalar.Scalar.BLOCK_FOLDED : Scalar.Scalar.BLOCK_LITERAL;
      const lines = scalar.source ? splitLines(scalar.source) : [];
      let chompStart = lines.length;
      for (let i = lines.length - 1; i >= 0; --i) {
        const content = lines[i][1];
        if (content === "" || content === "\r")
          chompStart = i;
        else
          break;
      }
      if (chompStart === 0) {
        const value2 = header.chomp === "+" && lines.length > 0 ? "\n".repeat(Math.max(1, lines.length - 1)) : "";
        let end2 = start + header.length;
        if (scalar.source)
          end2 += scalar.source.length;
        return { value: value2, type, comment: header.comment, range: [start, end2, end2] };
      }
      let trimIndent = scalar.indent + header.indent;
      let offset = scalar.offset + header.length;
      let contentStart = 0;
      for (let i = 0; i < chompStart; ++i) {
        const [indent, content] = lines[i];
        if (content === "" || content === "\r") {
          if (header.indent === 0 && indent.length > trimIndent)
            trimIndent = indent.length;
        } else {
          if (indent.length < trimIndent) {
            const message = "Block scalars with more-indented leading empty lines must use an explicit indentation indicator";
            onError(offset + indent.length, "MISSING_CHAR", message);
          }
          if (header.indent === 0)
            trimIndent = indent.length;
          contentStart = i;
          if (trimIndent === 0 && !ctx.atRoot) {
            const message = "Block scalar values in collections must be indented";
            onError(offset, "BAD_INDENT", message);
          }
          break;
        }
        offset += indent.length + content.length + 1;
      }
      for (let i = lines.length - 1; i >= chompStart; --i) {
        if (lines[i][0].length > trimIndent)
          chompStart = i + 1;
      }
      let value = "";
      let sep4 = "";
      let prevMoreIndented = false;
      for (let i = 0; i < contentStart; ++i)
        value += lines[i][0].slice(trimIndent) + "\n";
      for (let i = contentStart; i < chompStart; ++i) {
        let [indent, content] = lines[i];
        offset += indent.length + content.length + 1;
        const crlf = content[content.length - 1] === "\r";
        if (crlf)
          content = content.slice(0, -1);
        if (content && indent.length < trimIndent) {
          const src = header.indent ? "explicit indentation indicator" : "first line";
          const message = `Block scalar lines must not be less indented than their ${src}`;
          onError(offset - content.length - (crlf ? 2 : 1), "BAD_INDENT", message);
          indent = "";
        }
        if (type === Scalar.Scalar.BLOCK_LITERAL) {
          value += sep4 + indent.slice(trimIndent) + content;
          sep4 = "\n";
        } else if (indent.length > trimIndent || content[0] === "	") {
          if (sep4 === " ")
            sep4 = "\n";
          else if (!prevMoreIndented && sep4 === "\n")
            sep4 = "\n\n";
          value += sep4 + indent.slice(trimIndent) + content;
          sep4 = "\n";
          prevMoreIndented = true;
        } else if (content === "") {
          if (sep4 === "\n")
            value += "\n";
          else
            sep4 = "\n";
        } else {
          value += sep4 + content;
          sep4 = " ";
          prevMoreIndented = false;
        }
      }
      switch (header.chomp) {
        case "-":
          break;
        case "+":
          for (let i = chompStart; i < lines.length; ++i)
            value += "\n" + lines[i][0].slice(trimIndent);
          if (value[value.length - 1] !== "\n")
            value += "\n";
          break;
        default:
          value += "\n";
      }
      const end = start + header.length + scalar.source.length;
      return { value, type, comment: header.comment, range: [start, end, end] };
    }
    function parseBlockScalarHeader({ offset, props }, strict, onError) {
      if (props[0].type !== "block-scalar-header") {
        onError(props[0], "IMPOSSIBLE", "Block scalar header not found");
        return null;
      }
      const { source } = props[0];
      const mode = source[0];
      let indent = 0;
      let chomp = "";
      let error = -1;
      for (let i = 1; i < source.length; ++i) {
        const ch = source[i];
        if (!chomp && (ch === "-" || ch === "+"))
          chomp = ch;
        else {
          const n = Number(ch);
          if (!indent && n)
            indent = n;
          else if (error === -1)
            error = offset + i;
        }
      }
      if (error !== -1)
        onError(error, "UNEXPECTED_TOKEN", `Block scalar header includes extra characters: ${source}`);
      let hasSpace = false;
      let comment = "";
      let length = source.length;
      for (let i = 1; i < props.length; ++i) {
        const token = props[i];
        switch (token.type) {
          case "space":
            hasSpace = true;
          // fallthrough
          case "newline":
            length += token.source.length;
            break;
          case "comment":
            if (strict && !hasSpace) {
              const message = "Comments must be separated from other tokens by white space characters";
              onError(token, "MISSING_CHAR", message);
            }
            length += token.source.length;
            comment = token.source.substring(1);
            break;
          case "error":
            onError(token, "UNEXPECTED_TOKEN", token.message);
            length += token.source.length;
            break;
          /* istanbul ignore next should not happen */
          default: {
            const message = `Unexpected token in block scalar header: ${token.type}`;
            onError(token, "UNEXPECTED_TOKEN", message);
            const ts = token.source;
            if (ts && typeof ts === "string")
              length += ts.length;
          }
        }
      }
      return { mode, indent, chomp, comment, length };
    }
    function splitLines(source) {
      const split = source.split(/\n( *)/);
      const first = split[0];
      const m = first.match(/^( *)/);
      const line0 = m?.[1] ? [m[1], first.slice(m[1].length)] : ["", first];
      const lines = [line0];
      for (let i = 1; i < split.length; i += 2)
        lines.push([split[i], split[i + 1]]);
      return lines;
    }
    exports.resolveBlockScalar = resolveBlockScalar;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-flow-scalar.js
var require_resolve_flow_scalar = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/resolve-flow-scalar.js"(exports) {
    "use strict";
    var Scalar = require_Scalar();
    var resolveEnd = require_resolve_end();
    function resolveFlowScalar(scalar, strict, onError) {
      const { offset, type, source, end } = scalar;
      let _type;
      let value;
      const _onError = (rel, code, msg) => onError(offset + rel, code, msg);
      switch (type) {
        case "scalar":
          _type = Scalar.Scalar.PLAIN;
          value = plainValue(source, _onError);
          break;
        case "single-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_SINGLE;
          value = singleQuotedValue(source, _onError);
          break;
        case "double-quoted-scalar":
          _type = Scalar.Scalar.QUOTE_DOUBLE;
          value = doubleQuotedValue(source, _onError);
          break;
        /* istanbul ignore next should not happen */
        default:
          onError(scalar, "UNEXPECTED_TOKEN", `Expected a flow scalar value, but found: ${type}`);
          return {
            value: "",
            type: null,
            comment: "",
            range: [offset, offset + source.length, offset + source.length]
          };
      }
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, strict, onError);
      return {
        value,
        type: _type,
        comment: re.comment,
        range: [offset, valueEnd, re.offset]
      };
    }
    function plainValue(source, onError) {
      let badChar = "";
      switch (source[0]) {
        /* istanbul ignore next should not happen */
        case "	":
          badChar = "a tab character";
          break;
        case ",":
          badChar = "flow indicator character ,";
          break;
        case "%":
          badChar = "directive indicator character %";
          break;
        case "|":
        case ">": {
          badChar = `block scalar indicator ${source[0]}`;
          break;
        }
        case "@":
        case "`": {
          badChar = `reserved character ${source[0]}`;
          break;
        }
      }
      if (badChar)
        onError(0, "BAD_SCALAR_START", `Plain value cannot start with ${badChar}`);
      return foldLines(source);
    }
    function singleQuotedValue(source, onError) {
      if (source[source.length - 1] !== "'" || source.length === 1)
        onError(source.length, "MISSING_CHAR", "Missing closing 'quote");
      return foldLines(source.slice(1, -1)).replace(/''/g, "'");
    }
    function foldLines(source) {
      let first, line;
      try {
        first = new RegExp("(.*?)(?<![ 	])[ 	]*\r?\n", "sy");
        line = new RegExp("[ 	]*(.*?)(?:(?<![ 	])[ 	]*)?\r?\n", "sy");
      } catch {
        first = /(.*?)[ \t]*\r?\n/sy;
        line = /[ \t]*(.*?)[ \t]*\r?\n/sy;
      }
      let match = first.exec(source);
      if (!match)
        return source;
      let res = match[1];
      let sep4 = " ";
      let pos = first.lastIndex;
      line.lastIndex = pos;
      while (match = line.exec(source)) {
        if (match[1] === "") {
          if (sep4 === "\n")
            res += sep4;
          else
            sep4 = "\n";
        } else {
          res += sep4 + match[1];
          sep4 = " ";
        }
        pos = line.lastIndex;
      }
      const last = /[ \t]*(.*)/sy;
      last.lastIndex = pos;
      match = last.exec(source);
      return res + sep4 + (match?.[1] ?? "");
    }
    function doubleQuotedValue(source, onError) {
      let res = "";
      for (let i = 1; i < source.length - 1; ++i) {
        const ch = source[i];
        if (ch === "\r" && source[i + 1] === "\n")
          continue;
        if (ch === "\n") {
          const { fold, offset } = foldNewline(source, i);
          res += fold;
          i = offset;
        } else if (ch === "\\") {
          let next = source[++i];
          const cc = escapeCodes[next];
          if (cc)
            res += cc;
          else if (next === "\n") {
            next = source[i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "\r" && source[i + 1] === "\n") {
            next = source[++i + 1];
            while (next === " " || next === "	")
              next = source[++i + 1];
          } else if (next === "x" || next === "u" || next === "U") {
            const length = next === "x" ? 2 : next === "u" ? 4 : 8;
            res += parseCharCode(source, i + 1, length, onError);
            i += length;
          } else {
            const raw = source.substr(i - 1, 2);
            onError(i - 1, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
            res += raw;
          }
        } else if (ch === " " || ch === "	") {
          const wsStart = i;
          let next = source[i + 1];
          while (next === " " || next === "	")
            next = source[++i + 1];
          if (next !== "\n" && !(next === "\r" && source[i + 2] === "\n"))
            res += i > wsStart ? source.slice(wsStart, i + 1) : ch;
        } else {
          res += ch;
        }
      }
      if (source[source.length - 1] !== '"' || source.length === 1)
        onError(source.length, "MISSING_CHAR", 'Missing closing "quote');
      return res;
    }
    function foldNewline(source, offset) {
      let fold = "";
      let ch = source[offset + 1];
      while (ch === " " || ch === "	" || ch === "\n" || ch === "\r") {
        if (ch === "\r" && source[offset + 2] !== "\n")
          break;
        if (ch === "\n")
          fold += "\n";
        offset += 1;
        ch = source[offset + 1];
      }
      if (!fold)
        fold = " ";
      return { fold, offset };
    }
    var escapeCodes = {
      "0": "\0",
      // null character
      a: "\x07",
      // bell character
      b: "\b",
      // backspace
      e: "\x1B",
      // escape character
      f: "\f",
      // form feed
      n: "\n",
      // line feed
      r: "\r",
      // carriage return
      t: "	",
      // horizontal tab
      v: "\v",
      // vertical tab
      N: "\x85",
      // Unicode next line
      _: "\xA0",
      // Unicode non-breaking space
      L: "\u2028",
      // Unicode line separator
      P: "\u2029",
      // Unicode paragraph separator
      " ": " ",
      '"': '"',
      "/": "/",
      "\\": "\\",
      "	": "	"
    };
    function parseCharCode(source, offset, length, onError) {
      const cc = source.substr(offset, length);
      const ok = cc.length === length && /^[0-9a-fA-F]+$/.test(cc);
      const code = ok ? parseInt(cc, 16) : NaN;
      try {
        return String.fromCodePoint(code);
      } catch {
        const raw = source.substr(offset - 2, length + 2);
        onError(offset - 2, "BAD_DQ_ESCAPE", `Invalid escape sequence ${raw}`);
        return raw;
      }
    }
    exports.resolveFlowScalar = resolveFlowScalar;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-scalar.js
var require_compose_scalar = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-scalar.js"(exports) {
    "use strict";
    var identity = require_identity();
    var Scalar = require_Scalar();
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    function composeScalar(ctx, token, tagToken, onError) {
      const { value, type, comment, range } = token.type === "block-scalar" ? resolveBlockScalar.resolveBlockScalar(ctx, token, onError) : resolveFlowScalar.resolveFlowScalar(token, ctx.options.strict, onError);
      const tagName = tagToken ? ctx.directives.tagName(tagToken.source, (msg) => onError(tagToken, "TAG_RESOLVE_FAILED", msg)) : null;
      let tag;
      if (ctx.options.stringKeys && ctx.atKey) {
        tag = ctx.schema[identity.SCALAR];
      } else if (tagName)
        tag = findScalarTagByName(ctx.schema, value, tagName, tagToken, onError);
      else if (token.type === "scalar")
        tag = findScalarTagByTest(ctx, value, token, onError);
      else
        tag = ctx.schema[identity.SCALAR];
      let scalar;
      try {
        const res = tag.resolve(value, (msg) => onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg), ctx.options);
        scalar = identity.isScalar(res) ? res : new Scalar.Scalar(res);
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        onError(tagToken ?? token, "TAG_RESOLVE_FAILED", msg);
        scalar = new Scalar.Scalar(value);
      }
      scalar.range = range;
      scalar.source = value;
      if (type)
        scalar.type = type;
      if (tagName)
        scalar.tag = tagName;
      if (tag.format)
        scalar.format = tag.format;
      if (comment)
        scalar.comment = comment;
      return scalar;
    }
    function findScalarTagByName(schema, value, tagName, tagToken, onError) {
      if (tagName === "!")
        return schema[identity.SCALAR];
      const matchWithTest = [];
      for (const tag of schema.tags) {
        if (!tag.collection && tag.tag === tagName) {
          if (tag.default && tag.test)
            matchWithTest.push(tag);
          else
            return tag;
        }
      }
      for (const tag of matchWithTest)
        if (tag.test?.test(value))
          return tag;
      const kt = schema.knownTags[tagName];
      if (kt && !kt.collection) {
        schema.tags.push(Object.assign({}, kt, { default: false, test: void 0 }));
        return kt;
      }
      onError(tagToken, "TAG_RESOLVE_FAILED", `Unresolved tag: ${tagName}`, tagName !== "tag:yaml.org,2002:str");
      return schema[identity.SCALAR];
    }
    function findScalarTagByTest({ atKey, directives, schema }, value, token, onError) {
      const tag = schema.tags.find((tag2) => (tag2.default === true || atKey && tag2.default === "key") && tag2.test?.test(value)) || schema[identity.SCALAR];
      if (schema.compat) {
        const compat = schema.compat.find((tag2) => tag2.default && tag2.test?.test(value)) ?? schema[identity.SCALAR];
        if (tag.tag !== compat.tag) {
          const ts = directives.tagString(tag.tag);
          const cs = directives.tagString(compat.tag);
          const msg = `Value may be parsed as either ${ts} or ${cs}`;
          onError(token, "TAG_RESOLVE_FAILED", msg, true);
        }
      }
      return tag;
    }
    exports.composeScalar = composeScalar;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-empty-scalar-position.js
var require_util_empty_scalar_position = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/util-empty-scalar-position.js"(exports) {
    "use strict";
    function emptyScalarPosition(offset, before, pos) {
      if (before) {
        pos ?? (pos = before.length);
        for (let i = pos - 1; i >= 0; --i) {
          let st = before[i];
          switch (st.type) {
            case "space":
            case "comment":
            case "newline":
              offset -= st.source.length;
              continue;
          }
          st = before[++i];
          while (st?.type === "space") {
            offset += st.source.length;
            st = before[++i];
          }
          break;
        }
      }
      return offset;
    }
    exports.emptyScalarPosition = emptyScalarPosition;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-node.js
var require_compose_node = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-node.js"(exports) {
    "use strict";
    var Alias = require_Alias();
    var identity = require_identity();
    var composeCollection = require_compose_collection();
    var composeScalar = require_compose_scalar();
    var resolveEnd = require_resolve_end();
    var utilEmptyScalarPosition = require_util_empty_scalar_position();
    var CN = { composeNode, composeEmptyNode };
    function composeNode(ctx, token, props, onError) {
      const atKey = ctx.atKey;
      const { spaceBefore, comment, anchor, tag } = props;
      let node;
      let isSrcToken = true;
      switch (token.type) {
        case "alias":
          node = composeAlias(ctx, token, onError);
          if (anchor || tag)
            onError(token, "ALIAS_PROPS", "An alias node must not specify any properties");
          break;
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "block-scalar":
          node = composeScalar.composeScalar(ctx, token, tag, onError);
          if (anchor)
            node.anchor = anchor.source.substring(1);
          break;
        case "block-map":
        case "block-seq":
        case "flow-collection":
          try {
            node = composeCollection.composeCollection(CN, ctx, token, props, onError);
            if (anchor)
              node.anchor = anchor.source.substring(1);
          } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            onError(token, "RESOURCE_EXHAUSTION", message);
          }
          break;
        default: {
          const message = token.type === "error" ? token.message : `Unsupported token (type: ${token.type})`;
          onError(token, "UNEXPECTED_TOKEN", message);
          isSrcToken = false;
        }
      }
      node ?? (node = composeEmptyNode(ctx, token.offset, void 0, null, props, onError));
      if (anchor && node.anchor === "")
        onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      if (atKey && ctx.options.stringKeys && (!identity.isScalar(node) || typeof node.value !== "string" || node.tag && node.tag !== "tag:yaml.org,2002:str")) {
        const msg = "With stringKeys, all keys must be strings";
        onError(tag ?? token, "NON_STRING_KEY", msg);
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        if (token.type === "scalar" && token.source === "")
          node.comment = comment;
        else
          node.commentBefore = comment;
      }
      if (ctx.options.keepSourceTokens && isSrcToken)
        node.srcToken = token;
      return node;
    }
    function composeEmptyNode(ctx, offset, before, pos, { spaceBefore, comment, anchor, tag, end }, onError) {
      const token = {
        type: "scalar",
        offset: utilEmptyScalarPosition.emptyScalarPosition(offset, before, pos),
        indent: -1,
        source: ""
      };
      const node = composeScalar.composeScalar(ctx, token, tag, onError);
      if (anchor) {
        node.anchor = anchor.source.substring(1);
        if (node.anchor === "")
          onError(anchor, "BAD_ALIAS", "Anchor cannot be an empty string");
      }
      if (spaceBefore)
        node.spaceBefore = true;
      if (comment) {
        node.comment = comment;
        node.range[2] = end;
      }
      return node;
    }
    function composeAlias({ options }, { offset, source, end }, onError) {
      const alias = new Alias.Alias(source.substring(1));
      if (alias.source === "")
        onError(offset, "BAD_ALIAS", "Alias cannot be an empty string");
      if (alias.source.endsWith(":"))
        onError(offset + source.length - 1, "BAD_ALIAS", "Alias ending in : is ambiguous", true);
      const valueEnd = offset + source.length;
      const re = resolveEnd.resolveEnd(end, valueEnd, options.strict, onError);
      alias.range = [offset, valueEnd, re.offset];
      if (re.comment)
        alias.comment = re.comment;
      return alias;
    }
    exports.composeEmptyNode = composeEmptyNode;
    exports.composeNode = composeNode;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-doc.js
var require_compose_doc = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/compose-doc.js"(exports) {
    "use strict";
    var Document = require_Document();
    var composeNode = require_compose_node();
    var resolveEnd = require_resolve_end();
    var resolveProps = require_resolve_props();
    function composeDoc(options, directives, { offset, start, value, end }, onError) {
      const opts = Object.assign({ _directives: directives }, options);
      const doc = new Document.Document(void 0, opts);
      const ctx = {
        atKey: false,
        atRoot: true,
        directives: doc.directives,
        options: doc.options,
        schema: doc.schema
      };
      const props = resolveProps.resolveProps(start, {
        indicator: "doc-start",
        next: value ?? end?.[0],
        offset,
        onError,
        parentIndent: 0,
        startOnNewline: true
      });
      if (props.found) {
        doc.directives.docStart = true;
        if (value && (value.type === "block-map" || value.type === "block-seq") && !props.hasNewline)
          onError(props.end, "MISSING_CHAR", "Block collection cannot start on same line with directives-end marker");
      }
      doc.contents = value ? composeNode.composeNode(ctx, value, props, onError) : composeNode.composeEmptyNode(ctx, props.end, start, null, props, onError);
      const contentEnd = doc.contents.range[2];
      const re = resolveEnd.resolveEnd(end, contentEnd, false, onError);
      if (re.comment)
        doc.comment = re.comment;
      doc.range = [offset, contentEnd, re.offset];
      return doc;
    }
    exports.composeDoc = composeDoc;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/composer.js
var require_composer = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/compose/composer.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var directives = require_directives();
    var Document = require_Document();
    var errors = require_errors();
    var identity = require_identity();
    var composeDoc = require_compose_doc();
    var resolveEnd = require_resolve_end();
    function getErrorPos(src) {
      if (typeof src === "number")
        return [src, src + 1];
      if (Array.isArray(src))
        return src.length === 2 ? src : [src[0], src[1]];
      const { offset, source } = src;
      return [offset, offset + (typeof source === "string" ? source.length : 1)];
    }
    function parsePrelude(prelude) {
      let comment = "";
      let atComment = false;
      let afterEmptyLine = false;
      for (let i = 0; i < prelude.length; ++i) {
        const source = prelude[i];
        switch (source[0]) {
          case "#":
            comment += (comment === "" ? "" : afterEmptyLine ? "\n\n" : "\n") + (source.substring(1) || " ");
            atComment = true;
            afterEmptyLine = false;
            break;
          case "%":
            if (prelude[i + 1]?.[0] !== "#")
              i += 1;
            atComment = false;
            break;
          default:
            if (!atComment)
              afterEmptyLine = true;
            atComment = false;
        }
      }
      return { comment, afterEmptyLine };
    }
    var Composer = class {
      constructor(options = {}) {
        this.doc = null;
        this.atDirectives = false;
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
        this.onError = (source, code, message, warning) => {
          const pos = getErrorPos(source);
          if (warning)
            this.warnings.push(new errors.YAMLWarning(pos, code, message));
          else
            this.errors.push(new errors.YAMLParseError(pos, code, message));
        };
        this.directives = new directives.Directives({ version: options.version || "1.2" });
        this.options = options;
      }
      decorate(doc, afterDoc) {
        const { comment, afterEmptyLine } = parsePrelude(this.prelude);
        if (comment) {
          const dc = doc.contents;
          if (afterDoc) {
            doc.comment = doc.comment ? `${doc.comment}
${comment}` : comment;
          } else if (afterEmptyLine || doc.directives.docStart || !dc) {
            doc.commentBefore = comment;
          } else if (identity.isCollection(dc) && !dc.flow && dc.items.length > 0) {
            let it = dc.items[0];
            if (identity.isPair(it))
              it = it.key;
            const cb = it.commentBefore;
            it.commentBefore = cb ? `${comment}
${cb}` : comment;
          } else {
            const cb = dc.commentBefore;
            dc.commentBefore = cb ? `${comment}
${cb}` : comment;
          }
        }
        if (afterDoc) {
          for (let i = 0; i < this.errors.length; ++i)
            doc.errors.push(this.errors[i]);
          for (let i = 0; i < this.warnings.length; ++i)
            doc.warnings.push(this.warnings[i]);
        } else {
          doc.errors = this.errors;
          doc.warnings = this.warnings;
        }
        this.prelude = [];
        this.errors = [];
        this.warnings = [];
      }
      /**
       * Current stream status information.
       *
       * Mostly useful at the end of input for an empty stream.
       */
      streamInfo() {
        return {
          comment: parsePrelude(this.prelude).comment,
          directives: this.directives,
          errors: this.errors,
          warnings: this.warnings
        };
      }
      /**
       * Compose tokens into documents.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *compose(tokens, forceDoc = false, endOffset = -1) {
        for (const token of tokens)
          yield* this.next(token);
        yield* this.end(forceDoc, endOffset);
      }
      /** Advance the composer by one CST token. */
      *next(token) {
        if (node_process.env.LOG_STREAM)
          console.dir(token, { depth: null });
        switch (token.type) {
          case "directive":
            this.directives.add(token.source, (offset, message, warning) => {
              const pos = getErrorPos(token);
              pos[0] += offset;
              this.onError(pos, "BAD_DIRECTIVE", message, warning);
            });
            this.prelude.push(token.source);
            this.atDirectives = true;
            break;
          case "document": {
            const doc = composeDoc.composeDoc(this.options, this.directives, token, this.onError);
            if (this.atDirectives && !doc.directives.docStart)
              this.onError(token, "MISSING_CHAR", "Missing directives-end/doc-start indicator line");
            this.decorate(doc, false);
            if (this.doc)
              yield this.doc;
            this.doc = doc;
            this.atDirectives = false;
            break;
          }
          case "byte-order-mark":
          case "space":
            break;
          case "comment":
          case "newline":
            this.prelude.push(token.source);
            break;
          case "error": {
            const msg = token.source ? `${token.message}: ${JSON.stringify(token.source)}` : token.message;
            const error = new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg);
            if (this.atDirectives || !this.doc)
              this.errors.push(error);
            else
              this.doc.errors.push(error);
            break;
          }
          case "doc-end": {
            if (!this.doc) {
              const msg = "Unexpected doc-end without preceding document";
              this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", msg));
              break;
            }
            this.doc.directives.docEnd = true;
            const end = resolveEnd.resolveEnd(token.end, token.offset + token.source.length, this.doc.options.strict, this.onError);
            this.decorate(this.doc, true);
            if (end.comment) {
              const dc = this.doc.comment;
              this.doc.comment = dc ? `${dc}
${end.comment}` : end.comment;
            }
            this.doc.range[2] = end.offset;
            break;
          }
          default:
            this.errors.push(new errors.YAMLParseError(getErrorPos(token), "UNEXPECTED_TOKEN", `Unsupported token ${token.type}`));
        }
      }
      /**
       * Call at end of input to yield any remaining document.
       *
       * @param forceDoc - If the stream contains no document, still emit a final document including any comments and directives that would be applied to a subsequent document.
       * @param endOffset - Should be set if `forceDoc` is also set, to set the document range end and to indicate errors correctly.
       */
      *end(forceDoc = false, endOffset = -1) {
        if (this.doc) {
          this.decorate(this.doc, true);
          yield this.doc;
          this.doc = null;
        } else if (forceDoc) {
          const opts = Object.assign({ _directives: this.directives }, this.options);
          const doc = new Document.Document(void 0, opts);
          if (this.atDirectives)
            this.onError(endOffset, "MISSING_CHAR", "Missing directives-end indicator line");
          doc.range = [0, endOffset, endOffset];
          this.decorate(doc, false);
          yield doc;
        }
      }
    };
    exports.Composer = Composer;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst-scalar.js
var require_cst_scalar = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst-scalar.js"(exports) {
    "use strict";
    var resolveBlockScalar = require_resolve_block_scalar();
    var resolveFlowScalar = require_resolve_flow_scalar();
    var errors = require_errors();
    var stringifyString = require_stringifyString();
    function resolveAsScalar(token, strict = true, onError) {
      if (token) {
        const _onError = (pos, code, message) => {
          const offset = typeof pos === "number" ? pos : Array.isArray(pos) ? pos[0] : pos.offset;
          if (onError)
            onError(offset, code, message);
          else
            throw new errors.YAMLParseError([offset, offset + 1], code, message);
        };
        switch (token.type) {
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return resolveFlowScalar.resolveFlowScalar(token, strict, _onError);
          case "block-scalar":
            return resolveBlockScalar.resolveBlockScalar({ options: { strict } }, token, _onError);
        }
      }
      return null;
    }
    function createScalarToken(value, context) {
      const { implicitKey = false, indent, inFlow = false, offset = -1, type = "PLAIN" } = context;
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey,
        indent: indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      const end = context.end ?? [
        { type: "newline", offset: -1, indent, source: "\n" }
      ];
      switch (source[0]) {
        case "|":
        case ">": {
          const he = source.indexOf("\n");
          const head = source.substring(0, he);
          const body = source.substring(he + 1) + "\n";
          const props = [
            { type: "block-scalar-header", offset, indent, source: head }
          ];
          if (!addEndtoBlockProps(props, end))
            props.push({ type: "newline", offset: -1, indent, source: "\n" });
          return { type: "block-scalar", offset, indent, props, source: body };
        }
        case '"':
          return { type: "double-quoted-scalar", offset, indent, source, end };
        case "'":
          return { type: "single-quoted-scalar", offset, indent, source, end };
        default:
          return { type: "scalar", offset, indent, source, end };
      }
    }
    function setScalarValue(token, value, context = {}) {
      let { afterKey = false, implicitKey = false, inFlow = false, type } = context;
      let indent = "indent" in token ? token.indent : null;
      if (afterKey && typeof indent === "number")
        indent += 2;
      if (!type)
        switch (token.type) {
          case "single-quoted-scalar":
            type = "QUOTE_SINGLE";
            break;
          case "double-quoted-scalar":
            type = "QUOTE_DOUBLE";
            break;
          case "block-scalar": {
            const header = token.props[0];
            if (header.type !== "block-scalar-header")
              throw new Error("Invalid block scalar header");
            type = header.source[0] === ">" ? "BLOCK_FOLDED" : "BLOCK_LITERAL";
            break;
          }
          default:
            type = "PLAIN";
        }
      const source = stringifyString.stringifyString({ type, value }, {
        implicitKey: implicitKey || indent === null,
        indent: indent !== null && indent > 0 ? " ".repeat(indent) : "",
        inFlow,
        options: { blockQuote: true, lineWidth: -1 }
      });
      switch (source[0]) {
        case "|":
        case ">":
          setBlockScalarValue(token, source);
          break;
        case '"':
          setFlowScalarValue(token, source, "double-quoted-scalar");
          break;
        case "'":
          setFlowScalarValue(token, source, "single-quoted-scalar");
          break;
        default:
          setFlowScalarValue(token, source, "scalar");
      }
    }
    function setBlockScalarValue(token, source) {
      const he = source.indexOf("\n");
      const head = source.substring(0, he);
      const body = source.substring(he + 1) + "\n";
      if (token.type === "block-scalar") {
        const header = token.props[0];
        if (header.type !== "block-scalar-header")
          throw new Error("Invalid block scalar header");
        header.source = head;
        token.source = body;
      } else {
        const { offset } = token;
        const indent = "indent" in token ? token.indent : -1;
        const props = [
          { type: "block-scalar-header", offset, indent, source: head }
        ];
        if (!addEndtoBlockProps(props, "end" in token ? token.end : void 0))
          props.push({ type: "newline", offset: -1, indent, source: "\n" });
        for (const key of Object.keys(token))
          if (key !== "type" && key !== "offset")
            delete token[key];
        Object.assign(token, { type: "block-scalar", indent, props, source: body });
      }
    }
    function addEndtoBlockProps(props, end) {
      if (end)
        for (const st of end)
          switch (st.type) {
            case "space":
            case "comment":
              props.push(st);
              break;
            case "newline":
              props.push(st);
              return true;
          }
      return false;
    }
    function setFlowScalarValue(token, source, type) {
      switch (token.type) {
        case "scalar":
        case "double-quoted-scalar":
        case "single-quoted-scalar":
          token.type = type;
          token.source = source;
          break;
        case "block-scalar": {
          const end = token.props.slice(1);
          let oa = source.length;
          if (token.props[0].type === "block-scalar-header")
            oa -= token.props[0].source.length;
          for (const tok of end)
            tok.offset += oa;
          delete token.props;
          Object.assign(token, { type, source, end });
          break;
        }
        case "block-map":
        case "block-seq": {
          const offset = token.offset + source.length;
          const nl = { type: "newline", offset, indent: token.indent, source: "\n" };
          delete token.items;
          Object.assign(token, { type, source, end: [nl] });
          break;
        }
        default: {
          const indent = "indent" in token ? token.indent : -1;
          const end = "end" in token && Array.isArray(token.end) ? token.end.filter((st) => st.type === "space" || st.type === "comment" || st.type === "newline") : [];
          for (const key of Object.keys(token))
            if (key !== "type" && key !== "offset")
              delete token[key];
          Object.assign(token, { type, indent, source, end });
        }
      }
    }
    exports.createScalarToken = createScalarToken;
    exports.resolveAsScalar = resolveAsScalar;
    exports.setScalarValue = setScalarValue;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst-stringify.js
var require_cst_stringify = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst-stringify.js"(exports) {
    "use strict";
    var stringify = (cst) => "type" in cst ? stringifyToken(cst) : stringifyItem(cst);
    function stringifyToken(token) {
      switch (token.type) {
        case "block-scalar": {
          let res = "";
          for (const tok of token.props)
            res += stringifyToken(tok);
          return res + token.source;
        }
        case "block-map":
        case "block-seq": {
          let res = "";
          for (const item of token.items)
            res += stringifyItem(item);
          return res;
        }
        case "flow-collection": {
          let res = token.start.source;
          for (const item of token.items)
            res += stringifyItem(item);
          for (const st of token.end)
            res += st.source;
          return res;
        }
        case "document": {
          let res = stringifyItem(token);
          if (token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
        default: {
          let res = token.source;
          if ("end" in token && token.end)
            for (const st of token.end)
              res += st.source;
          return res;
        }
      }
    }
    function stringifyItem({ start, key, sep: sep4, value }) {
      let res = "";
      for (const st of start)
        res += st.source;
      if (key)
        res += stringifyToken(key);
      if (sep4)
        for (const st of sep4)
          res += st.source;
      if (value)
        res += stringifyToken(value);
      return res;
    }
    exports.stringify = stringify;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst-visit.js
var require_cst_visit = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst-visit.js"(exports) {
    "use strict";
    var BREAK = Symbol("break visit");
    var SKIP = Symbol("skip children");
    var REMOVE = Symbol("remove item");
    function visit2(cst, visitor) {
      if ("type" in cst && cst.type === "document")
        cst = { start: cst.start, value: cst.value };
      _visit(Object.freeze([]), cst, visitor);
    }
    visit2.BREAK = BREAK;
    visit2.SKIP = SKIP;
    visit2.REMOVE = REMOVE;
    visit2.itemAtPath = (cst, path) => {
      let item = cst;
      for (const [field, index] of path) {
        const tok = item?.[field];
        if (tok && "items" in tok) {
          item = tok.items[index];
        } else
          return void 0;
      }
      return item;
    };
    visit2.parentCollection = (cst, path) => {
      const parent = visit2.itemAtPath(cst, path.slice(0, -1));
      const field = path[path.length - 1][0];
      const coll = parent?.[field];
      if (coll && "items" in coll)
        return coll;
      throw new Error("Parent collection not found");
    };
    function _visit(path, item, visitor) {
      let ctrl = visitor(item, path);
      if (typeof ctrl === "symbol")
        return ctrl;
      for (const field of ["key", "value"]) {
        const token = item[field];
        if (token && "items" in token) {
          for (let i = 0; i < token.items.length; ++i) {
            const ci = _visit(Object.freeze(path.concat([[field, i]])), token.items[i], visitor);
            if (typeof ci === "number")
              i = ci - 1;
            else if (ci === BREAK)
              return BREAK;
            else if (ci === REMOVE) {
              token.items.splice(i, 1);
              i -= 1;
            }
          }
          if (typeof ctrl === "function" && field === "key")
            ctrl = ctrl(item, path);
        }
      }
      return typeof ctrl === "function" ? ctrl(item, path) : ctrl;
    }
    exports.visit = visit2;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst.js
var require_cst = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/cst.js"(exports) {
    "use strict";
    var cstScalar = require_cst_scalar();
    var cstStringify = require_cst_stringify();
    var cstVisit = require_cst_visit();
    var BOM = "\uFEFF";
    var DOCUMENT = "";
    var FLOW_END = "";
    var SCALAR = "";
    var isCollection = (token) => !!token && "items" in token;
    var isScalar2 = (token) => !!token && (token.type === "scalar" || token.type === "single-quoted-scalar" || token.type === "double-quoted-scalar" || token.type === "block-scalar");
    function prettyToken(token) {
      switch (token) {
        case BOM:
          return "<BOM>";
        case DOCUMENT:
          return "<DOC>";
        case FLOW_END:
          return "<FLOW_END>";
        case SCALAR:
          return "<SCALAR>";
        default:
          return JSON.stringify(token);
      }
    }
    function tokenType(source) {
      switch (source) {
        case BOM:
          return "byte-order-mark";
        case DOCUMENT:
          return "doc-mode";
        case FLOW_END:
          return "flow-error-end";
        case SCALAR:
          return "scalar";
        case "---":
          return "doc-start";
        case "...":
          return "doc-end";
        case "":
        case "\n":
        case "\r\n":
          return "newline";
        case "-":
          return "seq-item-ind";
        case "?":
          return "explicit-key-ind";
        case ":":
          return "map-value-ind";
        case "{":
          return "flow-map-start";
        case "}":
          return "flow-map-end";
        case "[":
          return "flow-seq-start";
        case "]":
          return "flow-seq-end";
        case ",":
          return "comma";
      }
      switch (source[0]) {
        case " ":
        case "	":
          return "space";
        case "#":
          return "comment";
        case "%":
          return "directive-line";
        case "*":
          return "alias";
        case "&":
          return "anchor";
        case "!":
          return "tag";
        case "'":
          return "single-quoted-scalar";
        case '"':
          return "double-quoted-scalar";
        case "|":
        case ">":
          return "block-scalar-header";
      }
      return null;
    }
    exports.createScalarToken = cstScalar.createScalarToken;
    exports.resolveAsScalar = cstScalar.resolveAsScalar;
    exports.setScalarValue = cstScalar.setScalarValue;
    exports.stringify = cstStringify.stringify;
    exports.visit = cstVisit.visit;
    exports.BOM = BOM;
    exports.DOCUMENT = DOCUMENT;
    exports.FLOW_END = FLOW_END;
    exports.SCALAR = SCALAR;
    exports.isCollection = isCollection;
    exports.isScalar = isScalar2;
    exports.prettyToken = prettyToken;
    exports.tokenType = tokenType;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/lexer.js
var require_lexer = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/lexer.js"(exports) {
    "use strict";
    var cst = require_cst();
    function isEmpty(ch) {
      switch (ch) {
        case void 0:
        case " ":
        case "\n":
        case "\r":
        case "	":
          return true;
        default:
          return false;
      }
    }
    var hexDigits = new Set("0123456789ABCDEFabcdef");
    var tagChars = new Set("0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz-#;/?:@&=+$_.!~*'()");
    var flowIndicatorChars = new Set(",[]{}");
    var invalidAnchorChars = new Set(" ,[]{}\n\r	");
    var isNotAnchorChar = (ch) => !ch || invalidAnchorChars.has(ch);
    var Lexer = class {
      constructor() {
        this.atEnd = false;
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        this.buffer = "";
        this.flowKey = false;
        this.flowLevel = 0;
        this.indentNext = 0;
        this.indentValue = 0;
        this.lineEndPos = null;
        this.next = null;
        this.pos = 0;
      }
      /**
       * Generate YAML tokens from the `source` string. If `incomplete`,
       * a part of the last line may be left as a buffer for the next call.
       *
       * @returns A generator of lexical tokens
       */
      *lex(source, incomplete = false) {
        if (source) {
          if (typeof source !== "string")
            throw TypeError("source is not a string");
          this.buffer = this.buffer ? this.buffer + source : source;
          this.lineEndPos = null;
        }
        this.atEnd = !incomplete;
        let next = this.next ?? "stream";
        while (next && (incomplete || this.hasChars(1)))
          next = yield* this.parseNext(next);
      }
      atLineEnd() {
        let i = this.pos;
        let ch = this.buffer[i];
        while (ch === " " || ch === "	")
          ch = this.buffer[++i];
        if (!ch || ch === "#" || ch === "\n")
          return true;
        if (ch === "\r")
          return this.buffer[i + 1] === "\n";
        return false;
      }
      charAt(n) {
        return this.buffer[this.pos + n];
      }
      continueScalar(offset) {
        let ch = this.buffer[offset];
        if (this.indentNext > 0) {
          let indent = 0;
          while (ch === " ")
            ch = this.buffer[++indent + offset];
          if (ch === "\r") {
            const next = this.buffer[indent + offset + 1];
            if (next === "\n" || !next && !this.atEnd)
              return offset + indent + 1;
          }
          return ch === "\n" || indent >= this.indentNext || !ch && !this.atEnd ? offset + indent : -1;
        }
        if (ch === "-" || ch === ".") {
          const dt = this.buffer.substr(offset, 3);
          if ((dt === "---" || dt === "...") && isEmpty(this.buffer[offset + 3]))
            return -1;
        }
        return offset;
      }
      getLine() {
        let end = this.lineEndPos;
        if (typeof end !== "number" || end !== -1 && end < this.pos) {
          end = this.buffer.indexOf("\n", this.pos);
          this.lineEndPos = end;
        }
        if (end === -1)
          return this.atEnd ? this.buffer.substring(this.pos) : null;
        if (this.buffer[end - 1] === "\r")
          end -= 1;
        return this.buffer.substring(this.pos, end);
      }
      hasChars(n) {
        return this.pos + n <= this.buffer.length;
      }
      setNext(state) {
        this.buffer = this.buffer.substring(this.pos);
        this.pos = 0;
        this.lineEndPos = null;
        this.next = state;
        return null;
      }
      peek(n) {
        return this.buffer.substr(this.pos, n);
      }
      *parseNext(next) {
        switch (next) {
          case "stream":
            return yield* this.parseStream();
          case "line-start":
            return yield* this.parseLineStart();
          case "block-start":
            return yield* this.parseBlockStart();
          case "doc":
            return yield* this.parseDocument();
          case "flow":
            return yield* this.parseFlowCollection();
          case "quoted-scalar":
            return yield* this.parseQuotedScalar();
          case "block-scalar":
            return yield* this.parseBlockScalar();
          case "plain-scalar":
            return yield* this.parsePlainScalar();
        }
      }
      *parseStream() {
        let line = this.getLine();
        if (line === null)
          return this.setNext("stream");
        if (line[0] === cst.BOM) {
          yield* this.pushCount(1);
          line = line.substring(1);
        }
        if (line[0] === "%") {
          let dirEnd = line.length;
          let cs = line.indexOf("#");
          while (cs !== -1) {
            const ch = line[cs - 1];
            if (ch === " " || ch === "	") {
              dirEnd = cs - 1;
              break;
            } else {
              cs = line.indexOf("#", cs + 1);
            }
          }
          while (true) {
            const ch = line[dirEnd - 1];
            if (ch === " " || ch === "	")
              dirEnd -= 1;
            else
              break;
          }
          const n = (yield* this.pushCount(dirEnd)) + (yield* this.pushSpaces(true));
          yield* this.pushCount(line.length - n);
          this.pushNewline();
          return "stream";
        }
        if (this.atLineEnd()) {
          const sp = yield* this.pushSpaces(true);
          yield* this.pushCount(line.length - sp);
          yield* this.pushNewline();
          return "stream";
        }
        yield cst.DOCUMENT;
        return yield* this.parseLineStart();
      }
      *parseLineStart() {
        const ch = this.charAt(0);
        if (!ch && !this.atEnd)
          return this.setNext("line-start");
        if (ch === "-" || ch === ".") {
          if (!this.atEnd && !this.hasChars(4))
            return this.setNext("line-start");
          const s = this.peek(3);
          if ((s === "---" || s === "...") && isEmpty(this.charAt(3))) {
            yield* this.pushCount(3);
            this.indentValue = 0;
            this.indentNext = 0;
            return s === "---" ? "doc" : "stream";
          }
        }
        this.indentValue = yield* this.pushSpaces(false);
        if (this.indentNext > this.indentValue && !isEmpty(this.charAt(1)))
          this.indentNext = this.indentValue;
        return yield* this.parseBlockStart();
      }
      *parseBlockStart() {
        const [ch0, ch1] = this.peek(2);
        if (!ch1 && !this.atEnd)
          return this.setNext("block-start");
        if ((ch0 === "-" || ch0 === "?" || ch0 === ":") && isEmpty(ch1)) {
          const n = (yield* this.pushCount(1)) + (yield* this.pushSpaces(true));
          this.indentNext = this.indentValue + 1;
          this.indentValue += n;
          return "block-start";
        }
        return "doc";
      }
      *parseDocument() {
        yield* this.pushSpaces(true);
        const line = this.getLine();
        if (line === null)
          return this.setNext("doc");
        let n = yield* this.pushIndicators();
        switch (line[n]) {
          case "#":
            yield* this.pushCount(line.length - n);
          // fallthrough
          case void 0:
            yield* this.pushNewline();
            return yield* this.parseLineStart();
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel = 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            return "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "doc";
          case '"':
          case "'":
            return yield* this.parseQuotedScalar();
          case "|":
          case ">":
            n += yield* this.parseBlockScalarHeader();
            n += yield* this.pushSpaces(true);
            yield* this.pushCount(line.length - n);
            yield* this.pushNewline();
            return yield* this.parseBlockScalar();
          default:
            return yield* this.parsePlainScalar();
        }
      }
      *parseFlowCollection() {
        let nl, sp;
        let indent = -1;
        do {
          nl = yield* this.pushNewline();
          if (nl > 0) {
            sp = yield* this.pushSpaces(false);
            this.indentValue = indent = sp;
          } else {
            sp = 0;
          }
          sp += yield* this.pushSpaces(true);
        } while (nl + sp > 0);
        const line = this.getLine();
        if (line === null)
          return this.setNext("flow");
        if (indent !== -1 && indent < this.indentNext && line[0] !== "#" || indent === 0 && (line.startsWith("---") || line.startsWith("...")) && isEmpty(line[3])) {
          const atFlowEndMarker = indent === this.indentNext - 1 && this.flowLevel === 1 && (line[0] === "]" || line[0] === "}");
          if (!atFlowEndMarker) {
            this.flowLevel = 0;
            yield cst.FLOW_END;
            return yield* this.parseLineStart();
          }
        }
        let n = 0;
        while (line[n] === ",") {
          n += yield* this.pushCount(1);
          n += yield* this.pushSpaces(true);
          this.flowKey = false;
        }
        n += yield* this.pushIndicators();
        switch (line[n]) {
          case void 0:
            return "flow";
          case "#":
            yield* this.pushCount(line.length - n);
            return "flow";
          case "{":
          case "[":
            yield* this.pushCount(1);
            this.flowKey = false;
            this.flowLevel += 1;
            return "flow";
          case "}":
          case "]":
            yield* this.pushCount(1);
            this.flowKey = true;
            this.flowLevel -= 1;
            return this.flowLevel ? "flow" : "doc";
          case "*":
            yield* this.pushUntil(isNotAnchorChar);
            return "flow";
          case '"':
          case "'":
            this.flowKey = true;
            return yield* this.parseQuotedScalar();
          case ":": {
            const next = this.charAt(1);
            if (this.flowKey || isEmpty(next) || next === ",") {
              this.flowKey = false;
              yield* this.pushCount(1);
              yield* this.pushSpaces(true);
              return "flow";
            }
          }
          // fallthrough
          default:
            this.flowKey = false;
            return yield* this.parsePlainScalar();
        }
      }
      *parseQuotedScalar() {
        const quote = this.charAt(0);
        let end = this.buffer.indexOf(quote, this.pos + 1);
        if (quote === "'") {
          while (end !== -1 && this.buffer[end + 1] === "'")
            end = this.buffer.indexOf("'", end + 2);
        } else {
          while (end !== -1) {
            let n = 0;
            while (this.buffer[end - 1 - n] === "\\")
              n += 1;
            if (n % 2 === 0)
              break;
            end = this.buffer.indexOf('"', end + 1);
          }
        }
        const qb = this.buffer.substring(0, end);
        let nl = qb.indexOf("\n", this.pos);
        if (nl !== -1) {
          while (nl !== -1) {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = qb.indexOf("\n", cs);
          }
          if (nl !== -1) {
            end = nl - (qb[nl - 1] === "\r" ? 2 : 1);
          }
        }
        if (end === -1) {
          if (!this.atEnd)
            return this.setNext("quoted-scalar");
          end = this.buffer.length;
        }
        yield* this.pushToIndex(end + 1, false);
        return this.flowLevel ? "flow" : "doc";
      }
      *parseBlockScalarHeader() {
        this.blockScalarIndent = -1;
        this.blockScalarKeep = false;
        let i = this.pos;
        while (true) {
          const ch = this.buffer[++i];
          if (ch === "+")
            this.blockScalarKeep = true;
          else if (ch > "0" && ch <= "9")
            this.blockScalarIndent = Number(ch) - 1;
          else if (ch !== "-")
            break;
        }
        return yield* this.pushUntil((ch) => isEmpty(ch) || ch === "#");
      }
      *parseBlockScalar() {
        let nl = this.pos - 1;
        let indent = 0;
        let ch;
        loop: for (let i2 = this.pos; ch = this.buffer[i2]; ++i2) {
          switch (ch) {
            case " ":
              indent += 1;
              break;
            case "\n":
              nl = i2;
              indent = 0;
              break;
            case "\r": {
              const next = this.buffer[i2 + 1];
              if (!next && !this.atEnd)
                return this.setNext("block-scalar");
              if (next === "\n")
                break;
            }
            // fallthrough
            default:
              break loop;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("block-scalar");
        if (indent >= this.indentNext) {
          if (this.blockScalarIndent === -1)
            this.indentNext = indent;
          else {
            this.indentNext = this.blockScalarIndent + (this.indentNext === 0 ? 1 : this.indentNext);
          }
          do {
            const cs = this.continueScalar(nl + 1);
            if (cs === -1)
              break;
            nl = this.buffer.indexOf("\n", cs);
          } while (nl !== -1);
          if (nl === -1) {
            if (!this.atEnd)
              return this.setNext("block-scalar");
            nl = this.buffer.length;
          }
        }
        let i = nl + 1;
        ch = this.buffer[i];
        while (ch === " ")
          ch = this.buffer[++i];
        if (ch === "	") {
          while (ch === "	" || ch === " " || ch === "\r" || ch === "\n")
            ch = this.buffer[++i];
          nl = i - 1;
        } else if (!this.blockScalarKeep) {
          do {
            let i2 = nl - 1;
            let ch2 = this.buffer[i2];
            if (ch2 === "\r")
              ch2 = this.buffer[--i2];
            const lastChar = i2;
            while (ch2 === " ")
              ch2 = this.buffer[--i2];
            if (ch2 === "\n" && i2 >= this.pos && i2 + 1 + indent > lastChar)
              nl = i2;
            else
              break;
          } while (true);
        }
        yield cst.SCALAR;
        yield* this.pushToIndex(nl + 1, true);
        return yield* this.parseLineStart();
      }
      *parsePlainScalar() {
        const inFlow = this.flowLevel > 0;
        let end = this.pos - 1;
        let i = this.pos - 1;
        let ch;
        while (ch = this.buffer[++i]) {
          if (ch === ":") {
            const next = this.buffer[i + 1];
            if (isEmpty(next) || inFlow && flowIndicatorChars.has(next))
              break;
            end = i;
          } else if (isEmpty(ch)) {
            let next = this.buffer[i + 1];
            if (ch === "\r") {
              if (next === "\n") {
                i += 1;
                ch = "\n";
                next = this.buffer[i + 1];
              } else
                end = i;
            }
            if (next === "#" || inFlow && flowIndicatorChars.has(next))
              break;
            if (ch === "\n") {
              const cs = this.continueScalar(i + 1);
              if (cs === -1)
                break;
              i = Math.max(i, cs - 2);
            }
          } else {
            if (inFlow && flowIndicatorChars.has(ch))
              break;
            end = i;
          }
        }
        if (!ch && !this.atEnd)
          return this.setNext("plain-scalar");
        yield cst.SCALAR;
        yield* this.pushToIndex(end + 1, true);
        return inFlow ? "flow" : "doc";
      }
      *pushCount(n) {
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos += n;
          return n;
        }
        return 0;
      }
      *pushToIndex(i, allowEmpty) {
        const s = this.buffer.slice(this.pos, i);
        if (s) {
          yield s;
          this.pos += s.length;
          return s.length;
        } else if (allowEmpty)
          yield "";
        return 0;
      }
      *pushIndicators() {
        let n = 0;
        loop: while (true) {
          switch (this.charAt(0)) {
            case "!":
              n += yield* this.pushTag();
              n += yield* this.pushSpaces(true);
              continue loop;
            case "&":
              n += yield* this.pushUntil(isNotAnchorChar);
              n += yield* this.pushSpaces(true);
              continue loop;
            case "-":
            // this is an error
            case "?":
            // this is an error outside flow collections
            case ":": {
              const inFlow = this.flowLevel > 0;
              const ch1 = this.charAt(1);
              if (isEmpty(ch1) || inFlow && flowIndicatorChars.has(ch1)) {
                if (!inFlow)
                  this.indentNext = this.indentValue + 1;
                else if (this.flowKey)
                  this.flowKey = false;
                n += yield* this.pushCount(1);
                n += yield* this.pushSpaces(true);
                continue loop;
              }
            }
          }
          break loop;
        }
        return n;
      }
      *pushTag() {
        if (this.charAt(1) === "<") {
          let i = this.pos + 2;
          let ch = this.buffer[i];
          while (!isEmpty(ch) && ch !== ">")
            ch = this.buffer[++i];
          return yield* this.pushToIndex(ch === ">" ? i + 1 : i, false);
        } else {
          let i = this.pos + 1;
          let ch = this.buffer[i];
          while (ch) {
            if (tagChars.has(ch))
              ch = this.buffer[++i];
            else if (ch === "%" && hexDigits.has(this.buffer[i + 1]) && hexDigits.has(this.buffer[i + 2])) {
              ch = this.buffer[i += 3];
            } else
              break;
          }
          return yield* this.pushToIndex(i, false);
        }
      }
      *pushNewline() {
        const ch = this.buffer[this.pos];
        if (ch === "\n")
          return yield* this.pushCount(1);
        else if (ch === "\r" && this.charAt(1) === "\n")
          return yield* this.pushCount(2);
        else
          return 0;
      }
      *pushSpaces(allowTabs) {
        let i = this.pos - 1;
        let ch;
        do {
          ch = this.buffer[++i];
        } while (ch === " " || allowTabs && ch === "	");
        const n = i - this.pos;
        if (n > 0) {
          yield this.buffer.substr(this.pos, n);
          this.pos = i;
        }
        return n;
      }
      *pushUntil(test) {
        let i = this.pos;
        let ch = this.buffer[i];
        while (!test(ch))
          ch = this.buffer[++i];
        return yield* this.pushToIndex(i, false);
      }
    };
    exports.Lexer = Lexer;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/line-counter.js
var require_line_counter = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/line-counter.js"(exports) {
    "use strict";
    var LineCounter = class {
      constructor() {
        this.lineStarts = [];
        this.addNewLine = (offset) => this.lineStarts.push(offset);
        this.linePos = (offset) => {
          let low = 0;
          let high = this.lineStarts.length;
          while (low < high) {
            const mid = low + high >> 1;
            if (this.lineStarts[mid] < offset)
              low = mid + 1;
            else
              high = mid;
          }
          if (this.lineStarts[low] === offset)
            return { line: low + 1, col: 1 };
          if (low === 0)
            return { line: 0, col: offset };
          const start = this.lineStarts[low - 1];
          return { line: low, col: offset - start + 1 };
        };
      }
    };
    exports.LineCounter = LineCounter;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/parser.js
var require_parser = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/parse/parser.js"(exports) {
    "use strict";
    var node_process = __require("process");
    var cst = require_cst();
    var lexer = require_lexer();
    function includesToken(list, type) {
      for (let i = 0; i < list.length; ++i)
        if (list[i].type === type)
          return true;
      return false;
    }
    function findNonEmptyIndex(list) {
      for (let i = 0; i < list.length; ++i) {
        switch (list[i].type) {
          case "space":
          case "comment":
          case "newline":
            break;
          default:
            return i;
        }
      }
      return -1;
    }
    function isFlowToken(token) {
      switch (token?.type) {
        case "alias":
        case "scalar":
        case "single-quoted-scalar":
        case "double-quoted-scalar":
        case "flow-collection":
          return true;
        default:
          return false;
      }
    }
    function getPrevProps(parent) {
      switch (parent.type) {
        case "document":
          return parent.start;
        case "block-map": {
          const it = parent.items[parent.items.length - 1];
          return it.sep ?? it.start;
        }
        case "block-seq":
          return parent.items[parent.items.length - 1].start;
        /* istanbul ignore next should not happen */
        default:
          return [];
      }
    }
    function getFirstKeyStartProps(prev) {
      if (prev.length === 0)
        return [];
      let i = prev.length;
      loop: while (--i >= 0) {
        switch (prev[i].type) {
          case "doc-start":
          case "explicit-key-ind":
          case "map-value-ind":
          case "seq-item-ind":
          case "newline":
            break loop;
        }
      }
      while (prev[++i]?.type === "space") {
      }
      return prev.splice(i, prev.length);
    }
    function arrayPushArray(target, source) {
      if (source.length < 1e5)
        Array.prototype.push.apply(target, source);
      else
        for (let i = 0; i < source.length; ++i)
          target.push(source[i]);
    }
    function fixFlowSeqItems(fc) {
      if (fc.start.type === "flow-seq-start") {
        for (const it of fc.items) {
          if (it.sep && !it.value && !includesToken(it.start, "explicit-key-ind") && !includesToken(it.sep, "map-value-ind")) {
            if (it.key)
              it.value = it.key;
            delete it.key;
            if (isFlowToken(it.value)) {
              if (it.value.end)
                arrayPushArray(it.value.end, it.sep);
              else
                it.value.end = it.sep;
            } else
              arrayPushArray(it.start, it.sep);
            delete it.sep;
          }
        }
      }
    }
    var Parser = class {
      /**
       * @param onNewLine - If defined, called separately with the start position of
       *   each new line (in `parse()`, including the start of input).
       */
      constructor(onNewLine) {
        this.atNewLine = true;
        this.atScalar = false;
        this.indent = 0;
        this.offset = 0;
        this.onKeyLine = false;
        this.stack = [];
        this.source = "";
        this.type = "";
        this.lexer = new lexer.Lexer();
        this.onNewLine = onNewLine;
      }
      /**
       * Parse `source` as a YAML stream.
       * If `incomplete`, a part of the last line may be left as a buffer for the next call.
       *
       * Errors are not thrown, but yielded as `{ type: 'error', message }` tokens.
       *
       * @returns A generator of tokens representing each directive, document, and other structure.
       */
      *parse(source, incomplete = false) {
        if (this.onNewLine && this.offset === 0)
          this.onNewLine(0);
        for (const lexeme of this.lexer.lex(source, incomplete))
          yield* this.next(lexeme);
        if (!incomplete)
          yield* this.end();
      }
      /**
       * Advance the parser by the `source` of one lexical token.
       */
      *next(source) {
        this.source = source;
        if (node_process.env.LOG_TOKENS)
          console.log("|", cst.prettyToken(source));
        if (this.atScalar) {
          this.atScalar = false;
          yield* this.step();
          this.offset += source.length;
          return;
        }
        const type = cst.tokenType(source);
        if (!type) {
          const message = `Not a YAML token: ${source}`;
          yield* this.pop({ type: "error", offset: this.offset, message, source });
          this.offset += source.length;
        } else if (type === "scalar") {
          this.atNewLine = false;
          this.atScalar = true;
          this.type = "scalar";
        } else {
          this.type = type;
          yield* this.step();
          switch (type) {
            case "newline":
              this.atNewLine = true;
              this.indent = 0;
              if (this.onNewLine)
                this.onNewLine(this.offset + source.length);
              break;
            case "space":
              if (this.atNewLine && source[0] === " ")
                this.indent += source.length;
              break;
            case "explicit-key-ind":
            case "map-value-ind":
            case "seq-item-ind":
              if (this.atNewLine)
                this.indent += source.length;
              break;
            case "doc-mode":
            case "flow-error-end":
              return;
            default:
              this.atNewLine = false;
          }
          this.offset += source.length;
        }
      }
      /** Call at end of input to push out any remaining constructions */
      *end() {
        while (this.stack.length > 0)
          yield* this.pop();
      }
      get sourceToken() {
        const st = {
          type: this.type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
        return st;
      }
      *step() {
        const top = this.peek(1);
        if (this.type === "doc-end" && top?.type !== "doc-end") {
          while (this.stack.length > 0)
            yield* this.pop();
          this.stack.push({
            type: "doc-end",
            offset: this.offset,
            source: this.source
          });
          return;
        }
        if (!top)
          return yield* this.stream();
        switch (top.type) {
          case "document":
            return yield* this.document(top);
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return yield* this.scalar(top);
          case "block-scalar":
            return yield* this.blockScalar(top);
          case "block-map":
            return yield* this.blockMap(top);
          case "block-seq":
            return yield* this.blockSequence(top);
          case "flow-collection":
            return yield* this.flowCollection(top);
          case "doc-end":
            return yield* this.documentEnd(top);
        }
        yield* this.pop();
      }
      peek(n) {
        return this.stack[this.stack.length - n];
      }
      *pop(error) {
        const token = error ?? this.stack.pop();
        if (!token) {
          const message = "Tried to pop an empty stack";
          yield { type: "error", offset: this.offset, source: "", message };
        } else if (this.stack.length === 0) {
          yield token;
        } else {
          const top = this.peek(1);
          if (token.type === "block-scalar") {
            token.indent = "indent" in top ? top.indent : 0;
          } else if (token.type === "flow-collection" && top.type === "document") {
            token.indent = 0;
          }
          if (token.type === "flow-collection")
            fixFlowSeqItems(token);
          switch (top.type) {
            case "document":
              top.value = token;
              break;
            case "block-scalar":
              top.props.push(token);
              break;
            case "block-map": {
              const it = top.items[top.items.length - 1];
              if (it.value) {
                top.items.push({ start: [], key: token, sep: [] });
                this.onKeyLine = true;
                return;
              } else if (it.sep) {
                it.value = token;
              } else {
                Object.assign(it, { key: token, sep: [] });
                this.onKeyLine = !it.explicitKey;
                return;
              }
              break;
            }
            case "block-seq": {
              const it = top.items[top.items.length - 1];
              if (it.value)
                top.items.push({ start: [], value: token });
              else
                it.value = token;
              break;
            }
            case "flow-collection": {
              const it = top.items[top.items.length - 1];
              if (!it || it.value)
                top.items.push({ start: [], key: token, sep: [] });
              else if (it.sep)
                it.value = token;
              else
                Object.assign(it, { key: token, sep: [] });
              return;
            }
            /* istanbul ignore next should not happen */
            default:
              yield* this.pop();
              yield* this.pop(token);
          }
          if ((top.type === "document" || top.type === "block-map" || top.type === "block-seq") && (token.type === "block-map" || token.type === "block-seq")) {
            const last = token.items[token.items.length - 1];
            if (last && !last.sep && !last.value && last.start.length > 0 && findNonEmptyIndex(last.start) === -1 && (token.indent === 0 || last.start.every((st) => st.type !== "comment" || st.indent < token.indent))) {
              if (top.type === "document")
                top.end = last.start;
              else
                top.items.push({ start: last.start });
              token.items.splice(-1, 1);
            }
          }
        }
      }
      *stream() {
        switch (this.type) {
          case "directive-line":
            yield { type: "directive", offset: this.offset, source: this.source };
            return;
          case "byte-order-mark":
          case "space":
          case "comment":
          case "newline":
            yield this.sourceToken;
            return;
          case "doc-mode":
          case "doc-start": {
            const doc = {
              type: "document",
              offset: this.offset,
              start: []
            };
            if (this.type === "doc-start")
              doc.start.push(this.sourceToken);
            this.stack.push(doc);
            return;
          }
        }
        yield {
          type: "error",
          offset: this.offset,
          message: `Unexpected ${this.type} token in YAML stream`,
          source: this.source
        };
      }
      *document(doc) {
        if (doc.value)
          return yield* this.lineEnd(doc);
        switch (this.type) {
          case "doc-start": {
            if (findNonEmptyIndex(doc.start) !== -1) {
              yield* this.pop();
              yield* this.step();
            } else
              doc.start.push(this.sourceToken);
            return;
          }
          case "anchor":
          case "tag":
          case "space":
          case "comment":
          case "newline":
            doc.start.push(this.sourceToken);
            return;
        }
        const bv = this.startBlockValue(doc);
        if (bv)
          this.stack.push(bv);
        else {
          yield {
            type: "error",
            offset: this.offset,
            message: `Unexpected ${this.type} token in YAML document`,
            source: this.source
          };
        }
      }
      *scalar(scalar) {
        if (this.type === "map-value-ind") {
          const prev = getPrevProps(this.peek(2));
          const start = getFirstKeyStartProps(prev);
          let sep4;
          if (scalar.end) {
            sep4 = scalar.end;
            sep4.push(this.sourceToken);
            delete scalar.end;
          } else
            sep4 = [this.sourceToken];
          const map = {
            type: "block-map",
            offset: scalar.offset,
            indent: scalar.indent,
            items: [{ start, key: scalar, sep: sep4 }]
          };
          this.onKeyLine = true;
          this.stack[this.stack.length - 1] = map;
        } else
          yield* this.lineEnd(scalar);
      }
      *blockScalar(scalar) {
        switch (this.type) {
          case "space":
          case "comment":
          case "newline":
            scalar.props.push(this.sourceToken);
            return;
          case "scalar":
            scalar.source = this.source;
            this.atNewLine = true;
            this.indent = 0;
            if (this.onNewLine) {
              let nl = this.source.indexOf("\n") + 1;
              while (nl !== 0) {
                this.onNewLine(this.offset + nl);
                nl = this.source.indexOf("\n", nl) + 1;
              }
            }
            yield* this.pop();
            break;
          /* istanbul ignore next should not happen */
          default:
            yield* this.pop();
            yield* this.step();
        }
      }
      *blockMap(map) {
        const it = map.items[map.items.length - 1];
        switch (this.type) {
          case "newline":
            this.onKeyLine = false;
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              it.start.push(this.sourceToken);
            }
            return;
          case "space":
          case "comment":
            if (it.value) {
              map.items.push({ start: [this.sourceToken] });
            } else if (it.sep) {
              it.sep.push(this.sourceToken);
            } else {
              if (this.atIndentedComment(it.start, map.indent)) {
                const prev = map.items[map.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  map.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
        }
        if (this.indent >= map.indent) {
          const atMapIndent = !this.onKeyLine && this.indent === map.indent;
          const atNextItem = atMapIndent && (it.sep || it.explicitKey) && this.type !== "seq-item-ind";
          let start = [];
          if (atNextItem && it.sep && !it.value) {
            const nl = [];
            for (let i = 0; i < it.sep.length; ++i) {
              const st = it.sep[i];
              switch (st.type) {
                case "newline":
                  nl.push(i);
                  break;
                case "space":
                  break;
                case "comment":
                  if (st.indent > map.indent)
                    nl.length = 0;
                  break;
                default:
                  nl.length = 0;
              }
            }
            if (nl.length >= 2)
              start = it.sep.splice(nl[1]);
          }
          switch (this.type) {
            case "anchor":
            case "tag":
              if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start });
                this.onKeyLine = true;
              } else if (it.sep) {
                it.sep.push(this.sourceToken);
              } else {
                it.start.push(this.sourceToken);
              }
              return;
            case "explicit-key-ind":
              if (!it.sep && !it.explicitKey) {
                it.start.push(this.sourceToken);
                it.explicitKey = true;
              } else if (atNextItem || it.value) {
                start.push(this.sourceToken);
                map.items.push({ start, explicitKey: true });
              } else {
                this.stack.push({
                  type: "block-map",
                  offset: this.offset,
                  indent: this.indent,
                  items: [{ start: [this.sourceToken], explicitKey: true }]
                });
              }
              this.onKeyLine = true;
              return;
            case "map-value-ind":
              if (it.explicitKey) {
                if (!it.sep) {
                  if (includesToken(it.start, "newline")) {
                    Object.assign(it, { key: null, sep: [this.sourceToken] });
                  } else {
                    const start2 = getFirstKeyStartProps(it.start);
                    this.stack.push({
                      type: "block-map",
                      offset: this.offset,
                      indent: this.indent,
                      items: [{ start: start2, key: null, sep: [this.sourceToken] }]
                    });
                  }
                } else if (it.value) {
                  map.items.push({ start: [], key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start, key: null, sep: [this.sourceToken] }]
                  });
                } else if (isFlowToken(it.key) && !includesToken(it.sep, "newline")) {
                  const start2 = getFirstKeyStartProps(it.start);
                  const key = it.key;
                  const sep4 = it.sep;
                  sep4.push(this.sourceToken);
                  delete it.key;
                  delete it.sep;
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: start2, key, sep: sep4 }]
                  });
                } else if (start.length > 0) {
                  it.sep = it.sep.concat(start, this.sourceToken);
                } else {
                  it.sep.push(this.sourceToken);
                }
              } else {
                if (!it.sep) {
                  Object.assign(it, { key: null, sep: [this.sourceToken] });
                } else if (it.value || atNextItem) {
                  map.items.push({ start, key: null, sep: [this.sourceToken] });
                } else if (includesToken(it.sep, "map-value-ind")) {
                  this.stack.push({
                    type: "block-map",
                    offset: this.offset,
                    indent: this.indent,
                    items: [{ start: [], key: null, sep: [this.sourceToken] }]
                  });
                } else {
                  it.sep.push(this.sourceToken);
                }
              }
              this.onKeyLine = true;
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (atNextItem || it.value) {
                map.items.push({ start, key: fs, sep: [] });
                this.onKeyLine = true;
              } else if (it.sep) {
                this.stack.push(fs);
              } else {
                Object.assign(it, { key: fs, sep: [] });
                this.onKeyLine = true;
              }
              return;
            }
            default: {
              const bv = this.startBlockValue(map);
              if (bv) {
                if (bv.type === "block-seq") {
                  if (!it.explicitKey && it.sep && !includesToken(it.sep, "newline")) {
                    yield* this.pop({
                      type: "error",
                      offset: this.offset,
                      message: "Unexpected block-seq-ind on same line with key",
                      source: this.source
                    });
                    return;
                  }
                } else if (atMapIndent) {
                  map.items.push({ start });
                }
                this.stack.push(bv);
                return;
              }
            }
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *blockSequence(seq) {
        const it = seq.items[seq.items.length - 1];
        switch (this.type) {
          case "newline":
            if (it.value) {
              const end = "end" in it.value ? it.value.end : void 0;
              const last = Array.isArray(end) ? end[end.length - 1] : void 0;
              if (last?.type === "comment")
                end?.push(this.sourceToken);
              else
                seq.items.push({ start: [this.sourceToken] });
            } else
              it.start.push(this.sourceToken);
            return;
          case "space":
          case "comment":
            if (it.value)
              seq.items.push({ start: [this.sourceToken] });
            else {
              if (this.atIndentedComment(it.start, seq.indent)) {
                const prev = seq.items[seq.items.length - 2];
                const end = prev?.value?.end;
                if (Array.isArray(end)) {
                  arrayPushArray(end, it.start);
                  end.push(this.sourceToken);
                  seq.items.pop();
                  return;
                }
              }
              it.start.push(this.sourceToken);
            }
            return;
          case "anchor":
          case "tag":
            if (it.value || this.indent <= seq.indent)
              break;
            it.start.push(this.sourceToken);
            return;
          case "seq-item-ind":
            if (this.indent !== seq.indent)
              break;
            if (it.value || includesToken(it.start, "seq-item-ind"))
              seq.items.push({ start: [this.sourceToken] });
            else
              it.start.push(this.sourceToken);
            return;
        }
        if (this.indent > seq.indent) {
          const bv = this.startBlockValue(seq);
          if (bv) {
            this.stack.push(bv);
            return;
          }
        }
        yield* this.pop();
        yield* this.step();
      }
      *flowCollection(fc) {
        const it = fc.items[fc.items.length - 1];
        if (this.type === "flow-error-end") {
          let top;
          do {
            yield* this.pop();
            top = this.peek(1);
          } while (top?.type === "flow-collection");
        } else if (fc.end.length === 0) {
          switch (this.type) {
            case "comma":
            case "explicit-key-ind":
              if (!it || it.sep)
                fc.items.push({ start: [this.sourceToken] });
              else
                it.start.push(this.sourceToken);
              return;
            case "map-value-ind":
              if (!it || it.value)
                fc.items.push({ start: [], key: null, sep: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                Object.assign(it, { key: null, sep: [this.sourceToken] });
              return;
            case "space":
            case "comment":
            case "newline":
            case "anchor":
            case "tag":
              if (!it || it.value)
                fc.items.push({ start: [this.sourceToken] });
              else if (it.sep)
                it.sep.push(this.sourceToken);
              else
                it.start.push(this.sourceToken);
              return;
            case "alias":
            case "scalar":
            case "single-quoted-scalar":
            case "double-quoted-scalar": {
              const fs = this.flowScalar(this.type);
              if (!it || it.value)
                fc.items.push({ start: [], key: fs, sep: [] });
              else if (it.sep)
                this.stack.push(fs);
              else
                Object.assign(it, { key: fs, sep: [] });
              return;
            }
            case "flow-map-end":
            case "flow-seq-end":
              fc.end.push(this.sourceToken);
              return;
          }
          const bv = this.startBlockValue(fc);
          if (bv)
            this.stack.push(bv);
          else {
            yield* this.pop();
            yield* this.step();
          }
        } else {
          const parent = this.peek(2);
          if (parent.type === "block-map" && (this.type === "map-value-ind" && parent.indent === fc.indent || this.type === "newline" && !parent.items[parent.items.length - 1].sep)) {
            yield* this.pop();
            yield* this.step();
          } else if (this.type === "map-value-ind" && parent.type !== "flow-collection") {
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            fixFlowSeqItems(fc);
            const sep4 = fc.end.splice(1, fc.end.length);
            sep4.push(this.sourceToken);
            const map = {
              type: "block-map",
              offset: fc.offset,
              indent: fc.indent,
              items: [{ start, key: fc, sep: sep4 }]
            };
            this.onKeyLine = true;
            this.stack[this.stack.length - 1] = map;
          } else {
            yield* this.lineEnd(fc);
          }
        }
      }
      flowScalar(type) {
        if (this.onNewLine) {
          let nl = this.source.indexOf("\n") + 1;
          while (nl !== 0) {
            this.onNewLine(this.offset + nl);
            nl = this.source.indexOf("\n", nl) + 1;
          }
        }
        return {
          type,
          offset: this.offset,
          indent: this.indent,
          source: this.source
        };
      }
      startBlockValue(parent) {
        switch (this.type) {
          case "alias":
          case "scalar":
          case "single-quoted-scalar":
          case "double-quoted-scalar":
            return this.flowScalar(this.type);
          case "block-scalar-header":
            return {
              type: "block-scalar",
              offset: this.offset,
              indent: this.indent,
              props: [this.sourceToken],
              source: ""
            };
          case "flow-map-start":
          case "flow-seq-start":
            return {
              type: "flow-collection",
              offset: this.offset,
              indent: this.indent,
              start: this.sourceToken,
              items: [],
              end: []
            };
          case "seq-item-ind":
            return {
              type: "block-seq",
              offset: this.offset,
              indent: this.indent,
              items: [{ start: [this.sourceToken] }]
            };
          case "explicit-key-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            start.push(this.sourceToken);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, explicitKey: true }]
            };
          }
          case "map-value-ind": {
            this.onKeyLine = true;
            const prev = getPrevProps(parent);
            const start = getFirstKeyStartProps(prev);
            return {
              type: "block-map",
              offset: this.offset,
              indent: this.indent,
              items: [{ start, key: null, sep: [this.sourceToken] }]
            };
          }
        }
        return null;
      }
      atIndentedComment(start, indent) {
        if (this.type !== "comment")
          return false;
        if (this.indent <= indent)
          return false;
        return start.every((st) => st.type === "newline" || st.type === "space");
      }
      *documentEnd(docEnd) {
        if (this.type !== "doc-mode") {
          if (docEnd.end)
            docEnd.end.push(this.sourceToken);
          else
            docEnd.end = [this.sourceToken];
          if (this.type === "newline")
            yield* this.pop();
        }
      }
      *lineEnd(token) {
        switch (this.type) {
          case "comma":
          case "doc-start":
          case "doc-end":
          case "flow-seq-end":
          case "flow-map-end":
          case "map-value-ind":
            yield* this.pop();
            yield* this.step();
            break;
          case "newline":
            this.onKeyLine = false;
          // fallthrough
          case "space":
          case "comment":
          default:
            if (token.end)
              token.end.push(this.sourceToken);
            else
              token.end = [this.sourceToken];
            if (this.type === "newline")
              yield* this.pop();
        }
      }
    };
    exports.Parser = Parser;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/public-api.js
var require_public_api = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/public-api.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var errors = require_errors();
    var log = require_log();
    var identity = require_identity();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    function parseOptions(options) {
      const prettyErrors = options.prettyErrors !== false;
      const lineCounter$1 = options.lineCounter || prettyErrors && new lineCounter.LineCounter() || null;
      return { lineCounter: lineCounter$1, prettyErrors };
    }
    function parseAllDocuments(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      const docs = Array.from(composer$1.compose(parser$1.parse(source)));
      if (prettyErrors && lineCounter2)
        for (const doc of docs) {
          doc.errors.forEach(errors.prettifyError(source, lineCounter2));
          doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
        }
      if (docs.length > 0)
        return docs;
      return Object.assign([], { empty: true }, composer$1.streamInfo());
    }
    function parseDocument3(source, options = {}) {
      const { lineCounter: lineCounter2, prettyErrors } = parseOptions(options);
      const parser$1 = new parser.Parser(lineCounter2?.addNewLine);
      const composer$1 = new composer.Composer(options);
      let doc = null;
      for (const _doc of composer$1.compose(parser$1.parse(source), true, source.length)) {
        if (!doc)
          doc = _doc;
        else if (doc.options.logLevel !== "silent") {
          doc.errors.push(new errors.YAMLParseError(_doc.range.slice(0, 2), "MULTIPLE_DOCS", "Source contains multiple documents; please use YAML.parseAllDocuments()"));
          break;
        }
      }
      if (prettyErrors && lineCounter2) {
        doc.errors.forEach(errors.prettifyError(source, lineCounter2));
        doc.warnings.forEach(errors.prettifyError(source, lineCounter2));
      }
      return doc;
    }
    function parse2(src, reviver, options) {
      let _reviver = void 0;
      if (typeof reviver === "function") {
        _reviver = reviver;
      } else if (options === void 0 && reviver && typeof reviver === "object") {
        options = reviver;
      }
      const doc = parseDocument3(src, options);
      if (!doc)
        return null;
      doc.warnings.forEach((warning) => log.warn(doc.options.logLevel, warning));
      if (doc.errors.length > 0) {
        if (doc.options.logLevel !== "silent")
          throw doc.errors[0];
        else
          doc.errors = [];
      }
      return doc.toJS(Object.assign({ reviver: _reviver }, options));
    }
    function stringify(value, replacer, options) {
      let _replacer = null;
      if (typeof replacer === "function" || Array.isArray(replacer)) {
        _replacer = replacer;
      } else if (options === void 0 && replacer) {
        options = replacer;
      }
      if (typeof options === "string")
        options = options.length;
      if (typeof options === "number") {
        const indent = Math.round(options);
        options = indent < 1 ? void 0 : indent > 8 ? { indent: 8 } : { indent };
      }
      if (value === void 0) {
        const { keepUndefined } = options ?? replacer ?? {};
        if (!keepUndefined)
          return void 0;
      }
      if (identity.isDocument(value) && !_replacer)
        return value.toString(options);
      return new Document.Document(value, _replacer, options).toString(options);
    }
    exports.parse = parse2;
    exports.parseAllDocuments = parseAllDocuments;
    exports.parseDocument = parseDocument3;
    exports.stringify = stringify;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/index.js
var require_dist = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/yaml/dist/index.js"(exports) {
    "use strict";
    var composer = require_composer();
    var Document = require_Document();
    var Schema = require_Schema();
    var errors = require_errors();
    var Alias = require_Alias();
    var identity = require_identity();
    var Pair = require_Pair();
    var Scalar = require_Scalar();
    var YAMLMap2 = require_YAMLMap();
    var YAMLSeq = require_YAMLSeq();
    var cst = require_cst();
    var lexer = require_lexer();
    var lineCounter = require_line_counter();
    var parser = require_parser();
    var publicApi = require_public_api();
    var visit2 = require_visit();
    exports.Composer = composer.Composer;
    exports.Document = Document.Document;
    exports.Schema = Schema.Schema;
    exports.YAMLError = errors.YAMLError;
    exports.YAMLParseError = errors.YAMLParseError;
    exports.YAMLWarning = errors.YAMLWarning;
    exports.Alias = Alias.Alias;
    exports.isAlias = identity.isAlias;
    exports.isCollection = identity.isCollection;
    exports.isDocument = identity.isDocument;
    exports.isMap = identity.isMap;
    exports.isNode = identity.isNode;
    exports.isPair = identity.isPair;
    exports.isScalar = identity.isScalar;
    exports.isSeq = identity.isSeq;
    exports.Pair = Pair.Pair;
    exports.Scalar = Scalar.Scalar;
    exports.YAMLMap = YAMLMap2.YAMLMap;
    exports.YAMLSeq = YAMLSeq.YAMLSeq;
    exports.CST = cst;
    exports.Lexer = lexer.Lexer;
    exports.LineCounter = lineCounter.LineCounter;
    exports.Parser = parser.Parser;
    exports.parse = publicApi.parse;
    exports.parseAllDocuments = publicApi.parseAllDocuments;
    exports.parseDocument = publicApi.parseDocument;
    exports.stringify = publicApi.stringify;
    exports.visit = visit2.visit;
    exports.visitAsync = visit2.visitAsync;
  }
});

// src/conformance/value-shape.ts
function isRecord(value) {
  if (typeof value !== "object" || value === null) return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}
function nonEmptyString(value) {
  return typeof value === "string" && value.trim() !== "";
}
function isDirectoryName(value) {
  return nonEmptyString(value) && value !== "." && value !== ".." && !value.includes("/") && !value.includes("\\");
}
var init_value_shape = __esm({
  "src/conformance/value-shape.ts"() {
    "use strict";
  }
});

// src/conformance/control-document.ts
function readControlDocument(source, project) {
  try {
    const document = (0, import_yaml2.parseDocument)(source, {
      prettyErrors: false,
      uniqueKeys: true
    });
    const problems = document.errors.map(({ message }) => yamlProblem(message));
    const resolvedKeys = /* @__PURE__ */ new Map();
    const mappings = [];
    const orderedMaps = [];
    (0, import_yaml2.visit)(document, {
      Pair(_key, pair) {
        const key = (0, import_yaml2.isAlias)(pair.key) ? pair.key.resolve(document) : pair.key;
        if (!(0, import_yaml2.isScalar)(key)) {
          problems.push("YAML mapping keys must be scalar values.");
        } else resolvedKeys.set(pair, key);
      },
      Map(_key, map) {
        mappings.push(map);
      },
      Seq(_key, sequence) {
        if (sequence.tag === "tag:yaml.org,2002:omap")
          orderedMaps.push(sequence.items.filter(import_yaml2.isPair));
      }
    });
    if (problems.length > 0) return { problems };
    const mappingKeys = mappings.map((map) => ({
      map,
      keys: declaredMappingKeys(map.items, resolvedKeys, document.schema)
    }));
    for (const { map, keys } of mappingKeys) {
      problems.push(
        ...declaredKeyProblems(keys, map.tag !== "tag:yaml.org,2002:set")
      );
    }
    for (const pairs of orderedMaps)
      problems.push(
        ...declaredKeyProblems(
          declaredMappingKeys(pairs, resolvedKeys, void 0),
          false
        )
      );
    if (problems.length > 0) return { problems };
    const projections = /* @__PURE__ */ new Map();
    for (const { map, keys } of mappingKeys) {
      if (map.tag === "tag:yaml.org,2002:set") continue;
      const projection = recordProperties(keys, document);
      if ("problems" in projection) problems.push(...projection.problems);
      else projections.set(map, projection.value);
    }
    if (problems.length > 0) return { problems };
    const { value, entriesOf } = nativeRecords(document, projections);
    if (hasCircularValues(value)) {
      return { problems: ["YAML controls must not contain circular values."] };
    }
    return project ? project(value, entriesOf) : { value };
  } catch (error) {
    return {
      problems: [
        yamlProblem(error instanceof Error ? error.message : String(error))
      ]
    };
  }
}
function declaredMappingKeys(pairs, resolvedKeys, mergeSchema) {
  return pairs.flatMap((pair) => {
    if (mergeSchema && isMergeInstruction(pair.key, mergeSchema))
      return [{ kind: "merge", pair }];
    const key = resolvedKeys.get(pair);
    if (key === void 0) return [];
    const nativeKey = key.value;
    const propertyKey = nativeKey === null ? "" : typeof nativeKey === "object" ? String(pair.key) : String(nativeKey);
    return [{ kind: "entry", nativeKey, propertyKey }];
  });
}
function isMergeInstruction(key, schema) {
  return (0, import_yaml2.isScalar)(key) && (Boolean(key.addToJSMap) || (!key.type || key.type === "PLAIN") && (key.value === "<<" || typeof key.value === "symbol" && key.value.description === "<<") && schema.tags.some(
    (tag) => tag.tag === "tag:yaml.org,2002:merge" && tag.default
  ));
}
function declaredKeyProblems(keys, objectProperties) {
  const nativeKeys = /* @__PURE__ */ new Set();
  const propertyKeys = /* @__PURE__ */ new Set();
  for (const key of keys) {
    if (key.kind === "merge") continue;
    if (nativeKeys.has(key.nativeKey))
      return ["YAML mapping keys must retain distinct native identities."];
    nativeKeys.add(key.nativeKey);
    if (objectProperties && propertyKeys.has(key.propertyKey))
      return [
        `YAML mapping keys normalize to the same property ${JSON.stringify(key.propertyKey)}.`
      ];
    propertyKeys.add(key.propertyKey);
  }
  return [];
}
function recordProperties(keys, document) {
  const nativeKeys = /* @__PURE__ */ new Set();
  const propertyOrigins = /* @__PURE__ */ new Map();
  for (const key of keys) {
    if (key.kind === "entry") {
      nativeKeys.add(key.nativeKey);
      propertyOrigins.set(key.propertyKey, key.nativeKey);
      continue;
    }
    const projection = new import_yaml2.YAMLMap(document.schema);
    projection.items = [key.pair];
    const merged = projection.toJS(document, { mapAsMap: true });
    if (!(merged instanceof Map))
      throw new Error("YAML merge did not produce a mapping.");
    for (const nativeKey of merged.keys()) {
      if (typeof nativeKey === "symbol")
        return {
          problems: [
            "YAML mapping keys must not create symbol properties through merging."
          ]
        };
      nativeKeys.add(nativeKey);
      const propertyKey = String(nativeKey);
      if (!propertyOrigins.has(propertyKey))
        propertyOrigins.set(propertyKey, nativeKey);
    }
  }
  const survivingKeys = new Set(propertyOrigins.values());
  return [...nativeKeys].every((key) => survivingKeys.has(key)) ? { value: propertyOrigins } : {
    problems: [
      "YAML mapping keys normalize to the same property after merging."
    ]
  };
}
function nativeRecords(document, projections) {
  const entries = /* @__PURE__ */ new WeakMap();
  const restore = [];
  try {
    for (const [map, properties] of projections) {
      const previous = Object.getOwnPropertyDescriptor(map, "toJSON");
      const convert = map.toJSON;
      map.toJSON = function(...args) {
        const value2 = convert.apply(this, args);
        if (isRecord(value2)) {
          if (properties.size !== Object.keys(value2).length || ![...properties.keys()].every((key) => Object.hasOwn(value2, key))) {
            throw new Error(
              "Native YAML record and declared properties disagree."
            );
          }
          entries.set(
            value2,
            [...properties.keys()].map((key) => [key, value2[key]])
          );
        }
        return value2;
      };
      restore.push(() => {
        if (previous) Object.defineProperty(map, "toJSON", previous);
        else Reflect.deleteProperty(map, "toJSON");
      });
    }
    const value = document.toJS();
    return {
      value,
      entriesOf(record) {
        const ordered = entries.get(record);
        if (ordered === void 0)
          throw new Error("Native YAML record has no declared property order.");
        return ordered;
      }
    };
  } finally {
    for (const undo of restore) undo();
  }
}
function yamlProblem(message) {
  return `YAML parser reported: ${message.replace(/\s+/gu, " ").trim()}`;
}
function hasCircularValues(value) {
  const ancestors = /* @__PURE__ */ new WeakSet();
  const completed = /* @__PURE__ */ new WeakSet();
  const pending = [
    { value, exiting: false }
  ];
  while (pending.length > 0) {
    const entry = pending.pop();
    if (entry === void 0 || typeof entry.value !== "object" || entry.value === null)
      continue;
    const object = entry.value;
    if (entry.exiting) {
      ancestors.delete(object);
      completed.add(object);
      continue;
    }
    if (ancestors.has(object)) return true;
    if (completed.has(object)) continue;
    ancestors.add(object);
    pending.push({ value: object, exiting: true });
    const children = object instanceof Map ? [...object.keys(), ...object.values()] : object instanceof Set ? object.values() : Object.values(object);
    for (const child of children) {
      pending.push({ value: child, exiting: false });
    }
  }
  return false;
}
var import_yaml2;
var init_control_document = __esm({
  "src/conformance/control-document.ts"() {
    "use strict";
    import_yaml2 = __toESM(require_dist(), 1);
    init_value_shape();
  }
});

// src/contract/importer-citations.ts
function citesImporterInterior(citation, importerRoots) {
  const separator = citation.indexOf("/");
  if (separator === -1) return false;
  const root = citation.slice(0, separator);
  if (!importerRoots.includes(root)) return false;
  return !importerLandmarks.has(citation.slice(separator + 1));
}
var importerLandmarks;
var init_importer_citations = __esm({
  "src/contract/importer-citations.ts"() {
    "use strict";
    importerLandmarks = /* @__PURE__ */ new Set([
      "",
      "Course.md",
      "Last synced.md",
      "Announcements",
      "Announcements/"
    ]);
  }
});

// src/contract/artifact-homes.ts
var artifactHomes;
var init_artifact_homes = __esm({
  "src/contract/artifact-homes.ts"() {
    "use strict";
    artifactHomes = {
      lecture: "10 Learning Materials/10 Lecture Materials",
      "personal-note": "10 Learning Materials/30 Personal Notes",
      tutorial: "20 Tutorials",
      quiz: "30 Assessments/10 Quizzes",
      test: "30 Assessments/20 Tests",
      midterm: "30 Assessments/30 Midterms",
      final: "30 Assessments/40 Finals",
      assignment: "30 Assessments/50 Assignments",
      project: "40 Projects and Labs/10 Projects",
      lab: "40 Projects and Labs/20 Labs",
      resource: "90 Resources"
    };
  }
});

// src/contract/universal-structure.ts
var universalStructurePaths;
var init_universal_structure = __esm({
  "src/contract/universal-structure.ts"() {
    "use strict";
    init_artifact_homes();
    universalStructurePaths = [
      ["00 Module Admin", "directory"],
      ["00 Module Admin/00 Module Profile.md", "file"],
      ["00 Module Admin/10 Module Definition.yaml", "file"],
      ["00 Module Admin/20 Curation Register.jsonl", "file"],
      ["00 Module Admin/30 Task Register.yaml", "file"],
      ["00 Module Admin/40 Source Map.yaml", "file"],
      ["00 Module Admin/50 Textbook Register.yaml", "file"],
      ["10 Learning Materials", "directory"],
      [artifactHomes.lecture, "directory"],
      ["10 Learning Materials/20 Textbook Chapters", "directory"],
      [artifactHomes["personal-note"], "directory"],
      [artifactHomes.tutorial, "directory"],
      ["30 Assessments", "directory"],
      [artifactHomes.midterm, "directory"],
      [artifactHomes.final, "directory"],
      ["40 Projects and Labs", "directory"],
      ["70 Learning", "directory"],
      [artifactHomes.resource, "directory"],
      ["90 Resources/00 Unclassified", "directory"],
      [".scratch", "directory"],
      ["NTULearn", "directory"],
      ["AGENTS.md", "file"],
      ["CLAUDE.md", "file"],
      ["CONTEXT.md", "file"],
      ["docs", "directory"],
      ["docs/00 Structure and Naming.md", "file"],
      ["docs/10 Curation Procedure.md", "file"],
      ["docs/20 Teaching Procedure.md", "file"],
      ["docs/30 Textbook Procedure.md", "file"],
      ["docs/40 Cheatsheet Procedure.md", "file"],
      ["docs/adr", "directory"]
    ];
  }
});

// src/conformance/definition-shape.ts
import { isAbsolute as isAbsolute2, win32 } from "node:path";
function readDefinitionIdentity(value) {
  const module = value.module;
  const offering = value.offering;
  if (!isRecord(module) || !isRecord(offering) || !nonEmptyString(module.code) || !nonEmptyString(module.title) || !nonEmptyString(offering.academic_year) || typeof offering.semester !== "number") {
    return void 0;
  }
  return {
    code: module.code,
    title: module.title,
    academicYear: offering.academic_year,
    semester: offering.semester
  };
}
function validateDefinitionShape(value, identity) {
  return [
    ...validateDeclaredFields(value),
    ...validatePortableValues(value),
    ...validateIdentityAndOffering(value, identity),
    ...validateStructure(value.structure),
    ...validateSources(value.sources),
    ...validateEvidence(value.evidence, declaredImporterRoots(value.sources)),
    ...validateExceptions(value.exceptions)
  ];
}
function validateDeclaredFields(value) {
  const problems = undeclaredFields(value, "Definition", [
    "schema_version",
    "contract_version",
    "module",
    "offering",
    "structure",
    "sources",
    "evidence",
    "exceptions"
  ]);
  if (isRecord(value.module)) {
    problems.push(
      ...undeclaredFields(value.module, "module", ["code", "title"])
    );
  }
  if (isRecord(value.offering)) {
    problems.push(
      ...undeclaredFields(value.offering, "offering", [
        "academic_year",
        "semester",
        "status"
      ])
    );
  }
  if (isRecord(value.structure)) {
    problems.push(
      ...undeclaredFields(value.structure, "structure", [
        "tutorials",
        "assessments",
        "projects",
        "labs",
        "resource_categories"
      ])
    );
    if (isRecord(value.structure.tutorials)) {
      problems.push(
        ...undeclaredFields(value.structure.tutorials, "structure.tutorials", [
          "layout",
          "groups",
          "evidence"
        ])
      );
    }
    if (isRecord(value.structure.assessments)) {
      problems.push(
        ...undeclaredFields(
          value.structure.assessments,
          "structure.assessments",
          [...contextualAssessments]
        )
      );
      for (const category of contextualAssessments) {
        const declaration = value.structure.assessments[category];
        if (isRecord(declaration)) {
          problems.push(
            ...undeclaredFields(
              declaration,
              `structure.assessments.${category}`,
              ["enabled", "evidence"]
            )
          );
        }
      }
    }
    for (const workspace of contextualWorkspaces) {
      const declaration = value.structure[workspace];
      if (isRecord(declaration)) {
        problems.push(
          ...undeclaredFields(declaration, `structure.${workspace}`, [
            "enabled",
            "evidence"
          ])
        );
      }
    }
    if (Array.isArray(value.structure.resource_categories)) {
      for (const [
        index,
        category
      ] of value.structure.resource_categories.entries()) {
        if (isRecord(category)) {
          problems.push(
            ...undeclaredFields(
              category,
              `structure.resource_categories[${index}]`,
              ["name", "evidence"]
            )
          );
        }
      }
    }
  }
  if (isRecord(value.sources)) {
    problems.push(...undeclaredFields(value.sources, "sources", ["ntulearn"]));
    if (Array.isArray(value.sources.ntulearn)) {
      for (const [index, root] of value.sources.ntulearn.entries()) {
        if (isRecord(root)) {
          problems.push(
            ...undeclaredFields(root, `sources.ntulearn[${index}]`, [
              "role",
              "destination",
              "evidence"
            ])
          );
        }
      }
    }
  }
  if (isRecord(value.evidence)) {
    for (const [name, item] of Object.entries(value.evidence)) {
      if (isRecord(item)) {
        problems.push(
          ...undeclaredFields(item, `evidence.${name}`, [
            "source",
            "checked_at"
          ])
        );
      }
    }
  }
  if (Array.isArray(value.exceptions)) {
    for (const [index, exception] of value.exceptions.entries()) {
      if (isRecord(exception)) {
        problems.push(
          ...undeclaredFields(exception, `exceptions[${index}]`, [
            "rule",
            "reason",
            "evidence"
          ])
        );
      }
    }
  }
  return problems;
}
function undeclaredFields(value, location, allowed) {
  const allowedFields = new Set(allowed);
  return Object.keys(value).filter((field) => !allowedFields.has(field)).sort().map((field) => `${location} has undeclared field ${field}.`);
}
function validatePortableValues(value, location = "Definition") {
  if (typeof value === "string") {
    return isAbsolute2(value) || win32.isAbsolute(value) || value.startsWith("~/") ? [
      `${location} contains absolute personal path ${JSON.stringify(value)}.`
    ] : [];
  }
  if (Array.isArray(value)) {
    return value.flatMap(
      (item, index) => validatePortableValues(item, `${location}[${index}]`)
    );
  }
  if (!isRecord(value)) return [];
  return Object.entries(value).flatMap(
    ([field, item]) => validatePortableValues(item, `${location}.${field}`)
  );
}
function validateIdentityAndOffering(value, identity) {
  if (identity === void 0) {
    return [
      "module.code, module.title, offering.academic_year, and numeric offering.semester are required."
    ];
  }
  const problems = [];
  if (!/^[A-Z]{2,4}\d{4}[A-Z]?$/.test(identity.code)) {
    problems.push(
      `module.code ${identity.code} is not an uppercase module code.`
    );
  }
  if (!/^\d{4}-\d{4}$/.test(identity.academicYear)) {
    problems.push(
      `offering.academic_year ${identity.academicYear} is not YYYY-YYYY.`
    );
  }
  if (![1, 2].includes(identity.semester)) {
    problems.push(`offering.semester ${identity.semester} is not 1 or 2.`);
  }
  const offering = value.offering;
  if (!isRecord(offering) || typeof offering.status !== "string" || !["active", "past", "future"].includes(offering.status)) {
    problems.push("offering.status must be active, past, or future.");
  }
  return problems;
}
function validateStructure(value) {
  if (!isRecord(value)) return ["structure must be a mapping."];
  const problems = [];
  const tutorials = value.tutorials;
  if (!isRecord(tutorials) || typeof tutorials.layout !== "string" || !["flat", "grouped"].includes(tutorials.layout)) {
    problems.push("structure.tutorials.layout must be flat or grouped.");
  } else if (tutorials.layout === "grouped") {
    if (!Array.isArray(tutorials.groups) || tutorials.groups.length === 0 || !tutorials.groups.every(isDirectoryName) || new Set(tutorials.groups).size !== tutorials.groups.length) {
      problems.push(
        "grouped structure.tutorials requires a non-empty list of unique directory names in groups."
      );
    }
    validateEvidenceList(tutorials, "structure.tutorials", problems);
  } else if ("groups" in tutorials) {
    problems.push("flat structure.tutorials must not declare groups.");
  }
  const assessments = value.assessments;
  if (!isRecord(assessments)) {
    problems.push("structure.assessments must be a mapping.");
  } else {
    for (const category of contextualAssessments) {
      validateEnabledDeclaration(
        assessments[category],
        `structure.assessments.${category}`,
        problems
      );
    }
  }
  for (const workspace of contextualWorkspaces) {
    validateEnabledDeclaration(
      value[workspace],
      `structure.${workspace}`,
      problems
    );
  }
  if (!Array.isArray(value.resource_categories)) {
    problems.push("structure.resource_categories must be a list.");
  } else {
    const names = [];
    for (const [index, category] of value.resource_categories.entries()) {
      if (!isRecord(category) || !isDirectoryName(category.name)) {
        problems.push(
          `structure.resource_categories[${index}] requires one directory name.`
        );
        continue;
      }
      if (category.name === "00 Unclassified") {
        problems.push(
          "structure.resource_categories must not redeclare 00 Unclassified."
        );
      }
      names.push(category.name);
      validateEvidenceList(
        category,
        `structure.resource_categories[${index}]`,
        problems
      );
    }
    if (new Set(names).size !== names.length) {
      problems.push("structure.resource_categories contains duplicate names.");
    }
  }
  return problems;
}
function validateEvidenceList(value, field, problems) {
  if (!Array.isArray(value.evidence) || value.evidence.length === 0 || !value.evidence.every(nonEmptyString)) {
    problems.push(`${field} requires a non-empty evidence reference list.`);
  }
}
function validateSources(value) {
  if (!isRecord(value) || !Array.isArray(value.ntulearn) || value.ntulearn.length === 0) {
    return ["sources.ntulearn must declare at least one importer root."];
  }
  const problems = [];
  for (const [index, root] of value.ntulearn.entries()) {
    if (!isRecord(root) || !nonEmptyString(root.role) || !isModuleRoot(root.destination) || !Array.isArray(root.evidence) || root.evidence.length === 0 || !root.evidence.every(nonEmptyString)) {
      problems.push(
        `sources.ntulearn[${index}] requires a role, one module-relative root destination, and a non-empty evidence reference list.`
      );
    }
  }
  const destinations = declaredDestinations(value);
  if (!destinations.includes("NTULearn")) {
    problems.push("sources.ntulearn must declare the universal NTULearn root.");
  }
  if (new Set(destinations).size !== destinations.length) {
    problems.push("sources.ntulearn contains duplicate destination roots.");
  }
  for (const destination of destinations) {
    if (destination !== "NTULearn" && universalRootPaths.has(destination)) {
      problems.push(
        `sources.ntulearn destination ${destination} conflicts with universal structure.`
      );
    }
  }
  return problems;
}
function declaredDestinations(value) {
  return Array.isArray(value.ntulearn) ? value.ntulearn.flatMap(
    (root) => isRecord(root) && nonEmptyString(root.destination) ? [root.destination] : []
  ) : [];
}
function declaredImporterRoots(value) {
  return [
    .../* @__PURE__ */ new Set([
      "NTULearn",
      ...isRecord(value) ? declaredDestinations(value) : []
    ])
  ];
}
function citationRepair(source) {
  const name = source.split("/").at(-1) ?? source;
  return name.startsWith("ultraDocumentBody") ? "the document by name" : `the file name ${name}`;
}
function validateEvidence(value, roots) {
  if (!isRecord(value)) return ["evidence must be a mapping."];
  const problems = [];
  for (const [name, item] of Object.entries(value)) {
    if (!isRecord(item) || !nonEmptyString(item.source) || !nonEmptyString(item.checked_at) || !/^\d{4}-\d{2}-\d{2}$/.test(item.checked_at)) {
      problems.push(
        `evidence.${name} requires source and checked_at in YYYY-MM-DD form.`
      );
      continue;
    }
    if (citesImporterInterior(item.source, roots)) {
      problems.push(
        `evidence.${name}.source walks into the importer's interior; cite ${citationRepair(item.source)}.`
      );
    }
  }
  return problems;
}
function validateExceptions(value) {
  if (!Array.isArray(value)) {
    return ["exceptions must be a list, including when empty."];
  }
  const problems = [];
  for (const [index, exception] of value.entries()) {
    if (!isRecord(exception) || !nonEmptyString(exception.rule) || !nonEmptyString(exception.reason) || !Array.isArray(exception.evidence) || exception.evidence.length === 0 || !exception.evidence.every(nonEmptyString)) {
      problems.push(
        `exceptions[${index}] requires rule, reason, and a non-empty evidence reference list.`
      );
    }
  }
  return problems;
}
function validateEnabledDeclaration(value, field, problems) {
  if (!isRecord(value) || ![true, false, "unknown"].includes(value.enabled)) {
    problems.push(`${field}.enabled must be true, false, or unknown.`);
  }
}
var contextualAssessments, contextualWorkspaces, universalRootPaths, isModuleRoot;
var init_definition_shape = __esm({
  "src/conformance/definition-shape.ts"() {
    "use strict";
    init_importer_citations();
    init_value_shape();
    init_universal_structure();
    contextualAssessments = [
      "quizzes",
      "tests",
      "assignments"
    ];
    contextualWorkspaces = ["projects", "labs"];
    universalRootPaths = new Set(
      universalStructurePaths.filter(([path]) => !path.includes("/")).map(([path]) => path)
    );
    isModuleRoot = isDirectoryName;
  }
});

// src/conformance/rule-enforcement.ts
function enforcementForRule(ruleId) {
  return contractRuleEnforcement[ruleId];
}
var contractRuleEnforcement;
var init_rule_enforcement = __esm({
  "src/conformance/rule-enforcement.ts"() {
    "use strict";
    contractRuleEnforcement = {
      "MF-ADMIN-001": "deterministic",
      "MF-AGENTS-001": "deterministic",
      "MF-AGENTS-002": "deterministic",
      "MF-AGENTS-003": "judgment",
      "MF-AGENTS-004": "deterministic",
      "MF-ASSESSMENTS-001": "deterministic",
      "MF-AUDIT-001": "deterministic",
      "MF-AUDIT-002": "deterministic",
      "MF-AUDIT-003": "deterministic",
      "MF-CONTEXT-001": "deterministic",
      "MF-CHEATSHEET-001": "deterministic",
      "MF-CHEATSHEET-002": "deterministic",
      "MF-CHEATSHEET-003": "deterministic",
      "MF-CHEATSHEET-004": "judgment",
      "MF-CHEATSHEET-005": "deterministic",
      "MF-CHEATSHEET-006": "judgment",
      "MF-CURATION-001": "deterministic",
      "MF-CURATION-002": "judgment",
      "MF-CURATION-003": "judgment",
      "MF-CURATION-004": "judgment",
      "MF-CURATION-005": "judgment",
      "MF-CURATION-006": "judgment",
      "MF-DEFINITION-001": "deterministic",
      "MF-DEFINITION-002": "deterministic",
      "MF-DOCS-001": "deterministic",
      "MF-IMPORTER-001": "deterministic",
      "MF-LATEX-001": "deterministic",
      "MF-LEARNING-001": "deterministic",
      "MF-LEARNING-002": "deterministic",
      "MF-NAMING-001": "deterministic",
      "MF-NAMING-002": "deterministic",
      "MF-NAMING-003": "judgment",
      "MF-OPEN-001": "deterministic",
      "MF-PROFILE-001": "deterministic",
      "MF-PROFILE-002": "judgment",
      "MF-PROFILE-003": "deterministic",
      "MF-ROOT-001": "deterministic",
      "MF-ROOT-002": "deterministic",
      "MF-ROOT-003": "deterministic",
      "MF-SEED-001": "judgment",
      "MF-SEED-002": "deterministic",
      "MF-SEED-003": "deterministic",
      "MF-TASKS-001": "deterministic",
      "MF-TEXTBOOK-001": "deterministic",
      "MF-TEXTBOOK-002": "deterministic",
      "MF-TEXTBOOK-003": "deterministic",
      "MF-TEXTBOOK-004": "deterministic",
      "MF-TRANSITION-001": "judgment",
      "MF-TUTORIALS-001": "deterministic",
      "MF-UNIVERSAL-001": "deterministic",
      "MF-WORKSPACES-001": "deterministic"
    };
  }
});

// src/conformance/control-finding.ts
function controlFinding(ruleId, path, status, evidence, explanation) {
  return {
    ruleId,
    enforcement: enforcementForRule(ruleId),
    status,
    severity: status === "requires-decision" ? "decision" : status === "fail" ? "error" : "information",
    path,
    evidence,
    explanation,
    applicability: "Module control validation applies to every module folder."
  };
}
function failedControl(ruleId, path, problems) {
  return controlFinding(
    ruleId,
    path,
    "fail",
    problems.join(" "),
    "The control does not match the supported contract shape."
  );
}
var init_control_finding = __esm({
  "src/conformance/control-finding.ts"() {
    "use strict";
    init_rule_enforcement();
  }
});

// src/contract/seed-source-template-path.ts
var init_seed_source_template_path = __esm({
  "src/contract/seed-source-template-path.ts"() {
    "use strict";
  }
});

// src/contract/pinned-documents.ts
var pinnedDocumentPaths, pinnedDocumentNames;
var init_pinned_documents = __esm({
  "src/contract/pinned-documents.ts"() {
    "use strict";
    init_seed_source_template_path();
    pinnedDocumentPaths = {
      agents: "AGENTS.md",
      structureAndNaming: "docs/00 Structure and Naming.md",
      curationProcedure: "docs/10 Curation Procedure.md",
      teachingProcedure: "docs/20 Teaching Procedure.md",
      textbookProcedure: "docs/30 Textbook Procedure.md",
      cheatsheetProcedure: "docs/40 Cheatsheet Procedure.md",
      teachingPreferences: "70 Learning/templates/preferences.md"
    };
    pinnedDocumentNames = Object.keys(
      pinnedDocumentPaths
    );
  }
});

// src/contract/task-register.ts
var taskRegisterPath, taskStatuses, moduleTaskProvenanceKeys, researchTaskProvenanceKeys, taskProvenanceKeys;
var init_task_register = __esm({
  "src/contract/task-register.ts"() {
    "use strict";
    taskRegisterPath = "00 Module Admin/30 Task Register.yaml";
    taskStatuses = ["open", "completed", "cancelled"];
    moduleTaskProvenanceKeys = [
      "assessment",
      "source",
      "milestone"
    ];
    researchTaskProvenanceKeys = [
      ...moduleTaskProvenanceKeys,
      "claim",
      "meeting",
      "deliverable"
    ];
    taskProvenanceKeys = moduleTaskProvenanceKeys;
  }
});

// src/contract/textbook-register.ts
var textbookRegisterPath, extractionKeys, shelfOwnedKeys;
var init_textbook_register = __esm({
  "src/contract/textbook-register.ts"() {
    "use strict";
    textbookRegisterPath = "00 Module Admin/50 Textbook Register.yaml";
    extractionKeys = [
      "book",
      "number",
      "title",
      "pages",
      "file",
      "source_sha256"
    ];
    shelfOwnedKeys = ["edition", "authors", "division", "sha256"];
  }
});

// src/conformance/control-paths.ts
function isGovernedControlHome(path) {
  return !path.includes("/") || path.startsWith("00 Module Admin/");
}
var writtenControlPaths, moduleControlPaths;
var init_control_paths = __esm({
  "src/conformance/control-paths.ts"() {
    "use strict";
    init_pinned_documents();
    init_task_register();
    init_textbook_register();
    writtenControlPaths = {
      profile: "00 Module Admin/00 Module Profile.md",
      definition: "00 Module Admin/10 Module Definition.yaml",
      curationRegister: "00 Module Admin/20 Curation Register.jsonl",
      taskRegister: taskRegisterPath,
      sourceMap: "00 Module Admin/40 Source Map.yaml",
      textbookRegister: textbookRegisterPath,
      claude: "CLAUDE.md",
      context: "CONTEXT.md"
    };
    moduleControlPaths = {
      ...writtenControlPaths,
      ...pinnedDocumentPaths
    };
  }
});

// src/conformance/source-map.ts
function jsonSourceMapUnitOrder(record) {
  if (!Array.isArray(record.units) || undeclaredFields2(record, ["units", "exercise_sets"], "Source Map").length > 0)
    return void 0;
  const units = /* @__PURE__ */ new Set();
  for (const entry of record.units) {
    if (!isRecord(entry) || Object.keys(entry).length !== 2 || typeof entry.unit !== "string" || units.has(entry.unit) || unitProblems(entry.unit, entry.source).length > 0)
      return void 0;
    units.add(entry.unit);
  }
  const order = [...units];
  return exerciseSetProblems(record.exercise_sets, order).length === 0 ? order : void 0;
}
function readSourceMap(source) {
  const invalid = (problems) => ({
    kind: "invalid",
    finding: failedControl("MF-LEARNING-002", sourceMapPath, problems)
  });
  if (source === void 0) {
    return invalid([`No readable control exists at ${sourceMapPath}.`]);
  }
  const parsed = readControlDocument(source, (value, entriesOf) => {
    if (!isRecord(value) || !isRecord(value.units))
      return {
        problems: ["Source Map requires a units mapping, empty at seed."]
      };
    const problems = [
      ...undeclaredFields2(value, ["units", "exercise_sets"], "Source Map"),
      ...exerciseSetProblems(value.exercise_sets, Object.keys(value.units)),
      ...Object.entries(value.units).flatMap(
        ([key, unit]) => unitProblems(key, unit)
      )
    ];
    if (problems.length > 0) return { problems };
    const units2 = entriesOf(value.units).map(([unit, source2]) => ({
      unit,
      source: source2
    }));
    return {
      value: {
        units: units2,
        exerciseSets: value.exercise_sets ?? []
      }
    };
  });
  if ("problems" in parsed) {
    return invalid(parsed.problems);
  }
  const { units, exerciseSets } = parsed.value;
  return {
    kind: "valid",
    units,
    exerciseSets,
    finding: controlFinding(
      "MF-LEARNING-002",
      sourceMapPath,
      "pass",
      `Source Map declares ${units.length} Lecture-unit${units.length === 1 ? "" : "s"}.`,
      "Every declared unit carries the four sequences the workspace reads it for."
    )
  };
}
function unitProblems(key, unit) {
  if (key.trim() === "") return ["A unit key is empty."];
  const unitName = `Unit ${JSON.stringify(key)}`;
  if (!isRecord(unit)) return [`${unitName} is not a mapping.`];
  return [
    ...undeclaredFields2(unit, allowedUnitKeys, unitName),
    ...requiredUnitKeys.flatMap((unitKey) => {
      const entries = unit[unitKey];
      if (!Array.isArray(entries)) {
        return [`${unitName} requires ${unitKey} as a sequence.`];
      }
      return entries.flatMap((entry, index) => {
        if (unitKey === "tutorials") {
          return tutorialProblems(
            entry,
            `${unitName} tutorials entry ${index + 1}`
          );
        }
        if (!nonEmptyString(entry)) {
          return [`${unitName} has an empty ${unitKey} entry.`];
        }
        return unitKey !== "topics" && !isModuleRelative(entry) ? [
          `${unitName} lists ${unitKey} entry ${JSON.stringify(entry)}, which is not module-relative.`
        ] : [];
      });
    }),
    ...optionalPathKeys.flatMap(
      (pathKey) => unit[pathKey] === void 0 ? [] : pathSequenceProblems(unit[pathKey], `${unitName} ${pathKey}`)
    ),
    ...teachingWeekProblems(unit.teaching_weeks, unitName)
  ];
}
function pathSequenceProblems(value, name) {
  if (!Array.isArray(value)) return [`${name} must be a sequence.`];
  return value.flatMap(
    (entry) => nonEmptyString(entry) && isModuleRelative(entry) ? [] : [`${name} entries must be non-empty module-relative paths.`]
  );
}
function teachingWeekProblems(value, unitName) {
  if (value === void 0) return [];
  if (!Array.isArray(value) || value.length === 0 || value.some((week) => !Number.isInteger(week) || Number(week) < 1) || new Set(value).size !== value.length) {
    return [
      `${unitName} teaching_weeks must be a non-empty sequence of unique positive integers.`
    ];
  }
  return [];
}
function tutorialProblems(entry, name, extraFields = []) {
  if (nonEmptyString(entry)) {
    return isModuleRelative(entry) ? [] : [`${name} ${JSON.stringify(entry)} is not module-relative.`];
  }
  if (!isRecord(entry))
    return [`${name} is neither a path nor a tutorial block.`];
  const problems = undeclaredFields2(
    entry,
    ["block", "exercises", "sources", ...extraFields],
    name
  );
  if (!nonEmptyString(entry.block))
    problems.push(`${name} requires a non-empty block.`);
  if (!nonEmptyString(entry.exercises)) {
    problems.push(`${name} requires a non-empty exercises locator.`);
  }
  if (!Array.isArray(entry.sources) || entry.sources.length === 0) {
    problems.push(`${name} requires a non-empty sources sequence.`);
  } else {
    for (const [index, source] of entry.sources.entries()) {
      problems.push(
        ...tutorialSourceProblems(source, `${name} source ${index + 1}`)
      );
    }
  }
  return problems;
}
function exerciseSetProblems(value, units) {
  if (value === void 0) return [];
  if (!Array.isArray(value)) return ["exercise_sets must be a sequence."];
  const names = /* @__PURE__ */ new Set();
  return value.flatMap((entry, index) => {
    const name = `Exercise set ${index + 1}`;
    const problems = tutorialProblems(entry, name, ["units"]);
    if (!isRecord(entry)) return [...problems, `${name} must be a mapping.`];
    if (!nonEmptyStringList(entry.units))
      problems.push(`${name} requires non-empty units.`);
    else {
      const scope = entry.units;
      if (new Set(scope).size !== scope.length || scope.some((unit) => !units.includes(unit)))
        problems.push(
          `${name} units must be unique existing Lecture-unit keys.`
        );
    }
    if (Array.isArray(entry.sources)) {
      for (const source of entry.sources) {
        if (isRecord(source) && typeof source.file === "string" && !isCanonicalModuleRelative(source.file))
          problems.push(
            `${name} sources require canonical module-relative paths.`
          );
      }
    }
    if (typeof entry.block === "string") {
      if ([".", "..", "records"].includes(entry.block) || /[\\/]/u.test(entry.block) || [...entry.block].some((character) => character.charCodeAt(0) < 32))
        problems.push(`${name} block must be a safe workspace folder name.`);
      if (names.has(entry.block))
        problems.push(`${name} block must be unique.`);
      names.add(entry.block);
    }
    return problems;
  });
}
function tutorialSourceProblems(source, name) {
  if (!isRecord(source)) return [`${name} is not a mapping.`];
  const problems = undeclaredFields2(
    source,
    ["file", "locator", "role", "missing"],
    name
  );
  if (!nonEmptyString(source.file) || !isModuleRelative(source.file)) {
    problems.push(`${name} file must be a non-empty module-relative path.`);
  }
  if (!nonEmptyString(source.locator))
    problems.push(`${name} requires a non-empty locator.`);
  if (!nonEmptyString(source.role))
    problems.push(`${name} requires a non-empty role.`);
  if (source.missing !== void 0 && !nonEmptyStringList(source.missing)) {
    problems.push(
      `${name} missing must be a non-empty sequence of non-empty descriptions.`
    );
  }
  return problems;
}
function undeclaredFields2(value, allowed, name) {
  return Object.keys(value).filter((field) => !allowed.includes(field)).map((field) => `${name} has unknown field ${JSON.stringify(field)}.`);
}
function nonEmptyStringList(value) {
  return Array.isArray(value) && value.length > 0 && value.every(nonEmptyString);
}
function isModuleRelative(path) {
  return !path.startsWith("/") && !path.split("/").includes("..");
}
function isCanonicalModuleRelative(path) {
  return isModuleRelative(path) && !path.includes("\\") && !path.split("/").some((part) => part === "." || part === "");
}
var sourceMapPath, requiredUnitKeys, optionalPathKeys, allowedUnitKeys;
var init_source_map = __esm({
  "src/conformance/source-map.ts"() {
    "use strict";
    init_control_document();
    init_control_finding();
    init_control_paths();
    init_value_shape();
    sourceMapPath = writtenControlPaths.sourceMap;
    requiredUnitKeys = [
      "topics",
      "lectures",
      "textbook",
      "tutorials"
    ];
    optionalPathKeys = [
      "supplementary_materials",
      "past_papers",
      "practice_tests",
      "historical_reference"
    ];
    allowedUnitKeys = [
      ...requiredUnitKeys,
      ...optionalPathKeys,
      "teaching_weeks"
    ];
  }
});

// src/conformance/validate-definition.ts
function isCompatibleContractVersion(version, requestedVersion = supportedContractVersion) {
  return version === requestedVersion || requestedVersion === 9 && version === 8;
}
function readDefinitionImporterRoots(source) {
  if (source === void 0) return declaredImporterRoots(void 0);
  const parsed = parseDefinitionSource(source);
  return declaredImporterRoots(
    isRecord(parsed.value) ? parsed.value.sources : void 0
  );
}
function validateDefinition(source, expectedCode, expectedSemester, expectedContractVersion = supportedContractVersion) {
  if (source === void 0) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, [
          `No readable control exists at ${definitionPath}.`
        ])
      ],
      importerRoots: declaredImporterRoots(void 0)
    };
  }
  const parsed = parseDefinitionSource(source);
  if (parsed.errors.length > 0) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, parsed.errors)
      ],
      importerRoots: declaredImporterRoots(void 0)
    };
  }
  const value = parsed.value;
  if (!isRecord(value)) {
    return {
      findings: [
        failedControl("MF-DEFINITION-001", definitionPath, [
          "The YAML root is not a mapping."
        ])
      ],
      importerRoots: declaredImporterRoots(void 0)
    };
  }
  const findings = [];
  const importerRoots = declaredImporterRoots(value.sources);
  const versionProblems = validateVersions(value, expectedContractVersion);
  findings.push(
    versionProblems.length === 0 ? controlFinding(
      "MF-DEFINITION-001",
      definitionPath,
      "pass",
      `schema_version is 2 and contract_version is the requested version ${expectedContractVersion}.`,
      "The Definition uses supported schema and contract versions."
    ) : failedControl("MF-DEFINITION-001", definitionPath, versionProblems)
  );
  if (versionProblems.length > 0) {
    return { findings, importerRoots };
  }
  const identity = readDefinitionIdentity(value);
  const shapeProblems = validateDefinitionShape(value, identity);
  findings.push(
    shapeProblems.length === 0 ? controlFinding(
      "MF-DEFINITION-001",
      definitionPath,
      "pass",
      "Identity, offering, structure, importer roots, evidence, and exceptions match schema version 2.",
      "The Definition contains the required machine-readable fields."
    ) : failedControl("MF-DEFINITION-001", definitionPath, shapeProblems)
  );
  if (identity !== void 0) {
    const expectedTerm = semesterNumber(expectedSemester);
    const contradictions = [
      ...identity.code === expectedCode ? [] : [
        `module.code is ${identity.code}; selected module is ${expectedCode}.`
      ],
      ...expectedTerm === void 0 || identity.semester === expectedTerm ? [] : [
        `offering.semester is ${identity.semester}; selected semester ${expectedSemester} denotes semester ${expectedTerm}.`
      ]
    ];
    findings.push(
      contradictions.length === 0 ? controlFinding(
        "MF-DEFINITION-001",
        definitionPath,
        "pass",
        `Definition identifies ${identity.code}, ${identity.academicYear} semester ${identity.semester}.`,
        "Definition identity and offering agree with the selected module."
      ) : controlFinding(
        "MF-DEFINITION-001",
        definitionPath,
        "requires-decision",
        contradictions.join(" "),
        "Selected-folder and Definition evidence contradict each other."
      )
    );
  }
  const evidenceProblems = validateContextEvidence(value);
  findings.push(
    evidenceProblems.length === 0 ? controlFinding(
      "MF-DEFINITION-002",
      definitionPath,
      "pass",
      "Every enabled contextual category and importer root cites declared evidence; no structure is ambiguous.",
      "Context-derived structure has sufficient evidence."
    ) : controlFinding(
      "MF-DEFINITION-002",
      definitionPath,
      "requires-decision",
      evidenceProblems.join(" "),
      "Context-derived structure cannot be selected from this evidence."
    )
  );
  return {
    findings,
    importerRoots,
    ...identity === void 0 ? {} : { definition: identity }
  };
}
function validateVersions(value, expectedContractVersion) {
  const problems = [];
  if (value.schema_version !== 2) {
    problems.push(
      `Unsupported schema_version ${renderValue(value.schema_version)}; supported version is 2.`
    );
  }
  if (!isCompatibleContractVersion(
    value.contract_version,
    expectedContractVersion
  )) {
    problems.push(
      typeof value.contract_version === "number" && value.contract_version < expectedContractVersion ? `contract_version ${value.contract_version} requires upgrade to requested version ${expectedContractVersion}.` : `Unsupported contract_version ${renderValue(value.contract_version)}; requested version is ${expectedContractVersion}.`
    );
  }
  return problems;
}
function parseDefinitionSource(source) {
  const parsed = readControlDocument(source);
  return "problems" in parsed ? { value: void 0, errors: parsed.problems } : { value: parsed.value, errors: [] };
}
function validateContextEvidence(value) {
  const evidence = isRecord(value.evidence) ? value.evidence : {};
  const problems = [];
  const structure = isRecord(value.structure) ? value.structure : {};
  const tutorials = isRecord(structure.tutorials) ? structure.tutorials : void 0;
  if (tutorials?.layout === "grouped") {
    validateReferenceList(tutorials, "structure.tutorials", evidence, problems);
  }
  const assessments = isRecord(structure.assessments) ? structure.assessments : {};
  for (const category of contextualAssessments) {
    validateEvidenceReferences(
      assessments[category],
      `structure.assessments.${category}`,
      evidence,
      problems
    );
  }
  for (const workspace of contextualWorkspaces) {
    validateEvidenceReferences(
      structure[workspace],
      `structure.${workspace}`,
      evidence,
      problems
    );
  }
  if (Array.isArray(structure.resource_categories)) {
    for (const [index, category] of structure.resource_categories.entries()) {
      validateReferenceList(
        category,
        `structure.resource_categories[${index}]`,
        evidence,
        problems
      );
    }
  }
  const sources = isRecord(value.sources) ? value.sources : {};
  if (Array.isArray(sources.ntulearn)) {
    for (const [index, root] of sources.ntulearn.entries()) {
      validateEvidenceReferences(
        root,
        `sources.ntulearn[${index}]`,
        evidence,
        problems,
        true
      );
    }
  }
  if (Array.isArray(value.exceptions)) {
    for (const [index, exception] of value.exceptions.entries()) {
      validateReferenceList(
        exception,
        `exceptions[${index}]`,
        evidence,
        problems
      );
    }
  }
  return problems;
}
function validateEvidenceReferences(declaration, field, evidence, problems, alwaysRequired = false) {
  if (!isRecord(declaration)) return;
  if (declaration.enabled === "unknown") {
    problems.push(`${field}.enabled is unknown.`);
    return;
  }
  if (alwaysRequired || declaration.enabled === true) {
    validateReferenceList(declaration, field, evidence, problems);
  }
}
function validateReferenceList(declaration, field, evidence, problems) {
  if (!isRecord(declaration) || !Array.isArray(declaration.evidence) || declaration.evidence.length === 0) {
    problems.push(`${field} has no evidence references.`);
    return;
  }
  for (const reference of declaration.evidence) {
    if (!nonEmptyString(reference) || !Object.hasOwn(evidence, reference) || !isRecord(evidence[reference])) {
      problems.push(
        `${field} cites undeclared evidence ${renderValue(reference)}.`
      );
    }
  }
}
function semesterNumber(semester) {
  const match = /S([12])$/.exec(semester);
  return match === null ? void 0 : Number(match[1]);
}
function renderValue(value) {
  return value === void 0 ? "<missing>" : JSON.stringify(value);
}
var definitionPath, supportedContractVersion;
var init_validate_definition = __esm({
  "src/conformance/validate-definition.ts"() {
    "use strict";
    init_control_document();
    init_control_finding();
    init_control_paths();
    init_definition_shape();
    init_value_shape();
    definitionPath = writtenControlPaths.definition;
    supportedContractVersion = 9;
  }
});

// src/tasks/do-date.ts
function isDoDate(value) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/u.test(value) && Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;
}
var init_do_date = __esm({
  "src/tasks/do-date.ts"() {
    "use strict";
  }
});

// src/conformance/validate-task-register.ts
function validateTaskRegister(source, importerRoots = ["NTULearn"]) {
  if (source === void 0) {
    return failedControl("MF-TASKS-001", registerPath, [
      `No readable control exists at ${registerPath}.`
    ]);
  }
  const parsed = readControlDocument(source);
  if ("problems" in parsed) {
    return failedControl("MF-TASKS-001", registerPath, parsed.problems);
  }
  const value = parsed.value;
  if (!isRecord(value) || !Array.isArray(value.tasks)) {
    return failedControl("MF-TASKS-001", registerPath, [
      "Task register requires a tasks sequence, empty at seed."
    ]);
  }
  const rows = value.tasks;
  const listId = value.list_id ?? void 0;
  const problems = [
    ...listIdProblems(listId, rows.length),
    ...rows.flatMap((row, index) => rowProblems(row, index + 1, importerRoots))
  ];
  return problems.length === 0 ? controlFinding(
    "MF-TASKS-001",
    registerPath,
    "pass",
    `Task register mirrors ${rows.length} task${rows.length === 1 ? "" : "s"} of ${listIdEvidence(listId)}.`,
    "The register carries the mirrored fields and the provenance the live list cannot."
  ) : failedControl("MF-TASKS-001", registerPath, problems);
}
function listIdProblems(listId, rows) {
  if (listId === void 0) {
    return rows === 0 ? [] : ["Task register holds tasks without naming the list they mirror."];
  }
  return nonEmptyString(listId) ? [] : ["Task register list_id must be a non-empty string when present."];
}
function listIdEvidence(listId) {
  return nonEmptyString(listId) ? `list ${listId}` : "a list provisioning has yet to name";
}
function rowProblems(row, position, importerRoots) {
  if (!isRecord(row)) return [`Task ${position} is not a mapping.`];
  const problems = [];
  if (typeof row.title !== "string") {
    problems.push(`Task ${position} requires a title.`);
  }
  if (typeof row.status !== "string" || !statuses.has(row.status)) {
    problems.push(
      `Task ${position} status ${JSON.stringify(row.status)} is not open, completed, or cancelled.`
    );
  }
  problems.push(...doDateProblems(row.do_date, position));
  for (const key of ["task_id", "notes"]) {
    if (row[key] !== void 0 && typeof row[key] !== "string") {
      problems.push(`Task ${position} ${key} must be a string when present.`);
    }
  }
  if (row.provenance !== void 0) {
    problems.push(
      ...provenanceProblems(row.provenance, position, importerRoots)
    );
  }
  return problems;
}
function doDateProblems(doDate, position) {
  if (doDate === void 0 || isDoDate(doDate)) return [];
  return typeof doDate === "string" && /^\d{4}-\d{2}-\d{2}./u.test(doDate) ? [
    `Task ${position} do_date ${JSON.stringify(doDate)} carries a time of day; a do-date is a date alone.`
  ] : [
    `Task ${position} do_date ${JSON.stringify(doDate)} is not a YYYY-MM-DD date.`
  ];
}
function provenanceProblems(provenance, position, importerRoots) {
  if (!isRecord(provenance)) {
    return [`Task ${position} provenance is not a mapping.`];
  }
  const problems = taskProvenanceKeys.flatMap(
    (key) => provenance[key] === void 0 || nonEmptyString(provenance[key]) ? [] : [`Task ${position} provenance ${key} must be a non-empty string.`]
  );
  const source = provenance.source;
  if (nonEmptyString(source)) {
    if (citesImporterInterior(source, importerRoots)) {
      problems.push(
        `Task ${position} provenance source walks into the importer's interior; cite the file name ${source.split("/").at(-1)}.`
      );
    }
  }
  return problems;
}
var registerPath, statuses;
var init_validate_task_register = __esm({
  "src/conformance/validate-task-register.ts"() {
    "use strict";
    init_task_register();
    init_do_date();
    init_control_document();
    init_control_finding();
    init_control_paths();
    init_importer_citations();
    init_value_shape();
    registerPath = writtenControlPaths.taskRegister;
    statuses = new Set(taskStatuses);
  }
});

// src/contract/textbook-chapters.ts
function isChapterFileName(name, moduleCode) {
  if (!name.endsWith(CHAPTER_EXTENSION)) return false;
  const stem = name.slice(0, -CHAPTER_EXTENSION.length);
  if (!stem.startsWith(`${moduleCode}_`)) return false;
  const tokens = stem.slice(moduleCode.length + 1).split("_");
  return tokens.some((_, index) => isDivisionAt(tokens, index));
}
function isDivisionAt(tokens, index) {
  const key = tokens.slice(0, index);
  const title = tokens.slice(index + 2);
  return key.length > 0 && title.length > 0 && DIVISION.test(tokens[index] ?? "") && NUMBER.test(tokens[index + 1] ?? "") && [...key, ...title].every((token) => NAME_TOKEN.test(token));
}
var textbookChaptersPath, CHAPTER_EXTENSION, NAME_TOKEN, DIVISION, NUMBER, CHAPTER_NAME_PATTERN;
var init_textbook_chapters = __esm({
  "src/contract/textbook-chapters.ts"() {
    "use strict";
    textbookChaptersPath = "10 Learning Materials/20 Textbook Chapters";
    CHAPTER_EXTENSION = ".pdf";
    NAME_TOKEN = /^\p{Lu}[\p{L}\p{M}\p{N}'’-]*$/u;
    DIVISION = /^\p{Lu}\p{Ll}+$/u;
    NUMBER = /^(?:\d{2}|\p{Lu})$/u;
    CHAPTER_NAME_PATTERN = "<Key>_<Division>_<NN>_<Title>.pdf";
  }
});

// src/conformance/validate-textbook-register.ts
function validateTextbookRegister(source, moduleCode) {
  if (source === void 0) {
    return failedControl("MF-TEXTBOOK-003", registerPath2, [
      `No readable control exists at ${registerPath2}.`
    ]);
  }
  const parsed = readControlDocument(source);
  if ("problems" in parsed) {
    return failedControl("MF-TEXTBOOK-003", registerPath2, parsed.problems);
  }
  const value = parsed.value;
  if (!isRecord(value) || !Array.isArray(value.extractions)) {
    return failedControl("MF-TEXTBOOK-003", registerPath2, [
      "Textbook register requires an extractions sequence, empty at seed."
    ]);
  }
  const entries = value.extractions;
  const chapters = /* @__PURE__ */ new Map();
  const problems = entries.flatMap(
    (entry, index) => entryProblems(entry, index + 1, { moduleCode, chapters })
  );
  const books = new Set(
    entries.flatMap((entry) => isRecord(entry) ? [entry.book] : [])
  );
  return problems.length === 0 ? controlFinding(
    "MF-TEXTBOOK-003",
    registerPath2,
    "pass",
    `Textbook register records ${entries.length} extraction${entries.length === 1 ? "" : "s"} of ${books.size} book${books.size === 1 ? "" : "s"}.`,
    "Every cut cites the Book key it came from and the pages it was taken by."
  ) : failedControl("MF-TEXTBOOK-003", registerPath2, problems);
}
function entryProblems(entry, position, register) {
  if (!isRecord(entry)) return [`Extraction ${position} is not a mapping.`];
  const requirements = [
    ["book", nonEmptyString(entry.book), "must be a Shelf-index key"],
    [
      "number",
      isPrintedNumber(entry.number),
      "must be the number the book prints"
    ],
    [
      "title",
      nonEmptyString(entry.title),
      "must be the full title the book's contents give"
    ],
    [
      "pages",
      isAbsolutePageRange(entry.pages),
      "must be an inclusive [first, last] range of absolute PDF pages"
    ],
    [
      "file",
      isChapterFileName(String(entry.file), register.moduleCode),
      `must name one ${register.moduleCode}_${CHAPTER_NAME_PATTERN} in ${textbookChaptersPath}`
    ],
    [
      "source_sha256",
      isSha256(entry.source_sha256),
      "must be the book's sha-256 at cut time"
    ]
  ];
  return [
    ...requirements.flatMap(
      ([key, holds, requirement]) => holds ? [] : [`Extraction ${position} ${key} ${requirement}.`]
    ),
    ...Object.keys(entry).filter((key) => !recordedKeys.has(key)).map((key) => unknownKeyProblem(key, position)),
    ...alreadyRecordedProblem(entry.file, position, register.chapters)
  ];
}
function unknownKeyProblem(key, position) {
  return shelfOwned.has(key) ? `Extraction ${position} carries ${key}, which the Shelf index owns; an entry cites a Book key rather than repeating what it holds.` : `Extraction ${position} carries ${key}, which is not part of a cut.`;
}
function alreadyRecordedProblem(file2, position, chapters) {
  if (typeof file2 !== "string") return [];
  const recordedBy = chapters.get(file2);
  if (recordedBy === void 0) {
    chapters.set(file2, position);
    return [];
  }
  return [
    `Extraction ${position} file ${file2} is already recorded by extraction ${recordedBy}.`
  ];
}
function isPrintedNumber(value) {
  return typeof value === "string" ? PRINTED_NUMBER.test(value) : Number.isInteger(value) && Number(value) > 0;
}
function isAbsolutePageRange(value) {
  if (!Array.isArray(value) || value.length !== 2) return false;
  const [first, last] = value;
  return Number.isInteger(first) && Number.isInteger(last) && Number(first) >= 1 && Number(first) <= Number(last);
}
function isSha256(value) {
  return typeof value === "string" && /^[0-9a-f]{64}$/u.test(value);
}
var registerPath2, shelfOwned, recordedKeys, PRINTED_NUMBER;
var init_validate_textbook_register = __esm({
  "src/conformance/validate-textbook-register.ts"() {
    "use strict";
    init_textbook_chapters();
    init_textbook_register();
    init_control_document();
    init_control_finding();
    init_control_paths();
    init_value_shape();
    registerPath2 = writtenControlPaths.textbookRegister;
    shelfOwned = new Set(shelfOwnedKeys);
    recordedKeys = new Set(extractionKeys);
    PRINTED_NUMBER = /^(?:[IVXLCDM]+|\p{Lu})$/u;
  }
});

// src/operational-error.ts
var OperationalError;
var init_operational_error = __esm({
  "src/operational-error.ts"() {
    "use strict";
    OperationalError = class extends Error {
      constructor(code, message, details) {
        super(message);
        this.code = code;
        this.details = details;
        this.name = "OperationalError";
      }
    };
  }
});

// src/controls/types.ts
function diagnostic(code, path, message, remediation, pointer = "") {
  return { code, path, pointer, message, remediation };
}
var init_types = __esm({
  "src/controls/types.ts"() {
    "use strict";
  }
});

// src/controls/strict-json.ts
function readStrictJson(bytes, path) {
  try {
    if (bytes.byteLength > 8 * 1024 * 1024)
      throw new Error("JSON control exceeds 8 MiB.");
    const source = new TextDecoder("utf-8", {
      fatal: true,
      ignoreBOM: true
    }).decode(bytes);
    new JsonLexicalCheck(source).check();
    const value = JSON.parse(source);
    return { kind: "read", value };
  } catch (error) {
    return {
      kind: "invalid",
      diagnostics: [
        diagnostic(
          "invalid-json-bytes",
          path,
          error instanceof Error ? error.message : String(error),
          "Supply UTF-8 JSON with unique keys, Unicode scalar strings and safe integer literals; preserve the refused bytes for review."
        )
      ]
    };
  }
}
var JsonLexicalCheck;
var init_strict_json = __esm({
  "src/controls/strict-json.ts"() {
    "use strict";
    init_types();
    JsonLexicalCheck = class {
      constructor(source) {
        this.source = source;
      }
      offset = 0;
      check() {
        this.value(0);
        this.space();
        if (this.offset !== this.source.length)
          this.fail("Unexpected trailing input");
      }
      value(depth) {
        if (depth > 128) this.fail("JSON nesting exceeds 128");
        this.space();
        const character = this.source[this.offset];
        if (character === '"') {
          this.string();
          return;
        }
        if (character === "{") {
          this.offset++;
          this.space();
          if (this.take("}")) return;
          const keys = /* @__PURE__ */ new Set();
          while (this.offset < this.source.length) {
            this.space();
            const key = this.string();
            if (keys.has(key))
              this.fail(`Duplicate object key ${JSON.stringify(key)}`);
            keys.add(key);
            this.space();
            this.require(":");
            this.value(depth + 1);
            this.space();
            if (this.take("}")) return;
            this.require(",");
          }
          this.fail("Unterminated JSON container");
        }
        if (character === "[") {
          this.offset++;
          this.space();
          if (this.take("]")) return;
          while (this.offset < this.source.length) {
            this.value(depth + 1);
            this.space();
            if (this.take("]")) return;
            this.require(",");
          }
          this.fail("Unterminated JSON container");
        }
        for (const literal of ["true", "false", "null"]) {
          if (this.source.startsWith(literal, this.offset)) {
            this.offset += literal.length;
            return;
          }
        }
        const token = this.source.slice(this.offset).match(/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?(?:[eE][+-]?[0-9]+)?/u)?.[0];
        if (token === void 0) this.fail("Expected a JSON value");
        if (!/^-?(?:0|[1-9][0-9]*)$/u.test(token) || !Number.isSafeInteger(Number(token)) || Object.is(Number(token), -0))
          this.fail(
            "Numbers must be safe integer literals, excluding negative zero"
          );
        this.offset += token.length;
      }
      string() {
        const start = this.offset;
        this.require('"');
        let escaped = false;
        while (this.offset < this.source.length) {
          const character = this.source[this.offset++];
          if (!escaped && character === '"') {
            const value = JSON.parse(
              this.source.slice(start, this.offset)
            );
            if (typeof value !== "string") this.fail("Expected a string");
            for (const scalar of value) {
              const code = scalar.codePointAt(0);
              if (code !== void 0 && code >= 55296 && code <= 57343)
                this.fail("Unpaired Unicode surrogate");
            }
            return value;
          }
          escaped = !escaped && character === "\\";
        }
        return this.fail("Unterminated JSON string");
      }
      space() {
        while (/[\t\n\r ]/u.test(this.source[this.offset] ?? "x")) this.offset++;
      }
      take(character) {
        if (this.source[this.offset] !== character) return false;
        this.offset++;
        return true;
      }
      require(character) {
        if (!this.take(character))
          this.fail(`Expected ${JSON.stringify(character)}`);
      }
      fail(message) {
        throw new Error(`${message} at character ${this.offset}.`);
      }
    };
  }
});

// src/controls/canonical-json.ts
import { createHash as createHash2 } from "node:crypto";
function encodeCanonicalJson(value) {
  const bytes = Buffer.from(encode(value, /* @__PURE__ */ new Set()), "utf8");
  if (bytes.byteLength > 8 * 1024 * 1024) return bytes;
  const checked = readStrictJson(bytes, "academic-os-publication-json/1");
  if (checked.kind !== "read")
    throw new Error("Invalid publication JSON value.");
  return bytes;
}
function encode(value, parents) {
  if (value === null) return "null";
  if (typeof value === "string" || typeof value === "boolean")
    return JSON.stringify(value);
  if (typeof value === "number") {
    if (!Number.isSafeInteger(value) || Object.is(value, -0))
      throw new Error("Publication numbers must be safe integers.");
    return String(value);
  }
  if (typeof value !== "object" || parents.has(value))
    throw new Error("Unsupported publication JSON value.");
  parents.add(value);
  try {
    if (Array.isArray(value))
      return `[${value.map((item) => encode(item, parents)).join(",")}]`;
    if (Object.getPrototypeOf(value) !== Object.prototype && Object.getPrototypeOf(value) !== null)
      throw new Error("Publication JSON requires plain objects.");
    return `{${Object.entries(value).sort(([a], [b]) => Buffer.compare(Buffer.from(a), Buffer.from(b))).map(([key, item]) => `${JSON.stringify(key)}:${encode(item, parents)}`).join(",")}}`;
  } finally {
    parents.delete(value);
  }
}
function sha2562(bytes) {
  return createHash2("sha256").update(bytes).digest("hex");
}
var init_canonical_json = __esm({
  "src/controls/canonical-json.ts"() {
    "use strict";
    init_strict_json();
  }
});

// src/controls/authority-paths.ts
var moduleHeadPath;
var init_authority_paths = __esm({
  "src/controls/authority-paths.ts"() {
    "use strict";
    moduleHeadPath = "00 Module Admin/00 Module.json";
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/codegen/code.js
var require_code = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/codegen/code.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.regexpCode = exports.getEsmExportName = exports.getProperty = exports.safeStringify = exports.stringify = exports.strConcat = exports.addCodeArg = exports.str = exports._ = exports.nil = exports._Code = exports.Name = exports.IDENTIFIER = exports._CodeOrName = void 0;
    var _CodeOrName = class {
    };
    exports._CodeOrName = _CodeOrName;
    exports.IDENTIFIER = /^[a-z$_][a-z$_0-9]*$/i;
    var Name = class extends _CodeOrName {
      constructor(s) {
        super();
        if (!exports.IDENTIFIER.test(s))
          throw new Error("CodeGen: name must be a valid identifier");
        this.str = s;
      }
      toString() {
        return this.str;
      }
      emptyStr() {
        return false;
      }
      get names() {
        return { [this.str]: 1 };
      }
    };
    exports.Name = Name;
    var _Code = class extends _CodeOrName {
      constructor(code) {
        super();
        this._items = typeof code === "string" ? [code] : code;
      }
      toString() {
        return this.str;
      }
      emptyStr() {
        if (this._items.length > 1)
          return false;
        const item = this._items[0];
        return item === "" || item === '""';
      }
      get str() {
        var _a;
        return (_a = this._str) !== null && _a !== void 0 ? _a : this._str = this._items.reduce((s, c) => `${s}${c}`, "");
      }
      get names() {
        var _a;
        return (_a = this._names) !== null && _a !== void 0 ? _a : this._names = this._items.reduce((names, c) => {
          if (c instanceof Name)
            names[c.str] = (names[c.str] || 0) + 1;
          return names;
        }, {});
      }
    };
    exports._Code = _Code;
    exports.nil = new _Code("");
    function _(strs, ...args) {
      const code = [strs[0]];
      let i = 0;
      while (i < args.length) {
        addCodeArg(code, args[i]);
        code.push(strs[++i]);
      }
      return new _Code(code);
    }
    exports._ = _;
    var plus = new _Code("+");
    function str(strs, ...args) {
      const expr = [safeStringify(strs[0])];
      let i = 0;
      while (i < args.length) {
        expr.push(plus);
        addCodeArg(expr, args[i]);
        expr.push(plus, safeStringify(strs[++i]));
      }
      optimize(expr);
      return new _Code(expr);
    }
    exports.str = str;
    function addCodeArg(code, arg) {
      if (arg instanceof _Code)
        code.push(...arg._items);
      else if (arg instanceof Name)
        code.push(arg);
      else
        code.push(interpolate(arg));
    }
    exports.addCodeArg = addCodeArg;
    function optimize(expr) {
      let i = 1;
      while (i < expr.length - 1) {
        if (expr[i] === plus) {
          const res = mergeExprItems(expr[i - 1], expr[i + 1]);
          if (res !== void 0) {
            expr.splice(i - 1, 3, res);
            continue;
          }
          expr[i++] = "+";
        }
        i++;
      }
    }
    function mergeExprItems(a, b) {
      if (b === '""')
        return a;
      if (a === '""')
        return b;
      if (typeof a == "string") {
        if (b instanceof Name || a[a.length - 1] !== '"')
          return;
        if (typeof b != "string")
          return `${a.slice(0, -1)}${b}"`;
        if (b[0] === '"')
          return a.slice(0, -1) + b.slice(1);
        return;
      }
      if (typeof b == "string" && b[0] === '"' && !(a instanceof Name))
        return `"${a}${b.slice(1)}`;
      return;
    }
    function strConcat(c1, c2) {
      return c2.emptyStr() ? c1 : c1.emptyStr() ? c2 : str`${c1}${c2}`;
    }
    exports.strConcat = strConcat;
    function interpolate(x) {
      return typeof x == "number" || typeof x == "boolean" || x === null ? x : safeStringify(Array.isArray(x) ? x.join(",") : x);
    }
    function stringify(x) {
      return new _Code(safeStringify(x));
    }
    exports.stringify = stringify;
    function safeStringify(x) {
      return JSON.stringify(x).replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    }
    exports.safeStringify = safeStringify;
    function getProperty(key) {
      return typeof key == "string" && exports.IDENTIFIER.test(key) ? new _Code(`.${key}`) : _`[${key}]`;
    }
    exports.getProperty = getProperty;
    function getEsmExportName(key) {
      if (typeof key == "string" && exports.IDENTIFIER.test(key)) {
        return new _Code(`${key}`);
      }
      throw new Error(`CodeGen: invalid export name: ${key}, use explicit $id name mapping`);
    }
    exports.getEsmExportName = getEsmExportName;
    function regexpCode(rx) {
      return new _Code(rx.toString());
    }
    exports.regexpCode = regexpCode;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/codegen/scope.js
var require_scope = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/codegen/scope.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.ValueScope = exports.ValueScopeName = exports.Scope = exports.varKinds = exports.UsedValueState = void 0;
    var code_1 = require_code();
    var ValueError = class extends Error {
      constructor(name) {
        super(`CodeGen: "code" for ${name} not defined`);
        this.value = name.value;
      }
    };
    var UsedValueState;
    (function(UsedValueState2) {
      UsedValueState2[UsedValueState2["Started"] = 0] = "Started";
      UsedValueState2[UsedValueState2["Completed"] = 1] = "Completed";
    })(UsedValueState || (exports.UsedValueState = UsedValueState = {}));
    exports.varKinds = {
      const: new code_1.Name("const"),
      let: new code_1.Name("let"),
      var: new code_1.Name("var")
    };
    var Scope = class {
      constructor({ prefixes: prefixes2, parent } = {}) {
        this._names = {};
        this._prefixes = prefixes2;
        this._parent = parent;
      }
      toName(nameOrPrefix) {
        return nameOrPrefix instanceof code_1.Name ? nameOrPrefix : this.name(nameOrPrefix);
      }
      name(prefix) {
        return new code_1.Name(this._newName(prefix));
      }
      _newName(prefix) {
        const ng = this._names[prefix] || this._nameGroup(prefix);
        return `${prefix}${ng.index++}`;
      }
      _nameGroup(prefix) {
        var _a, _b;
        if (((_b = (_a = this._parent) === null || _a === void 0 ? void 0 : _a._prefixes) === null || _b === void 0 ? void 0 : _b.has(prefix)) || this._prefixes && !this._prefixes.has(prefix)) {
          throw new Error(`CodeGen: prefix "${prefix}" is not allowed in this scope`);
        }
        return this._names[prefix] = { prefix, index: 0 };
      }
    };
    exports.Scope = Scope;
    var ValueScopeName = class extends code_1.Name {
      constructor(prefix, nameStr) {
        super(nameStr);
        this.prefix = prefix;
      }
      setValue(value, { property, itemIndex }) {
        this.value = value;
        this.scopePath = (0, code_1._)`.${new code_1.Name(property)}[${itemIndex}]`;
      }
    };
    exports.ValueScopeName = ValueScopeName;
    var line = (0, code_1._)`\n`;
    var ValueScope = class extends Scope {
      constructor(opts) {
        super(opts);
        this._values = {};
        this._scope = opts.scope;
        this.opts = { ...opts, _n: opts.lines ? line : code_1.nil };
      }
      get() {
        return this._scope;
      }
      name(prefix) {
        return new ValueScopeName(prefix, this._newName(prefix));
      }
      value(nameOrPrefix, value) {
        var _a;
        if (value.ref === void 0)
          throw new Error("CodeGen: ref must be passed in value");
        const name = this.toName(nameOrPrefix);
        const { prefix } = name;
        const valueKey = (_a = value.key) !== null && _a !== void 0 ? _a : value.ref;
        let vs = this._values[prefix];
        if (vs) {
          const _name = vs.get(valueKey);
          if (_name)
            return _name;
        } else {
          vs = this._values[prefix] = /* @__PURE__ */ new Map();
        }
        vs.set(valueKey, name);
        const s = this._scope[prefix] || (this._scope[prefix] = []);
        const itemIndex = s.length;
        s[itemIndex] = value.ref;
        name.setValue(value, { property: prefix, itemIndex });
        return name;
      }
      getValue(prefix, keyOrRef) {
        const vs = this._values[prefix];
        if (!vs)
          return;
        return vs.get(keyOrRef);
      }
      scopeRefs(scopeName, values = this._values) {
        return this._reduceValues(values, (name) => {
          if (name.scopePath === void 0)
            throw new Error(`CodeGen: name "${name}" has no value`);
          return (0, code_1._)`${scopeName}${name.scopePath}`;
        });
      }
      scopeCode(values = this._values, usedValues, getCode) {
        return this._reduceValues(values, (name) => {
          if (name.value === void 0)
            throw new Error(`CodeGen: name "${name}" has no value`);
          return name.value.code;
        }, usedValues, getCode);
      }
      _reduceValues(values, valueCode, usedValues = {}, getCode) {
        let code = code_1.nil;
        for (const prefix in values) {
          const vs = values[prefix];
          if (!vs)
            continue;
          const nameSet = usedValues[prefix] = usedValues[prefix] || /* @__PURE__ */ new Map();
          vs.forEach((name) => {
            if (nameSet.has(name))
              return;
            nameSet.set(name, UsedValueState.Started);
            let c = valueCode(name);
            if (c) {
              const def = this.opts.es5 ? exports.varKinds.var : exports.varKinds.const;
              code = (0, code_1._)`${code}${def} ${name} = ${c};${this.opts._n}`;
            } else if (c = getCode === null || getCode === void 0 ? void 0 : getCode(name)) {
              code = (0, code_1._)`${code}${c}${this.opts._n}`;
            } else {
              throw new ValueError(name);
            }
            nameSet.set(name, UsedValueState.Completed);
          });
        }
        return code;
      }
    };
    exports.ValueScope = ValueScope;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/codegen/index.js
var require_codegen = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/codegen/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.or = exports.and = exports.not = exports.CodeGen = exports.operators = exports.varKinds = exports.ValueScopeName = exports.ValueScope = exports.Scope = exports.Name = exports.regexpCode = exports.stringify = exports.getProperty = exports.nil = exports.strConcat = exports.str = exports._ = void 0;
    var code_1 = require_code();
    var scope_1 = require_scope();
    var code_2 = require_code();
    Object.defineProperty(exports, "_", { enumerable: true, get: function() {
      return code_2._;
    } });
    Object.defineProperty(exports, "str", { enumerable: true, get: function() {
      return code_2.str;
    } });
    Object.defineProperty(exports, "strConcat", { enumerable: true, get: function() {
      return code_2.strConcat;
    } });
    Object.defineProperty(exports, "nil", { enumerable: true, get: function() {
      return code_2.nil;
    } });
    Object.defineProperty(exports, "getProperty", { enumerable: true, get: function() {
      return code_2.getProperty;
    } });
    Object.defineProperty(exports, "stringify", { enumerable: true, get: function() {
      return code_2.stringify;
    } });
    Object.defineProperty(exports, "regexpCode", { enumerable: true, get: function() {
      return code_2.regexpCode;
    } });
    Object.defineProperty(exports, "Name", { enumerable: true, get: function() {
      return code_2.Name;
    } });
    var scope_2 = require_scope();
    Object.defineProperty(exports, "Scope", { enumerable: true, get: function() {
      return scope_2.Scope;
    } });
    Object.defineProperty(exports, "ValueScope", { enumerable: true, get: function() {
      return scope_2.ValueScope;
    } });
    Object.defineProperty(exports, "ValueScopeName", { enumerable: true, get: function() {
      return scope_2.ValueScopeName;
    } });
    Object.defineProperty(exports, "varKinds", { enumerable: true, get: function() {
      return scope_2.varKinds;
    } });
    exports.operators = {
      GT: new code_1._Code(">"),
      GTE: new code_1._Code(">="),
      LT: new code_1._Code("<"),
      LTE: new code_1._Code("<="),
      EQ: new code_1._Code("==="),
      NEQ: new code_1._Code("!=="),
      NOT: new code_1._Code("!"),
      OR: new code_1._Code("||"),
      AND: new code_1._Code("&&"),
      ADD: new code_1._Code("+")
    };
    var Node = class {
      optimizeNodes() {
        return this;
      }
      optimizeNames(_names, _constants) {
        return this;
      }
    };
    var Def = class extends Node {
      constructor(varKind, name, rhs) {
        super();
        this.varKind = varKind;
        this.name = name;
        this.rhs = rhs;
      }
      render({ es5, _n }) {
        const varKind = es5 ? scope_1.varKinds.var : this.varKind;
        const rhs = this.rhs === void 0 ? "" : ` = ${this.rhs}`;
        return `${varKind} ${this.name}${rhs};` + _n;
      }
      optimizeNames(names, constants3) {
        if (!names[this.name.str])
          return;
        if (this.rhs)
          this.rhs = optimizeExpr(this.rhs, names, constants3);
        return this;
      }
      get names() {
        return this.rhs instanceof code_1._CodeOrName ? this.rhs.names : {};
      }
    };
    var Assign = class extends Node {
      constructor(lhs, rhs, sideEffects) {
        super();
        this.lhs = lhs;
        this.rhs = rhs;
        this.sideEffects = sideEffects;
      }
      render({ _n }) {
        return `${this.lhs} = ${this.rhs};` + _n;
      }
      optimizeNames(names, constants3) {
        if (this.lhs instanceof code_1.Name && !names[this.lhs.str] && !this.sideEffects)
          return;
        this.rhs = optimizeExpr(this.rhs, names, constants3);
        return this;
      }
      get names() {
        const names = this.lhs instanceof code_1.Name ? {} : { ...this.lhs.names };
        return addExprNames(names, this.rhs);
      }
    };
    var AssignOp = class extends Assign {
      constructor(lhs, op, rhs, sideEffects) {
        super(lhs, rhs, sideEffects);
        this.op = op;
      }
      render({ _n }) {
        return `${this.lhs} ${this.op}= ${this.rhs};` + _n;
      }
    };
    var Label = class extends Node {
      constructor(label) {
        super();
        this.label = label;
        this.names = {};
      }
      render({ _n }) {
        return `${this.label}:` + _n;
      }
    };
    var Break = class extends Node {
      constructor(label) {
        super();
        this.label = label;
        this.names = {};
      }
      render({ _n }) {
        const label = this.label ? ` ${this.label}` : "";
        return `break${label};` + _n;
      }
    };
    var Throw = class extends Node {
      constructor(error) {
        super();
        this.error = error;
      }
      render({ _n }) {
        return `throw ${this.error};` + _n;
      }
      get names() {
        return this.error.names;
      }
    };
    var AnyCode = class extends Node {
      constructor(code) {
        super();
        this.code = code;
      }
      render({ _n }) {
        return `${this.code};` + _n;
      }
      optimizeNodes() {
        return `${this.code}` ? this : void 0;
      }
      optimizeNames(names, constants3) {
        this.code = optimizeExpr(this.code, names, constants3);
        return this;
      }
      get names() {
        return this.code instanceof code_1._CodeOrName ? this.code.names : {};
      }
    };
    var ParentNode = class extends Node {
      constructor(nodes = []) {
        super();
        this.nodes = nodes;
      }
      render(opts) {
        return this.nodes.reduce((code, n) => code + n.render(opts), "");
      }
      optimizeNodes() {
        const { nodes } = this;
        let i = nodes.length;
        while (i--) {
          const n = nodes[i].optimizeNodes();
          if (Array.isArray(n))
            nodes.splice(i, 1, ...n);
          else if (n)
            nodes[i] = n;
          else
            nodes.splice(i, 1);
        }
        return nodes.length > 0 ? this : void 0;
      }
      optimizeNames(names, constants3) {
        const { nodes } = this;
        let i = nodes.length;
        while (i--) {
          const n = nodes[i];
          if (n.optimizeNames(names, constants3))
            continue;
          subtractNames(names, n.names);
          nodes.splice(i, 1);
        }
        return nodes.length > 0 ? this : void 0;
      }
      get names() {
        return this.nodes.reduce((names, n) => addNames(names, n.names), {});
      }
    };
    var BlockNode = class extends ParentNode {
      render(opts) {
        return "{" + opts._n + super.render(opts) + "}" + opts._n;
      }
    };
    var Root = class extends ParentNode {
    };
    var Else = class extends BlockNode {
    };
    Else.kind = "else";
    var If = class _If extends BlockNode {
      constructor(condition, nodes) {
        super(nodes);
        this.condition = condition;
      }
      render(opts) {
        let code = `if(${this.condition})` + super.render(opts);
        if (this.else)
          code += "else " + this.else.render(opts);
        return code;
      }
      optimizeNodes() {
        super.optimizeNodes();
        const cond = this.condition;
        if (cond === true)
          return this.nodes;
        let e = this.else;
        if (e) {
          const ns = e.optimizeNodes();
          e = this.else = Array.isArray(ns) ? new Else(ns) : ns;
        }
        if (e) {
          if (cond === false)
            return e instanceof _If ? e : e.nodes;
          if (this.nodes.length)
            return this;
          return new _If(not(cond), e instanceof _If ? [e] : e.nodes);
        }
        if (cond === false || !this.nodes.length)
          return void 0;
        return this;
      }
      optimizeNames(names, constants3) {
        var _a;
        this.else = (_a = this.else) === null || _a === void 0 ? void 0 : _a.optimizeNames(names, constants3);
        if (!(super.optimizeNames(names, constants3) || this.else))
          return;
        this.condition = optimizeExpr(this.condition, names, constants3);
        return this;
      }
      get names() {
        const names = super.names;
        addExprNames(names, this.condition);
        if (this.else)
          addNames(names, this.else.names);
        return names;
      }
    };
    If.kind = "if";
    var For = class extends BlockNode {
    };
    For.kind = "for";
    var ForLoop = class extends For {
      constructor(iteration) {
        super();
        this.iteration = iteration;
      }
      render(opts) {
        return `for(${this.iteration})` + super.render(opts);
      }
      optimizeNames(names, constants3) {
        if (!super.optimizeNames(names, constants3))
          return;
        this.iteration = optimizeExpr(this.iteration, names, constants3);
        return this;
      }
      get names() {
        return addNames(super.names, this.iteration.names);
      }
    };
    var ForRange = class extends For {
      constructor(varKind, name, from, to) {
        super();
        this.varKind = varKind;
        this.name = name;
        this.from = from;
        this.to = to;
      }
      render(opts) {
        const varKind = opts.es5 ? scope_1.varKinds.var : this.varKind;
        const { name, from, to } = this;
        return `for(${varKind} ${name}=${from}; ${name}<${to}; ${name}++)` + super.render(opts);
      }
      get names() {
        const names = addExprNames(super.names, this.from);
        return addExprNames(names, this.to);
      }
    };
    var ForIter = class extends For {
      constructor(loop, varKind, name, iterable) {
        super();
        this.loop = loop;
        this.varKind = varKind;
        this.name = name;
        this.iterable = iterable;
      }
      render(opts) {
        return `for(${this.varKind} ${this.name} ${this.loop} ${this.iterable})` + super.render(opts);
      }
      optimizeNames(names, constants3) {
        if (!super.optimizeNames(names, constants3))
          return;
        this.iterable = optimizeExpr(this.iterable, names, constants3);
        return this;
      }
      get names() {
        return addNames(super.names, this.iterable.names);
      }
    };
    var Func = class extends BlockNode {
      constructor(name, args, async) {
        super();
        this.name = name;
        this.args = args;
        this.async = async;
      }
      render(opts) {
        const _async = this.async ? "async " : "";
        return `${_async}function ${this.name}(${this.args})` + super.render(opts);
      }
    };
    Func.kind = "func";
    var Return = class extends ParentNode {
      render(opts) {
        return "return " + super.render(opts);
      }
    };
    Return.kind = "return";
    var Try = class extends BlockNode {
      render(opts) {
        let code = "try" + super.render(opts);
        if (this.catch)
          code += this.catch.render(opts);
        if (this.finally)
          code += this.finally.render(opts);
        return code;
      }
      optimizeNodes() {
        var _a, _b;
        super.optimizeNodes();
        (_a = this.catch) === null || _a === void 0 ? void 0 : _a.optimizeNodes();
        (_b = this.finally) === null || _b === void 0 ? void 0 : _b.optimizeNodes();
        return this;
      }
      optimizeNames(names, constants3) {
        var _a, _b;
        super.optimizeNames(names, constants3);
        (_a = this.catch) === null || _a === void 0 ? void 0 : _a.optimizeNames(names, constants3);
        (_b = this.finally) === null || _b === void 0 ? void 0 : _b.optimizeNames(names, constants3);
        return this;
      }
      get names() {
        const names = super.names;
        if (this.catch)
          addNames(names, this.catch.names);
        if (this.finally)
          addNames(names, this.finally.names);
        return names;
      }
    };
    var Catch = class extends BlockNode {
      constructor(error) {
        super();
        this.error = error;
      }
      render(opts) {
        return `catch(${this.error})` + super.render(opts);
      }
    };
    Catch.kind = "catch";
    var Finally = class extends BlockNode {
      render(opts) {
        return "finally" + super.render(opts);
      }
    };
    Finally.kind = "finally";
    var CodeGen = class {
      constructor(extScope, opts = {}) {
        this._values = {};
        this._blockStarts = [];
        this._constants = {};
        this.opts = { ...opts, _n: opts.lines ? "\n" : "" };
        this._extScope = extScope;
        this._scope = new scope_1.Scope({ parent: extScope });
        this._nodes = [new Root()];
      }
      toString() {
        return this._root.render(this.opts);
      }
      // returns unique name in the internal scope
      name(prefix) {
        return this._scope.name(prefix);
      }
      // reserves unique name in the external scope
      scopeName(prefix) {
        return this._extScope.name(prefix);
      }
      // reserves unique name in the external scope and assigns value to it
      scopeValue(prefixOrName, value) {
        const name = this._extScope.value(prefixOrName, value);
        const vs = this._values[name.prefix] || (this._values[name.prefix] = /* @__PURE__ */ new Set());
        vs.add(name);
        return name;
      }
      getScopeValue(prefix, keyOrRef) {
        return this._extScope.getValue(prefix, keyOrRef);
      }
      // return code that assigns values in the external scope to the names that are used internally
      // (same names that were returned by gen.scopeName or gen.scopeValue)
      scopeRefs(scopeName) {
        return this._extScope.scopeRefs(scopeName, this._values);
      }
      scopeCode() {
        return this._extScope.scopeCode(this._values);
      }
      _def(varKind, nameOrPrefix, rhs, constant) {
        const name = this._scope.toName(nameOrPrefix);
        if (rhs !== void 0 && constant)
          this._constants[name.str] = rhs;
        this._leafNode(new Def(varKind, name, rhs));
        return name;
      }
      // `const` declaration (`var` in es5 mode)
      const(nameOrPrefix, rhs, _constant) {
        return this._def(scope_1.varKinds.const, nameOrPrefix, rhs, _constant);
      }
      // `let` declaration with optional assignment (`var` in es5 mode)
      let(nameOrPrefix, rhs, _constant) {
        return this._def(scope_1.varKinds.let, nameOrPrefix, rhs, _constant);
      }
      // `var` declaration with optional assignment
      var(nameOrPrefix, rhs, _constant) {
        return this._def(scope_1.varKinds.var, nameOrPrefix, rhs, _constant);
      }
      // assignment code
      assign(lhs, rhs, sideEffects) {
        return this._leafNode(new Assign(lhs, rhs, sideEffects));
      }
      // `+=` code
      add(lhs, rhs) {
        return this._leafNode(new AssignOp(lhs, exports.operators.ADD, rhs));
      }
      // appends passed SafeExpr to code or executes Block
      code(c) {
        if (typeof c == "function")
          c();
        else if (c !== code_1.nil)
          this._leafNode(new AnyCode(c));
        return this;
      }
      // returns code for object literal for the passed argument list of key-value pairs
      object(...keyValues) {
        const code = ["{"];
        for (const [key, value] of keyValues) {
          if (code.length > 1)
            code.push(",");
          code.push(key);
          if (key !== value || this.opts.es5) {
            code.push(":");
            (0, code_1.addCodeArg)(code, value);
          }
        }
        code.push("}");
        return new code_1._Code(code);
      }
      // `if` clause (or statement if `thenBody` and, optionally, `elseBody` are passed)
      if(condition, thenBody, elseBody) {
        this._blockNode(new If(condition));
        if (thenBody && elseBody) {
          this.code(thenBody).else().code(elseBody).endIf();
        } else if (thenBody) {
          this.code(thenBody).endIf();
        } else if (elseBody) {
          throw new Error('CodeGen: "else" body without "then" body');
        }
        return this;
      }
      // `else if` clause - invalid without `if` or after `else` clauses
      elseIf(condition) {
        return this._elseNode(new If(condition));
      }
      // `else` clause - only valid after `if` or `else if` clauses
      else() {
        return this._elseNode(new Else());
      }
      // end `if` statement (needed if gen.if was used only with condition)
      endIf() {
        return this._endBlockNode(If, Else);
      }
      _for(node, forBody) {
        this._blockNode(node);
        if (forBody)
          this.code(forBody).endFor();
        return this;
      }
      // a generic `for` clause (or statement if `forBody` is passed)
      for(iteration, forBody) {
        return this._for(new ForLoop(iteration), forBody);
      }
      // `for` statement for a range of values
      forRange(nameOrPrefix, from, to, forBody, varKind = this.opts.es5 ? scope_1.varKinds.var : scope_1.varKinds.let) {
        const name = this._scope.toName(nameOrPrefix);
        return this._for(new ForRange(varKind, name, from, to), () => forBody(name));
      }
      // `for-of` statement (in es5 mode replace with a normal for loop)
      forOf(nameOrPrefix, iterable, forBody, varKind = scope_1.varKinds.const) {
        const name = this._scope.toName(nameOrPrefix);
        if (this.opts.es5) {
          const arr = iterable instanceof code_1.Name ? iterable : this.var("_arr", iterable);
          return this.forRange("_i", 0, (0, code_1._)`${arr}.length`, (i) => {
            this.var(name, (0, code_1._)`${arr}[${i}]`);
            forBody(name);
          });
        }
        return this._for(new ForIter("of", varKind, name, iterable), () => forBody(name));
      }
      // `for-in` statement.
      // With option `ownProperties` replaced with a `for-of` loop for object keys
      forIn(nameOrPrefix, obj, forBody, varKind = this.opts.es5 ? scope_1.varKinds.var : scope_1.varKinds.const) {
        if (this.opts.ownProperties) {
          return this.forOf(nameOrPrefix, (0, code_1._)`Object.keys(${obj})`, forBody);
        }
        const name = this._scope.toName(nameOrPrefix);
        return this._for(new ForIter("in", varKind, name, obj), () => forBody(name));
      }
      // end `for` loop
      endFor() {
        return this._endBlockNode(For);
      }
      // `label` statement
      label(label) {
        return this._leafNode(new Label(label));
      }
      // `break` statement
      break(label) {
        return this._leafNode(new Break(label));
      }
      // `return` statement
      return(value) {
        const node = new Return();
        this._blockNode(node);
        this.code(value);
        if (node.nodes.length !== 1)
          throw new Error('CodeGen: "return" should have one node');
        return this._endBlockNode(Return);
      }
      // `try` statement
      try(tryBody, catchCode, finallyCode) {
        if (!catchCode && !finallyCode)
          throw new Error('CodeGen: "try" without "catch" and "finally"');
        const node = new Try();
        this._blockNode(node);
        this.code(tryBody);
        if (catchCode) {
          const error = this.name("e");
          this._currNode = node.catch = new Catch(error);
          catchCode(error);
        }
        if (finallyCode) {
          this._currNode = node.finally = new Finally();
          this.code(finallyCode);
        }
        return this._endBlockNode(Catch, Finally);
      }
      // `throw` statement
      throw(error) {
        return this._leafNode(new Throw(error));
      }
      // start self-balancing block
      block(body, nodeCount) {
        this._blockStarts.push(this._nodes.length);
        if (body)
          this.code(body).endBlock(nodeCount);
        return this;
      }
      // end the current self-balancing block
      endBlock(nodeCount) {
        const len = this._blockStarts.pop();
        if (len === void 0)
          throw new Error("CodeGen: not in self-balancing block");
        const toClose = this._nodes.length - len;
        if (toClose < 0 || nodeCount !== void 0 && toClose !== nodeCount) {
          throw new Error(`CodeGen: wrong number of nodes: ${toClose} vs ${nodeCount} expected`);
        }
        this._nodes.length = len;
        return this;
      }
      // `function` heading (or definition if funcBody is passed)
      func(name, args = code_1.nil, async, funcBody) {
        this._blockNode(new Func(name, args, async));
        if (funcBody)
          this.code(funcBody).endFunc();
        return this;
      }
      // end function definition
      endFunc() {
        return this._endBlockNode(Func);
      }
      optimize(n = 1) {
        while (n-- > 0) {
          this._root.optimizeNodes();
          this._root.optimizeNames(this._root.names, this._constants);
        }
      }
      _leafNode(node) {
        this._currNode.nodes.push(node);
        return this;
      }
      _blockNode(node) {
        this._currNode.nodes.push(node);
        this._nodes.push(node);
      }
      _endBlockNode(N1, N2) {
        const n = this._currNode;
        if (n instanceof N1 || N2 && n instanceof N2) {
          this._nodes.pop();
          return this;
        }
        throw new Error(`CodeGen: not in block "${N2 ? `${N1.kind}/${N2.kind}` : N1.kind}"`);
      }
      _elseNode(node) {
        const n = this._currNode;
        if (!(n instanceof If)) {
          throw new Error('CodeGen: "else" without "if"');
        }
        this._currNode = n.else = node;
        return this;
      }
      get _root() {
        return this._nodes[0];
      }
      get _currNode() {
        const ns = this._nodes;
        return ns[ns.length - 1];
      }
      set _currNode(node) {
        const ns = this._nodes;
        ns[ns.length - 1] = node;
      }
    };
    exports.CodeGen = CodeGen;
    function addNames(names, from) {
      for (const n in from)
        names[n] = (names[n] || 0) + (from[n] || 0);
      return names;
    }
    function addExprNames(names, from) {
      return from instanceof code_1._CodeOrName ? addNames(names, from.names) : names;
    }
    function optimizeExpr(expr, names, constants3) {
      if (expr instanceof code_1.Name)
        return replaceName(expr);
      if (!canOptimize(expr))
        return expr;
      return new code_1._Code(expr._items.reduce((items, c) => {
        if (c instanceof code_1.Name)
          c = replaceName(c);
        if (c instanceof code_1._Code)
          items.push(...c._items);
        else
          items.push(c);
        return items;
      }, []));
      function replaceName(n) {
        const c = constants3[n.str];
        if (c === void 0 || names[n.str] !== 1)
          return n;
        delete names[n.str];
        return c;
      }
      function canOptimize(e) {
        return e instanceof code_1._Code && e._items.some((c) => c instanceof code_1.Name && names[c.str] === 1 && constants3[c.str] !== void 0);
      }
    }
    function subtractNames(names, from) {
      for (const n in from)
        names[n] = (names[n] || 0) - (from[n] || 0);
    }
    function not(x) {
      return typeof x == "boolean" || typeof x == "number" || x === null ? !x : (0, code_1._)`!${par(x)}`;
    }
    exports.not = not;
    var andCode = mappend(exports.operators.AND);
    function and(...args) {
      return args.reduce(andCode);
    }
    exports.and = and;
    var orCode = mappend(exports.operators.OR);
    function or(...args) {
      return args.reduce(orCode);
    }
    exports.or = or;
    function mappend(op) {
      return (x, y) => x === code_1.nil ? y : y === code_1.nil ? x : (0, code_1._)`${par(x)} ${op} ${par(y)}`;
    }
    function par(x) {
      return x instanceof code_1.Name ? x : (0, code_1._)`(${x})`;
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/util.js
var require_util = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/util.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.checkStrictMode = exports.getErrorPath = exports.Type = exports.useFunc = exports.setEvaluated = exports.evaluatedPropsToName = exports.mergeEvaluated = exports.eachItem = exports.unescapeJsonPointer = exports.escapeJsonPointer = exports.escapeFragment = exports.unescapeFragment = exports.schemaRefOrVal = exports.schemaHasRulesButRef = exports.schemaHasRules = exports.checkUnknownRules = exports.alwaysValidSchema = exports.toHash = void 0;
    var codegen_1 = require_codegen();
    var code_1 = require_code();
    function toHash(arr) {
      const hash = {};
      for (const item of arr)
        hash[item] = true;
      return hash;
    }
    exports.toHash = toHash;
    function alwaysValidSchema(it, schema) {
      if (typeof schema == "boolean")
        return schema;
      if (Object.keys(schema).length === 0)
        return true;
      checkUnknownRules(it, schema);
      return !schemaHasRules(schema, it.self.RULES.all);
    }
    exports.alwaysValidSchema = alwaysValidSchema;
    function checkUnknownRules(it, schema = it.schema) {
      const { opts, self } = it;
      if (!opts.strictSchema)
        return;
      if (typeof schema === "boolean")
        return;
      const rules = self.RULES.keywords;
      for (const key in schema) {
        if (!rules[key])
          checkStrictMode(it, `unknown keyword: "${key}"`);
      }
    }
    exports.checkUnknownRules = checkUnknownRules;
    function schemaHasRules(schema, rules) {
      if (typeof schema == "boolean")
        return !schema;
      for (const key in schema)
        if (rules[key])
          return true;
      return false;
    }
    exports.schemaHasRules = schemaHasRules;
    function schemaHasRulesButRef(schema, RULES) {
      if (typeof schema == "boolean")
        return !schema;
      for (const key in schema)
        if (key !== "$ref" && RULES.all[key])
          return true;
      return false;
    }
    exports.schemaHasRulesButRef = schemaHasRulesButRef;
    function schemaRefOrVal({ topSchemaRef, schemaPath }, schema, keyword, $data) {
      if (!$data) {
        if (typeof schema == "number" || typeof schema == "boolean")
          return schema;
        if (typeof schema == "string")
          return (0, codegen_1._)`${schema}`;
      }
      return (0, codegen_1._)`${topSchemaRef}${schemaPath}${(0, codegen_1.getProperty)(keyword)}`;
    }
    exports.schemaRefOrVal = schemaRefOrVal;
    function unescapeFragment(str) {
      return unescapeJsonPointer(decodeURIComponent(str));
    }
    exports.unescapeFragment = unescapeFragment;
    function escapeFragment(str) {
      return encodeURIComponent(escapeJsonPointer(str));
    }
    exports.escapeFragment = escapeFragment;
    function escapeJsonPointer(str) {
      if (typeof str == "number")
        return `${str}`;
      return str.replace(/~/g, "~0").replace(/\//g, "~1");
    }
    exports.escapeJsonPointer = escapeJsonPointer;
    function unescapeJsonPointer(str) {
      return str.replace(/~1/g, "/").replace(/~0/g, "~");
    }
    exports.unescapeJsonPointer = unescapeJsonPointer;
    function eachItem(xs, f) {
      if (Array.isArray(xs)) {
        for (const x of xs)
          f(x);
      } else {
        f(xs);
      }
    }
    exports.eachItem = eachItem;
    function makeMergeEvaluated({ mergeNames, mergeToName, mergeValues, resultToName }) {
      return (gen, from, to, toName) => {
        const res = to === void 0 ? from : to instanceof codegen_1.Name ? (from instanceof codegen_1.Name ? mergeNames(gen, from, to) : mergeToName(gen, from, to), to) : from instanceof codegen_1.Name ? (mergeToName(gen, to, from), from) : mergeValues(from, to);
        return toName === codegen_1.Name && !(res instanceof codegen_1.Name) ? resultToName(gen, res) : res;
      };
    }
    exports.mergeEvaluated = {
      props: makeMergeEvaluated({
        mergeNames: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true && ${from} !== undefined`, () => {
          gen.if((0, codegen_1._)`${from} === true`, () => gen.assign(to, true), () => gen.assign(to, (0, codegen_1._)`${to} || {}`).code((0, codegen_1._)`Object.assign(${to}, ${from})`));
        }),
        mergeToName: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true`, () => {
          if (from === true) {
            gen.assign(to, true);
          } else {
            gen.assign(to, (0, codegen_1._)`${to} || {}`);
            setEvaluated(gen, to, from);
          }
        }),
        mergeValues: (from, to) => from === true ? true : { ...from, ...to },
        resultToName: evaluatedPropsToName
      }),
      items: makeMergeEvaluated({
        mergeNames: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true && ${from} !== undefined`, () => gen.assign(to, (0, codegen_1._)`${from} === true ? true : ${to} > ${from} ? ${to} : ${from}`)),
        mergeToName: (gen, from, to) => gen.if((0, codegen_1._)`${to} !== true`, () => gen.assign(to, from === true ? true : (0, codegen_1._)`${to} > ${from} ? ${to} : ${from}`)),
        mergeValues: (from, to) => from === true ? true : Math.max(from, to),
        resultToName: (gen, items) => gen.var("items", items)
      })
    };
    function evaluatedPropsToName(gen, ps) {
      if (ps === true)
        return gen.var("props", true);
      const props = gen.var("props", (0, codegen_1._)`{}`);
      if (ps !== void 0)
        setEvaluated(gen, props, ps);
      return props;
    }
    exports.evaluatedPropsToName = evaluatedPropsToName;
    function setEvaluated(gen, props, ps) {
      Object.keys(ps).forEach((p) => gen.assign((0, codegen_1._)`${props}${(0, codegen_1.getProperty)(p)}`, true));
    }
    exports.setEvaluated = setEvaluated;
    var snippets = {};
    function useFunc(gen, f) {
      return gen.scopeValue("func", {
        ref: f,
        code: snippets[f.code] || (snippets[f.code] = new code_1._Code(f.code))
      });
    }
    exports.useFunc = useFunc;
    var Type;
    (function(Type2) {
      Type2[Type2["Num"] = 0] = "Num";
      Type2[Type2["Str"] = 1] = "Str";
    })(Type || (exports.Type = Type = {}));
    function getErrorPath(dataProp, dataPropType, jsPropertySyntax) {
      if (dataProp instanceof codegen_1.Name) {
        const isNumber = dataPropType === Type.Num;
        return jsPropertySyntax ? isNumber ? (0, codegen_1._)`"[" + ${dataProp} + "]"` : (0, codegen_1._)`"['" + ${dataProp} + "']"` : isNumber ? (0, codegen_1._)`"/" + ${dataProp}` : (0, codegen_1._)`"/" + ${dataProp}.replace(/~/g, "~0").replace(/\\//g, "~1")`;
      }
      return jsPropertySyntax ? (0, codegen_1.getProperty)(dataProp).toString() : "/" + escapeJsonPointer(dataProp);
    }
    exports.getErrorPath = getErrorPath;
    function checkStrictMode(it, msg, mode = it.opts.strictSchema) {
      if (!mode)
        return;
      msg = `strict mode: ${msg}`;
      if (mode === true)
        throw new Error(msg);
      it.self.logger.warn(msg);
    }
    exports.checkStrictMode = checkStrictMode;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/names.js
var require_names = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/names.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var names = {
      // validation function arguments
      data: new codegen_1.Name("data"),
      // data passed to validation function
      // args passed from referencing schema
      valCxt: new codegen_1.Name("valCxt"),
      // validation/data context - should not be used directly, it is destructured to the names below
      instancePath: new codegen_1.Name("instancePath"),
      parentData: new codegen_1.Name("parentData"),
      parentDataProperty: new codegen_1.Name("parentDataProperty"),
      rootData: new codegen_1.Name("rootData"),
      // root data - same as the data passed to the first/top validation function
      dynamicAnchors: new codegen_1.Name("dynamicAnchors"),
      // used to support recursiveRef and dynamicRef
      // function scoped variables
      vErrors: new codegen_1.Name("vErrors"),
      // null or array of validation errors
      errors: new codegen_1.Name("errors"),
      // counter of validation errors
      this: new codegen_1.Name("this"),
      // "globals"
      self: new codegen_1.Name("self"),
      scope: new codegen_1.Name("scope"),
      // JTD serialize/parse name for JSON string and position
      json: new codegen_1.Name("json"),
      jsonPos: new codegen_1.Name("jsonPos"),
      jsonLen: new codegen_1.Name("jsonLen"),
      jsonPart: new codegen_1.Name("jsonPart")
    };
    exports.default = names;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/errors.js
var require_errors2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/errors.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.extendErrors = exports.resetErrorsCount = exports.reportExtraError = exports.reportError = exports.keyword$DataError = exports.keywordError = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var names_1 = require_names();
    exports.keywordError = {
      message: ({ keyword }) => (0, codegen_1.str)`must pass "${keyword}" keyword validation`
    };
    exports.keyword$DataError = {
      message: ({ keyword, schemaType }) => schemaType ? (0, codegen_1.str)`"${keyword}" keyword must be ${schemaType} ($data)` : (0, codegen_1.str)`"${keyword}" keyword is invalid ($data)`
    };
    function reportError(cxt, error = exports.keywordError, errorPaths, overrideAllErrors) {
      const { it } = cxt;
      const { gen, compositeRule, allErrors } = it;
      const errObj = errorObjectCode(cxt, error, errorPaths);
      if (overrideAllErrors !== null && overrideAllErrors !== void 0 ? overrideAllErrors : compositeRule || allErrors) {
        addError(gen, errObj);
      } else {
        returnErrors(it, (0, codegen_1._)`[${errObj}]`);
      }
    }
    exports.reportError = reportError;
    function reportExtraError(cxt, error = exports.keywordError, errorPaths) {
      const { it } = cxt;
      const { gen, compositeRule, allErrors } = it;
      const errObj = errorObjectCode(cxt, error, errorPaths);
      addError(gen, errObj);
      if (!(compositeRule || allErrors)) {
        returnErrors(it, names_1.default.vErrors);
      }
    }
    exports.reportExtraError = reportExtraError;
    function resetErrorsCount(gen, errsCount) {
      gen.assign(names_1.default.errors, errsCount);
      gen.if((0, codegen_1._)`${names_1.default.vErrors} !== null`, () => gen.if(errsCount, () => gen.assign((0, codegen_1._)`${names_1.default.vErrors}.length`, errsCount), () => gen.assign(names_1.default.vErrors, null)));
    }
    exports.resetErrorsCount = resetErrorsCount;
    function extendErrors({ gen, keyword, schemaValue, data, errsCount, it }) {
      if (errsCount === void 0)
        throw new Error("ajv implementation error");
      const err = gen.name("err");
      gen.forRange("i", errsCount, names_1.default.errors, (i) => {
        gen.const(err, (0, codegen_1._)`${names_1.default.vErrors}[${i}]`);
        gen.if((0, codegen_1._)`${err}.instancePath === undefined`, () => gen.assign((0, codegen_1._)`${err}.instancePath`, (0, codegen_1.strConcat)(names_1.default.instancePath, it.errorPath)));
        gen.assign((0, codegen_1._)`${err}.schemaPath`, (0, codegen_1.str)`${it.errSchemaPath}/${keyword}`);
        if (it.opts.verbose) {
          gen.assign((0, codegen_1._)`${err}.schema`, schemaValue);
          gen.assign((0, codegen_1._)`${err}.data`, data);
        }
      });
    }
    exports.extendErrors = extendErrors;
    function addError(gen, errObj) {
      const err = gen.const("err", errObj);
      gen.if((0, codegen_1._)`${names_1.default.vErrors} === null`, () => gen.assign(names_1.default.vErrors, (0, codegen_1._)`[${err}]`), (0, codegen_1._)`${names_1.default.vErrors}.push(${err})`);
      gen.code((0, codegen_1._)`${names_1.default.errors}++`);
    }
    function returnErrors(it, errs) {
      const { gen, validateName, schemaEnv } = it;
      if (schemaEnv.$async) {
        gen.throw((0, codegen_1._)`new ${it.ValidationError}(${errs})`);
      } else {
        gen.assign((0, codegen_1._)`${validateName}.errors`, errs);
        gen.return(false);
      }
    }
    var E = {
      keyword: new codegen_1.Name("keyword"),
      schemaPath: new codegen_1.Name("schemaPath"),
      // also used in JTD errors
      params: new codegen_1.Name("params"),
      propertyName: new codegen_1.Name("propertyName"),
      message: new codegen_1.Name("message"),
      schema: new codegen_1.Name("schema"),
      parentSchema: new codegen_1.Name("parentSchema")
    };
    function errorObjectCode(cxt, error, errorPaths) {
      const { createErrors } = cxt.it;
      if (createErrors === false)
        return (0, codegen_1._)`{}`;
      return errorObject(cxt, error, errorPaths);
    }
    function errorObject(cxt, error, errorPaths = {}) {
      const { gen, it } = cxt;
      const keyValues = [
        errorInstancePath(it, errorPaths),
        errorSchemaPath(cxt, errorPaths)
      ];
      extraErrorProps(cxt, error, keyValues);
      return gen.object(...keyValues);
    }
    function errorInstancePath({ errorPath }, { instancePath }) {
      const instPath = instancePath ? (0, codegen_1.str)`${errorPath}${(0, util_1.getErrorPath)(instancePath, util_1.Type.Str)}` : errorPath;
      return [names_1.default.instancePath, (0, codegen_1.strConcat)(names_1.default.instancePath, instPath)];
    }
    function errorSchemaPath({ keyword, it: { errSchemaPath } }, { schemaPath, parentSchema }) {
      let schPath = parentSchema ? errSchemaPath : (0, codegen_1.str)`${errSchemaPath}/${keyword}`;
      if (schemaPath) {
        schPath = (0, codegen_1.str)`${schPath}${(0, util_1.getErrorPath)(schemaPath, util_1.Type.Str)}`;
      }
      return [E.schemaPath, schPath];
    }
    function extraErrorProps(cxt, { params, message }, keyValues) {
      const { keyword, data, schemaValue, it } = cxt;
      const { opts, propertyName, topSchemaRef, schemaPath } = it;
      keyValues.push([E.keyword, keyword], [E.params, typeof params == "function" ? params(cxt) : params || (0, codegen_1._)`{}`]);
      if (opts.messages) {
        keyValues.push([E.message, typeof message == "function" ? message(cxt) : message]);
      }
      if (opts.verbose) {
        keyValues.push([E.schema, schemaValue], [E.parentSchema, (0, codegen_1._)`${topSchemaRef}${schemaPath}`], [names_1.default.data, data]);
      }
      if (propertyName)
        keyValues.push([E.propertyName, propertyName]);
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/boolSchema.js
var require_boolSchema = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/boolSchema.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.boolOrEmptySchema = exports.topBoolOrEmptySchema = void 0;
    var errors_1 = require_errors2();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var boolError = {
      message: "boolean schema is false"
    };
    function topBoolOrEmptySchema(it) {
      const { gen, schema, validateName } = it;
      if (schema === false) {
        falseSchemaError(it, false);
      } else if (typeof schema == "object" && schema.$async === true) {
        gen.return(names_1.default.data);
      } else {
        gen.assign((0, codegen_1._)`${validateName}.errors`, null);
        gen.return(true);
      }
    }
    exports.topBoolOrEmptySchema = topBoolOrEmptySchema;
    function boolOrEmptySchema(it, valid) {
      const { gen, schema } = it;
      if (schema === false) {
        gen.var(valid, false);
        falseSchemaError(it);
      } else {
        gen.var(valid, true);
      }
    }
    exports.boolOrEmptySchema = boolOrEmptySchema;
    function falseSchemaError(it, overrideAllErrors) {
      const { gen, data } = it;
      const cxt = {
        gen,
        keyword: "false schema",
        data,
        schema: false,
        schemaCode: false,
        schemaValue: false,
        params: {},
        it
      };
      (0, errors_1.reportError)(cxt, boolError, void 0, overrideAllErrors);
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/rules.js
var require_rules = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/rules.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getRules = exports.isJSONType = void 0;
    var _jsonTypes = ["string", "number", "integer", "boolean", "null", "object", "array"];
    var jsonTypes = new Set(_jsonTypes);
    function isJSONType(x) {
      return typeof x == "string" && jsonTypes.has(x);
    }
    exports.isJSONType = isJSONType;
    function getRules() {
      const groups = {
        number: { type: "number", rules: [] },
        string: { type: "string", rules: [] },
        array: { type: "array", rules: [] },
        object: { type: "object", rules: [] }
      };
      return {
        types: { ...groups, integer: true, boolean: true, null: true },
        rules: [{ rules: [] }, groups.number, groups.string, groups.array, groups.object],
        post: { rules: [] },
        all: {},
        keywords: {}
      };
    }
    exports.getRules = getRules;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/applicability.js
var require_applicability = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/applicability.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.shouldUseRule = exports.shouldUseGroup = exports.schemaHasRulesForType = void 0;
    function schemaHasRulesForType({ schema, self }, type) {
      const group = self.RULES.types[type];
      return group && group !== true && shouldUseGroup(schema, group);
    }
    exports.schemaHasRulesForType = schemaHasRulesForType;
    function shouldUseGroup(schema, group) {
      return group.rules.some((rule) => shouldUseRule(schema, rule));
    }
    exports.shouldUseGroup = shouldUseGroup;
    function shouldUseRule(schema, rule) {
      var _a;
      return schema[rule.keyword] !== void 0 || ((_a = rule.definition.implements) === null || _a === void 0 ? void 0 : _a.some((kwd) => schema[kwd] !== void 0));
    }
    exports.shouldUseRule = shouldUseRule;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/dataType.js
var require_dataType = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/dataType.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.reportTypeError = exports.checkDataTypes = exports.checkDataType = exports.coerceAndCheckDataType = exports.getJSONTypes = exports.getSchemaTypes = exports.DataType = void 0;
    var rules_1 = require_rules();
    var applicability_1 = require_applicability();
    var errors_1 = require_errors2();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var DataType;
    (function(DataType2) {
      DataType2[DataType2["Correct"] = 0] = "Correct";
      DataType2[DataType2["Wrong"] = 1] = "Wrong";
    })(DataType || (exports.DataType = DataType = {}));
    function getSchemaTypes(schema) {
      const types = getJSONTypes(schema.type);
      const hasNull = types.includes("null");
      if (hasNull) {
        if (schema.nullable === false)
          throw new Error("type: null contradicts nullable: false");
      } else {
        if (!types.length && schema.nullable !== void 0) {
          throw new Error('"nullable" cannot be used without "type"');
        }
        if (schema.nullable === true)
          types.push("null");
      }
      return types;
    }
    exports.getSchemaTypes = getSchemaTypes;
    function getJSONTypes(ts) {
      const types = Array.isArray(ts) ? ts : ts ? [ts] : [];
      if (types.every(rules_1.isJSONType))
        return types;
      throw new Error("type must be JSONType or JSONType[]: " + types.join(","));
    }
    exports.getJSONTypes = getJSONTypes;
    function coerceAndCheckDataType(it, types) {
      const { gen, data, opts } = it;
      const coerceTo = coerceToTypes(types, opts.coerceTypes);
      const checkTypes = types.length > 0 && !(coerceTo.length === 0 && types.length === 1 && (0, applicability_1.schemaHasRulesForType)(it, types[0]));
      if (checkTypes) {
        const wrongType = checkDataTypes(types, data, opts.strictNumbers, DataType.Wrong);
        gen.if(wrongType, () => {
          if (coerceTo.length)
            coerceData(it, types, coerceTo);
          else
            reportTypeError(it);
        });
      }
      return checkTypes;
    }
    exports.coerceAndCheckDataType = coerceAndCheckDataType;
    var COERCIBLE = /* @__PURE__ */ new Set(["string", "number", "integer", "boolean", "null"]);
    function coerceToTypes(types, coerceTypes) {
      return coerceTypes ? types.filter((t) => COERCIBLE.has(t) || coerceTypes === "array" && t === "array") : [];
    }
    function coerceData(it, types, coerceTo) {
      const { gen, data, opts } = it;
      const dataType = gen.let("dataType", (0, codegen_1._)`typeof ${data}`);
      const coerced = gen.let("coerced", (0, codegen_1._)`undefined`);
      if (opts.coerceTypes === "array") {
        gen.if((0, codegen_1._)`${dataType} == 'object' && Array.isArray(${data}) && ${data}.length == 1`, () => gen.assign(data, (0, codegen_1._)`${data}[0]`).assign(dataType, (0, codegen_1._)`typeof ${data}`).if(checkDataTypes(types, data, opts.strictNumbers), () => gen.assign(coerced, data)));
      }
      gen.if((0, codegen_1._)`${coerced} !== undefined`);
      for (const t of coerceTo) {
        if (COERCIBLE.has(t) || t === "array" && opts.coerceTypes === "array") {
          coerceSpecificType(t);
        }
      }
      gen.else();
      reportTypeError(it);
      gen.endIf();
      gen.if((0, codegen_1._)`${coerced} !== undefined`, () => {
        gen.assign(data, coerced);
        assignParentData(it, coerced);
      });
      function coerceSpecificType(t) {
        switch (t) {
          case "string":
            gen.elseIf((0, codegen_1._)`${dataType} == "number" || ${dataType} == "boolean"`).assign(coerced, (0, codegen_1._)`"" + ${data}`).elseIf((0, codegen_1._)`${data} === null`).assign(coerced, (0, codegen_1._)`""`);
            return;
          case "number":
            gen.elseIf((0, codegen_1._)`${dataType} == "boolean" || ${data} === null
              || (${dataType} == "string" && ${data} && ${data} == +${data})`).assign(coerced, (0, codegen_1._)`+${data}`);
            return;
          case "integer":
            gen.elseIf((0, codegen_1._)`${dataType} === "boolean" || ${data} === null
              || (${dataType} === "string" && ${data} && ${data} == +${data} && !(${data} % 1))`).assign(coerced, (0, codegen_1._)`+${data}`);
            return;
          case "boolean":
            gen.elseIf((0, codegen_1._)`${data} === "false" || ${data} === 0 || ${data} === null`).assign(coerced, false).elseIf((0, codegen_1._)`${data} === "true" || ${data} === 1`).assign(coerced, true);
            return;
          case "null":
            gen.elseIf((0, codegen_1._)`${data} === "" || ${data} === 0 || ${data} === false`);
            gen.assign(coerced, null);
            return;
          case "array":
            gen.elseIf((0, codegen_1._)`${dataType} === "string" || ${dataType} === "number"
              || ${dataType} === "boolean" || ${data} === null`).assign(coerced, (0, codegen_1._)`[${data}]`);
        }
      }
    }
    function assignParentData({ gen, parentData, parentDataProperty }, expr) {
      gen.if((0, codegen_1._)`${parentData} !== undefined`, () => gen.assign((0, codegen_1._)`${parentData}[${parentDataProperty}]`, expr));
    }
    function checkDataType(dataType, data, strictNums, correct = DataType.Correct) {
      const EQ = correct === DataType.Correct ? codegen_1.operators.EQ : codegen_1.operators.NEQ;
      let cond;
      switch (dataType) {
        case "null":
          return (0, codegen_1._)`${data} ${EQ} null`;
        case "array":
          cond = (0, codegen_1._)`Array.isArray(${data})`;
          break;
        case "object":
          cond = (0, codegen_1._)`${data} && typeof ${data} == "object" && !Array.isArray(${data})`;
          break;
        case "integer":
          cond = numCond((0, codegen_1._)`!(${data} % 1) && !isNaN(${data})`);
          break;
        case "number":
          cond = numCond();
          break;
        default:
          return (0, codegen_1._)`typeof ${data} ${EQ} ${dataType}`;
      }
      return correct === DataType.Correct ? cond : (0, codegen_1.not)(cond);
      function numCond(_cond = codegen_1.nil) {
        return (0, codegen_1.and)((0, codegen_1._)`typeof ${data} == "number"`, _cond, strictNums ? (0, codegen_1._)`isFinite(${data})` : codegen_1.nil);
      }
    }
    exports.checkDataType = checkDataType;
    function checkDataTypes(dataTypes, data, strictNums, correct) {
      if (dataTypes.length === 1) {
        return checkDataType(dataTypes[0], data, strictNums, correct);
      }
      let cond;
      const types = (0, util_1.toHash)(dataTypes);
      if (types.array && types.object) {
        const notObj = (0, codegen_1._)`typeof ${data} != "object"`;
        cond = types.null ? notObj : (0, codegen_1._)`!${data} || ${notObj}`;
        delete types.null;
        delete types.array;
        delete types.object;
      } else {
        cond = codegen_1.nil;
      }
      if (types.number)
        delete types.integer;
      for (const t in types)
        cond = (0, codegen_1.and)(cond, checkDataType(t, data, strictNums, correct));
      return cond;
    }
    exports.checkDataTypes = checkDataTypes;
    var typeError = {
      message: ({ schema }) => `must be ${schema}`,
      params: ({ schema, schemaValue }) => typeof schema == "string" ? (0, codegen_1._)`{type: ${schema}}` : (0, codegen_1._)`{type: ${schemaValue}}`
    };
    function reportTypeError(it) {
      const cxt = getTypeErrorContext(it);
      (0, errors_1.reportError)(cxt, typeError);
    }
    exports.reportTypeError = reportTypeError;
    function getTypeErrorContext(it) {
      const { gen, data, schema } = it;
      const schemaCode = (0, util_1.schemaRefOrVal)(it, schema, "type");
      return {
        gen,
        keyword: "type",
        data,
        schema: schema.type,
        schemaCode,
        schemaValue: schemaCode,
        parentSchema: schema,
        params: {},
        it
      };
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/defaults.js
var require_defaults = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/defaults.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.assignDefaults = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    function assignDefaults(it, ty) {
      const { properties, items } = it.schema;
      if (ty === "object" && properties) {
        for (const key in properties) {
          assignDefault(it, key, properties[key].default);
        }
      } else if (ty === "array" && Array.isArray(items)) {
        items.forEach((sch, i) => assignDefault(it, i, sch.default));
      }
    }
    exports.assignDefaults = assignDefaults;
    function assignDefault(it, prop, defaultValue) {
      const { gen, compositeRule, data, opts } = it;
      if (defaultValue === void 0)
        return;
      const childData = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(prop)}`;
      if (compositeRule) {
        (0, util_1.checkStrictMode)(it, `default is ignored for: ${childData}`);
        return;
      }
      let condition = (0, codegen_1._)`${childData} === undefined`;
      if (opts.useDefaults === "empty") {
        condition = (0, codegen_1._)`${condition} || ${childData} === null || ${childData} === ""`;
      }
      gen.if(condition, (0, codegen_1._)`${childData} = ${(0, codegen_1.stringify)(defaultValue)}`);
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/code.js
var require_code2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/code.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateUnion = exports.validateArray = exports.usePattern = exports.callValidateCode = exports.schemaProperties = exports.allSchemaProperties = exports.noPropertyInData = exports.propertyInData = exports.isOwnProperty = exports.hasPropFunc = exports.reportMissingProp = exports.checkMissingProp = exports.checkReportMissingProp = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var names_1 = require_names();
    var util_2 = require_util();
    function checkReportMissingProp(cxt, prop) {
      const { gen, data, it } = cxt;
      gen.if(noPropertyInData(gen, data, prop, it.opts.ownProperties), () => {
        cxt.setParams({ missingProperty: (0, codegen_1._)`${prop}` }, true);
        cxt.error();
      });
    }
    exports.checkReportMissingProp = checkReportMissingProp;
    function checkMissingProp({ gen, data, it: { opts } }, properties, missing) {
      return (0, codegen_1.or)(...properties.map((prop) => (0, codegen_1.and)(noPropertyInData(gen, data, prop, opts.ownProperties), (0, codegen_1._)`${missing} = ${prop}`)));
    }
    exports.checkMissingProp = checkMissingProp;
    function reportMissingProp(cxt, missing) {
      cxt.setParams({ missingProperty: missing }, true);
      cxt.error();
    }
    exports.reportMissingProp = reportMissingProp;
    function hasPropFunc(gen) {
      return gen.scopeValue("func", {
        // eslint-disable-next-line @typescript-eslint/unbound-method
        ref: Object.prototype.hasOwnProperty,
        code: (0, codegen_1._)`Object.prototype.hasOwnProperty`
      });
    }
    exports.hasPropFunc = hasPropFunc;
    function isOwnProperty(gen, data, property) {
      return (0, codegen_1._)`${hasPropFunc(gen)}.call(${data}, ${property})`;
    }
    exports.isOwnProperty = isOwnProperty;
    function propertyInData(gen, data, property, ownProperties) {
      const cond = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(property)} !== undefined`;
      return ownProperties ? (0, codegen_1._)`${cond} && ${isOwnProperty(gen, data, property)}` : cond;
    }
    exports.propertyInData = propertyInData;
    function noPropertyInData(gen, data, property, ownProperties) {
      const cond = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(property)} === undefined`;
      return ownProperties ? (0, codegen_1.or)(cond, (0, codegen_1.not)(isOwnProperty(gen, data, property))) : cond;
    }
    exports.noPropertyInData = noPropertyInData;
    function allSchemaProperties(schemaMap) {
      return schemaMap ? Object.keys(schemaMap).filter((p) => p !== "__proto__") : [];
    }
    exports.allSchemaProperties = allSchemaProperties;
    function schemaProperties(it, schemaMap) {
      return allSchemaProperties(schemaMap).filter((p) => !(0, util_1.alwaysValidSchema)(it, schemaMap[p]));
    }
    exports.schemaProperties = schemaProperties;
    function callValidateCode({ schemaCode, data, it: { gen, topSchemaRef, schemaPath, errorPath }, it }, func, context, passSchema) {
      const dataAndSchema = passSchema ? (0, codegen_1._)`${schemaCode}, ${data}, ${topSchemaRef}${schemaPath}` : data;
      const valCxt = [
        [names_1.default.instancePath, (0, codegen_1.strConcat)(names_1.default.instancePath, errorPath)],
        [names_1.default.parentData, it.parentData],
        [names_1.default.parentDataProperty, it.parentDataProperty],
        [names_1.default.rootData, names_1.default.rootData]
      ];
      if (it.opts.dynamicRef)
        valCxt.push([names_1.default.dynamicAnchors, names_1.default.dynamicAnchors]);
      const args = (0, codegen_1._)`${dataAndSchema}, ${gen.object(...valCxt)}`;
      return context !== codegen_1.nil ? (0, codegen_1._)`${func}.call(${context}, ${args})` : (0, codegen_1._)`${func}(${args})`;
    }
    exports.callValidateCode = callValidateCode;
    var newRegExp = (0, codegen_1._)`new RegExp`;
    function usePattern({ gen, it: { opts } }, pattern) {
      const u = opts.unicodeRegExp ? "u" : "";
      const { regExp } = opts.code;
      const rx = regExp(pattern, u);
      return gen.scopeValue("pattern", {
        key: rx.toString(),
        ref: rx,
        code: (0, codegen_1._)`${regExp.code === "new RegExp" ? newRegExp : (0, util_2.useFunc)(gen, regExp)}(${pattern}, ${u})`
      });
    }
    exports.usePattern = usePattern;
    function validateArray(cxt) {
      const { gen, data, keyword, it } = cxt;
      const valid = gen.name("valid");
      if (it.allErrors) {
        const validArr = gen.let("valid", true);
        validateItems(() => gen.assign(validArr, false));
        return validArr;
      }
      gen.var(valid, true);
      validateItems(() => gen.break());
      return valid;
      function validateItems(notValid) {
        const len = gen.const("len", (0, codegen_1._)`${data}.length`);
        gen.forRange("i", 0, len, (i) => {
          cxt.subschema({
            keyword,
            dataProp: i,
            dataPropType: util_1.Type.Num
          }, valid);
          gen.if((0, codegen_1.not)(valid), notValid);
        });
      }
    }
    exports.validateArray = validateArray;
    function validateUnion(cxt) {
      const { gen, schema, keyword, it } = cxt;
      if (!Array.isArray(schema))
        throw new Error("ajv implementation error");
      const alwaysValid = schema.some((sch) => (0, util_1.alwaysValidSchema)(it, sch));
      if (alwaysValid && !it.opts.unevaluated)
        return;
      const valid = gen.let("valid", false);
      const schValid = gen.name("_valid");
      gen.block(() => schema.forEach((_sch, i) => {
        const schCxt = cxt.subschema({
          keyword,
          schemaProp: i,
          compositeRule: true
        }, schValid);
        gen.assign(valid, (0, codegen_1._)`${valid} || ${schValid}`);
        const merged = cxt.mergeValidEvaluated(schCxt, schValid);
        if (!merged)
          gen.if((0, codegen_1.not)(valid));
      }));
      cxt.result(valid, () => cxt.reset(), () => cxt.error(true));
    }
    exports.validateUnion = validateUnion;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/keyword.js
var require_keyword = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/keyword.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateKeywordUsage = exports.validSchemaType = exports.funcKeywordCode = exports.macroKeywordCode = void 0;
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var code_1 = require_code2();
    var errors_1 = require_errors2();
    function macroKeywordCode(cxt, def) {
      const { gen, keyword, schema, parentSchema, it } = cxt;
      const macroSchema = def.macro.call(it.self, schema, parentSchema, it);
      const schemaRef = useKeyword(gen, keyword, macroSchema);
      if (it.opts.validateSchema !== false)
        it.self.validateSchema(macroSchema, true);
      const valid = gen.name("valid");
      cxt.subschema({
        schema: macroSchema,
        schemaPath: codegen_1.nil,
        errSchemaPath: `${it.errSchemaPath}/${keyword}`,
        topSchemaRef: schemaRef,
        compositeRule: true
      }, valid);
      cxt.pass(valid, () => cxt.error(true));
    }
    exports.macroKeywordCode = macroKeywordCode;
    function funcKeywordCode(cxt, def) {
      var _a;
      const { gen, keyword, schema, parentSchema, $data, it } = cxt;
      checkAsyncKeyword(it, def);
      const validate = !$data && def.compile ? def.compile.call(it.self, schema, parentSchema, it) : def.validate;
      const validateRef = useKeyword(gen, keyword, validate);
      const valid = gen.let("valid");
      cxt.block$data(valid, validateKeyword);
      cxt.ok((_a = def.valid) !== null && _a !== void 0 ? _a : valid);
      function validateKeyword() {
        if (def.errors === false) {
          assignValid();
          if (def.modifying)
            modifyData(cxt);
          reportErrs(() => cxt.error());
        } else {
          const ruleErrs = def.async ? validateAsync() : validateSync();
          if (def.modifying)
            modifyData(cxt);
          reportErrs(() => addErrs(cxt, ruleErrs));
        }
      }
      function validateAsync() {
        const ruleErrs = gen.let("ruleErrs", null);
        gen.try(() => assignValid((0, codegen_1._)`await `), (e) => gen.assign(valid, false).if((0, codegen_1._)`${e} instanceof ${it.ValidationError}`, () => gen.assign(ruleErrs, (0, codegen_1._)`${e}.errors`), () => gen.throw(e)));
        return ruleErrs;
      }
      function validateSync() {
        const validateErrs = (0, codegen_1._)`${validateRef}.errors`;
        gen.assign(validateErrs, null);
        assignValid(codegen_1.nil);
        return validateErrs;
      }
      function assignValid(_await = def.async ? (0, codegen_1._)`await ` : codegen_1.nil) {
        const passCxt = it.opts.passContext ? names_1.default.this : names_1.default.self;
        const passSchema = !("compile" in def && !$data || def.schema === false);
        gen.assign(valid, (0, codegen_1._)`${_await}${(0, code_1.callValidateCode)(cxt, validateRef, passCxt, passSchema)}`, def.modifying);
      }
      function reportErrs(errors) {
        var _a2;
        gen.if((0, codegen_1.not)((_a2 = def.valid) !== null && _a2 !== void 0 ? _a2 : valid), errors);
      }
    }
    exports.funcKeywordCode = funcKeywordCode;
    function modifyData(cxt) {
      const { gen, data, it } = cxt;
      gen.if(it.parentData, () => gen.assign(data, (0, codegen_1._)`${it.parentData}[${it.parentDataProperty}]`));
    }
    function addErrs(cxt, errs) {
      const { gen } = cxt;
      gen.if((0, codegen_1._)`Array.isArray(${errs})`, () => {
        gen.assign(names_1.default.vErrors, (0, codegen_1._)`${names_1.default.vErrors} === null ? ${errs} : ${names_1.default.vErrors}.concat(${errs})`).assign(names_1.default.errors, (0, codegen_1._)`${names_1.default.vErrors}.length`);
        (0, errors_1.extendErrors)(cxt);
      }, () => cxt.error());
    }
    function checkAsyncKeyword({ schemaEnv }, def) {
      if (def.async && !schemaEnv.$async)
        throw new Error("async keyword in sync schema");
    }
    function useKeyword(gen, keyword, result) {
      if (result === void 0)
        throw new Error(`keyword "${keyword}" failed to compile`);
      return gen.scopeValue("keyword", typeof result == "function" ? { ref: result } : { ref: result, code: (0, codegen_1.stringify)(result) });
    }
    function validSchemaType(schema, schemaType, allowUndefined = false) {
      return !schemaType.length || schemaType.some((st) => st === "array" ? Array.isArray(schema) : st === "object" ? schema && typeof schema == "object" && !Array.isArray(schema) : typeof schema == st || allowUndefined && typeof schema == "undefined");
    }
    exports.validSchemaType = validSchemaType;
    function validateKeywordUsage({ schema, opts, self, errSchemaPath }, def, keyword) {
      if (Array.isArray(def.keyword) ? !def.keyword.includes(keyword) : def.keyword !== keyword) {
        throw new Error("ajv implementation error");
      }
      const deps = def.dependencies;
      if (deps === null || deps === void 0 ? void 0 : deps.some((kwd) => !Object.prototype.hasOwnProperty.call(schema, kwd))) {
        throw new Error(`parent schema must have dependencies of ${keyword}: ${deps.join(",")}`);
      }
      if (def.validateSchema) {
        const valid = def.validateSchema(schema[keyword]);
        if (!valid) {
          const msg = `keyword "${keyword}" value is invalid at path "${errSchemaPath}": ` + self.errorsText(def.validateSchema.errors);
          if (opts.validateSchema === "log")
            self.logger.error(msg);
          else
            throw new Error(msg);
        }
      }
    }
    exports.validateKeywordUsage = validateKeywordUsage;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/subschema.js
var require_subschema = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/subschema.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.extendSubschemaMode = exports.extendSubschemaData = exports.getSubschema = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    function getSubschema(it, { keyword, schemaProp, schema, schemaPath, errSchemaPath, topSchemaRef }) {
      if (keyword !== void 0 && schema !== void 0) {
        throw new Error('both "keyword" and "schema" passed, only one allowed');
      }
      if (keyword !== void 0) {
        const sch = it.schema[keyword];
        return schemaProp === void 0 ? {
          schema: sch,
          schemaPath: (0, codegen_1._)`${it.schemaPath}${(0, codegen_1.getProperty)(keyword)}`,
          errSchemaPath: `${it.errSchemaPath}/${keyword}`
        } : {
          schema: sch[schemaProp],
          schemaPath: (0, codegen_1._)`${it.schemaPath}${(0, codegen_1.getProperty)(keyword)}${(0, codegen_1.getProperty)(schemaProp)}`,
          errSchemaPath: `${it.errSchemaPath}/${keyword}/${(0, util_1.escapeFragment)(schemaProp)}`
        };
      }
      if (schema !== void 0) {
        if (schemaPath === void 0 || errSchemaPath === void 0 || topSchemaRef === void 0) {
          throw new Error('"schemaPath", "errSchemaPath" and "topSchemaRef" are required with "schema"');
        }
        return {
          schema,
          schemaPath,
          topSchemaRef,
          errSchemaPath
        };
      }
      throw new Error('either "keyword" or "schema" must be passed');
    }
    exports.getSubschema = getSubschema;
    function extendSubschemaData(subschema, it, { dataProp, dataPropType: dpType, data, dataTypes, propertyName }) {
      if (data !== void 0 && dataProp !== void 0) {
        throw new Error('both "data" and "dataProp" passed, only one allowed');
      }
      const { gen } = it;
      if (dataProp !== void 0) {
        const { errorPath, dataPathArr, opts } = it;
        const nextData = gen.let("data", (0, codegen_1._)`${it.data}${(0, codegen_1.getProperty)(dataProp)}`, true);
        dataContextProps(nextData);
        subschema.errorPath = (0, codegen_1.str)`${errorPath}${(0, util_1.getErrorPath)(dataProp, dpType, opts.jsPropertySyntax)}`;
        subschema.parentDataProperty = (0, codegen_1._)`${dataProp}`;
        subschema.dataPathArr = [...dataPathArr, subschema.parentDataProperty];
      }
      if (data !== void 0) {
        const nextData = data instanceof codegen_1.Name ? data : gen.let("data", data, true);
        dataContextProps(nextData);
        if (propertyName !== void 0)
          subschema.propertyName = propertyName;
      }
      if (dataTypes)
        subschema.dataTypes = dataTypes;
      function dataContextProps(_nextData) {
        subschema.data = _nextData;
        subschema.dataLevel = it.dataLevel + 1;
        subschema.dataTypes = [];
        it.definedProperties = /* @__PURE__ */ new Set();
        subschema.parentData = it.data;
        subschema.dataNames = [...it.dataNames, _nextData];
      }
    }
    exports.extendSubschemaData = extendSubschemaData;
    function extendSubschemaMode(subschema, { jtdDiscriminator, jtdMetadata, compositeRule, createErrors, allErrors }) {
      if (compositeRule !== void 0)
        subschema.compositeRule = compositeRule;
      if (createErrors !== void 0)
        subschema.createErrors = createErrors;
      if (allErrors !== void 0)
        subschema.allErrors = allErrors;
      subschema.jtdDiscriminator = jtdDiscriminator;
      subschema.jtdMetadata = jtdMetadata;
    }
    exports.extendSubschemaMode = extendSubschemaMode;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-deep-equal/index.js
var require_fast_deep_equal = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-deep-equal/index.js"(exports, module) {
    "use strict";
    module.exports = function equal(a, b) {
      if (a === b) return true;
      if (a && b && typeof a == "object" && typeof b == "object") {
        if (a.constructor !== b.constructor) return false;
        var length, i, keys;
        if (Array.isArray(a)) {
          length = a.length;
          if (length != b.length) return false;
          for (i = length; i-- !== 0; )
            if (!equal(a[i], b[i])) return false;
          return true;
        }
        if (a.constructor === RegExp) return a.source === b.source && a.flags === b.flags;
        if (a.valueOf !== Object.prototype.valueOf) return a.valueOf() === b.valueOf();
        if (a.toString !== Object.prototype.toString) return a.toString() === b.toString();
        keys = Object.keys(a);
        length = keys.length;
        if (length !== Object.keys(b).length) return false;
        for (i = length; i-- !== 0; )
          if (!Object.prototype.hasOwnProperty.call(b, keys[i])) return false;
        for (i = length; i-- !== 0; ) {
          var key = keys[i];
          if (!equal(a[key], b[key])) return false;
        }
        return true;
      }
      return a !== a && b !== b;
    };
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/json-schema-traverse/index.js
var require_json_schema_traverse = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/json-schema-traverse/index.js"(exports, module) {
    "use strict";
    var traverse = module.exports = function(schema, opts, cb) {
      if (typeof opts == "function") {
        cb = opts;
        opts = {};
      }
      cb = opts.cb || cb;
      var pre = typeof cb == "function" ? cb : cb.pre || function() {
      };
      var post = cb.post || function() {
      };
      _traverse(opts, pre, post, schema, "", schema);
    };
    traverse.keywords = {
      additionalItems: true,
      items: true,
      contains: true,
      additionalProperties: true,
      propertyNames: true,
      not: true,
      if: true,
      then: true,
      else: true
    };
    traverse.arrayKeywords = {
      items: true,
      allOf: true,
      anyOf: true,
      oneOf: true
    };
    traverse.propsKeywords = {
      $defs: true,
      definitions: true,
      properties: true,
      patternProperties: true,
      dependencies: true
    };
    traverse.skipKeywords = {
      default: true,
      enum: true,
      const: true,
      required: true,
      maximum: true,
      minimum: true,
      exclusiveMaximum: true,
      exclusiveMinimum: true,
      multipleOf: true,
      maxLength: true,
      minLength: true,
      pattern: true,
      format: true,
      maxItems: true,
      minItems: true,
      uniqueItems: true,
      maxProperties: true,
      minProperties: true
    };
    function _traverse(opts, pre, post, schema, jsonPtr, rootSchema, parentJsonPtr, parentKeyword, parentSchema, keyIndex) {
      if (schema && typeof schema == "object" && !Array.isArray(schema)) {
        pre(schema, jsonPtr, rootSchema, parentJsonPtr, parentKeyword, parentSchema, keyIndex);
        for (var key in schema) {
          var sch = schema[key];
          if (Array.isArray(sch)) {
            if (key in traverse.arrayKeywords) {
              for (var i = 0; i < sch.length; i++)
                _traverse(opts, pre, post, sch[i], jsonPtr + "/" + key + "/" + i, rootSchema, jsonPtr, key, schema, i);
            }
          } else if (key in traverse.propsKeywords) {
            if (sch && typeof sch == "object") {
              for (var prop in sch)
                _traverse(opts, pre, post, sch[prop], jsonPtr + "/" + key + "/" + escapeJsonPtr(prop), rootSchema, jsonPtr, key, schema, prop);
            }
          } else if (key in traverse.keywords || opts.allKeys && !(key in traverse.skipKeywords)) {
            _traverse(opts, pre, post, sch, jsonPtr + "/" + key, rootSchema, jsonPtr, key, schema);
          }
        }
        post(schema, jsonPtr, rootSchema, parentJsonPtr, parentKeyword, parentSchema, keyIndex);
      }
    }
    function escapeJsonPtr(str) {
      return str.replace(/~/g, "~0").replace(/\//g, "~1");
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/resolve.js
var require_resolve = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/resolve.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getSchemaRefs = exports.resolveUrl = exports.normalizeId = exports._getFullPath = exports.getFullPath = exports.inlineRef = void 0;
    var util_1 = require_util();
    var equal = require_fast_deep_equal();
    var traverse = require_json_schema_traverse();
    var SIMPLE_INLINED = /* @__PURE__ */ new Set([
      "type",
      "format",
      "pattern",
      "maxLength",
      "minLength",
      "maxProperties",
      "minProperties",
      "maxItems",
      "minItems",
      "maximum",
      "minimum",
      "uniqueItems",
      "multipleOf",
      "required",
      "enum",
      "const"
    ]);
    function inlineRef(schema, limit = true) {
      if (typeof schema == "boolean")
        return true;
      if (limit === true)
        return !hasRef(schema);
      if (!limit)
        return false;
      return countKeys(schema) <= limit;
    }
    exports.inlineRef = inlineRef;
    var REF_KEYWORDS = /* @__PURE__ */ new Set([
      "$ref",
      "$recursiveRef",
      "$recursiveAnchor",
      "$dynamicRef",
      "$dynamicAnchor"
    ]);
    function hasRef(schema) {
      for (const key in schema) {
        if (REF_KEYWORDS.has(key))
          return true;
        const sch = schema[key];
        if (Array.isArray(sch) && sch.some(hasRef))
          return true;
        if (typeof sch == "object" && hasRef(sch))
          return true;
      }
      return false;
    }
    function countKeys(schema) {
      let count = 0;
      for (const key in schema) {
        if (key === "$ref")
          return Infinity;
        count++;
        if (SIMPLE_INLINED.has(key))
          continue;
        if (typeof schema[key] == "object") {
          (0, util_1.eachItem)(schema[key], (sch) => count += countKeys(sch));
        }
        if (count === Infinity)
          return Infinity;
      }
      return count;
    }
    function getFullPath(resolver, id = "", normalize) {
      if (normalize !== false)
        id = normalizeId(id);
      const p = resolver.parse(id);
      return _getFullPath(resolver, p);
    }
    exports.getFullPath = getFullPath;
    function _getFullPath(resolver, p) {
      const serialized = resolver.serialize(p);
      return serialized.split("#")[0] + "#";
    }
    exports._getFullPath = _getFullPath;
    var TRAILING_SLASH_HASH = /#\/?$/;
    function normalizeId(id) {
      return id ? id.replace(TRAILING_SLASH_HASH, "") : "";
    }
    exports.normalizeId = normalizeId;
    function resolveUrl(resolver, baseId, id) {
      id = normalizeId(id);
      return resolver.resolve(baseId, id);
    }
    exports.resolveUrl = resolveUrl;
    var ANCHOR = /^[a-z_][-a-z0-9._]*$/i;
    function getSchemaRefs(schema, baseId) {
      if (typeof schema == "boolean")
        return {};
      const { schemaId, uriResolver } = this.opts;
      const schId = normalizeId(schema[schemaId] || baseId);
      const baseIds = { "": schId };
      const pathPrefix = getFullPath(uriResolver, schId, false);
      const localRefs = {};
      const schemaRefs = /* @__PURE__ */ new Set();
      traverse(schema, { allKeys: true }, (sch, jsonPtr, _, parentJsonPtr) => {
        if (parentJsonPtr === void 0)
          return;
        const fullPath = pathPrefix + jsonPtr;
        let innerBaseId = baseIds[parentJsonPtr];
        if (typeof sch[schemaId] == "string")
          innerBaseId = addRef.call(this, sch[schemaId]);
        addAnchor.call(this, sch.$anchor);
        addAnchor.call(this, sch.$dynamicAnchor);
        baseIds[jsonPtr] = innerBaseId;
        function addRef(ref) {
          const _resolve = this.opts.uriResolver.resolve;
          ref = normalizeId(innerBaseId ? _resolve(innerBaseId, ref) : ref);
          if (schemaRefs.has(ref))
            throw ambiguos(ref);
          schemaRefs.add(ref);
          let schOrRef = this.refs[ref];
          if (typeof schOrRef == "string")
            schOrRef = this.refs[schOrRef];
          if (typeof schOrRef == "object") {
            checkAmbiguosRef(sch, schOrRef.schema, ref);
          } else if (ref !== normalizeId(fullPath)) {
            if (ref[0] === "#") {
              checkAmbiguosRef(sch, localRefs[ref], ref);
              localRefs[ref] = sch;
            } else {
              this.refs[ref] = fullPath;
            }
          }
          return ref;
        }
        function addAnchor(anchor) {
          if (typeof anchor == "string") {
            if (!ANCHOR.test(anchor))
              throw new Error(`invalid anchor "${anchor}"`);
            addRef.call(this, `#${anchor}`);
          }
        }
      });
      return localRefs;
      function checkAmbiguosRef(sch1, sch2, ref) {
        if (sch2 !== void 0 && !equal(sch1, sch2))
          throw ambiguos(ref);
      }
      function ambiguos(ref) {
        return new Error(`reference "${ref}" resolves to more than one schema`);
      }
    }
    exports.getSchemaRefs = getSchemaRefs;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/index.js
var require_validate = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/validate/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.getData = exports.KeywordCxt = exports.validateFunctionCode = void 0;
    var boolSchema_1 = require_boolSchema();
    var dataType_1 = require_dataType();
    var applicability_1 = require_applicability();
    var dataType_2 = require_dataType();
    var defaults_1 = require_defaults();
    var keyword_1 = require_keyword();
    var subschema_1 = require_subschema();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var resolve_1 = require_resolve();
    var util_1 = require_util();
    var errors_1 = require_errors2();
    function validateFunctionCode(it) {
      if (isSchemaObj(it)) {
        checkKeywords(it);
        if (schemaCxtHasRules(it)) {
          topSchemaObjCode(it);
          return;
        }
      }
      validateFunction(it, () => (0, boolSchema_1.topBoolOrEmptySchema)(it));
    }
    exports.validateFunctionCode = validateFunctionCode;
    function validateFunction({ gen, validateName, schema, schemaEnv, opts }, body) {
      if (opts.code.es5) {
        gen.func(validateName, (0, codegen_1._)`${names_1.default.data}, ${names_1.default.valCxt}`, schemaEnv.$async, () => {
          gen.code((0, codegen_1._)`"use strict"; ${funcSourceUrl(schema, opts)}`);
          destructureValCxtES5(gen, opts);
          gen.code(body);
        });
      } else {
        gen.func(validateName, (0, codegen_1._)`${names_1.default.data}, ${destructureValCxt(opts)}`, schemaEnv.$async, () => gen.code(funcSourceUrl(schema, opts)).code(body));
      }
    }
    function destructureValCxt(opts) {
      return (0, codegen_1._)`{${names_1.default.instancePath}="", ${names_1.default.parentData}, ${names_1.default.parentDataProperty}, ${names_1.default.rootData}=${names_1.default.data}${opts.dynamicRef ? (0, codegen_1._)`, ${names_1.default.dynamicAnchors}={}` : codegen_1.nil}}={}`;
    }
    function destructureValCxtES5(gen, opts) {
      gen.if(names_1.default.valCxt, () => {
        gen.var(names_1.default.instancePath, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.instancePath}`);
        gen.var(names_1.default.parentData, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.parentData}`);
        gen.var(names_1.default.parentDataProperty, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.parentDataProperty}`);
        gen.var(names_1.default.rootData, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.rootData}`);
        if (opts.dynamicRef)
          gen.var(names_1.default.dynamicAnchors, (0, codegen_1._)`${names_1.default.valCxt}.${names_1.default.dynamicAnchors}`);
      }, () => {
        gen.var(names_1.default.instancePath, (0, codegen_1._)`""`);
        gen.var(names_1.default.parentData, (0, codegen_1._)`undefined`);
        gen.var(names_1.default.parentDataProperty, (0, codegen_1._)`undefined`);
        gen.var(names_1.default.rootData, names_1.default.data);
        if (opts.dynamicRef)
          gen.var(names_1.default.dynamicAnchors, (0, codegen_1._)`{}`);
      });
    }
    function topSchemaObjCode(it) {
      const { schema, opts, gen } = it;
      validateFunction(it, () => {
        if (opts.$comment && schema.$comment)
          commentKeyword(it);
        checkNoDefault(it);
        gen.let(names_1.default.vErrors, null);
        gen.let(names_1.default.errors, 0);
        if (opts.unevaluated)
          resetEvaluated(it);
        typeAndKeywords(it);
        returnResults(it);
      });
      return;
    }
    function resetEvaluated(it) {
      const { gen, validateName } = it;
      it.evaluated = gen.const("evaluated", (0, codegen_1._)`${validateName}.evaluated`);
      gen.if((0, codegen_1._)`${it.evaluated}.dynamicProps`, () => gen.assign((0, codegen_1._)`${it.evaluated}.props`, (0, codegen_1._)`undefined`));
      gen.if((0, codegen_1._)`${it.evaluated}.dynamicItems`, () => gen.assign((0, codegen_1._)`${it.evaluated}.items`, (0, codegen_1._)`undefined`));
    }
    function funcSourceUrl(schema, opts) {
      const schId = typeof schema == "object" && schema[opts.schemaId];
      return schId && (opts.code.source || opts.code.process) ? (0, codegen_1._)`/*# sourceURL=${schId} */` : codegen_1.nil;
    }
    function subschemaCode(it, valid) {
      if (isSchemaObj(it)) {
        checkKeywords(it);
        if (schemaCxtHasRules(it)) {
          subSchemaObjCode(it, valid);
          return;
        }
      }
      (0, boolSchema_1.boolOrEmptySchema)(it, valid);
    }
    function schemaCxtHasRules({ schema, self }) {
      if (typeof schema == "boolean")
        return !schema;
      for (const key in schema)
        if (self.RULES.all[key])
          return true;
      return false;
    }
    function isSchemaObj(it) {
      return typeof it.schema != "boolean";
    }
    function subSchemaObjCode(it, valid) {
      const { schema, gen, opts } = it;
      if (opts.$comment && schema.$comment)
        commentKeyword(it);
      updateContext(it);
      checkAsyncSchema(it);
      const errsCount = gen.const("_errs", names_1.default.errors);
      typeAndKeywords(it, errsCount);
      gen.var(valid, (0, codegen_1._)`${errsCount} === ${names_1.default.errors}`);
    }
    function checkKeywords(it) {
      (0, util_1.checkUnknownRules)(it);
      checkRefsAndKeywords(it);
    }
    function typeAndKeywords(it, errsCount) {
      if (it.opts.jtd)
        return schemaKeywords(it, [], false, errsCount);
      const types = (0, dataType_1.getSchemaTypes)(it.schema);
      const checkedTypes = (0, dataType_1.coerceAndCheckDataType)(it, types);
      schemaKeywords(it, types, !checkedTypes, errsCount);
    }
    function checkRefsAndKeywords(it) {
      const { schema, errSchemaPath, opts, self } = it;
      if (schema.$ref && opts.ignoreKeywordsWithRef && (0, util_1.schemaHasRulesButRef)(schema, self.RULES)) {
        self.logger.warn(`$ref: keywords ignored in schema at path "${errSchemaPath}"`);
      }
    }
    function checkNoDefault(it) {
      const { schema, opts } = it;
      if (schema.default !== void 0 && opts.useDefaults && opts.strictSchema) {
        (0, util_1.checkStrictMode)(it, "default is ignored in the schema root");
      }
    }
    function updateContext(it) {
      const schId = it.schema[it.opts.schemaId];
      if (schId)
        it.baseId = (0, resolve_1.resolveUrl)(it.opts.uriResolver, it.baseId, schId);
    }
    function checkAsyncSchema(it) {
      if (it.schema.$async && !it.schemaEnv.$async)
        throw new Error("async schema in sync schema");
    }
    function commentKeyword({ gen, schemaEnv, schema, errSchemaPath, opts }) {
      const msg = schema.$comment;
      if (opts.$comment === true) {
        gen.code((0, codegen_1._)`${names_1.default.self}.logger.log(${msg})`);
      } else if (typeof opts.$comment == "function") {
        const schemaPath = (0, codegen_1.str)`${errSchemaPath}/$comment`;
        const rootName = gen.scopeValue("root", { ref: schemaEnv.root });
        gen.code((0, codegen_1._)`${names_1.default.self}.opts.$comment(${msg}, ${schemaPath}, ${rootName}.schema)`);
      }
    }
    function returnResults(it) {
      const { gen, schemaEnv, validateName, ValidationError, opts } = it;
      if (schemaEnv.$async) {
        gen.if((0, codegen_1._)`${names_1.default.errors} === 0`, () => gen.return(names_1.default.data), () => gen.throw((0, codegen_1._)`new ${ValidationError}(${names_1.default.vErrors})`));
      } else {
        gen.assign((0, codegen_1._)`${validateName}.errors`, names_1.default.vErrors);
        if (opts.unevaluated)
          assignEvaluated(it);
        gen.return((0, codegen_1._)`${names_1.default.errors} === 0`);
      }
    }
    function assignEvaluated({ gen, evaluated, props, items }) {
      if (props instanceof codegen_1.Name)
        gen.assign((0, codegen_1._)`${evaluated}.props`, props);
      if (items instanceof codegen_1.Name)
        gen.assign((0, codegen_1._)`${evaluated}.items`, items);
    }
    function schemaKeywords(it, types, typeErrors, errsCount) {
      const { gen, schema, data, allErrors, opts, self } = it;
      const { RULES } = self;
      if (schema.$ref && (opts.ignoreKeywordsWithRef || !(0, util_1.schemaHasRulesButRef)(schema, RULES))) {
        gen.block(() => keywordCode(it, "$ref", RULES.all.$ref.definition));
        return;
      }
      if (!opts.jtd)
        checkStrictTypes(it, types);
      gen.block(() => {
        for (const group of RULES.rules)
          groupKeywords(group);
        groupKeywords(RULES.post);
      });
      function groupKeywords(group) {
        if (!(0, applicability_1.shouldUseGroup)(schema, group))
          return;
        if (group.type) {
          gen.if((0, dataType_2.checkDataType)(group.type, data, opts.strictNumbers));
          iterateKeywords(it, group);
          if (types.length === 1 && types[0] === group.type && typeErrors) {
            gen.else();
            (0, dataType_2.reportTypeError)(it);
          }
          gen.endIf();
        } else {
          iterateKeywords(it, group);
        }
        if (!allErrors)
          gen.if((0, codegen_1._)`${names_1.default.errors} === ${errsCount || 0}`);
      }
    }
    function iterateKeywords(it, group) {
      const { gen, schema, opts: { useDefaults } } = it;
      if (useDefaults)
        (0, defaults_1.assignDefaults)(it, group.type);
      gen.block(() => {
        for (const rule of group.rules) {
          if ((0, applicability_1.shouldUseRule)(schema, rule)) {
            keywordCode(it, rule.keyword, rule.definition, group.type);
          }
        }
      });
    }
    function checkStrictTypes(it, types) {
      if (it.schemaEnv.meta || !it.opts.strictTypes)
        return;
      checkContextTypes(it, types);
      if (!it.opts.allowUnionTypes)
        checkMultipleTypes(it, types);
      checkKeywordTypes(it, it.dataTypes);
    }
    function checkContextTypes(it, types) {
      if (!types.length)
        return;
      if (!it.dataTypes.length) {
        it.dataTypes = types;
        return;
      }
      types.forEach((t) => {
        if (!includesType(it.dataTypes, t)) {
          strictTypesError(it, `type "${t}" not allowed by context "${it.dataTypes.join(",")}"`);
        }
      });
      narrowSchemaTypes(it, types);
    }
    function checkMultipleTypes(it, ts) {
      if (ts.length > 1 && !(ts.length === 2 && ts.includes("null"))) {
        strictTypesError(it, "use allowUnionTypes to allow union type keyword");
      }
    }
    function checkKeywordTypes(it, ts) {
      const rules = it.self.RULES.all;
      for (const keyword in rules) {
        const rule = rules[keyword];
        if (typeof rule == "object" && (0, applicability_1.shouldUseRule)(it.schema, rule)) {
          const { type } = rule.definition;
          if (type.length && !type.some((t) => hasApplicableType(ts, t))) {
            strictTypesError(it, `missing type "${type.join(",")}" for keyword "${keyword}"`);
          }
        }
      }
    }
    function hasApplicableType(schTs, kwdT) {
      return schTs.includes(kwdT) || kwdT === "number" && schTs.includes("integer");
    }
    function includesType(ts, t) {
      return ts.includes(t) || t === "integer" && ts.includes("number");
    }
    function narrowSchemaTypes(it, withTypes) {
      const ts = [];
      for (const t of it.dataTypes) {
        if (includesType(withTypes, t))
          ts.push(t);
        else if (withTypes.includes("integer") && t === "number")
          ts.push("integer");
      }
      it.dataTypes = ts;
    }
    function strictTypesError(it, msg) {
      const schemaPath = it.schemaEnv.baseId + it.errSchemaPath;
      msg += ` at "${schemaPath}" (strictTypes)`;
      (0, util_1.checkStrictMode)(it, msg, it.opts.strictTypes);
    }
    var KeywordCxt = class {
      constructor(it, def, keyword) {
        (0, keyword_1.validateKeywordUsage)(it, def, keyword);
        this.gen = it.gen;
        this.allErrors = it.allErrors;
        this.keyword = keyword;
        this.data = it.data;
        this.schema = it.schema[keyword];
        this.$data = def.$data && it.opts.$data && this.schema && this.schema.$data;
        this.schemaValue = (0, util_1.schemaRefOrVal)(it, this.schema, keyword, this.$data);
        this.schemaType = def.schemaType;
        this.parentSchema = it.schema;
        this.params = {};
        this.it = it;
        this.def = def;
        if (this.$data) {
          this.schemaCode = it.gen.const("vSchema", getData(this.$data, it));
        } else {
          this.schemaCode = this.schemaValue;
          if (!(0, keyword_1.validSchemaType)(this.schema, def.schemaType, def.allowUndefined)) {
            throw new Error(`${keyword} value must be ${JSON.stringify(def.schemaType)}`);
          }
        }
        if ("code" in def ? def.trackErrors : def.errors !== false) {
          this.errsCount = it.gen.const("_errs", names_1.default.errors);
        }
      }
      result(condition, successAction, failAction) {
        this.failResult((0, codegen_1.not)(condition), successAction, failAction);
      }
      failResult(condition, successAction, failAction) {
        this.gen.if(condition);
        if (failAction)
          failAction();
        else
          this.error();
        if (successAction) {
          this.gen.else();
          successAction();
          if (this.allErrors)
            this.gen.endIf();
        } else {
          if (this.allErrors)
            this.gen.endIf();
          else
            this.gen.else();
        }
      }
      pass(condition, failAction) {
        this.failResult((0, codegen_1.not)(condition), void 0, failAction);
      }
      fail(condition) {
        if (condition === void 0) {
          this.error();
          if (!this.allErrors)
            this.gen.if(false);
          return;
        }
        this.gen.if(condition);
        this.error();
        if (this.allErrors)
          this.gen.endIf();
        else
          this.gen.else();
      }
      fail$data(condition) {
        if (!this.$data)
          return this.fail(condition);
        const { schemaCode } = this;
        this.fail((0, codegen_1._)`${schemaCode} !== undefined && (${(0, codegen_1.or)(this.invalid$data(), condition)})`);
      }
      error(append, errorParams, errorPaths) {
        if (errorParams) {
          this.setParams(errorParams);
          this._error(append, errorPaths);
          this.setParams({});
          return;
        }
        this._error(append, errorPaths);
      }
      _error(append, errorPaths) {
        ;
        (append ? errors_1.reportExtraError : errors_1.reportError)(this, this.def.error, errorPaths);
      }
      $dataError() {
        (0, errors_1.reportError)(this, this.def.$dataError || errors_1.keyword$DataError);
      }
      reset() {
        if (this.errsCount === void 0)
          throw new Error('add "trackErrors" to keyword definition');
        (0, errors_1.resetErrorsCount)(this.gen, this.errsCount);
      }
      ok(cond) {
        if (!this.allErrors)
          this.gen.if(cond);
      }
      setParams(obj, assign) {
        if (assign)
          Object.assign(this.params, obj);
        else
          this.params = obj;
      }
      block$data(valid, codeBlock, $dataValid = codegen_1.nil) {
        this.gen.block(() => {
          this.check$data(valid, $dataValid);
          codeBlock();
        });
      }
      check$data(valid = codegen_1.nil, $dataValid = codegen_1.nil) {
        if (!this.$data)
          return;
        const { gen, schemaCode, schemaType, def } = this;
        gen.if((0, codegen_1.or)((0, codegen_1._)`${schemaCode} === undefined`, $dataValid));
        if (valid !== codegen_1.nil)
          gen.assign(valid, true);
        if (schemaType.length || def.validateSchema) {
          gen.elseIf(this.invalid$data());
          this.$dataError();
          if (valid !== codegen_1.nil)
            gen.assign(valid, false);
        }
        gen.else();
      }
      invalid$data() {
        const { gen, schemaCode, schemaType, def, it } = this;
        return (0, codegen_1.or)(wrong$DataType(), invalid$DataSchema());
        function wrong$DataType() {
          if (schemaType.length) {
            if (!(schemaCode instanceof codegen_1.Name))
              throw new Error("ajv implementation error");
            const st = Array.isArray(schemaType) ? schemaType : [schemaType];
            return (0, codegen_1._)`${(0, dataType_2.checkDataTypes)(st, schemaCode, it.opts.strictNumbers, dataType_2.DataType.Wrong)}`;
          }
          return codegen_1.nil;
        }
        function invalid$DataSchema() {
          if (def.validateSchema) {
            const validateSchemaRef = gen.scopeValue("validate$data", { ref: def.validateSchema });
            return (0, codegen_1._)`!${validateSchemaRef}(${schemaCode})`;
          }
          return codegen_1.nil;
        }
      }
      subschema(appl, valid) {
        const subschema = (0, subschema_1.getSubschema)(this.it, appl);
        (0, subschema_1.extendSubschemaData)(subschema, this.it, appl);
        (0, subschema_1.extendSubschemaMode)(subschema, appl);
        const nextContext = { ...this.it, ...subschema, items: void 0, props: void 0 };
        subschemaCode(nextContext, valid);
        return nextContext;
      }
      mergeEvaluated(schemaCxt, toName) {
        const { it, gen } = this;
        if (!it.opts.unevaluated)
          return;
        if (it.props !== true && schemaCxt.props !== void 0) {
          it.props = util_1.mergeEvaluated.props(gen, schemaCxt.props, it.props, toName);
        }
        if (it.items !== true && schemaCxt.items !== void 0) {
          it.items = util_1.mergeEvaluated.items(gen, schemaCxt.items, it.items, toName);
        }
      }
      mergeValidEvaluated(schemaCxt, valid) {
        const { it, gen } = this;
        if (it.opts.unevaluated && (it.props !== true || it.items !== true)) {
          gen.if(valid, () => this.mergeEvaluated(schemaCxt, codegen_1.Name));
          return true;
        }
      }
    };
    exports.KeywordCxt = KeywordCxt;
    function keywordCode(it, keyword, def, ruleType) {
      const cxt = new KeywordCxt(it, def, keyword);
      if ("code" in def) {
        def.code(cxt, ruleType);
      } else if (cxt.$data && def.validate) {
        (0, keyword_1.funcKeywordCode)(cxt, def);
      } else if ("macro" in def) {
        (0, keyword_1.macroKeywordCode)(cxt, def);
      } else if (def.compile || def.validate) {
        (0, keyword_1.funcKeywordCode)(cxt, def);
      }
    }
    var JSON_POINTER = /^\/(?:[^~]|~0|~1)*$/;
    var RELATIVE_JSON_POINTER = /^([0-9]+)(#|\/(?:[^~]|~0|~1)*)?$/;
    function getData($data, { dataLevel, dataNames, dataPathArr }) {
      let jsonPointer;
      let data;
      if ($data === "")
        return names_1.default.rootData;
      if ($data[0] === "/") {
        if (!JSON_POINTER.test($data))
          throw new Error(`Invalid JSON-pointer: ${$data}`);
        jsonPointer = $data;
        data = names_1.default.rootData;
      } else {
        const matches = RELATIVE_JSON_POINTER.exec($data);
        if (!matches)
          throw new Error(`Invalid JSON-pointer: ${$data}`);
        const up = +matches[1];
        jsonPointer = matches[2];
        if (jsonPointer === "#") {
          if (up >= dataLevel)
            throw new Error(errorMsg("property/index", up));
          return dataPathArr[dataLevel - up];
        }
        if (up > dataLevel)
          throw new Error(errorMsg("data", up));
        data = dataNames[dataLevel - up];
        if (!jsonPointer)
          return data;
      }
      let expr = data;
      const segments = jsonPointer.split("/");
      for (const segment of segments) {
        if (segment) {
          data = (0, codegen_1._)`${data}${(0, codegen_1.getProperty)((0, util_1.unescapeJsonPointer)(segment))}`;
          expr = (0, codegen_1._)`${expr} && ${data}`;
        }
      }
      return expr;
      function errorMsg(pointerType, up) {
        return `Cannot access ${pointerType} ${up} levels up, current level is ${dataLevel}`;
      }
    }
    exports.getData = getData;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/validation_error.js
var require_validation_error = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/validation_error.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var ValidationError = class extends Error {
      constructor(errors) {
        super("validation failed");
        this.errors = errors;
        this.ajv = this.validation = true;
      }
    };
    exports.default = ValidationError;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/ref_error.js
var require_ref_error = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/ref_error.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var resolve_1 = require_resolve();
    var MissingRefError = class extends Error {
      constructor(resolver, baseId, ref, msg) {
        super(msg || `can't resolve reference ${ref} from id ${baseId}`);
        this.missingRef = (0, resolve_1.resolveUrl)(resolver, baseId, ref);
        this.missingSchema = (0, resolve_1.normalizeId)((0, resolve_1.getFullPath)(resolver, this.missingRef));
      }
    };
    exports.default = MissingRefError;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/index.js
var require_compile = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/compile/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.resolveSchema = exports.getCompilingSchema = exports.resolveRef = exports.compileSchema = exports.SchemaEnv = void 0;
    var codegen_1 = require_codegen();
    var validation_error_1 = require_validation_error();
    var names_1 = require_names();
    var resolve_1 = require_resolve();
    var util_1 = require_util();
    var validate_1 = require_validate();
    var SchemaEnv = class {
      constructor(env) {
        var _a;
        this.refs = {};
        this.dynamicAnchors = {};
        let schema;
        if (typeof env.schema == "object")
          schema = env.schema;
        this.schema = env.schema;
        this.schemaId = env.schemaId;
        this.root = env.root || this;
        this.baseId = (_a = env.baseId) !== null && _a !== void 0 ? _a : (0, resolve_1.normalizeId)(schema === null || schema === void 0 ? void 0 : schema[env.schemaId || "$id"]);
        this.schemaPath = env.schemaPath;
        this.localRefs = env.localRefs;
        this.meta = env.meta;
        this.$async = schema === null || schema === void 0 ? void 0 : schema.$async;
        this.refs = {};
      }
    };
    exports.SchemaEnv = SchemaEnv;
    function compileSchema(sch) {
      const _sch = getCompilingSchema.call(this, sch);
      if (_sch)
        return _sch;
      const rootId = (0, resolve_1.getFullPath)(this.opts.uriResolver, sch.root.baseId);
      const { es5, lines } = this.opts.code;
      const { ownProperties } = this.opts;
      const gen = new codegen_1.CodeGen(this.scope, { es5, lines, ownProperties });
      let _ValidationError;
      if (sch.$async) {
        _ValidationError = gen.scopeValue("Error", {
          ref: validation_error_1.default,
          code: (0, codegen_1._)`require("ajv/dist/runtime/validation_error").default`
        });
      }
      const validateName = gen.scopeName("validate");
      sch.validateName = validateName;
      const schemaCxt = {
        gen,
        allErrors: this.opts.allErrors,
        data: names_1.default.data,
        parentData: names_1.default.parentData,
        parentDataProperty: names_1.default.parentDataProperty,
        dataNames: [names_1.default.data],
        dataPathArr: [codegen_1.nil],
        // TODO can its length be used as dataLevel if nil is removed?
        dataLevel: 0,
        dataTypes: [],
        definedProperties: /* @__PURE__ */ new Set(),
        topSchemaRef: gen.scopeValue("schema", this.opts.code.source === true ? { ref: sch.schema, code: (0, codegen_1.stringify)(sch.schema) } : { ref: sch.schema }),
        validateName,
        ValidationError: _ValidationError,
        schema: sch.schema,
        schemaEnv: sch,
        rootId,
        baseId: sch.baseId || rootId,
        schemaPath: codegen_1.nil,
        errSchemaPath: sch.schemaPath || (this.opts.jtd ? "" : "#"),
        errorPath: (0, codegen_1._)`""`,
        opts: this.opts,
        self: this
      };
      let sourceCode;
      try {
        this._compilations.add(sch);
        (0, validate_1.validateFunctionCode)(schemaCxt);
        gen.optimize(this.opts.code.optimize);
        const validateCode = gen.toString();
        sourceCode = `${gen.scopeRefs(names_1.default.scope)}return ${validateCode}`;
        if (this.opts.code.process)
          sourceCode = this.opts.code.process(sourceCode, sch);
        const makeValidate = new Function(`${names_1.default.self}`, `${names_1.default.scope}`, sourceCode);
        const validate = makeValidate(this, this.scope.get());
        this.scope.value(validateName, { ref: validate });
        validate.errors = null;
        validate.schema = sch.schema;
        validate.schemaEnv = sch;
        if (sch.$async)
          validate.$async = true;
        if (this.opts.code.source === true) {
          validate.source = { validateName, validateCode, scopeValues: gen._values };
        }
        if (this.opts.unevaluated) {
          const { props, items } = schemaCxt;
          validate.evaluated = {
            props: props instanceof codegen_1.Name ? void 0 : props,
            items: items instanceof codegen_1.Name ? void 0 : items,
            dynamicProps: props instanceof codegen_1.Name,
            dynamicItems: items instanceof codegen_1.Name
          };
          if (validate.source)
            validate.source.evaluated = (0, codegen_1.stringify)(validate.evaluated);
        }
        sch.validate = validate;
        return sch;
      } catch (e) {
        delete sch.validate;
        delete sch.validateName;
        if (sourceCode)
          this.logger.error("Error compiling schema, function code:", sourceCode);
        throw e;
      } finally {
        this._compilations.delete(sch);
      }
    }
    exports.compileSchema = compileSchema;
    function resolveRef(root, baseId, ref) {
      var _a;
      ref = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, ref);
      const schOrFunc = root.refs[ref];
      if (schOrFunc)
        return schOrFunc;
      let _sch = resolve5.call(this, root, ref);
      if (_sch === void 0) {
        const schema = (_a = root.localRefs) === null || _a === void 0 ? void 0 : _a[ref];
        const { schemaId } = this.opts;
        if (schema)
          _sch = new SchemaEnv({ schema, schemaId, root, baseId });
      }
      if (_sch === void 0)
        return;
      return root.refs[ref] = inlineOrCompile.call(this, _sch);
    }
    exports.resolveRef = resolveRef;
    function inlineOrCompile(sch) {
      if ((0, resolve_1.inlineRef)(sch.schema, this.opts.inlineRefs))
        return sch.schema;
      return sch.validate ? sch : compileSchema.call(this, sch);
    }
    function getCompilingSchema(schEnv) {
      for (const sch of this._compilations) {
        if (sameSchemaEnv(sch, schEnv))
          return sch;
      }
    }
    exports.getCompilingSchema = getCompilingSchema;
    function sameSchemaEnv(s1, s2) {
      return s1.schema === s2.schema && s1.root === s2.root && s1.baseId === s2.baseId;
    }
    function resolve5(root, ref) {
      let sch;
      while (typeof (sch = this.refs[ref]) == "string")
        ref = sch;
      return sch || this.schemas[ref] || resolveSchema.call(this, root, ref);
    }
    function resolveSchema(root, ref) {
      const p = this.opts.uriResolver.parse(ref);
      const refPath = (0, resolve_1._getFullPath)(this.opts.uriResolver, p);
      let baseId = (0, resolve_1.getFullPath)(this.opts.uriResolver, root.baseId, void 0);
      if (Object.keys(root.schema).length > 0 && refPath === baseId) {
        return getJsonPointer.call(this, p, root);
      }
      const id = (0, resolve_1.normalizeId)(refPath);
      const schOrRef = this.refs[id] || this.schemas[id];
      if (typeof schOrRef == "string") {
        const sch = resolveSchema.call(this, root, schOrRef);
        if (typeof (sch === null || sch === void 0 ? void 0 : sch.schema) !== "object")
          return;
        return getJsonPointer.call(this, p, sch);
      }
      if (typeof (schOrRef === null || schOrRef === void 0 ? void 0 : schOrRef.schema) !== "object")
        return;
      if (!schOrRef.validate)
        compileSchema.call(this, schOrRef);
      if (id === (0, resolve_1.normalizeId)(ref)) {
        const { schema } = schOrRef;
        const { schemaId } = this.opts;
        const schId = schema[schemaId];
        if (schId)
          baseId = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, schId);
        return new SchemaEnv({ schema, schemaId, root, baseId });
      }
      return getJsonPointer.call(this, p, schOrRef);
    }
    exports.resolveSchema = resolveSchema;
    var PREVENT_SCOPE_CHANGE = /* @__PURE__ */ new Set([
      "properties",
      "patternProperties",
      "enum",
      "dependencies",
      "definitions"
    ]);
    function getJsonPointer(parsedRef, { baseId, schema, root }) {
      var _a;
      if (((_a = parsedRef.fragment) === null || _a === void 0 ? void 0 : _a[0]) !== "/")
        return;
      for (const part of parsedRef.fragment.slice(1).split("/")) {
        if (typeof schema === "boolean")
          return;
        const partSchema = schema[(0, util_1.unescapeFragment)(part)];
        if (partSchema === void 0)
          return;
        schema = partSchema;
        const schId = typeof schema === "object" && schema[this.opts.schemaId];
        if (!PREVENT_SCOPE_CHANGE.has(part) && schId) {
          baseId = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, schId);
        }
      }
      let env;
      if (typeof schema != "boolean" && schema.$ref && !(0, util_1.schemaHasRulesButRef)(schema, this.RULES)) {
        const $ref = (0, resolve_1.resolveUrl)(this.opts.uriResolver, baseId, schema.$ref);
        env = resolveSchema.call(this, root, $ref);
      }
      const { schemaId } = this.opts;
      env = env || new SchemaEnv({ schema, schemaId, root, baseId });
      if (env.schema !== env.root.schema)
        return env;
      return void 0;
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/refs/data.json
var require_data = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/refs/data.json"(exports, module) {
    module.exports = {
      $id: "https://raw.githubusercontent.com/ajv-validator/ajv/master/lib/refs/data.json#",
      description: "Meta-schema for $data reference (JSON AnySchema extension proposal)",
      type: "object",
      required: ["$data"],
      properties: {
        $data: {
          type: "string",
          anyOf: [{ format: "relative-json-pointer" }, { format: "json-pointer" }]
        }
      },
      additionalProperties: false
    };
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-uri/lib/utils.js
var require_utils = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-uri/lib/utils.js"(exports, module) {
    "use strict";
    var isUUID = RegExp.prototype.test.bind(/^[\da-f]{8}-[\da-f]{4}-[\da-f]{4}-[\da-f]{4}-[\da-f]{12}$/iu);
    var isIPv4 = RegExp.prototype.test.bind(/^(?:(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]\d|\d)\.){3}(?:25[0-5]|2[0-4]\d|1\d{2}|[1-9]\d|\d)$/u);
    var isPort = RegExp.prototype.test.bind(/^\d*$/u);
    var isHexPair = RegExp.prototype.test.bind(/^[\da-f]{2}$/iu);
    var isUnreserved = RegExp.prototype.test.bind(/^[\da-z\-._~]$/iu);
    var isPathCharacter = RegExp.prototype.test.bind(/^[A-Za-z0-9\-._~!$&'()*+,;=:@/]$/u);
    var isQueryFragmentCharacter = RegExp.prototype.test.bind(/^[A-Za-z0-9\-._~!$&'()*+,;=:@/?]$/u);
    var isUserinfoCharacter = RegExp.prototype.test.bind(/^[A-Za-z0-9\-._~!$&'()*+,;=:]$/u);
    var BYTE_HEX = new Array(256);
    {
      const HEX_DIGITS = "0123456789ABCDEF";
      for (let i = 0; i < 256; i++) {
        BYTE_HEX[i] = "%" + HEX_DIGITS[i >> 4] + HEX_DIGITS[i & 15];
      }
    }
    function percentEncodeNonAscii(cp) {
      if (cp < 2048) {
        return BYTE_HEX[192 | cp >> 6] + BYTE_HEX[128 | cp & 63];
      }
      if (cp < 65536) {
        return BYTE_HEX[224 | cp >> 12] + BYTE_HEX[128 | cp >> 6 & 63] + BYTE_HEX[128 | cp & 63];
      }
      return BYTE_HEX[240 | cp >> 18] + BYTE_HEX[128 | cp >> 12 & 63] + BYTE_HEX[128 | cp >> 6 & 63] + BYTE_HEX[128 | cp & 63];
    }
    function stringArrayToHexStripped(input) {
      let acc = "";
      let code = 0;
      let i = 0;
      for (i = 0; i < input.length; i++) {
        code = input[i].charCodeAt(0);
        if (code === 48) {
          continue;
        }
        if (!(code >= 48 && code <= 57 || code >= 65 && code <= 70 || code >= 97 && code <= 102)) {
          return "";
        }
        acc += input[i];
        break;
      }
      for (i += 1; i < input.length; i++) {
        code = input[i].charCodeAt(0);
        if (!(code >= 48 && code <= 57 || code >= 65 && code <= 70 || code >= 97 && code <= 102)) {
          return "";
        }
        acc += input[i];
      }
      return acc;
    }
    var isHextet = RegExp.prototype.test.bind(/^[\dA-Fa-f]{1,4}$/);
    var isIPvFuture = RegExp.prototype.test.bind(/^[vV][\dA-Fa-f]+\.[A-Za-z\d\-._~!$&'()*+,;=:]+$/);
    var isZoneCharacter = RegExp.prototype.test.bind(/^[A-Za-z\d\-._~]$/);
    var nonSimpleDomain = RegExp.prototype.test.bind(/[^!"$&'()*+,\-.;=_`a-z{}~]/u);
    function isZoneIdentifier(zone) {
      if (zone.length === 0) return false;
      for (let i = 0; i < zone.length; i++) {
        if (isZoneCharacter(zone[i])) continue;
        if (zone[i] === "%" && i + 2 < zone.length && isHexPair(zone.slice(i + 1, i + 3))) {
          i += 2;
          continue;
        }
        return false;
      }
      return true;
    }
    function compressIPv6ZeroRun(hextets) {
      let bestStart = -1;
      let bestLength = 0;
      let runStart = -1;
      let runLength = 0;
      for (let i = 0; i < hextets.length; i++) {
        if (hextets[i] === "0") {
          if (runStart === -1) runStart = i;
          runLength++;
          if (runLength > bestLength) {
            bestLength = runLength;
            bestStart = runStart;
          }
        } else {
          runStart = -1;
          runLength = 0;
        }
      }
      if (bestLength < 2) return hextets.join(":");
      const head = hextets.slice(0, bestStart).join(":");
      const tail = hextets.slice(bestStart + bestLength).join(":");
      return head + "::" + tail;
    }
    function normalizeIPv6Address(input) {
      const compression = input.indexOf("::");
      if (compression !== -1 && input.indexOf("::", compression + 1) !== -1) return void 0;
      const left = compression === -1 ? input.split(":") : input.slice(0, compression).split(":");
      const right = compression === -1 ? [] : input.slice(compression + 2).split(":");
      if (compression !== -1) {
        if (left.length === 1 && left[0] === "") left.length = 0;
        if (right.length === 1 && right[0] === "") right.length = 0;
      }
      const parts = left.concat(right);
      let hextetCount = 0;
      for (let i = 0; i < parts.length; i++) {
        const part = parts[i];
        if (part === "") return void 0;
        if (part.indexOf(".") !== -1) {
          if (i !== parts.length - 1 || compression !== -1 && right.length === 0 || !isIPv4(part)) return void 0;
          hextetCount += 2;
          continue;
        }
        if (!isHextet(part)) return void 0;
        parts[i] = parseInt(part, 16).toString(16);
        hextetCount++;
      }
      if (compression === -1) {
        if (hextetCount !== 8) return void 0;
        return compressIPv6ZeroRun(parts);
      }
      if (hextetCount >= 8) return void 0;
      const expanded = parts.slice(0, left.length);
      for (let i = hextetCount; i < 8; i++) expanded.push("0");
      for (let i = left.length; i < parts.length; i++) expanded.push(parts[i]);
      return compressIPv6ZeroRun(expanded);
    }
    function normalizeIPv6(host) {
      const bracketed = host[0] === "[" && host[host.length - 1] === "]";
      const hasBracket = host[0] === "[" || host[host.length - 1] === "]";
      if (hasBracket && !bracketed) return { host, isIPV6: false, error: true };
      let input = bracketed ? host.slice(1, -1) : host;
      if (bracketed && isIPvFuture(input)) {
        input = input.toLowerCase();
        return { host: `[${input}]`, escapedHost: input, isIPV6: false, isIPVFuture: true };
      }
      if (findToken(input, ":") < 2) {
        return { host, isIPV6: false, error: bracketed };
      }
      let zoneIdentifier = "";
      const zoneSeparator = input.indexOf("%");
      if (zoneSeparator !== -1) {
        const separatorLength = input.slice(zoneSeparator, zoneSeparator + 3).toLowerCase() === "%25" ? 3 : 1;
        zoneIdentifier = input.slice(zoneSeparator + separatorLength);
        if (!isZoneIdentifier(zoneIdentifier)) return { host, isIPV6: false, error: true };
        input = input.slice(0, zoneSeparator);
      }
      const address = normalizeIPv6Address(input);
      if (address === void 0) return { host, isIPV6: false, error: true };
      return {
        host: address + (zoneIdentifier ? "%" + zoneIdentifier : ""),
        escapedHost: address + (zoneIdentifier ? "%25" + zoneIdentifier : ""),
        isIPV6: true
      };
    }
    function findToken(str, token) {
      let ind = 0;
      for (let i = 0; i < str.length; i++) {
        if (str[i] === token) ind++;
      }
      return ind;
    }
    function removeDotSegments(path) {
      let input = path;
      const output = [];
      let nextSlash = -1;
      let len = 0;
      while (len = input.length) {
        if (len === 1) {
          if (input === ".") {
            break;
          } else if (input === "/") {
            output.push("/");
            break;
          } else {
            output.push(input);
            break;
          }
        } else if (len === 2) {
          if (input[0] === ".") {
            if (input[1] === ".") {
              break;
            } else if (input[1] === "/") {
              input = input.slice(2);
              continue;
            }
          } else if (input[0] === "/") {
            if (input[1] === "." || input[1] === "/") {
              output.push("/");
              break;
            }
          }
        } else if (len === 3) {
          if (input === "/..") {
            if (output.length !== 0) {
              output.pop();
            }
            output.push("/");
            break;
          }
        }
        if (input[0] === ".") {
          if (input[1] === ".") {
            if (input[2] === "/") {
              input = input.slice(3);
              continue;
            }
          } else if (input[1] === "/") {
            input = input.slice(2);
            continue;
          }
        } else if (input[0] === "/") {
          if (input[1] === ".") {
            if (input[2] === "/") {
              input = input.slice(2);
              continue;
            } else if (input[2] === ".") {
              if (input[3] === "/") {
                input = input.slice(3);
                if (output.length !== 0) {
                  output.pop();
                }
                continue;
              }
            }
          }
        }
        if ((nextSlash = input.indexOf("/", 1)) === -1) {
          output.push(input);
          break;
        } else {
          output.push(input.slice(0, nextSlash));
          input = input.slice(nextSlash);
        }
      }
      return output.join("");
    }
    function removeDotSegmentsRelative(path) {
      if (path === "" || path[0] === "/") {
        return removeDotSegments(path);
      }
      const segments = path.split("/");
      const last = segments.length - 1;
      const output = [];
      let trailingDirectory = false;
      for (let i = 0; i <= last; i++) {
        const segment = segments[i];
        if (segment === "." || segment === "..") {
          if (segment === "..") {
            if (output.length !== 0 && output[output.length - 1] !== "..") {
              output.pop();
            } else {
              output.push("..");
            }
          }
          trailingDirectory = i === last;
        } else {
          output.push(segment);
        }
      }
      if (trailingDirectory && output[output.length - 1] !== "..") {
        output.push("");
      }
      if (output.length === 0 || output[0] === "" || output[0].includes(":")) {
        output.unshift(".");
      }
      return output.join("/");
    }
    var HOST_DELIMS = { "@": "%40", "/": "%2F", "?": "%3F", "#": "%23", ":": "%3A" };
    var HOST_DELIM_RE = /[@/?#:]/g;
    var HOST_DELIM_NO_COLON_RE = /[@/?#]/g;
    function reescapeHostDelimiters(host, isIP) {
      const re = isIP ? HOST_DELIM_NO_COLON_RE : HOST_DELIM_RE;
      re.lastIndex = 0;
      return host.replace(re, (ch) => HOST_DELIMS[ch]);
    }
    function normalizePercentEncoding(input, decodeUnreserved = false) {
      if (input.indexOf("%") === -1) {
        return input;
      }
      let output = "";
      for (let i = 0; i < input.length; i++) {
        if (input[i] === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            const normalizedHex = hex.toUpperCase();
            const decoded = String.fromCharCode(parseInt(normalizedHex, 16));
            if (decodeUnreserved && isUnreserved(decoded)) {
              output += decoded;
            } else {
              output += "%" + normalizedHex;
            }
            i += 2;
            continue;
          }
        }
        output += input[i];
      }
      return output;
    }
    function normalizePathEncoding(input) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            const normalizedHex = hex.toUpperCase();
            const decoded = String.fromCharCode(parseInt(normalizedHex, 16));
            if (decoded !== "." && isUnreserved(decoded)) {
              output += decoded;
            } else {
              output += "%" + normalizedHex;
            }
            i += 2;
            continue;
          }
        }
        if (isPathCharacter(ch)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += isEscapeSafe(code) ? ch : BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function serializePathEncoding(input, pathNoScheme = false) {
      let output = "";
      let firstSegment = pathNoScheme && input[0] !== "/";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            output += "%" + hex.toUpperCase();
            i += 2;
            continue;
          }
        }
        if (ch === "/") {
          firstSegment = false;
        }
        if (isPathCharacter(ch) && (ch !== ":" || !firstSegment)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function encodeComponent(input, isAllowed) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            output += "%" + hex.toUpperCase();
            i += 2;
            continue;
          }
        }
        if (isAllowed(ch)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function encodeUserinfo(input) {
      return encodeComponent(input, isUserinfoCharacter);
    }
    function encodeQuery(input) {
      return encodeComponent(input, isQueryFragmentCharacter);
    }
    function encodeFragment(input) {
      return encodeComponent(input, isQueryFragmentCharacter);
    }
    function isEscapeSafe(cp) {
      return cp >= 48 && cp <= 57 || cp >= 65 && cp <= 90 || cp >= 97 && cp <= 122 || cp === 42 || cp === 43 || cp === 45 || cp === 46 || cp === 47 || cp === 64 || cp === 95;
    }
    function normalizeQueryFragmentEncoding(input) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        const ch = input[i];
        if (ch === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            const normalizedHex = hex.toUpperCase();
            const decoded = String.fromCharCode(parseInt(normalizedHex, 16));
            if (isUnreserved(decoded)) {
              output += decoded;
            } else {
              output += "%" + normalizedHex;
            }
            i += 2;
            continue;
          }
        }
        if (isQueryFragmentCharacter(ch)) {
          output += ch;
        } else {
          const code = input.charCodeAt(i);
          if (code < 128) {
            output += isEscapeSafe(code) ? ch : BYTE_HEX[code];
          } else if (code < 55296 || code > 57343) {
            output += percentEncodeNonAscii(code);
          } else if (code <= 56319 && i + 1 < input.length) {
            const low = input.charCodeAt(i + 1);
            if (low >= 56320 && low <= 57343) {
              output += percentEncodeNonAscii(65536 + (code - 55296 << 10) + (low - 56320));
              i++;
            } else {
              output += percentEncodeNonAscii(65533);
            }
          } else {
            output += percentEncodeNonAscii(65533);
          }
        }
      }
      return output;
    }
    function escapePreservingEscapes(input) {
      let output = "";
      for (let i = 0; i < input.length; i++) {
        if (input[i] === "%" && i + 2 < input.length) {
          const hex = input.slice(i + 1, i + 3);
          if (isHexPair(hex)) {
            output += "%" + hex.toUpperCase();
            i += 2;
            continue;
          }
        }
        output += escape(input[i]);
      }
      return output;
    }
    function recomposeAuthority(component) {
      const uriTokens = [];
      if (component.userinfo !== void 0) {
        uriTokens.push(encodeUserinfo(component.userinfo));
        uriTokens.push("@");
      }
      if (component.host !== void 0) {
        let host = component.host;
        if (!isIPv4(host)) {
          let ipV6res = normalizeIPv6(host);
          if (ipV6res.isIPV6 !== true && ipV6res.isIPVFuture !== true) {
            host = normalizePercentEncoding(host, true);
            ipV6res = normalizeIPv6(host);
          }
          if (ipV6res.isIPV6 === true || ipV6res.isIPVFuture === true) {
            host = `[${ipV6res.escapedHost}]`;
          } else {
            host = reescapeHostDelimiters(host, false);
          }
        }
        uriTokens.push(host);
      }
      if (typeof component.port === "number" || typeof component.port === "string") {
        const port = String(component.port);
        if (!isPort(port)) {
          throw new TypeError("URI port is malformed.");
        }
        uriTokens.push(":");
        uriTokens.push(port);
      }
      return uriTokens.length ? uriTokens.join("") : void 0;
    }
    module.exports = {
      nonSimpleDomain,
      recomposeAuthority,
      reescapeHostDelimiters,
      normalizePercentEncoding,
      normalizePathEncoding,
      serializePathEncoding,
      normalizeQueryFragmentEncoding,
      encodeUserinfo,
      encodeQuery,
      encodeFragment,
      escapePreservingEscapes,
      removeDotSegments,
      removeDotSegmentsRelative,
      isIPv4,
      isUUID,
      normalizeIPv6,
      stringArrayToHexStripped
    };
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-uri/lib/schemes.js
var require_schemes = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-uri/lib/schemes.js"(exports, module) {
    "use strict";
    var { isUUID } = require_utils();
    var URN_REG = /^([\da-z][\d\-a-z]{0,31}):((?:[\w!$'()*+,\-./:;=@]|%[\da-f]{2})+)$/iu;
    var supportedSchemeNames = (
      /** @type {const} */
      [
        "http",
        "https",
        "ws",
        "wss",
        "urn",
        "urn:uuid"
      ]
    );
    function isValidSchemeName(name) {
      return supportedSchemeNames.indexOf(
        /** @type {*} */
        name
      ) !== -1;
    }
    function wsIsSecure(wsComponent) {
      if (wsComponent.secure === true) {
        return true;
      } else if (wsComponent.secure === false) {
        return false;
      } else if (wsComponent.scheme) {
        return wsComponent.scheme.length === 3 && (wsComponent.scheme[0] === "w" || wsComponent.scheme[0] === "W") && (wsComponent.scheme[1] === "s" || wsComponent.scheme[1] === "S") && (wsComponent.scheme[2] === "s" || wsComponent.scheme[2] === "S");
      } else {
        return false;
      }
    }
    function httpParse(component) {
      if (!component.host) {
        component.error = component.error || "HTTP URIs must have a host.";
      }
      return component;
    }
    function httpSerialize(component) {
      const secure = String(component.scheme).toLowerCase() === "https";
      if (component.port === (secure ? 443 : 80) || component.port === "") {
        component.port = void 0;
      }
      if (!component.path) {
        component.path = "/";
      }
      return component;
    }
    function wsParse(wsComponent) {
      wsComponent.secure = wsIsSecure(wsComponent);
      wsComponent.resourceName = (wsComponent.path || "/") + (wsComponent.query ? "?" + wsComponent.query : "");
      wsComponent.path = void 0;
      wsComponent.query = void 0;
      return wsComponent;
    }
    function wsSerialize(wsComponent) {
      if (wsComponent.port === (wsIsSecure(wsComponent) ? 443 : 80) || wsComponent.port === "") {
        wsComponent.port = void 0;
      }
      if (typeof wsComponent.secure === "boolean") {
        wsComponent.scheme = wsComponent.secure ? "wss" : "ws";
        wsComponent.secure = void 0;
      }
      if (wsComponent.resourceName) {
        const queryIndex = wsComponent.resourceName.indexOf("?");
        const path = queryIndex === -1 ? wsComponent.resourceName : wsComponent.resourceName.slice(0, queryIndex);
        wsComponent.path = path && path !== "/" ? path : void 0;
        wsComponent.query = queryIndex === -1 ? void 0 : wsComponent.resourceName.slice(queryIndex + 1);
        wsComponent.resourceName = void 0;
      }
      wsComponent.fragment = void 0;
      return wsComponent;
    }
    function urnParse(urnComponent, options) {
      if (!urnComponent.path) {
        urnComponent.error = "URN can not be parsed";
        return urnComponent;
      }
      const matches = urnComponent.path.match(URN_REG);
      if (matches && matches[0] === urnComponent.path) {
        const scheme = options.scheme || urnComponent.scheme || "urn";
        urnComponent.nid = matches[1].toLowerCase();
        urnComponent.nss = matches[2];
        const urnScheme = `${scheme}:${options.nid || urnComponent.nid}`;
        const schemeHandler = getSchemeHandler(urnScheme);
        urnComponent.path = void 0;
        if (schemeHandler) {
          urnComponent = schemeHandler.parse(urnComponent, options);
        }
      } else {
        urnComponent.error = urnComponent.error || "URN can not be parsed.";
      }
      return urnComponent;
    }
    function urnSerialize(urnComponent, options) {
      if (urnComponent.nid === void 0) {
        throw new Error("URN without nid cannot be serialized");
      }
      const scheme = options.scheme || urnComponent.scheme || "urn";
      const nid = urnComponent.nid.toLowerCase();
      const urnScheme = `${scheme}:${options.nid || nid}`;
      const schemeHandler = getSchemeHandler(urnScheme);
      if (schemeHandler) {
        urnComponent = schemeHandler.serialize(urnComponent, options);
      }
      const uriComponent = urnComponent;
      const nss = urnComponent.nss;
      uriComponent.path = `${nid || options.nid}:${nss}`;
      options.skipEscape = true;
      return uriComponent;
    }
    function urnuuidParse(urnComponent, options) {
      const uuidComponent = urnComponent;
      uuidComponent.uuid = uuidComponent.nss;
      uuidComponent.nss = void 0;
      if (!options.tolerant && (!uuidComponent.uuid || !isUUID(uuidComponent.uuid))) {
        uuidComponent.error = uuidComponent.error || "UUID is not valid.";
      }
      return uuidComponent;
    }
    function urnuuidSerialize(uuidComponent) {
      const urnComponent = uuidComponent;
      urnComponent.nss = (uuidComponent.uuid || "").toLowerCase();
      return urnComponent;
    }
    var http = (
      /** @type {SchemeHandler} */
      {
        scheme: "http",
        domainHost: true,
        parse: httpParse,
        serialize: httpSerialize
      }
    );
    var https = (
      /** @type {SchemeHandler} */
      {
        scheme: "https",
        domainHost: http.domainHost,
        parse: httpParse,
        serialize: httpSerialize
      }
    );
    var ws = (
      /** @type {SchemeHandler} */
      {
        scheme: "ws",
        domainHost: true,
        parse: wsParse,
        serialize: wsSerialize
      }
    );
    var wss = (
      /** @type {SchemeHandler} */
      {
        scheme: "wss",
        domainHost: ws.domainHost,
        parse: ws.parse,
        serialize: ws.serialize
      }
    );
    var urn = (
      /** @type {SchemeHandler} */
      {
        scheme: "urn",
        parse: urnParse,
        serialize: urnSerialize,
        skipNormalize: true
      }
    );
    var urnuuid = (
      /** @type {SchemeHandler} */
      {
        scheme: "urn:uuid",
        parse: urnuuidParse,
        serialize: urnuuidSerialize,
        skipNormalize: true
      }
    );
    var SCHEMES = (
      /** @type {Record<SchemeName, SchemeHandler>} */
      {
        http,
        https,
        ws,
        wss,
        urn,
        "urn:uuid": urnuuid
      }
    );
    Object.setPrototypeOf(SCHEMES, null);
    function getSchemeHandler(scheme) {
      return scheme && (SCHEMES[
        /** @type {SchemeName} */
        scheme
      ] || SCHEMES[
        /** @type {SchemeName} */
        scheme.toLowerCase()
      ]) || void 0;
    }
    module.exports = {
      wsIsSecure,
      SCHEMES,
      isValidSchemeName,
      getSchemeHandler
    };
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-uri/index.js
var require_fast_uri = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/fast-uri/index.js"(exports, module) {
    "use strict";
    var { normalizeIPv6, removeDotSegments, removeDotSegmentsRelative, recomposeAuthority, normalizePercentEncoding, normalizePathEncoding, serializePathEncoding, normalizeQueryFragmentEncoding, encodeQuery, encodeFragment, reescapeHostDelimiters, isIPv4, nonSimpleDomain } = require_utils();
    var { SCHEMES, getSchemeHandler } = require_schemes();
    var VALID_SCHEME = /^[A-Za-z][A-Za-z0-9+.-]*$/u;
    var MALFORMED_SCHEME_ERROR = "URI scheme is malformed.";
    var MALFORMED_HOST_ERROR = "URI host is malformed.";
    var FORBIDDEN_DOMAIN_HOST_CHARACTER = /[\0-\x20"#/:<>?@[\\\]^`{|}\x7F]/u;
    function validateScheme(scheme) {
      const stringScheme = String(scheme);
      if (!VALID_SCHEME.test(stringScheme)) {
        throw new TypeError(MALFORMED_SCHEME_ERROR);
      }
      return stringScheme;
    }
    function normalize(uri, options) {
      if (typeof uri === "string") {
        uri = /** @type {T} */
        normalizeString(uri, options);
      } else if (typeof uri === "object") {
        uri = /** @type {T} */
        parse2(serialize(uri, options), options);
      }
      return uri;
    }
    function resolve5(baseURI, relativeURI, options) {
      const schemelessOptions = options ? Object.assign({ scheme: "null" }, options) : { scheme: "null" };
      const {
        parsed: baseParsed,
        malformedAuthorityOrPort: baseMalformed,
        malformedPercentEncoding: baseMalformedPercentEncoding,
        malformedSchemeSpecific: baseMalformedSchemeSpecific,
        malformedHost: baseMalformedHost,
        malformedScheme: baseMalformedScheme
      } = parseWithStatus(baseURI, schemelessOptions);
      const {
        parsed: relativeParsed,
        malformedAuthorityOrPort: relativeMalformed,
        malformedPercentEncoding: relativeMalformedPercentEncoding,
        malformedSchemeSpecific: relativeMalformedSchemeSpecific,
        malformedHost: relativeMalformedHost,
        malformedScheme: relativeMalformedScheme
      } = parseWithStatus(relativeURI, schemelessOptions);
      if (baseMalformed || relativeMalformed || baseMalformedPercentEncoding || relativeMalformedPercentEncoding || baseMalformedSchemeSpecific || relativeMalformedSchemeSpecific || baseMalformedHost || relativeMalformedHost || baseMalformedScheme || relativeMalformedScheme) {
        throw new Error(baseParsed.error || relativeParsed.error || "URI is malformed.");
      }
      const resolved = resolveComponent(baseParsed, relativeParsed, schemelessOptions, true);
      const resolvedSchemeHandler = getSchemeHandler(options && options.scheme || resolved.scheme);
      const resolvedHost = resolved.host;
      const resolvedHostIsIP = resolvedHost !== void 0 && resolvedHost !== "" && (isIPv4(resolvedHost) || normalizeIPv6(resolvedHost).isIPV6);
      if (hasForbiddenDomainHost(resolved, options || {}, resolvedSchemeHandler, resolvedHostIsIP)) {
        throw new Error(MALFORMED_HOST_ERROR);
      }
      canonicalizeHost(resolved, options || {}, resolvedSchemeHandler, resolvedHostIsIP);
      const encodedASCIIHost = resolvedHost && resolvedHost.indexOf("%") !== -1 && !/\P{ASCII}/u.test(resolvedHost);
      if (resolved.error && !encodedASCIIHost) {
        throw new Error(resolved.error);
      }
      schemelessOptions.skipEscape = true;
      return serialize(resolved, schemelessOptions);
    }
    function resolveComponent(base, relative5, options, skipNormalization) {
      const target = {};
      if (!skipNormalization) {
        base = parse2(serialize(base, options), options);
        relative5 = parse2(serialize(relative5, options), options);
      }
      options = options || {};
      if (!options.tolerant && relative5.scheme) {
        target.scheme = relative5.scheme;
        target.userinfo = relative5.userinfo;
        target.host = relative5.host;
        target.port = relative5.port;
        target.path = removeDotSegments(relative5.path || "");
        target.query = relative5.query;
      } else {
        if (relative5.userinfo !== void 0 || relative5.host !== void 0 || relative5.port !== void 0) {
          target.userinfo = relative5.userinfo;
          target.host = relative5.host;
          target.port = relative5.port;
          target.path = removeDotSegments(relative5.path || "");
          target.query = relative5.query;
        } else {
          if (!relative5.path) {
            target.path = base.path;
            if (relative5.query !== void 0) {
              target.query = relative5.query;
            } else {
              target.query = base.query;
            }
          } else {
            if (relative5.path[0] === "/") {
              target.path = removeDotSegments(relative5.path);
            } else {
              const baseHasAuthority = base.userinfo !== void 0 || base.host !== void 0 || base.port !== void 0;
              if (baseHasAuthority && !base.path) {
                target.path = "/" + relative5.path;
              } else if (!base.path) {
                target.path = relative5.path;
              } else {
                target.path = base.path.slice(0, base.path.lastIndexOf("/") + 1) + relative5.path;
              }
              target.path = base.scheme === void 0 && !baseHasAuthority && target.path[0] !== "/" ? removeDotSegmentsRelative(target.path) : removeDotSegments(target.path);
            }
            target.query = relative5.query;
          }
          target.userinfo = base.userinfo;
          target.host = base.host;
          target.port = base.port;
        }
        target.scheme = base.scheme;
      }
      target.fragment = relative5.fragment;
      return target;
    }
    function equal(uriA, uriB, options) {
      const normalizedA = normalizeComparableURI(uriA, options);
      const normalizedB = normalizeComparableURI(uriB, options);
      return normalizedA !== void 0 && normalizedB !== void 0 && normalizedA === normalizedB;
    }
    function serialize(cmpts, opts) {
      const component = {
        host: cmpts.host,
        scheme: cmpts.scheme,
        userinfo: cmpts.userinfo,
        port: cmpts.port,
        path: cmpts.path,
        query: cmpts.query,
        nid: cmpts.nid,
        nss: cmpts.nss,
        uuid: cmpts.uuid,
        fragment: cmpts.fragment,
        reference: cmpts.reference,
        resourceName: cmpts.resourceName,
        secure: cmpts.secure,
        error: ""
      };
      const options = Object.assign({}, opts);
      const uriTokens = [];
      if (component.scheme) {
        component.scheme = validateScheme(component.scheme);
      }
      const schemeHandler = getSchemeHandler(options.scheme || component.scheme);
      if (schemeHandler && schemeHandler.serialize) schemeHandler.serialize(component, options);
      const hasAuthority = component.userinfo !== void 0 || component.host !== void 0 || component.port !== void 0;
      const schemelessReference = (component.scheme === void 0 || options.reference === "suffix") && !hasAuthority;
      const pathNoScheme = !options.skipEscape && schemelessReference;
      if (component.path !== void 0) {
        if (!options.skipEscape) {
          component.path = serializePathEncoding(component.path, pathNoScheme);
        } else {
          component.path = normalizePercentEncoding(component.path);
        }
      }
      if (options.reference !== "suffix" && component.scheme) {
        component.scheme = validateScheme(component.scheme);
        uriTokens.push(component.scheme, ":");
      }
      const authority = recomposeAuthority(component);
      if (authority !== void 0) {
        if (options.reference !== "suffix") {
          uriTokens.push("//");
        }
        uriTokens.push(authority);
        if (component.path && component.path[0] !== "/") {
          uriTokens.push("/");
        }
      }
      if (component.path !== void 0) {
        let s = component.path;
        if (!options.absolutePath && (!schemeHandler || !schemeHandler.absolutePath)) {
          s = schemelessReference && s[0] !== "/" ? removeDotSegmentsRelative(s) : removeDotSegments(s);
        }
        if (schemelessReference) {
          s = serializePathEncoding(s, true);
        }
        if (authority === void 0 && s[0] === "/" && s[1] === "/") {
          s = "/%2F" + s.slice(2);
        }
        uriTokens.push(s);
      }
      if (component.query !== void 0) {
        uriTokens.push("?", encodeQuery(component.query));
      }
      if (component.fragment !== void 0) {
        uriTokens.push("#", encodeFragment(component.fragment));
      }
      return uriTokens.join("");
    }
    var URI_PARSE = /^(?:([^#/:?]+):)?(?:\/\/((?:([^#/?@]*)@)?(\[[^#/?\]]+\]|[^#/:?]*)(?::(\d*))?))?([^#?]*)(?:\?([^#]*))?(?:#((?:.|[\n\r])*))?/u;
    var AUTHORITY_PREFIX = /^(?:[^#/:?]+:)?\/\/([^/?#]*)/;
    var AUTHORITY_INTRODUCER_REGION = /^(?:[^#/:?]+:)?([/\\\t\n\r]*)/;
    function getParseError(parsed, matches) {
      if (matches[2] !== void 0 && parsed.path && parsed.path[0] !== "/") {
        return 'URI path must start with "/" when authority is present.';
      }
      if (typeof parsed.port === "number" && (parsed.port < 0 || parsed.port > 65535)) {
        return "URI port is malformed.";
      }
      return void 0;
    }
    function hasMalformedPercentEncoding(component) {
      if (component === void 0) return false;
      let percent = component.indexOf("%");
      while (percent !== -1) {
        if (percent + 2 >= component.length || !/^[\da-f]{2}$/iu.test(component.slice(percent + 1, percent + 3))) {
          return true;
        }
        percent = component.indexOf("%", percent + 3);
      }
      return false;
    }
    function isIPLiteral(host) {
      return host[0] === "[" && host[host.length - 1] === "]";
    }
    function hasMalformedComponentPercentEncoding(matches) {
      const host = matches[4];
      return hasMalformedPercentEncoding(matches[3]) || host !== void 0 && !isIPLiteral(host) && hasMalformedPercentEncoding(host) || hasMalformedPercentEncoding(matches[6]) || hasMalformedPercentEncoding(matches[7]) || hasMalformedPercentEncoding(matches[8]);
    }
    function canonicalizeHost(parsed, options, schemeHandler, isIP) {
      if (hasForbiddenDomainHost(parsed, options, schemeHandler, isIP)) {
        parsed.error = parsed.error || MALFORMED_HOST_ERROR;
        return true;
      }
      if (!options.unicodeSupport && (!schemeHandler || !schemeHandler.unicodeSupport) && parsed.host && !isIPLiteral(parsed.host) && (options.domainHost || schemeHandler && schemeHandler.domainHost) && isIP === false && nonSimpleDomain(parsed.host)) {
        let url;
        try {
          url = new URL("http://" + parsed.host);
        } catch (e) {
          parsed.error = parsed.error || "Host's domain name can not be converted to ASCII: " + e;
          return true;
        }
        if (!isHostOnlyURL(url)) {
          parsed.error = parsed.error || MALFORMED_HOST_ERROR;
          return true;
        }
        parsed.host = url.hostname;
      }
      return false;
    }
    function hasForbiddenDomainHost(parsed, options, schemeHandler, isIP) {
      return Boolean(
        parsed.host && isIP === false && !isIPLiteral(parsed.host) && (options.domainHost || schemeHandler && schemeHandler.domainHost) && FORBIDDEN_DOMAIN_HOST_CHARACTER.test(parsed.host)
      );
    }
    function isHostOnlyURL(url) {
      return url.username === "" && url.password === "" && url.port === "" && url.pathname === "/" && url.search === "" && url.hash === "" && url.hostname !== "";
    }
    function parseWithStatus(uri, opts) {
      const options = Object.assign({}, opts);
      const parsed = {
        scheme: void 0,
        userinfo: void 0,
        host: "",
        port: void 0,
        path: "",
        query: void 0,
        fragment: void 0
      };
      let malformedAuthorityOrPort = false;
      let malformedPercentEncoding = false;
      let malformedSchemeSpecific = false;
      let malformedHost = false;
      let malformedIPLiteral = false;
      let malformedScheme = false;
      let isIP = false;
      if (options.reference === "suffix") {
        if (options.scheme) {
          uri = options.scheme + ":" + uri;
        } else {
          uri = "//" + uri;
        }
      }
      const authorityMatch = uri.match(AUTHORITY_PREFIX);
      if (authorityMatch !== null && authorityMatch[1].indexOf("\\") !== -1) {
        parsed.error = "URI authority must not contain a literal backslash.";
        malformedAuthorityOrPort = true;
      }
      const introducerMatch = uri.match(AUTHORITY_INTRODUCER_REGION);
      if (introducerMatch !== null) {
        const region = introducerMatch[1];
        const normalizedRegion = region.replace(/[\t\n\r]/g, "");
        if (normalizedRegion.length >= 2) {
          if (normalizedRegion.slice(0, 2) !== "//") {
            parsed.error = parsed.error || "URI authority must not contain a literal backslash.";
            malformedAuthorityOrPort = true;
          } else if (region.length !== normalizedRegion.length) {
            parsed.error = parsed.error || "URI authority introducer must not contain whitespace.";
            malformedAuthorityOrPort = true;
          }
        }
      }
      const matches = uri.match(URI_PARSE);
      if (matches) {
        parsed.scheme = matches[1];
        parsed.userinfo = matches[3];
        parsed.host = matches[4];
        parsed.port = parseInt(matches[5], 10);
        parsed.path = matches[6] || "";
        parsed.query = matches[7];
        parsed.fragment = matches[8];
        if (parsed.scheme !== void 0) {
          if (VALID_SCHEME.test(parsed.scheme)) {
            parsed.scheme = parsed.scheme.toLowerCase();
          } else {
            parsed.error = parsed.error || MALFORMED_SCHEME_ERROR;
            malformedScheme = true;
          }
        }
        malformedPercentEncoding = hasMalformedComponentPercentEncoding(matches);
        if (malformedPercentEncoding) {
          parsed.error = parsed.error || "URI contains malformed percent-encoding.";
        }
        if (isNaN(parsed.port)) {
          parsed.port = matches[5];
        }
        const parseError = getParseError(parsed, matches);
        if (parseError !== void 0) {
          parsed.error = parsed.error || parseError;
          malformedAuthorityOrPort = true;
        }
        if (parsed.host) {
          const ipv4result = isIPv4(parsed.host);
          if (ipv4result === false) {
            const bracketedIPLiteral = isIPLiteral(parsed.host);
            const hasIPLiteralBracket = parsed.host.indexOf("[") !== -1 || parsed.host.indexOf("]") !== -1;
            const ipv6result = normalizeIPv6(parsed.host);
            isIP = ipv6result.isIPV6 || ipv6result.isIPVFuture === true;
            malformedIPLiteral = hasIPLiteralBracket && (!bracketedIPLiteral || ipv6result.error === true);
            parsed.host = isIP ? ipv6result.host : ipv6result.host.toLowerCase();
            if (malformedIPLiteral) {
              parsed.error = parsed.error || MALFORMED_HOST_ERROR;
              malformedAuthorityOrPort = true;
            }
          } else {
            isIP = true;
          }
        }
        if (parsed.scheme === void 0 && parsed.userinfo === void 0 && parsed.host === void 0 && parsed.port === void 0 && parsed.query === void 0 && !parsed.path) {
          parsed.reference = "same-document";
        } else if (parsed.scheme === void 0) {
          parsed.reference = "relative";
        } else if (parsed.fragment === void 0) {
          parsed.reference = "absolute";
        } else {
          parsed.reference = "uri";
        }
        if (options.reference && options.reference !== "suffix" && options.reference !== parsed.reference) {
          parsed.error = parsed.error || "URI is not a " + options.reference + " reference.";
        }
        const schemeHandler = getSchemeHandler(options.scheme || parsed.scheme);
        if (!malformedIPLiteral) {
          malformedHost = canonicalizeHost(parsed, options, schemeHandler, isIP);
        }
        if (uri.indexOf("%") !== -1 && parsed.host !== void 0 && !malformedIPLiteral) {
          let host = isIP ? parsed.host : normalizePercentEncoding(parsed.host, true);
          if (!isIP) {
            host = normalizePercentEncoding(host.toLowerCase());
          }
          parsed.host = isIP || options.scheme !== "null" ? reescapeHostDelimiters(host, isIP) : host;
        }
        if (!schemeHandler || schemeHandler && !schemeHandler.skipNormalize) {
          if (parsed.path) {
            parsed.path = normalizePathEncoding(parsed.path);
          }
          if (parsed.query) {
            parsed.query = normalizeQueryFragmentEncoding(parsed.query);
          }
          if (parsed.fragment) {
            parsed.fragment = normalizeQueryFragmentEncoding(parsed.fragment);
          }
        }
        if (schemeHandler && schemeHandler.parse) {
          schemeHandler.parse(parsed, options);
          if (schemeHandler === SCHEMES.urn && parsed.nid === void 0) {
            malformedSchemeSpecific = true;
          }
        }
      } else {
        parsed.error = parsed.error || "URI can not be parsed.";
      }
      return { parsed, malformedAuthorityOrPort, malformedPercentEncoding, malformedSchemeSpecific, malformedHost, malformedScheme };
    }
    function parse2(uri, opts) {
      return parseWithStatus(uri, opts).parsed;
    }
    function normalizeString(uri, opts) {
      return normalizeStringWithStatus(uri, opts).normalized;
    }
    function normalizeStringWithStatus(uri, opts) {
      const { parsed, malformedAuthorityOrPort, malformedPercentEncoding, malformedSchemeSpecific, malformedHost, malformedScheme } = parseWithStatus(uri, opts);
      return {
        normalized: malformedAuthorityOrPort || malformedPercentEncoding || malformedSchemeSpecific || malformedHost || malformedScheme ? uri : serialize(parsed, opts),
        malformedAuthorityOrPort,
        malformedPercentEncoding,
        malformedSchemeSpecific,
        malformedHost,
        malformedScheme
      };
    }
    function normalizeComparableURI(uri, opts) {
      if (typeof uri !== "string" && typeof uri !== "object") {
        return void 0;
      }
      let value;
      try {
        value = typeof uri === "string" ? uri : serialize(uri, opts);
      } catch {
        return void 0;
      }
      const { normalized, malformedAuthorityOrPort, malformedPercentEncoding, malformedSchemeSpecific, malformedHost, malformedScheme } = normalizeStringWithStatus(value, opts);
      return malformedAuthorityOrPort || malformedPercentEncoding || malformedSchemeSpecific || malformedHost || malformedScheme ? void 0 : normalized;
    }
    var fastUri = {
      SCHEMES,
      normalize,
      resolve: resolve5,
      resolveComponent,
      equal,
      serialize,
      parse: parse2
    };
    module.exports = fastUri;
    module.exports.default = fastUri;
    module.exports.fastUri = fastUri;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/uri.js
var require_uri = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/uri.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var uri = require_fast_uri();
    uri.code = 'require("ajv/dist/runtime/uri").default';
    exports.default = uri;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/core.js
var require_core = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/core.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.CodeGen = exports.Name = exports.nil = exports.stringify = exports.str = exports._ = exports.KeywordCxt = void 0;
    var validate_1 = require_validate();
    Object.defineProperty(exports, "KeywordCxt", { enumerable: true, get: function() {
      return validate_1.KeywordCxt;
    } });
    var codegen_1 = require_codegen();
    Object.defineProperty(exports, "_", { enumerable: true, get: function() {
      return codegen_1._;
    } });
    Object.defineProperty(exports, "str", { enumerable: true, get: function() {
      return codegen_1.str;
    } });
    Object.defineProperty(exports, "stringify", { enumerable: true, get: function() {
      return codegen_1.stringify;
    } });
    Object.defineProperty(exports, "nil", { enumerable: true, get: function() {
      return codegen_1.nil;
    } });
    Object.defineProperty(exports, "Name", { enumerable: true, get: function() {
      return codegen_1.Name;
    } });
    Object.defineProperty(exports, "CodeGen", { enumerable: true, get: function() {
      return codegen_1.CodeGen;
    } });
    var validation_error_1 = require_validation_error();
    var ref_error_1 = require_ref_error();
    var rules_1 = require_rules();
    var compile_1 = require_compile();
    var codegen_2 = require_codegen();
    var resolve_1 = require_resolve();
    var dataType_1 = require_dataType();
    var util_1 = require_util();
    var $dataRefSchema = require_data();
    var uri_1 = require_uri();
    var defaultRegExp = (str, flags2) => new RegExp(str, flags2);
    defaultRegExp.code = "new RegExp";
    var META_IGNORE_OPTIONS = ["removeAdditional", "useDefaults", "coerceTypes"];
    var EXT_SCOPE_NAMES = /* @__PURE__ */ new Set([
      "validate",
      "serialize",
      "parse",
      "wrapper",
      "root",
      "schema",
      "keyword",
      "pattern",
      "formats",
      "validate$data",
      "func",
      "obj",
      "Error"
    ]);
    var removedOptions = {
      errorDataPath: "",
      format: "`validateFormats: false` can be used instead.",
      nullable: '"nullable" keyword is supported by default.',
      jsonPointers: "Deprecated jsPropertySyntax can be used instead.",
      extendRefs: "Deprecated ignoreKeywordsWithRef can be used instead.",
      missingRefs: "Pass empty schema with $id that should be ignored to ajv.addSchema.",
      processCode: "Use option `code: {process: (code, schemaEnv: object) => string}`",
      sourceCode: "Use option `code: {source: true}`",
      strictDefaults: "It is default now, see option `strict`.",
      strictKeywords: "It is default now, see option `strict`.",
      uniqueItems: '"uniqueItems" keyword is always validated.',
      unknownFormats: "Disable strict mode or pass `true` to `ajv.addFormat` (or `formats` option).",
      cache: "Map is used as cache, schema object as key.",
      serialize: "Map is used as cache, schema object as key.",
      ajvErrors: "It is default now."
    };
    var deprecatedOptions = {
      ignoreKeywordsWithRef: "",
      jsPropertySyntax: "",
      unicode: '"minLength"/"maxLength" account for unicode characters by default.'
    };
    var MAX_EXPRESSION = 200;
    function requiredOptions(o) {
      var _a, _b, _c, _d, _e, _f, _g, _h, _j, _k, _l, _m, _o, _p, _q, _r, _s, _t, _u, _v, _w, _x, _y, _z, _0;
      const s = o.strict;
      const _optz = (_a = o.code) === null || _a === void 0 ? void 0 : _a.optimize;
      const optimize = _optz === true || _optz === void 0 ? 1 : _optz || 0;
      const regExp = (_c = (_b = o.code) === null || _b === void 0 ? void 0 : _b.regExp) !== null && _c !== void 0 ? _c : defaultRegExp;
      const uriResolver = (_d = o.uriResolver) !== null && _d !== void 0 ? _d : uri_1.default;
      return {
        strictSchema: (_f = (_e = o.strictSchema) !== null && _e !== void 0 ? _e : s) !== null && _f !== void 0 ? _f : true,
        strictNumbers: (_h = (_g = o.strictNumbers) !== null && _g !== void 0 ? _g : s) !== null && _h !== void 0 ? _h : true,
        strictTypes: (_k = (_j = o.strictTypes) !== null && _j !== void 0 ? _j : s) !== null && _k !== void 0 ? _k : "log",
        strictTuples: (_m = (_l = o.strictTuples) !== null && _l !== void 0 ? _l : s) !== null && _m !== void 0 ? _m : "log",
        strictRequired: (_p = (_o = o.strictRequired) !== null && _o !== void 0 ? _o : s) !== null && _p !== void 0 ? _p : false,
        code: o.code ? { ...o.code, optimize, regExp } : { optimize, regExp },
        loopRequired: (_q = o.loopRequired) !== null && _q !== void 0 ? _q : MAX_EXPRESSION,
        loopEnum: (_r = o.loopEnum) !== null && _r !== void 0 ? _r : MAX_EXPRESSION,
        meta: (_s = o.meta) !== null && _s !== void 0 ? _s : true,
        messages: (_t = o.messages) !== null && _t !== void 0 ? _t : true,
        inlineRefs: (_u = o.inlineRefs) !== null && _u !== void 0 ? _u : true,
        schemaId: (_v = o.schemaId) !== null && _v !== void 0 ? _v : "$id",
        addUsedSchema: (_w = o.addUsedSchema) !== null && _w !== void 0 ? _w : true,
        validateSchema: (_x = o.validateSchema) !== null && _x !== void 0 ? _x : true,
        validateFormats: (_y = o.validateFormats) !== null && _y !== void 0 ? _y : true,
        unicodeRegExp: (_z = o.unicodeRegExp) !== null && _z !== void 0 ? _z : true,
        int32range: (_0 = o.int32range) !== null && _0 !== void 0 ? _0 : true,
        uriResolver
      };
    }
    var Ajv2 = class {
      constructor(opts = {}) {
        this.schemas = {};
        this.refs = {};
        this.formats = /* @__PURE__ */ Object.create(null);
        this._compilations = /* @__PURE__ */ new Set();
        this._loading = {};
        this._cache = /* @__PURE__ */ new Map();
        opts = this.opts = { ...opts, ...requiredOptions(opts) };
        const { es5, lines } = this.opts.code;
        this.scope = new codegen_2.ValueScope({ scope: {}, prefixes: EXT_SCOPE_NAMES, es5, lines });
        this.logger = getLogger(opts.logger);
        const formatOpt = opts.validateFormats;
        opts.validateFormats = false;
        this.RULES = (0, rules_1.getRules)();
        checkOptions.call(this, removedOptions, opts, "NOT SUPPORTED");
        checkOptions.call(this, deprecatedOptions, opts, "DEPRECATED", "warn");
        this._metaOpts = getMetaSchemaOptions.call(this);
        if (opts.formats)
          addInitialFormats.call(this);
        this._addVocabularies();
        this._addDefaultMetaSchema();
        if (opts.keywords)
          addInitialKeywords.call(this, opts.keywords);
        if (typeof opts.meta == "object")
          this.addMetaSchema(opts.meta);
        addInitialSchemas.call(this);
        opts.validateFormats = formatOpt;
      }
      _addVocabularies() {
        this.addKeyword("$async");
      }
      _addDefaultMetaSchema() {
        const { $data, meta, schemaId } = this.opts;
        let _dataRefSchema = $dataRefSchema;
        if (schemaId === "id") {
          _dataRefSchema = { ...$dataRefSchema };
          _dataRefSchema.id = _dataRefSchema.$id;
          delete _dataRefSchema.$id;
        }
        if (meta && $data)
          this.addMetaSchema(_dataRefSchema, _dataRefSchema[schemaId], false);
      }
      defaultMeta() {
        const { meta, schemaId } = this.opts;
        return this.opts.defaultMeta = typeof meta == "object" ? meta[schemaId] || meta : void 0;
      }
      validate(schemaKeyRef, data) {
        let v;
        if (typeof schemaKeyRef == "string") {
          v = this.getSchema(schemaKeyRef);
          if (!v)
            throw new Error(`no schema with key or ref "${schemaKeyRef}"`);
        } else {
          v = this.compile(schemaKeyRef);
        }
        const valid = v(data);
        if (!("$async" in v))
          this.errors = v.errors;
        return valid;
      }
      compile(schema, _meta) {
        const sch = this._addSchema(schema, _meta);
        return sch.validate || this._compileSchemaEnv(sch);
      }
      compileAsync(schema, meta) {
        if (typeof this.opts.loadSchema != "function") {
          throw new Error("options.loadSchema should be a function");
        }
        const { loadSchema } = this.opts;
        return runCompileAsync.call(this, schema, meta);
        async function runCompileAsync(_schema, _meta) {
          await loadMetaSchema.call(this, _schema.$schema);
          const sch = this._addSchema(_schema, _meta);
          return sch.validate || _compileAsync.call(this, sch);
        }
        async function loadMetaSchema($ref) {
          if ($ref && !this.getSchema($ref)) {
            await runCompileAsync.call(this, { $ref }, true);
          }
        }
        async function _compileAsync(sch) {
          try {
            return this._compileSchemaEnv(sch);
          } catch (e) {
            if (!(e instanceof ref_error_1.default))
              throw e;
            checkLoaded.call(this, e);
            await loadMissingSchema.call(this, e.missingSchema);
            return _compileAsync.call(this, sch);
          }
        }
        function checkLoaded({ missingSchema: ref, missingRef }) {
          if (this.refs[ref]) {
            throw new Error(`AnySchema ${ref} is loaded but ${missingRef} cannot be resolved`);
          }
        }
        async function loadMissingSchema(ref) {
          const _schema = await _loadSchema.call(this, ref);
          if (!this.refs[ref])
            await loadMetaSchema.call(this, _schema.$schema);
          if (!this.refs[ref])
            this.addSchema(_schema, ref, meta);
        }
        async function _loadSchema(ref) {
          const p = this._loading[ref];
          if (p)
            return p;
          try {
            return await (this._loading[ref] = loadSchema(ref));
          } finally {
            delete this._loading[ref];
          }
        }
      }
      // Adds schema to the instance
      addSchema(schema, key, _meta, _validateSchema = this.opts.validateSchema) {
        if (Array.isArray(schema)) {
          for (const sch of schema)
            this.addSchema(sch, void 0, _meta, _validateSchema);
          return this;
        }
        let id;
        if (typeof schema === "object") {
          const { schemaId } = this.opts;
          id = schema[schemaId];
          if (id !== void 0 && typeof id != "string") {
            throw new Error(`schema ${schemaId} must be string`);
          }
        }
        key = (0, resolve_1.normalizeId)(key || id);
        this._checkUnique(key);
        this.schemas[key] = this._addSchema(schema, _meta, key, _validateSchema, true);
        return this;
      }
      // Add schema that will be used to validate other schemas
      // options in META_IGNORE_OPTIONS are alway set to false
      addMetaSchema(schema, key, _validateSchema = this.opts.validateSchema) {
        this.addSchema(schema, key, true, _validateSchema);
        return this;
      }
      //  Validate schema against its meta-schema
      validateSchema(schema, throwOrLogError) {
        if (typeof schema == "boolean")
          return true;
        let $schema;
        $schema = schema.$schema;
        if ($schema !== void 0 && typeof $schema != "string") {
          throw new Error("$schema must be a string");
        }
        $schema = $schema || this.opts.defaultMeta || this.defaultMeta();
        if (!$schema) {
          this.logger.warn("meta-schema not available");
          this.errors = null;
          return true;
        }
        const valid = this.validate($schema, schema);
        if (!valid && throwOrLogError) {
          const message = "schema is invalid: " + this.errorsText();
          if (this.opts.validateSchema === "log")
            this.logger.error(message);
          else
            throw new Error(message);
        }
        return valid;
      }
      // Get compiled schema by `key` or `ref`.
      // (`key` that was passed to `addSchema` or full schema reference - `schema.$id` or resolved id)
      getSchema(keyRef) {
        let sch;
        while (typeof (sch = getSchEnv.call(this, keyRef)) == "string")
          keyRef = sch;
        if (sch === void 0) {
          const { schemaId } = this.opts;
          const root = new compile_1.SchemaEnv({ schema: {}, schemaId });
          sch = compile_1.resolveSchema.call(this, root, keyRef);
          if (!sch)
            return;
          this.refs[keyRef] = sch;
        }
        return sch.validate || this._compileSchemaEnv(sch);
      }
      // Remove cached schema(s).
      // If no parameter is passed all schemas but meta-schemas are removed.
      // If RegExp is passed all schemas with key/id matching pattern but meta-schemas are removed.
      // Even if schema is referenced by other schemas it still can be removed as other schemas have local references.
      removeSchema(schemaKeyRef) {
        if (schemaKeyRef instanceof RegExp) {
          this._removeAllSchemas(this.schemas, schemaKeyRef);
          this._removeAllSchemas(this.refs, schemaKeyRef);
          return this;
        }
        switch (typeof schemaKeyRef) {
          case "undefined":
            this._removeAllSchemas(this.schemas);
            this._removeAllSchemas(this.refs);
            this._cache.clear();
            return this;
          case "string": {
            const sch = getSchEnv.call(this, schemaKeyRef);
            if (typeof sch == "object")
              this._cache.delete(sch.schema);
            delete this.schemas[schemaKeyRef];
            delete this.refs[schemaKeyRef];
            return this;
          }
          case "object": {
            const cacheKey = schemaKeyRef;
            this._cache.delete(cacheKey);
            let id = schemaKeyRef[this.opts.schemaId];
            if (id) {
              id = (0, resolve_1.normalizeId)(id);
              delete this.schemas[id];
              delete this.refs[id];
            }
            return this;
          }
          default:
            throw new Error("ajv.removeSchema: invalid parameter");
        }
      }
      // add "vocabulary" - a collection of keywords
      addVocabulary(definitions) {
        for (const def of definitions)
          this.addKeyword(def);
        return this;
      }
      addKeyword(kwdOrDef, def) {
        let keyword;
        if (typeof kwdOrDef == "string") {
          keyword = kwdOrDef;
          if (typeof def == "object") {
            this.logger.warn("these parameters are deprecated, see docs for addKeyword");
            def.keyword = keyword;
          }
        } else if (typeof kwdOrDef == "object" && def === void 0) {
          def = kwdOrDef;
          keyword = def.keyword;
          if (Array.isArray(keyword) && !keyword.length) {
            throw new Error("addKeywords: keyword must be string or non-empty array");
          }
        } else {
          throw new Error("invalid addKeywords parameters");
        }
        checkKeyword.call(this, keyword, def);
        if (!def) {
          (0, util_1.eachItem)(keyword, (kwd) => addRule.call(this, kwd));
          return this;
        }
        keywordMetaschema.call(this, def);
        const definition = {
          ...def,
          type: (0, dataType_1.getJSONTypes)(def.type),
          schemaType: (0, dataType_1.getJSONTypes)(def.schemaType)
        };
        (0, util_1.eachItem)(keyword, definition.type.length === 0 ? (k) => addRule.call(this, k, definition) : (k) => definition.type.forEach((t) => addRule.call(this, k, definition, t)));
        return this;
      }
      getKeyword(keyword) {
        const rule = this.RULES.all[keyword];
        return typeof rule == "object" ? rule.definition : !!rule;
      }
      // Remove keyword
      removeKeyword(keyword) {
        const { RULES } = this;
        delete RULES.keywords[keyword];
        delete RULES.all[keyword];
        for (const group of RULES.rules) {
          const i = group.rules.findIndex((rule) => rule.keyword === keyword);
          if (i >= 0)
            group.rules.splice(i, 1);
        }
        return this;
      }
      // Add format
      addFormat(name, format) {
        if (typeof format == "string")
          format = new RegExp(format);
        this.formats[name] = format;
        return this;
      }
      errorsText(errors = this.errors, { separator = ", ", dataVar = "data" } = {}) {
        if (!errors || errors.length === 0)
          return "No errors";
        return errors.map((e) => `${dataVar}${e.instancePath} ${e.message}`).reduce((text2, msg) => text2 + separator + msg);
      }
      $dataMetaSchema(metaSchema, keywordsJsonPointers) {
        const rules = this.RULES.all;
        metaSchema = JSON.parse(JSON.stringify(metaSchema));
        for (const jsonPointer of keywordsJsonPointers) {
          const segments = jsonPointer.split("/").slice(1);
          let keywords = metaSchema;
          for (const seg of segments)
            keywords = keywords[seg];
          for (const key in rules) {
            const rule = rules[key];
            if (typeof rule != "object")
              continue;
            const { $data } = rule.definition;
            const schema = keywords[key];
            if ($data && schema)
              keywords[key] = schemaOrData(schema);
          }
        }
        return metaSchema;
      }
      _removeAllSchemas(schemas, regex) {
        for (const keyRef in schemas) {
          const sch = schemas[keyRef];
          if (!regex || regex.test(keyRef)) {
            if (typeof sch == "string") {
              delete schemas[keyRef];
            } else if (sch && !sch.meta) {
              this._cache.delete(sch.schema);
              delete schemas[keyRef];
            }
          }
        }
      }
      _addSchema(schema, meta, baseId, validateSchema = this.opts.validateSchema, addSchema = this.opts.addUsedSchema) {
        let id;
        const { schemaId } = this.opts;
        if (typeof schema == "object") {
          id = schema[schemaId];
        } else {
          if (this.opts.jtd)
            throw new Error("schema must be object");
          else if (typeof schema != "boolean")
            throw new Error("schema must be object or boolean");
        }
        let sch = this._cache.get(schema);
        if (sch !== void 0)
          return sch;
        baseId = (0, resolve_1.normalizeId)(id || baseId);
        const localRefs = resolve_1.getSchemaRefs.call(this, schema, baseId);
        sch = new compile_1.SchemaEnv({ schema, schemaId, meta, baseId, localRefs });
        this._cache.set(sch.schema, sch);
        if (addSchema && !baseId.startsWith("#")) {
          if (baseId)
            this._checkUnique(baseId);
          this.refs[baseId] = sch;
        }
        if (validateSchema)
          this.validateSchema(schema, true);
        return sch;
      }
      _checkUnique(id) {
        if (this.schemas[id] || this.refs[id]) {
          throw new Error(`schema with key or id "${id}" already exists`);
        }
      }
      _compileSchemaEnv(sch) {
        if (sch.meta)
          this._compileMetaSchema(sch);
        else
          compile_1.compileSchema.call(this, sch);
        if (!sch.validate)
          throw new Error("ajv implementation error");
        return sch.validate;
      }
      _compileMetaSchema(sch) {
        const currentOpts = this.opts;
        this.opts = this._metaOpts;
        try {
          compile_1.compileSchema.call(this, sch);
        } finally {
          this.opts = currentOpts;
        }
      }
    };
    Ajv2.ValidationError = validation_error_1.default;
    Ajv2.MissingRefError = ref_error_1.default;
    exports.default = Ajv2;
    function checkOptions(checkOpts, options, msg, log = "error") {
      for (const key in checkOpts) {
        const opt = key;
        if (opt in options)
          this.logger[log](`${msg}: option ${key}. ${checkOpts[opt]}`);
      }
    }
    function getSchEnv(keyRef) {
      keyRef = (0, resolve_1.normalizeId)(keyRef);
      return this.schemas[keyRef] || this.refs[keyRef];
    }
    function addInitialSchemas() {
      const optsSchemas = this.opts.schemas;
      if (!optsSchemas)
        return;
      if (Array.isArray(optsSchemas))
        this.addSchema(optsSchemas);
      else
        for (const key in optsSchemas)
          this.addSchema(optsSchemas[key], key);
    }
    function addInitialFormats() {
      for (const name in this.opts.formats) {
        const format = this.opts.formats[name];
        if (format)
          this.addFormat(name, format);
      }
    }
    function addInitialKeywords(defs) {
      if (Array.isArray(defs)) {
        this.addVocabulary(defs);
        return;
      }
      this.logger.warn("keywords option as map is deprecated, pass array");
      for (const keyword in defs) {
        const def = defs[keyword];
        if (!def.keyword)
          def.keyword = keyword;
        this.addKeyword(def);
      }
    }
    function getMetaSchemaOptions() {
      const metaOpts = { ...this.opts };
      for (const opt of META_IGNORE_OPTIONS)
        delete metaOpts[opt];
      return metaOpts;
    }
    var noLogs = { log() {
    }, warn() {
    }, error() {
    } };
    function getLogger(logger) {
      if (logger === false)
        return noLogs;
      if (logger === void 0)
        return console;
      if (logger.log && logger.warn && logger.error)
        return logger;
      throw new Error("logger must implement log, warn and error methods");
    }
    var KEYWORD_NAME = /^[a-z_$][a-z0-9_$:-]*$/i;
    function checkKeyword(keyword, def) {
      const { RULES } = this;
      (0, util_1.eachItem)(keyword, (kwd) => {
        if (RULES.keywords[kwd])
          throw new Error(`Keyword ${kwd} is already defined`);
        if (!KEYWORD_NAME.test(kwd))
          throw new Error(`Keyword ${kwd} has invalid name`);
      });
      if (!def)
        return;
      if (def.$data && !("code" in def || "validate" in def)) {
        throw new Error('$data keyword must have "code" or "validate" function');
      }
    }
    function addRule(keyword, definition, dataType) {
      var _a;
      const post = definition === null || definition === void 0 ? void 0 : definition.post;
      if (dataType && post)
        throw new Error('keyword with "post" flag cannot have "type"');
      const { RULES } = this;
      let ruleGroup = post ? RULES.post : RULES.rules.find(({ type: t }) => t === dataType);
      if (!ruleGroup) {
        ruleGroup = { type: dataType, rules: [] };
        RULES.rules.push(ruleGroup);
      }
      RULES.keywords[keyword] = true;
      if (!definition)
        return;
      const rule = {
        keyword,
        definition: {
          ...definition,
          type: (0, dataType_1.getJSONTypes)(definition.type),
          schemaType: (0, dataType_1.getJSONTypes)(definition.schemaType)
        }
      };
      if (definition.before)
        addBeforeRule.call(this, ruleGroup, rule, definition.before);
      else
        ruleGroup.rules.push(rule);
      RULES.all[keyword] = rule;
      (_a = definition.implements) === null || _a === void 0 ? void 0 : _a.forEach((kwd) => this.addKeyword(kwd));
    }
    function addBeforeRule(ruleGroup, rule, before) {
      const i = ruleGroup.rules.findIndex((_rule) => _rule.keyword === before);
      if (i >= 0) {
        ruleGroup.rules.splice(i, 0, rule);
      } else {
        ruleGroup.rules.push(rule);
        this.logger.warn(`rule ${before} is not defined`);
      }
    }
    function keywordMetaschema(def) {
      let { metaSchema } = def;
      if (metaSchema === void 0)
        return;
      if (def.$data && this.opts.$data)
        metaSchema = schemaOrData(metaSchema);
      def.validateSchema = this.compile(metaSchema, true);
    }
    var $dataRef = {
      $ref: "https://raw.githubusercontent.com/ajv-validator/ajv/master/lib/refs/data.json#"
    };
    function schemaOrData(schema) {
      return { anyOf: [schema, $dataRef] };
    }
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/core/id.js
var require_id = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/core/id.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var def = {
      keyword: "id",
      code() {
        throw new Error('NOT SUPPORTED: keyword "id", use "$id" for schema ID');
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/core/ref.js
var require_ref = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/core/ref.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.callRef = exports.getValidate = void 0;
    var ref_error_1 = require_ref_error();
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var compile_1 = require_compile();
    var util_1 = require_util();
    var def = {
      keyword: "$ref",
      schemaType: "string",
      code(cxt) {
        const { gen, schema: $ref, it } = cxt;
        const { baseId, schemaEnv: env, validateName, opts, self } = it;
        const { root } = env;
        if (($ref === "#" || $ref === "#/") && baseId === root.baseId)
          return callRootRef();
        const schOrEnv = compile_1.resolveRef.call(self, root, baseId, $ref);
        if (schOrEnv === void 0)
          throw new ref_error_1.default(it.opts.uriResolver, baseId, $ref);
        if (schOrEnv instanceof compile_1.SchemaEnv)
          return callValidate(schOrEnv);
        return inlineRefSchema(schOrEnv);
        function callRootRef() {
          if (env === root)
            return callRef(cxt, validateName, env, env.$async);
          const rootName = gen.scopeValue("root", { ref: root });
          return callRef(cxt, (0, codegen_1._)`${rootName}.validate`, root, root.$async);
        }
        function callValidate(sch) {
          const v = getValidate(cxt, sch);
          callRef(cxt, v, sch, sch.$async);
        }
        function inlineRefSchema(sch) {
          const schName = gen.scopeValue("schema", opts.code.source === true ? { ref: sch, code: (0, codegen_1.stringify)(sch) } : { ref: sch });
          const valid = gen.name("valid");
          const schCxt = cxt.subschema({
            schema: sch,
            dataTypes: [],
            schemaPath: codegen_1.nil,
            topSchemaRef: schName,
            errSchemaPath: $ref
          }, valid);
          cxt.mergeEvaluated(schCxt);
          cxt.ok(valid);
        }
      }
    };
    function getValidate(cxt, sch) {
      const { gen } = cxt;
      return sch.validate ? gen.scopeValue("validate", { ref: sch.validate }) : (0, codegen_1._)`${gen.scopeValue("wrapper", { ref: sch })}.validate`;
    }
    exports.getValidate = getValidate;
    function callRef(cxt, v, sch, $async) {
      const { gen, it } = cxt;
      const { allErrors, schemaEnv: env, opts } = it;
      const passCxt = opts.passContext ? names_1.default.this : codegen_1.nil;
      if ($async)
        callAsyncRef();
      else
        callSyncRef();
      function callAsyncRef() {
        if (!env.$async)
          throw new Error("async schema referenced by sync schema");
        const valid = gen.let("valid");
        gen.try(() => {
          gen.code((0, codegen_1._)`await ${(0, code_1.callValidateCode)(cxt, v, passCxt)}`);
          addEvaluatedFrom(v);
          if (!allErrors)
            gen.assign(valid, true);
        }, (e) => {
          gen.if((0, codegen_1._)`!(${e} instanceof ${it.ValidationError})`, () => gen.throw(e));
          addErrorsFrom(e);
          if (!allErrors)
            gen.assign(valid, false);
        });
        cxt.ok(valid);
      }
      function callSyncRef() {
        cxt.result((0, code_1.callValidateCode)(cxt, v, passCxt), () => addEvaluatedFrom(v), () => addErrorsFrom(v));
      }
      function addErrorsFrom(source) {
        const errs = (0, codegen_1._)`${source}.errors`;
        gen.assign(names_1.default.vErrors, (0, codegen_1._)`${names_1.default.vErrors} === null ? ${errs} : ${names_1.default.vErrors}.concat(${errs})`);
        gen.assign(names_1.default.errors, (0, codegen_1._)`${names_1.default.vErrors}.length`);
      }
      function addEvaluatedFrom(source) {
        var _a;
        if (!it.opts.unevaluated)
          return;
        const schEvaluated = (_a = sch === null || sch === void 0 ? void 0 : sch.validate) === null || _a === void 0 ? void 0 : _a.evaluated;
        if (it.props !== true) {
          if (schEvaluated && !schEvaluated.dynamicProps) {
            if (schEvaluated.props !== void 0) {
              it.props = util_1.mergeEvaluated.props(gen, schEvaluated.props, it.props);
            }
          } else {
            const props = gen.var("props", (0, codegen_1._)`${source}.evaluated.props`);
            it.props = util_1.mergeEvaluated.props(gen, props, it.props, codegen_1.Name);
          }
        }
        if (it.items !== true) {
          if (schEvaluated && !schEvaluated.dynamicItems) {
            if (schEvaluated.items !== void 0) {
              it.items = util_1.mergeEvaluated.items(gen, schEvaluated.items, it.items);
            }
          } else {
            const items = gen.var("items", (0, codegen_1._)`${source}.evaluated.items`);
            it.items = util_1.mergeEvaluated.items(gen, items, it.items, codegen_1.Name);
          }
        }
      }
    }
    exports.callRef = callRef;
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/core/index.js
var require_core2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/core/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var id_1 = require_id();
    var ref_1 = require_ref();
    var core = [
      "$schema",
      "$id",
      "$defs",
      "$vocabulary",
      { keyword: "$comment" },
      "definitions",
      id_1.default,
      ref_1.default
    ];
    exports.default = core;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitNumber.js
var require_limitNumber = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitNumber.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var ops = codegen_1.operators;
    var KWDs = {
      maximum: { okStr: "<=", ok: ops.LTE, fail: ops.GT },
      minimum: { okStr: ">=", ok: ops.GTE, fail: ops.LT },
      exclusiveMaximum: { okStr: "<", ok: ops.LT, fail: ops.GTE },
      exclusiveMinimum: { okStr: ">", ok: ops.GT, fail: ops.LTE }
    };
    var error = {
      message: ({ keyword, schemaCode }) => (0, codegen_1.str)`must be ${KWDs[keyword].okStr} ${schemaCode}`,
      params: ({ keyword, schemaCode }) => (0, codegen_1._)`{comparison: ${KWDs[keyword].okStr}, limit: ${schemaCode}}`
    };
    var def = {
      keyword: Object.keys(KWDs),
      type: "number",
      schemaType: "number",
      $data: true,
      error,
      code(cxt) {
        const { keyword, data, schemaCode } = cxt;
        cxt.fail$data((0, codegen_1._)`${data} ${KWDs[keyword].fail} ${schemaCode} || isNaN(${data})`);
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/multipleOf.js
var require_multipleOf = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/multipleOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error = {
      message: ({ schemaCode }) => (0, codegen_1.str)`must be multiple of ${schemaCode}`,
      params: ({ schemaCode }) => (0, codegen_1._)`{multipleOf: ${schemaCode}}`
    };
    var def = {
      keyword: "multipleOf",
      type: "number",
      schemaType: "number",
      $data: true,
      error,
      code(cxt) {
        const { gen, data, schemaCode, it } = cxt;
        const prec = it.opts.multipleOfPrecision;
        const res = gen.let("res");
        const invalid = prec ? (0, codegen_1._)`Math.abs(Math.round(${res}) - ${res}) > 1e-${prec}` : (0, codegen_1._)`${res} !== parseInt(${res})`;
        cxt.fail$data((0, codegen_1._)`(${schemaCode} === 0 || (${res} = ${data}/${schemaCode}, ${invalid}))`);
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/ucs2length.js
var require_ucs2length = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/ucs2length.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    function ucs2length(str) {
      const len = str.length;
      let length = 0;
      let pos = 0;
      let value;
      while (pos < len) {
        length++;
        value = str.charCodeAt(pos++);
        if (value >= 55296 && value <= 56319 && pos < len) {
          value = str.charCodeAt(pos);
          if ((value & 64512) === 56320)
            pos++;
        }
      }
      return length;
    }
    exports.default = ucs2length;
    ucs2length.code = 'require("ajv/dist/runtime/ucs2length").default';
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitLength.js
var require_limitLength = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitLength.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var ucs2length_1 = require_ucs2length();
    var error = {
      message({ keyword, schemaCode }) {
        const comp = keyword === "maxLength" ? "more" : "fewer";
        return (0, codegen_1.str)`must NOT have ${comp} than ${schemaCode} characters`;
      },
      params: ({ schemaCode }) => (0, codegen_1._)`{limit: ${schemaCode}}`
    };
    var def = {
      keyword: ["maxLength", "minLength"],
      type: "string",
      schemaType: "number",
      $data: true,
      error,
      code(cxt) {
        const { keyword, data, schemaCode, it } = cxt;
        const op = keyword === "maxLength" ? codegen_1.operators.GT : codegen_1.operators.LT;
        const len = it.opts.unicode === false ? (0, codegen_1._)`${data}.length` : (0, codegen_1._)`${(0, util_1.useFunc)(cxt.gen, ucs2length_1.default)}(${data})`;
        cxt.fail$data((0, codegen_1._)`${len} ${op} ${schemaCode}`);
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/pattern.js
var require_pattern = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/pattern.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var util_1 = require_util();
    var codegen_1 = require_codegen();
    var error = {
      message: ({ schemaCode }) => (0, codegen_1.str)`must match pattern "${schemaCode}"`,
      params: ({ schemaCode }) => (0, codegen_1._)`{pattern: ${schemaCode}}`
    };
    var def = {
      keyword: "pattern",
      type: "string",
      schemaType: "string",
      $data: true,
      error,
      code(cxt) {
        const { gen, data, $data, schema, schemaCode, it } = cxt;
        const u = it.opts.unicodeRegExp ? "u" : "";
        if ($data) {
          const { regExp } = it.opts.code;
          const regExpCode = regExp.code === "new RegExp" ? (0, codegen_1._)`new RegExp` : (0, util_1.useFunc)(gen, regExp);
          const valid = gen.let("valid");
          gen.try(() => gen.assign(valid, (0, codegen_1._)`${regExpCode}(${schemaCode}, ${u}).test(${data})`), () => gen.assign(valid, false));
          cxt.fail$data((0, codegen_1._)`!${valid}`);
        } else {
          const regExp = (0, code_1.usePattern)(cxt, schema);
          cxt.fail$data((0, codegen_1._)`!${regExp}.test(${data})`);
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitProperties.js
var require_limitProperties = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitProperties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error = {
      message({ keyword, schemaCode }) {
        const comp = keyword === "maxProperties" ? "more" : "fewer";
        return (0, codegen_1.str)`must NOT have ${comp} than ${schemaCode} properties`;
      },
      params: ({ schemaCode }) => (0, codegen_1._)`{limit: ${schemaCode}}`
    };
    var def = {
      keyword: ["maxProperties", "minProperties"],
      type: "object",
      schemaType: "number",
      $data: true,
      error,
      code(cxt) {
        const { keyword, data, schemaCode } = cxt;
        const op = keyword === "maxProperties" ? codegen_1.operators.GT : codegen_1.operators.LT;
        cxt.fail$data((0, codegen_1._)`Object.keys(${data}).length ${op} ${schemaCode}`);
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/required.js
var require_required = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/required.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error = {
      message: ({ params: { missingProperty } }) => (0, codegen_1.str)`must have required property '${missingProperty}'`,
      params: ({ params: { missingProperty } }) => (0, codegen_1._)`{missingProperty: ${missingProperty}}`
    };
    var def = {
      keyword: "required",
      type: "object",
      schemaType: "array",
      $data: true,
      error,
      code(cxt) {
        const { gen, schema, schemaCode, data, $data, it } = cxt;
        const { opts } = it;
        if (!$data && schema.length === 0)
          return;
        const useLoop = schema.length >= opts.loopRequired;
        if (it.allErrors)
          allErrorsMode();
        else
          exitOnErrorMode();
        if (opts.strictRequired) {
          const props = cxt.parentSchema.properties;
          const { definedProperties } = cxt.it;
          for (const requiredKey of schema) {
            if ((props === null || props === void 0 ? void 0 : props[requiredKey]) === void 0 && !definedProperties.has(requiredKey)) {
              const schemaPath = it.schemaEnv.baseId + it.errSchemaPath;
              const msg = `required property "${requiredKey}" is not defined at "${schemaPath}" (strictRequired)`;
              (0, util_1.checkStrictMode)(it, msg, it.opts.strictRequired);
            }
          }
        }
        function allErrorsMode() {
          if (useLoop || $data) {
            cxt.block$data(codegen_1.nil, loopAllRequired);
          } else {
            for (const prop of schema) {
              (0, code_1.checkReportMissingProp)(cxt, prop);
            }
          }
        }
        function exitOnErrorMode() {
          const missing = gen.let("missing");
          if (useLoop || $data) {
            const valid = gen.let("valid", true);
            cxt.block$data(valid, () => loopUntilMissing(missing, valid));
            cxt.ok(valid);
          } else {
            gen.if((0, code_1.checkMissingProp)(cxt, schema, missing));
            (0, code_1.reportMissingProp)(cxt, missing);
            gen.else();
          }
        }
        function loopAllRequired() {
          gen.forOf("prop", schemaCode, (prop) => {
            cxt.setParams({ missingProperty: prop });
            gen.if((0, code_1.noPropertyInData)(gen, data, prop, opts.ownProperties), () => cxt.error());
          });
        }
        function loopUntilMissing(missing, valid) {
          cxt.setParams({ missingProperty: missing });
          gen.forOf(missing, schemaCode, () => {
            gen.assign(valid, (0, code_1.propertyInData)(gen, data, missing, opts.ownProperties));
            gen.if((0, codegen_1.not)(valid), () => {
              cxt.error();
              gen.break();
            });
          }, codegen_1.nil);
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitItems.js
var require_limitItems = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/limitItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error = {
      message({ keyword, schemaCode }) {
        const comp = keyword === "maxItems" ? "more" : "fewer";
        return (0, codegen_1.str)`must NOT have ${comp} than ${schemaCode} items`;
      },
      params: ({ schemaCode }) => (0, codegen_1._)`{limit: ${schemaCode}}`
    };
    var def = {
      keyword: ["maxItems", "minItems"],
      type: "array",
      schemaType: "number",
      $data: true,
      error,
      code(cxt) {
        const { keyword, data, schemaCode } = cxt;
        const op = keyword === "maxItems" ? codegen_1.operators.GT : codegen_1.operators.LT;
        cxt.fail$data((0, codegen_1._)`${data}.length ${op} ${schemaCode}`);
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/equal.js
var require_equal = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/runtime/equal.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var equal = require_fast_deep_equal();
    equal.code = 'require("ajv/dist/runtime/equal").default';
    exports.default = equal;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/uniqueItems.js
var require_uniqueItems = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/uniqueItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var dataType_1 = require_dataType();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var equal_1 = require_equal();
    var error = {
      message: ({ params: { i, j } }) => (0, codegen_1.str)`must NOT have duplicate items (items ## ${j} and ${i} are identical)`,
      params: ({ params: { i, j } }) => (0, codegen_1._)`{i: ${i}, j: ${j}}`
    };
    var def = {
      keyword: "uniqueItems",
      type: "array",
      schemaType: "boolean",
      $data: true,
      error,
      code(cxt) {
        const { gen, data, $data, schema, parentSchema, schemaCode, it } = cxt;
        if (!$data && !schema)
          return;
        const valid = gen.let("valid");
        const itemTypes = parentSchema.items ? (0, dataType_1.getSchemaTypes)(parentSchema.items) : [];
        cxt.block$data(valid, validateUniqueItems, (0, codegen_1._)`${schemaCode} === false`);
        cxt.ok(valid);
        function validateUniqueItems() {
          const i = gen.let("i", (0, codegen_1._)`${data}.length`);
          const j = gen.let("j");
          cxt.setParams({ i, j });
          gen.assign(valid, true);
          gen.if((0, codegen_1._)`${i} > 1`, () => (canOptimize() ? loopN : loopN2)(i, j));
        }
        function canOptimize() {
          return itemTypes.length > 0 && !itemTypes.some((t) => t === "object" || t === "array");
        }
        function loopN(i, j) {
          const item = gen.name("item");
          const wrongType = (0, dataType_1.checkDataTypes)(itemTypes, item, it.opts.strictNumbers, dataType_1.DataType.Wrong);
          const indices = gen.const("indices", (0, codegen_1._)`{}`);
          gen.for((0, codegen_1._)`;${i}--;`, () => {
            gen.let(item, (0, codegen_1._)`${data}[${i}]`);
            gen.if(wrongType, (0, codegen_1._)`continue`);
            if (itemTypes.length > 1)
              gen.if((0, codegen_1._)`typeof ${item} == "string"`, (0, codegen_1._)`${item} += "_"`);
            gen.if((0, codegen_1._)`typeof ${indices}[${item}] == "number"`, () => {
              gen.assign(j, (0, codegen_1._)`${indices}[${item}]`);
              cxt.error();
              gen.assign(valid, false).break();
            }).code((0, codegen_1._)`${indices}[${item}] = ${i}`);
          });
        }
        function loopN2(i, j) {
          const eql = (0, util_1.useFunc)(gen, equal_1.default);
          const outer = gen.name("outer");
          gen.label(outer).for((0, codegen_1._)`;${i}--;`, () => gen.for((0, codegen_1._)`${j} = ${i}; ${j}--;`, () => gen.if((0, codegen_1._)`${eql}(${data}[${i}], ${data}[${j}])`, () => {
            cxt.error();
            gen.assign(valid, false).break(outer);
          })));
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/const.js
var require_const = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/const.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var equal_1 = require_equal();
    var error = {
      message: "must be equal to constant",
      params: ({ schemaCode }) => (0, codegen_1._)`{allowedValue: ${schemaCode}}`
    };
    var def = {
      keyword: "const",
      $data: true,
      error,
      code(cxt) {
        const { gen, data, $data, schemaCode, schema } = cxt;
        if ($data || schema && typeof schema == "object") {
          cxt.fail$data((0, codegen_1._)`!${(0, util_1.useFunc)(gen, equal_1.default)}(${data}, ${schemaCode})`);
        } else {
          cxt.fail((0, codegen_1._)`${schema} !== ${data}`);
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/enum.js
var require_enum = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/enum.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var equal_1 = require_equal();
    var error = {
      message: "must be equal to one of the allowed values",
      params: ({ schemaCode }) => (0, codegen_1._)`{allowedValues: ${schemaCode}}`
    };
    var def = {
      keyword: "enum",
      schemaType: "array",
      $data: true,
      error,
      code(cxt) {
        const { gen, data, $data, schema, schemaCode, it } = cxt;
        if (!$data && schema.length === 0)
          throw new Error("enum must have non-empty array");
        const useLoop = schema.length >= it.opts.loopEnum;
        let eql;
        const getEql = () => eql !== null && eql !== void 0 ? eql : eql = (0, util_1.useFunc)(gen, equal_1.default);
        let valid;
        if (useLoop || $data) {
          valid = gen.let("valid");
          cxt.block$data(valid, loopEnum);
        } else {
          if (!Array.isArray(schema))
            throw new Error("ajv implementation error");
          const vSchema = gen.const("vSchema", schemaCode);
          valid = (0, codegen_1.or)(...schema.map((_x, i) => equalCode(vSchema, i)));
        }
        cxt.pass(valid);
        function loopEnum() {
          gen.assign(valid, false);
          gen.forOf("v", schemaCode, (v) => gen.if((0, codegen_1._)`${getEql()}(${data}, ${v})`, () => gen.assign(valid, true).break()));
        }
        function equalCode(vSchema, i) {
          const sch = schema[i];
          return typeof sch === "object" && sch !== null ? (0, codegen_1._)`${getEql()}(${data}, ${vSchema}[${i}])` : (0, codegen_1._)`${data} === ${sch}`;
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/index.js
var require_validation = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/validation/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var limitNumber_1 = require_limitNumber();
    var multipleOf_1 = require_multipleOf();
    var limitLength_1 = require_limitLength();
    var pattern_1 = require_pattern();
    var limitProperties_1 = require_limitProperties();
    var required_1 = require_required();
    var limitItems_1 = require_limitItems();
    var uniqueItems_1 = require_uniqueItems();
    var const_1 = require_const();
    var enum_1 = require_enum();
    var validation = [
      // number
      limitNumber_1.default,
      multipleOf_1.default,
      // string
      limitLength_1.default,
      pattern_1.default,
      // object
      limitProperties_1.default,
      required_1.default,
      // array
      limitItems_1.default,
      uniqueItems_1.default,
      // any
      { keyword: "type", schemaType: ["string", "array"] },
      { keyword: "nullable", schemaType: "boolean" },
      const_1.default,
      enum_1.default
    ];
    exports.default = validation;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/additionalItems.js
var require_additionalItems = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/additionalItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateAdditionalItems = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error = {
      message: ({ params: { len } }) => (0, codegen_1.str)`must NOT have more than ${len} items`,
      params: ({ params: { len } }) => (0, codegen_1._)`{limit: ${len}}`
    };
    var def = {
      keyword: "additionalItems",
      type: "array",
      schemaType: ["boolean", "object"],
      before: "uniqueItems",
      error,
      code(cxt) {
        const { parentSchema, it } = cxt;
        const { items } = parentSchema;
        if (!Array.isArray(items)) {
          (0, util_1.checkStrictMode)(it, '"additionalItems" is ignored when "items" is not an array of schemas');
          return;
        }
        validateAdditionalItems(cxt, items);
      }
    };
    function validateAdditionalItems(cxt, items) {
      const { gen, schema, data, keyword, it } = cxt;
      it.items = true;
      const len = gen.const("len", (0, codegen_1._)`${data}.length`);
      if (schema === false) {
        cxt.setParams({ len: items.length });
        cxt.pass((0, codegen_1._)`${len} <= ${items.length}`);
      } else if (typeof schema == "object" && !(0, util_1.alwaysValidSchema)(it, schema)) {
        const valid = gen.var("valid", (0, codegen_1._)`${len} <= ${items.length}`);
        gen.if((0, codegen_1.not)(valid), () => validateItems(valid));
        cxt.ok(valid);
      }
      function validateItems(valid) {
        gen.forRange("i", items.length, len, (i) => {
          cxt.subschema({ keyword, dataProp: i, dataPropType: util_1.Type.Num }, valid);
          if (!it.allErrors)
            gen.if((0, codegen_1.not)(valid), () => gen.break());
        });
      }
    }
    exports.validateAdditionalItems = validateAdditionalItems;
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/items.js
var require_items = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/items.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateTuple = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var code_1 = require_code2();
    var def = {
      keyword: "items",
      type: "array",
      schemaType: ["object", "array", "boolean"],
      before: "uniqueItems",
      code(cxt) {
        const { schema, it } = cxt;
        if (Array.isArray(schema))
          return validateTuple(cxt, "additionalItems", schema);
        it.items = true;
        if ((0, util_1.alwaysValidSchema)(it, schema))
          return;
        cxt.ok((0, code_1.validateArray)(cxt));
      }
    };
    function validateTuple(cxt, extraItems, schArr = cxt.schema) {
      const { gen, parentSchema, data, keyword, it } = cxt;
      checkStrictTuple(parentSchema);
      if (it.opts.unevaluated && schArr.length && it.items !== true) {
        it.items = util_1.mergeEvaluated.items(gen, schArr.length, it.items);
      }
      const valid = gen.name("valid");
      const len = gen.const("len", (0, codegen_1._)`${data}.length`);
      schArr.forEach((sch, i) => {
        if ((0, util_1.alwaysValidSchema)(it, sch))
          return;
        gen.if((0, codegen_1._)`${len} > ${i}`, () => cxt.subschema({
          keyword,
          schemaProp: i,
          dataProp: i
        }, valid));
        cxt.ok(valid);
      });
      function checkStrictTuple(sch) {
        const { opts, errSchemaPath } = it;
        const l = schArr.length;
        const fullTuple = l === sch.minItems && (l === sch.maxItems || sch[extraItems] === false);
        if (opts.strictTuples && !fullTuple) {
          const msg = `"${keyword}" is ${l}-tuple, but minItems or maxItems/${extraItems} are not specified or different at path "${errSchemaPath}"`;
          (0, util_1.checkStrictMode)(it, msg, opts.strictTuples);
        }
      }
    }
    exports.validateTuple = validateTuple;
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/prefixItems.js
var require_prefixItems = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/prefixItems.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var items_1 = require_items();
    var def = {
      keyword: "prefixItems",
      type: "array",
      schemaType: ["array"],
      before: "uniqueItems",
      code: (cxt) => (0, items_1.validateTuple)(cxt, "items")
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/items2020.js
var require_items2020 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/items2020.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var code_1 = require_code2();
    var additionalItems_1 = require_additionalItems();
    var error = {
      message: ({ params: { len } }) => (0, codegen_1.str)`must NOT have more than ${len} items`,
      params: ({ params: { len } }) => (0, codegen_1._)`{limit: ${len}}`
    };
    var def = {
      keyword: "items",
      type: "array",
      schemaType: ["object", "boolean"],
      before: "uniqueItems",
      error,
      code(cxt) {
        const { schema, parentSchema, it } = cxt;
        const { prefixItems } = parentSchema;
        it.items = true;
        if ((0, util_1.alwaysValidSchema)(it, schema))
          return;
        if (prefixItems)
          (0, additionalItems_1.validateAdditionalItems)(cxt, prefixItems);
        else
          cxt.ok((0, code_1.validateArray)(cxt));
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/contains.js
var require_contains = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/contains.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error = {
      message: ({ params: { min, max } }) => max === void 0 ? (0, codegen_1.str)`must contain at least ${min} valid item(s)` : (0, codegen_1.str)`must contain at least ${min} and no more than ${max} valid item(s)`,
      params: ({ params: { min, max } }) => max === void 0 ? (0, codegen_1._)`{minContains: ${min}}` : (0, codegen_1._)`{minContains: ${min}, maxContains: ${max}}`
    };
    var def = {
      keyword: "contains",
      type: "array",
      schemaType: ["object", "boolean"],
      before: "uniqueItems",
      trackErrors: true,
      error,
      code(cxt) {
        const { gen, schema, parentSchema, data, it } = cxt;
        let min;
        let max;
        const { minContains, maxContains } = parentSchema;
        if (it.opts.next) {
          min = minContains === void 0 ? 1 : minContains;
          max = maxContains;
        } else {
          min = 1;
        }
        const len = gen.const("len", (0, codegen_1._)`${data}.length`);
        cxt.setParams({ min, max });
        if (max === void 0 && min === 0) {
          (0, util_1.checkStrictMode)(it, `"minContains" == 0 without "maxContains": "contains" keyword ignored`);
          return;
        }
        if (max !== void 0 && min > max) {
          (0, util_1.checkStrictMode)(it, `"minContains" > "maxContains" is always invalid`);
          cxt.fail();
          return;
        }
        if ((0, util_1.alwaysValidSchema)(it, schema)) {
          let cond = (0, codegen_1._)`${len} >= ${min}`;
          if (max !== void 0)
            cond = (0, codegen_1._)`${cond} && ${len} <= ${max}`;
          cxt.pass(cond);
          return;
        }
        it.items = true;
        const valid = gen.name("valid");
        if (max === void 0 && min === 1) {
          validateItems(valid, () => gen.if(valid, () => gen.break()));
        } else if (min === 0) {
          gen.let(valid, true);
          if (max !== void 0)
            gen.if((0, codegen_1._)`${data}.length > 0`, validateItemsWithCount);
        } else {
          gen.let(valid, false);
          validateItemsWithCount();
        }
        cxt.result(valid, () => cxt.reset());
        function validateItemsWithCount() {
          const schValid = gen.name("_valid");
          const count = gen.let("count", 0);
          validateItems(schValid, () => gen.if(schValid, () => checkLimits(count)));
        }
        function validateItems(_valid, block) {
          gen.forRange("i", 0, len, (i) => {
            cxt.subschema({
              keyword: "contains",
              dataProp: i,
              dataPropType: util_1.Type.Num,
              compositeRule: true
            }, _valid);
            block();
          });
        }
        function checkLimits(count) {
          gen.code((0, codegen_1._)`${count}++`);
          if (max === void 0) {
            gen.if((0, codegen_1._)`${count} >= ${min}`, () => gen.assign(valid, true).break());
          } else {
            gen.if((0, codegen_1._)`${count} > ${max}`, () => gen.assign(valid, false).break());
            if (min === 1)
              gen.assign(valid, true);
            else
              gen.if((0, codegen_1._)`${count} >= ${min}`, () => gen.assign(valid, true));
          }
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/dependencies.js
var require_dependencies = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/dependencies.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.validateSchemaDeps = exports.validatePropertyDeps = exports.error = void 0;
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var code_1 = require_code2();
    exports.error = {
      message: ({ params: { property, depsCount, deps } }) => {
        const property_ies = depsCount === 1 ? "property" : "properties";
        return (0, codegen_1.str)`must have ${property_ies} ${deps} when property ${property} is present`;
      },
      params: ({ params: { property, depsCount, deps, missingProperty } }) => (0, codegen_1._)`{property: ${property},
    missingProperty: ${missingProperty},
    depsCount: ${depsCount},
    deps: ${deps}}`
      // TODO change to reference
    };
    var def = {
      keyword: "dependencies",
      type: "object",
      schemaType: "object",
      error: exports.error,
      code(cxt) {
        const [propDeps, schDeps] = splitDependencies(cxt);
        validatePropertyDeps(cxt, propDeps);
        validateSchemaDeps(cxt, schDeps);
      }
    };
    function splitDependencies({ schema }) {
      const propertyDeps = {};
      const schemaDeps = {};
      for (const key in schema) {
        if (key === "__proto__")
          continue;
        const deps = Array.isArray(schema[key]) ? propertyDeps : schemaDeps;
        deps[key] = schema[key];
      }
      return [propertyDeps, schemaDeps];
    }
    function validatePropertyDeps(cxt, propertyDeps = cxt.schema) {
      const { gen, data, it } = cxt;
      if (Object.keys(propertyDeps).length === 0)
        return;
      const missing = gen.let("missing");
      for (const prop in propertyDeps) {
        const deps = propertyDeps[prop];
        if (deps.length === 0)
          continue;
        const hasProperty = (0, code_1.propertyInData)(gen, data, prop, it.opts.ownProperties);
        cxt.setParams({
          property: prop,
          depsCount: deps.length,
          deps: deps.join(", ")
        });
        if (it.allErrors) {
          gen.if(hasProperty, () => {
            for (const depProp of deps) {
              (0, code_1.checkReportMissingProp)(cxt, depProp);
            }
          });
        } else {
          gen.if((0, codegen_1._)`${hasProperty} && (${(0, code_1.checkMissingProp)(cxt, deps, missing)})`);
          (0, code_1.reportMissingProp)(cxt, missing);
          gen.else();
        }
      }
    }
    exports.validatePropertyDeps = validatePropertyDeps;
    function validateSchemaDeps(cxt, schemaDeps = cxt.schema) {
      const { gen, data, keyword, it } = cxt;
      const valid = gen.name("valid");
      for (const prop in schemaDeps) {
        if ((0, util_1.alwaysValidSchema)(it, schemaDeps[prop]))
          continue;
        gen.if(
          (0, code_1.propertyInData)(gen, data, prop, it.opts.ownProperties),
          () => {
            const schCxt = cxt.subschema({ keyword, schemaProp: prop }, valid);
            cxt.mergeValidEvaluated(schCxt, valid);
          },
          () => gen.var(valid, true)
          // TODO var
        );
        cxt.ok(valid);
      }
    }
    exports.validateSchemaDeps = validateSchemaDeps;
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/propertyNames.js
var require_propertyNames = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/propertyNames.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error = {
      message: "property name must be valid",
      params: ({ params }) => (0, codegen_1._)`{propertyName: ${params.propertyName}}`
    };
    var def = {
      keyword: "propertyNames",
      type: "object",
      schemaType: ["object", "boolean"],
      error,
      code(cxt) {
        const { gen, schema, data, it } = cxt;
        if ((0, util_1.alwaysValidSchema)(it, schema))
          return;
        const valid = gen.name("valid");
        gen.forIn("key", data, (key) => {
          cxt.setParams({ propertyName: key });
          cxt.subschema({
            keyword: "propertyNames",
            data: key,
            dataTypes: ["string"],
            propertyName: key,
            compositeRule: true
          }, valid);
          gen.if((0, codegen_1.not)(valid), () => {
            cxt.error(true);
            if (!it.allErrors)
              gen.break();
          });
        });
        cxt.ok(valid);
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/additionalProperties.js
var require_additionalProperties = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/additionalProperties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var names_1 = require_names();
    var util_1 = require_util();
    var error = {
      message: "must NOT have additional properties",
      params: ({ params }) => (0, codegen_1._)`{additionalProperty: ${params.additionalProperty}}`
    };
    var def = {
      keyword: "additionalProperties",
      type: ["object"],
      schemaType: ["boolean", "object"],
      allowUndefined: true,
      trackErrors: true,
      error,
      code(cxt) {
        const { gen, schema, parentSchema, data, errsCount, it } = cxt;
        if (!errsCount)
          throw new Error("ajv implementation error");
        const { allErrors, opts } = it;
        it.props = true;
        if (opts.removeAdditional !== "all" && (0, util_1.alwaysValidSchema)(it, schema))
          return;
        const props = (0, code_1.allSchemaProperties)(parentSchema.properties);
        const patProps = (0, code_1.allSchemaProperties)(parentSchema.patternProperties);
        checkAdditionalProperties();
        cxt.ok((0, codegen_1._)`${errsCount} === ${names_1.default.errors}`);
        function checkAdditionalProperties() {
          gen.forIn("key", data, (key) => {
            if (!props.length && !patProps.length)
              additionalPropertyCode(key);
            else
              gen.if(isAdditional(key), () => additionalPropertyCode(key));
          });
        }
        function isAdditional(key) {
          let definedProp;
          if (props.length > 8) {
            const propsSchema = (0, util_1.schemaRefOrVal)(it, parentSchema.properties, "properties");
            definedProp = (0, code_1.isOwnProperty)(gen, propsSchema, key);
          } else if (props.length) {
            definedProp = (0, codegen_1.or)(...props.map((p) => (0, codegen_1._)`${key} === ${p}`));
          } else {
            definedProp = codegen_1.nil;
          }
          if (patProps.length) {
            definedProp = (0, codegen_1.or)(definedProp, ...patProps.map((p) => (0, codegen_1._)`${(0, code_1.usePattern)(cxt, p)}.test(${key})`));
          }
          return (0, codegen_1.not)(definedProp);
        }
        function deleteAdditional(key) {
          gen.code((0, codegen_1._)`delete ${data}[${key}]`);
        }
        function additionalPropertyCode(key) {
          if (opts.removeAdditional === "all" || opts.removeAdditional && schema === false) {
            deleteAdditional(key);
            return;
          }
          if (schema === false) {
            cxt.setParams({ additionalProperty: key });
            cxt.error();
            if (!allErrors)
              gen.break();
            return;
          }
          if (typeof schema == "object" && !(0, util_1.alwaysValidSchema)(it, schema)) {
            const valid = gen.name("valid");
            if (opts.removeAdditional === "failing") {
              applyAdditionalSchema(key, valid, false);
              gen.if((0, codegen_1.not)(valid), () => {
                cxt.reset();
                deleteAdditional(key);
              });
            } else {
              applyAdditionalSchema(key, valid);
              if (!allErrors)
                gen.if((0, codegen_1.not)(valid), () => gen.break());
            }
          }
        }
        function applyAdditionalSchema(key, valid, errors) {
          const subschema = {
            keyword: "additionalProperties",
            dataProp: key,
            dataPropType: util_1.Type.Str
          };
          if (errors === false) {
            Object.assign(subschema, {
              compositeRule: true,
              createErrors: false,
              allErrors: false
            });
          }
          cxt.subschema(subschema, valid);
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/properties.js
var require_properties = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/properties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var validate_1 = require_validate();
    var code_1 = require_code2();
    var util_1 = require_util();
    var additionalProperties_1 = require_additionalProperties();
    var def = {
      keyword: "properties",
      type: "object",
      schemaType: "object",
      code(cxt) {
        const { gen, schema, parentSchema, data, it } = cxt;
        if (it.opts.removeAdditional === "all" && parentSchema.additionalProperties === void 0) {
          additionalProperties_1.default.code(new validate_1.KeywordCxt(it, additionalProperties_1.default, "additionalProperties"));
        }
        const allProps = (0, code_1.allSchemaProperties)(schema);
        for (const prop of allProps) {
          it.definedProperties.add(prop);
        }
        if (it.opts.unevaluated && allProps.length && it.props !== true) {
          it.props = util_1.mergeEvaluated.props(gen, (0, util_1.toHash)(allProps), it.props);
        }
        const properties = allProps.filter((p) => !(0, util_1.alwaysValidSchema)(it, schema[p]));
        if (properties.length === 0)
          return;
        const valid = gen.name("valid");
        for (const prop of properties) {
          if (hasDefault(prop)) {
            applyPropertySchema(prop);
          } else {
            gen.if((0, code_1.propertyInData)(gen, data, prop, it.opts.ownProperties));
            applyPropertySchema(prop);
            if (!it.allErrors)
              gen.else().var(valid, true);
            gen.endIf();
          }
          cxt.it.definedProperties.add(prop);
          cxt.ok(valid);
        }
        function hasDefault(prop) {
          return it.opts.useDefaults && !it.compositeRule && schema[prop].default !== void 0;
        }
        function applyPropertySchema(prop) {
          cxt.subschema({
            keyword: "properties",
            schemaProp: prop,
            dataProp: prop
          }, valid);
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/patternProperties.js
var require_patternProperties = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/patternProperties.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var util_2 = require_util();
    var def = {
      keyword: "patternProperties",
      type: "object",
      schemaType: "object",
      code(cxt) {
        const { gen, schema, data, parentSchema, it } = cxt;
        const { opts } = it;
        const patterns = (0, code_1.allSchemaProperties)(schema);
        const alwaysValidPatterns = patterns.filter((p) => (0, util_1.alwaysValidSchema)(it, schema[p]));
        if (patterns.length === 0 || alwaysValidPatterns.length === patterns.length && (!it.opts.unevaluated || it.props === true)) {
          return;
        }
        const checkProperties = opts.strictSchema && !opts.allowMatchingProperties && parentSchema.properties;
        const valid = gen.name("valid");
        if (it.props !== true && !(it.props instanceof codegen_1.Name)) {
          it.props = (0, util_2.evaluatedPropsToName)(gen, it.props);
        }
        const { props } = it;
        validatePatternProperties();
        function validatePatternProperties() {
          for (const pat of patterns) {
            if (checkProperties)
              checkMatchingProperties(pat);
            if (it.allErrors) {
              validateProperties(pat);
            } else {
              gen.var(valid, true);
              validateProperties(pat);
              gen.if(valid);
            }
          }
        }
        function checkMatchingProperties(pat) {
          for (const prop in checkProperties) {
            if (new RegExp(pat).test(prop)) {
              (0, util_1.checkStrictMode)(it, `property ${prop} matches pattern ${pat} (use allowMatchingProperties)`);
            }
          }
        }
        function validateProperties(pat) {
          gen.forIn("key", data, (key) => {
            gen.if((0, codegen_1._)`${(0, code_1.usePattern)(cxt, pat)}.test(${key})`, () => {
              const alwaysValid = alwaysValidPatterns.includes(pat);
              if (!alwaysValid) {
                cxt.subschema({
                  keyword: "patternProperties",
                  schemaProp: pat,
                  dataProp: key,
                  dataPropType: util_2.Type.Str
                }, valid);
              }
              if (it.opts.unevaluated && props !== true) {
                gen.assign((0, codegen_1._)`${props}[${key}]`, true);
              } else if (!alwaysValid && !it.allErrors) {
                gen.if((0, codegen_1.not)(valid), () => gen.break());
              }
            });
          });
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/not.js
var require_not = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/not.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var util_1 = require_util();
    var def = {
      keyword: "not",
      schemaType: ["object", "boolean"],
      trackErrors: true,
      code(cxt) {
        const { gen, schema, it } = cxt;
        if ((0, util_1.alwaysValidSchema)(it, schema)) {
          cxt.fail();
          return;
        }
        const valid = gen.name("valid");
        cxt.subschema({
          keyword: "not",
          compositeRule: true,
          createErrors: false,
          allErrors: false
        }, valid);
        cxt.failResult(valid, () => cxt.reset(), () => cxt.error());
      },
      error: { message: "must NOT be valid" }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/anyOf.js
var require_anyOf = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/anyOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var code_1 = require_code2();
    var def = {
      keyword: "anyOf",
      schemaType: "array",
      trackErrors: true,
      code: code_1.validateUnion,
      error: { message: "must match a schema in anyOf" }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/oneOf.js
var require_oneOf = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/oneOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error = {
      message: "must match exactly one schema in oneOf",
      params: ({ params }) => (0, codegen_1._)`{passingSchemas: ${params.passing}}`
    };
    var def = {
      keyword: "oneOf",
      schemaType: "array",
      trackErrors: true,
      error,
      code(cxt) {
        const { gen, schema, parentSchema, it } = cxt;
        if (!Array.isArray(schema))
          throw new Error("ajv implementation error");
        if (it.opts.discriminator && parentSchema.discriminator)
          return;
        const schArr = schema;
        const valid = gen.let("valid", false);
        const passing = gen.let("passing", null);
        const schValid = gen.name("_valid");
        cxt.setParams({ passing });
        gen.block(validateOneOf);
        cxt.result(valid, () => cxt.reset(), () => cxt.error(true));
        function validateOneOf() {
          schArr.forEach((sch, i) => {
            let schCxt;
            if ((0, util_1.alwaysValidSchema)(it, sch)) {
              gen.var(schValid, true);
            } else {
              schCxt = cxt.subschema({
                keyword: "oneOf",
                schemaProp: i,
                compositeRule: true
              }, schValid);
            }
            if (i > 0) {
              gen.if((0, codegen_1._)`${schValid} && ${valid}`).assign(valid, false).assign(passing, (0, codegen_1._)`[${passing}, ${i}]`).else();
            }
            gen.if(schValid, () => {
              gen.assign(valid, true);
              gen.assign(passing, i);
              if (schCxt)
                cxt.mergeEvaluated(schCxt, codegen_1.Name);
            });
          });
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/allOf.js
var require_allOf = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/allOf.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var util_1 = require_util();
    var def = {
      keyword: "allOf",
      schemaType: "array",
      code(cxt) {
        const { gen, schema, it } = cxt;
        if (!Array.isArray(schema))
          throw new Error("ajv implementation error");
        const valid = gen.name("valid");
        schema.forEach((sch, i) => {
          if ((0, util_1.alwaysValidSchema)(it, sch))
            return;
          const schCxt = cxt.subschema({ keyword: "allOf", schemaProp: i }, valid);
          cxt.ok(valid);
          cxt.mergeEvaluated(schCxt);
        });
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/if.js
var require_if = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/if.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var util_1 = require_util();
    var error = {
      message: ({ params }) => (0, codegen_1.str)`must match "${params.ifClause}" schema`,
      params: ({ params }) => (0, codegen_1._)`{failingKeyword: ${params.ifClause}}`
    };
    var def = {
      keyword: "if",
      schemaType: ["object", "boolean"],
      trackErrors: true,
      error,
      code(cxt) {
        const { gen, parentSchema, it } = cxt;
        if (parentSchema.then === void 0 && parentSchema.else === void 0) {
          (0, util_1.checkStrictMode)(it, '"if" without "then" and "else" is ignored');
        }
        const hasThen = hasSchema(it, "then");
        const hasElse = hasSchema(it, "else");
        if (!hasThen && !hasElse)
          return;
        const valid = gen.let("valid", true);
        const schValid = gen.name("_valid");
        validateIf();
        cxt.reset();
        if (hasThen && hasElse) {
          const ifClause = gen.let("ifClause");
          cxt.setParams({ ifClause });
          gen.if(schValid, validateClause("then", ifClause), validateClause("else", ifClause));
        } else if (hasThen) {
          gen.if(schValid, validateClause("then"));
        } else {
          gen.if((0, codegen_1.not)(schValid), validateClause("else"));
        }
        cxt.pass(valid, () => cxt.error(true));
        function validateIf() {
          const schCxt = cxt.subschema({
            keyword: "if",
            compositeRule: true,
            createErrors: false,
            allErrors: false
          }, schValid);
          cxt.mergeEvaluated(schCxt);
        }
        function validateClause(keyword, ifClause) {
          return () => {
            const schCxt = cxt.subschema({ keyword }, schValid);
            gen.assign(valid, schValid);
            cxt.mergeValidEvaluated(schCxt, valid);
            if (ifClause)
              gen.assign(ifClause, (0, codegen_1._)`${keyword}`);
            else
              cxt.setParams({ ifClause: keyword });
          };
        }
      }
    };
    function hasSchema(it, keyword) {
      const schema = it.schema[keyword];
      return schema !== void 0 && !(0, util_1.alwaysValidSchema)(it, schema);
    }
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/thenElse.js
var require_thenElse = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/thenElse.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var util_1 = require_util();
    var def = {
      keyword: ["then", "else"],
      schemaType: ["object", "boolean"],
      code({ keyword, parentSchema, it }) {
        if (parentSchema.if === void 0)
          (0, util_1.checkStrictMode)(it, `"${keyword}" without "if" is ignored`);
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/index.js
var require_applicator = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/applicator/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var additionalItems_1 = require_additionalItems();
    var prefixItems_1 = require_prefixItems();
    var items_1 = require_items();
    var items2020_1 = require_items2020();
    var contains_1 = require_contains();
    var dependencies_1 = require_dependencies();
    var propertyNames_1 = require_propertyNames();
    var additionalProperties_1 = require_additionalProperties();
    var properties_1 = require_properties();
    var patternProperties_1 = require_patternProperties();
    var not_1 = require_not();
    var anyOf_1 = require_anyOf();
    var oneOf_1 = require_oneOf();
    var allOf_1 = require_allOf();
    var if_1 = require_if();
    var thenElse_1 = require_thenElse();
    function getApplicator(draft2020 = false) {
      const applicator = [
        // any
        not_1.default,
        anyOf_1.default,
        oneOf_1.default,
        allOf_1.default,
        if_1.default,
        thenElse_1.default,
        // object
        propertyNames_1.default,
        additionalProperties_1.default,
        dependencies_1.default,
        properties_1.default,
        patternProperties_1.default
      ];
      if (draft2020)
        applicator.push(prefixItems_1.default, items2020_1.default);
      else
        applicator.push(additionalItems_1.default, items_1.default);
      applicator.push(contains_1.default);
      return applicator;
    }
    exports.default = getApplicator;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/format/format.js
var require_format = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/format/format.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var error = {
      message: ({ schemaCode }) => (0, codegen_1.str)`must match format "${schemaCode}"`,
      params: ({ schemaCode }) => (0, codegen_1._)`{format: ${schemaCode}}`
    };
    var def = {
      keyword: "format",
      type: ["number", "string"],
      schemaType: "string",
      $data: true,
      error,
      code(cxt, ruleType) {
        const { gen, data, $data, schema, schemaCode, it } = cxt;
        const { opts, errSchemaPath, schemaEnv, self } = it;
        if (!opts.validateFormats)
          return;
        if ($data)
          validate$DataFormat();
        else
          validateFormat();
        function validate$DataFormat() {
          const fmts = gen.scopeValue("formats", {
            ref: self.formats,
            code: opts.code.formats
          });
          const fDef = gen.const("fDef", (0, codegen_1._)`${fmts}[${schemaCode}]`);
          const fType = gen.let("fType");
          const format = gen.let("format");
          gen.if((0, codegen_1._)`typeof ${fDef} == "object" && !(${fDef} instanceof RegExp)`, () => gen.assign(fType, (0, codegen_1._)`${fDef}.type || "string"`).assign(format, (0, codegen_1._)`${fDef}.validate`), () => gen.assign(fType, (0, codegen_1._)`"string"`).assign(format, fDef));
          cxt.fail$data((0, codegen_1.or)(unknownFmt(), invalidFmt()));
          function unknownFmt() {
            if (opts.strictSchema === false)
              return codegen_1.nil;
            return (0, codegen_1._)`${schemaCode} && !${format}`;
          }
          function invalidFmt() {
            const callFormat = schemaEnv.$async ? (0, codegen_1._)`(${fDef}.async ? await ${format}(${data}) : ${format}(${data}))` : (0, codegen_1._)`${format}(${data})`;
            const validData = (0, codegen_1._)`(typeof ${format} == "function" ? ${callFormat} : ${format}.test(${data}))`;
            return (0, codegen_1._)`${format} && ${format} !== true && ${fType} === ${ruleType} && !${validData}`;
          }
        }
        function validateFormat() {
          const formatDef = self.formats[schema];
          if (!formatDef) {
            unknownFormat();
            return;
          }
          if (formatDef === true)
            return;
          const [fmtType, format, fmtRef] = getFormat(formatDef);
          if (fmtType === ruleType)
            cxt.pass(validCondition());
          function unknownFormat() {
            if (opts.strictSchema === false) {
              self.logger.warn(unknownMsg());
              return;
            }
            throw new Error(unknownMsg());
            function unknownMsg() {
              return `unknown format "${schema}" ignored in schema at path "${errSchemaPath}"`;
            }
          }
          function getFormat(fmtDef) {
            const code = fmtDef instanceof RegExp ? (0, codegen_1.regexpCode)(fmtDef) : opts.code.formats ? (0, codegen_1._)`${opts.code.formats}${(0, codegen_1.getProperty)(schema)}` : void 0;
            const fmt = gen.scopeValue("formats", { key: schema, ref: fmtDef, code });
            if (typeof fmtDef == "object" && !(fmtDef instanceof RegExp)) {
              return [fmtDef.type || "string", fmtDef.validate, (0, codegen_1._)`${fmt}.validate`];
            }
            return ["string", fmtDef, fmt];
          }
          function validCondition() {
            if (typeof formatDef == "object" && !(formatDef instanceof RegExp) && formatDef.async) {
              if (!schemaEnv.$async)
                throw new Error("async format in sync schema");
              return (0, codegen_1._)`await ${fmtRef}(${data})`;
            }
            return typeof format == "function" ? (0, codegen_1._)`${fmtRef}(${data})` : (0, codegen_1._)`${fmtRef}.test(${data})`;
          }
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/format/index.js
var require_format2 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/format/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var format_1 = require_format();
    var format = [format_1.default];
    exports.default = format;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/metadata.js
var require_metadata = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/metadata.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.contentVocabulary = exports.metadataVocabulary = void 0;
    exports.metadataVocabulary = [
      "title",
      "description",
      "default",
      "deprecated",
      "readOnly",
      "writeOnly",
      "examples"
    ];
    exports.contentVocabulary = [
      "contentMediaType",
      "contentEncoding",
      "contentSchema"
    ];
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/draft7.js
var require_draft7 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/draft7.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var core_1 = require_core2();
    var validation_1 = require_validation();
    var applicator_1 = require_applicator();
    var format_1 = require_format2();
    var metadata_1 = require_metadata();
    var draft7Vocabularies = [
      core_1.default,
      validation_1.default,
      (0, applicator_1.default)(),
      format_1.default,
      metadata_1.metadataVocabulary,
      metadata_1.contentVocabulary
    ];
    exports.default = draft7Vocabularies;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/discriminator/types.js
var require_types = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/discriminator/types.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.DiscrError = void 0;
    var DiscrError;
    (function(DiscrError2) {
      DiscrError2["Tag"] = "tag";
      DiscrError2["Mapping"] = "mapping";
    })(DiscrError || (exports.DiscrError = DiscrError = {}));
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/discriminator/index.js
var require_discriminator = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/vocabularies/discriminator/index.js"(exports) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    var codegen_1 = require_codegen();
    var types_1 = require_types();
    var compile_1 = require_compile();
    var ref_error_1 = require_ref_error();
    var util_1 = require_util();
    var error = {
      message: ({ params: { discrError, tagName } }) => discrError === types_1.DiscrError.Tag ? `tag "${tagName}" must be string` : `value of tag "${tagName}" must be in oneOf`,
      params: ({ params: { discrError, tag, tagName } }) => (0, codegen_1._)`{error: ${discrError}, tag: ${tagName}, tagValue: ${tag}}`
    };
    var def = {
      keyword: "discriminator",
      type: "object",
      schemaType: "object",
      error,
      code(cxt) {
        const { gen, data, schema, parentSchema, it } = cxt;
        const { oneOf } = parentSchema;
        if (!it.opts.discriminator) {
          throw new Error("discriminator: requires discriminator option");
        }
        const tagName = schema.propertyName;
        if (typeof tagName != "string")
          throw new Error("discriminator: requires propertyName");
        if (schema.mapping)
          throw new Error("discriminator: mapping is not supported");
        if (!oneOf)
          throw new Error("discriminator: requires oneOf keyword");
        const valid = gen.let("valid", false);
        const tag = gen.const("tag", (0, codegen_1._)`${data}${(0, codegen_1.getProperty)(tagName)}`);
        gen.if((0, codegen_1._)`typeof ${tag} == "string"`, () => validateMapping(), () => cxt.error(false, { discrError: types_1.DiscrError.Tag, tag, tagName }));
        cxt.ok(valid);
        function validateMapping() {
          const mapping2 = getMapping();
          gen.if(false);
          for (const tagValue in mapping2) {
            gen.elseIf((0, codegen_1._)`${tag} === ${tagValue}`);
            gen.assign(valid, applyTagSchema(mapping2[tagValue]));
          }
          gen.else();
          cxt.error(false, { discrError: types_1.DiscrError.Mapping, tag, tagName });
          gen.endIf();
        }
        function applyTagSchema(schemaProp) {
          const _valid = gen.name("valid");
          const schCxt = cxt.subschema({ keyword: "oneOf", schemaProp }, _valid);
          cxt.mergeEvaluated(schCxt, codegen_1.Name);
          return _valid;
        }
        function getMapping() {
          var _a;
          const oneOfMapping = {};
          const topRequired = hasRequired(parentSchema);
          let tagRequired = true;
          for (let i = 0; i < oneOf.length; i++) {
            let sch = oneOf[i];
            if ((sch === null || sch === void 0 ? void 0 : sch.$ref) && !(0, util_1.schemaHasRulesButRef)(sch, it.self.RULES)) {
              const ref = sch.$ref;
              sch = compile_1.resolveRef.call(it.self, it.schemaEnv.root, it.baseId, ref);
              if (sch instanceof compile_1.SchemaEnv)
                sch = sch.schema;
              if (sch === void 0)
                throw new ref_error_1.default(it.opts.uriResolver, it.baseId, ref);
            }
            const propSch = (_a = sch === null || sch === void 0 ? void 0 : sch.properties) === null || _a === void 0 ? void 0 : _a[tagName];
            if (typeof propSch != "object") {
              throw new Error(`discriminator: oneOf subschemas (or referenced schemas) must have "properties/${tagName}"`);
            }
            tagRequired = tagRequired && (topRequired || hasRequired(sch));
            addMappings(propSch, i);
          }
          if (!tagRequired)
            throw new Error(`discriminator: "${tagName}" must be required`);
          return oneOfMapping;
          function hasRequired({ required }) {
            return Array.isArray(required) && required.includes(tagName);
          }
          function addMappings(sch, i) {
            if (sch.const) {
              addMapping(sch.const, i);
            } else if (sch.enum) {
              for (const tagValue of sch.enum) {
                addMapping(tagValue, i);
              }
            } else {
              throw new Error(`discriminator: "properties/${tagName}" must have "const" or "enum"`);
            }
          }
          function addMapping(tagValue, i) {
            if (typeof tagValue != "string" || tagValue in oneOfMapping) {
              throw new Error(`discriminator: "${tagName}" values must be unique strings`);
            }
            oneOfMapping[tagValue] = i;
          }
        }
      }
    };
    exports.default = def;
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/refs/json-schema-draft-07.json
var require_json_schema_draft_07 = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/refs/json-schema-draft-07.json"(exports, module) {
    module.exports = {
      $schema: "http://json-schema.org/draft-07/schema#",
      $id: "http://json-schema.org/draft-07/schema#",
      title: "Core schema meta-schema",
      definitions: {
        schemaArray: {
          type: "array",
          minItems: 1,
          items: { $ref: "#" }
        },
        nonNegativeInteger: {
          type: "integer",
          minimum: 0
        },
        nonNegativeIntegerDefault0: {
          allOf: [{ $ref: "#/definitions/nonNegativeInteger" }, { default: 0 }]
        },
        simpleTypes: {
          enum: ["array", "boolean", "integer", "null", "number", "object", "string"]
        },
        stringArray: {
          type: "array",
          items: { type: "string" },
          uniqueItems: true,
          default: []
        }
      },
      type: ["object", "boolean"],
      properties: {
        $id: {
          type: "string",
          format: "uri-reference"
        },
        $schema: {
          type: "string",
          format: "uri"
        },
        $ref: {
          type: "string",
          format: "uri-reference"
        },
        $comment: {
          type: "string"
        },
        title: {
          type: "string"
        },
        description: {
          type: "string"
        },
        default: true,
        readOnly: {
          type: "boolean",
          default: false
        },
        examples: {
          type: "array",
          items: true
        },
        multipleOf: {
          type: "number",
          exclusiveMinimum: 0
        },
        maximum: {
          type: "number"
        },
        exclusiveMaximum: {
          type: "number"
        },
        minimum: {
          type: "number"
        },
        exclusiveMinimum: {
          type: "number"
        },
        maxLength: { $ref: "#/definitions/nonNegativeInteger" },
        minLength: { $ref: "#/definitions/nonNegativeIntegerDefault0" },
        pattern: {
          type: "string",
          format: "regex"
        },
        additionalItems: { $ref: "#" },
        items: {
          anyOf: [{ $ref: "#" }, { $ref: "#/definitions/schemaArray" }],
          default: true
        },
        maxItems: { $ref: "#/definitions/nonNegativeInteger" },
        minItems: { $ref: "#/definitions/nonNegativeIntegerDefault0" },
        uniqueItems: {
          type: "boolean",
          default: false
        },
        contains: { $ref: "#" },
        maxProperties: { $ref: "#/definitions/nonNegativeInteger" },
        minProperties: { $ref: "#/definitions/nonNegativeIntegerDefault0" },
        required: { $ref: "#/definitions/stringArray" },
        additionalProperties: { $ref: "#" },
        definitions: {
          type: "object",
          additionalProperties: { $ref: "#" },
          default: {}
        },
        properties: {
          type: "object",
          additionalProperties: { $ref: "#" },
          default: {}
        },
        patternProperties: {
          type: "object",
          additionalProperties: { $ref: "#" },
          propertyNames: { format: "regex" },
          default: {}
        },
        dependencies: {
          type: "object",
          additionalProperties: {
            anyOf: [{ $ref: "#" }, { $ref: "#/definitions/stringArray" }]
          }
        },
        propertyNames: { $ref: "#" },
        const: true,
        enum: {
          type: "array",
          items: true,
          minItems: 1,
          uniqueItems: true
        },
        type: {
          anyOf: [
            { $ref: "#/definitions/simpleTypes" },
            {
              type: "array",
              items: { $ref: "#/definitions/simpleTypes" },
              minItems: 1,
              uniqueItems: true
            }
          ]
        },
        format: { type: "string" },
        contentMediaType: { type: "string" },
        contentEncoding: { type: "string" },
        if: { $ref: "#" },
        then: { $ref: "#" },
        else: { $ref: "#" },
        allOf: { $ref: "#/definitions/schemaArray" },
        anyOf: { $ref: "#/definitions/schemaArray" },
        oneOf: { $ref: "#/definitions/schemaArray" },
        not: { $ref: "#" }
      },
      default: true
    };
  }
});

// ../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/ajv.js
var require_ajv = __commonJS({
  "../../academic-os-isolated-native-release-20261129/academic-os/node_modules/ajv/dist/ajv.js"(exports, module) {
    "use strict";
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.MissingRefError = exports.ValidationError = exports.CodeGen = exports.Name = exports.nil = exports.stringify = exports.str = exports._ = exports.KeywordCxt = exports.Ajv = void 0;
    var core_1 = require_core();
    var draft7_1 = require_draft7();
    var discriminator_1 = require_discriminator();
    var draft7MetaSchema = require_json_schema_draft_07();
    var META_SUPPORT_DATA = ["/properties"];
    var META_SCHEMA_ID = "http://json-schema.org/draft-07/schema";
    var Ajv2 = class extends core_1.default {
      _addVocabularies() {
        super._addVocabularies();
        draft7_1.default.forEach((v) => this.addVocabulary(v));
        if (this.opts.discriminator)
          this.addKeyword(discriminator_1.default);
      }
      _addDefaultMetaSchema() {
        super._addDefaultMetaSchema();
        if (!this.opts.meta)
          return;
        const metaSchema = this.opts.$data ? this.$dataMetaSchema(draft7MetaSchema, META_SUPPORT_DATA) : draft7MetaSchema;
        this.addMetaSchema(metaSchema, META_SCHEMA_ID, false);
        this.refs["http://json-schema.org/schema"] = META_SCHEMA_ID;
      }
      defaultMeta() {
        return this.opts.defaultMeta = super.defaultMeta() || (this.getSchema(META_SCHEMA_ID) ? META_SCHEMA_ID : void 0);
      }
    };
    exports.Ajv = Ajv2;
    module.exports = exports = Ajv2;
    module.exports.Ajv = Ajv2;
    Object.defineProperty(exports, "__esModule", { value: true });
    exports.default = Ajv2;
    var validate_1 = require_validate();
    Object.defineProperty(exports, "KeywordCxt", { enumerable: true, get: function() {
      return validate_1.KeywordCxt;
    } });
    var codegen_1 = require_codegen();
    Object.defineProperty(exports, "_", { enumerable: true, get: function() {
      return codegen_1._;
    } });
    Object.defineProperty(exports, "str", { enumerable: true, get: function() {
      return codegen_1.str;
    } });
    Object.defineProperty(exports, "stringify", { enumerable: true, get: function() {
      return codegen_1.stringify;
    } });
    Object.defineProperty(exports, "nil", { enumerable: true, get: function() {
      return codegen_1.nil;
    } });
    Object.defineProperty(exports, "Name", { enumerable: true, get: function() {
      return codegen_1.Name;
    } });
    Object.defineProperty(exports, "CodeGen", { enumerable: true, get: function() {
      return codegen_1.CodeGen;
    } });
    var validation_error_1 = require_validation_error();
    Object.defineProperty(exports, "ValidationError", { enumerable: true, get: function() {
      return validation_error_1.default;
    } });
    var ref_error_1 = require_ref_error();
    Object.defineProperty(exports, "MissingRefError", { enumerable: true, get: function() {
      return ref_error_1.default;
    } });
  }
});

// src/controls/generated/record-schemas.ts
var recordSchemas;
var init_record_schemas = __esm({
  "src/controls/generated/record-schemas.ts"() {
    "use strict";
    recordSchemas = {
      record: {
        $schema: "http://json-schema.org/draft-07/schema#",
        $id: "urn:academic-os:module-json-record:1",
        title: "ModuleJsonRecord",
        type: "object",
        additionalProperties: false,
        properties: {
          kind: {
            type: "string",
            enum: [
              "definition",
              "source-map",
              "task-register",
              "textbook-register"
            ]
          },
          record: { type: "object", additionalProperties: true },
          schemaVersion: { const: 1 }
        },
        required: ["kind", "record", "schemaVersion"]
      },
      selector: {
        $schema: "http://json-schema.org/draft-07/schema#",
        $id: "urn:academic-os:module-record-selector:1",
        title: "ModuleRecordSelector",
        type: "object",
        additionalProperties: false,
        properties: {
          kind: { const: "module-record-selector" },
          schemaVersion: { const: 1 },
          identity: {
            type: "object",
            additionalProperties: false,
            properties: {
              code: { type: "string", pattern: "^[A-Z]{2,4}[0-9]{4}[A-Z]?$" },
              academicYear: { type: "string", pattern: "^[0-9]{4}-[0-9]{4}$" },
              semester: { type: "integer", enum: [1, 2] }
            },
            required: ["code", "academicYear", "semester"]
          },
          records: {
            type: "object",
            additionalProperties: false,
            properties: {
              definition: { $ref: "#/definitions/hash" },
              "source-map": { $ref: "#/definitions/optionalHash" },
              "task-register": { $ref: "#/definitions/optionalHash" },
              "textbook-register": { $ref: "#/definitions/optionalHash" }
            },
            required: [
              "definition",
              "source-map",
              "task-register",
              "textbook-register"
            ]
          }
        },
        required: ["kind", "schemaVersion", "identity", "records"],
        definitions: {
          hash: { type: "string", pattern: "^[a-f0-9]{64}$" },
          optionalHash: {
            anyOf: [{ $ref: "#/definitions/hash" }, { type: "null" }]
          }
        }
      }
    };
  }
});

// src/controls/record-schema-registry.ts
var import_ajv, ajv, validateModuleJsonRecord, validateModuleRecordSelector;
var init_record_schema_registry = __esm({
  "src/controls/record-schema-registry.ts"() {
    "use strict";
    import_ajv = __toESM(require_ajv(), 1);
    init_record_schemas();
    ajv = new import_ajv.Ajv({ allErrors: true, strict: true, validateFormats: true });
    validateModuleJsonRecord = ajv.compile(
      recordSchemas.record
    );
    validateModuleRecordSelector = ajv.compile(
      recordSchemas.selector
    );
  }
});

// src/controls/record-selection.ts
function readRecordAuthority(module, files) {
  const head = files.find((file2) => file2.path === moduleHeadPath);
  const selected = files.find((file2) => file2.path === recordSelectorPath);
  if (selected === void 0)
    return {
      kind: head === void 0 ? "legacy" : "canonical"
    };
  if (head !== void 0)
    throw refuse("Two incompatible Module control selectors are present.");
  const bytes = readable(selected, recordSelectorPath);
  const selector = parseCanonical(
    bytes,
    recordSelectorPath,
    validateModuleRecordSelector
  );
  if (selector.identity.code !== module)
    throw refuse("Selected record identity differs from the Module root.");
  return { kind: "selected", selector, selectorSha256: sha2562(bytes) };
}
function selectedRecordReferences(selector) {
  return Object.entries(selector.records).flatMap(
    ([kind, digest2]) => digest2 === null ? [] : [
      {
        kind,
        digest: digest2,
        path: `.academic-os/module-records/${kind}/${digest2}.json`
      }
    ]
  );
}
function readSelectedModuleRecords(selection, files) {
  const records = /* @__PURE__ */ new Map();
  for (const { kind, digest: digest2, path } of selectedRecordReferences(
    selection.selector
  )) {
    const bytes = readable(
      files.find((file2) => file2.path === path),
      path
    );
    if (sha2562(bytes) !== digest2)
      throw refuse(`Selected record bytes differ from the digest for ${kind}.`);
    const { kind: actualKind, record } = parseCanonical(
      bytes,
      path,
      validateModuleJsonRecord
    );
    if (actualKind !== kind)
      throw refuse(`Selected record declares the wrong role for ${kind}.`);
    records.set(actualKind, record);
  }
  const definition = records.get("definition");
  const expected = selection.selector.identity;
  if (!isRecord(definition)) throw refuse("Selected Definition is missing.");
  const identity = readDefinitionIdentity(definition);
  if (identity === void 0 || identity.code !== expected.code || identity.academicYear !== expected.academicYear || identity.semester !== expected.semester || definition.schema_version !== 2 || typeof definition.contract_version !== "number" || definition.contract_version < 1 || definition.contract_version > supportedContractVersion)
    throw refuse(
      "Selected Definition conflicts with the selector identity or version."
    );
  const sourceMap = records.get("source-map");
  const unitOrder = sourceMap === void 0 ? [] : jsonSourceMapUnitOrder(sourceMap);
  if (unitOrder === void 0)
    throw refuse("Selected Source Map does not match the ordered unit schema.");
  const task = records.get("task-register");
  const importerRoots = readDefinitionImporterRoots(JSON.stringify(definition));
  if (task !== void 0 && validateTaskRegister(JSON.stringify(task), importerRoots).status !== "pass")
    throw refuse("Selected Task Register does not match the task schema.");
  const textbook = records.get("textbook-register");
  if (textbook !== void 0 && validateTextbookRegister(JSON.stringify(textbook), expected.code).status !== "pass")
    throw refuse(
      "Selected Textbook Register does not match the extraction schema."
    );
  return { records, unitOrder };
}
function readable(observed, path) {
  if (observed?.kind !== "file")
    throw refuse(`Selected record is missing or unreadable at ${path}.`);
  return observed.bytes;
}
function parseCanonical(bytes, path, validate) {
  const read = readStrictJson(bytes, path);
  if (read.kind !== "read" || !validate(read.value))
    throw refuse(`Invalid versioned JSON record at ${path}.`);
  const expected = Buffer.concat([
    encodeCanonicalJson(read.value),
    Buffer.from("\n")
  ]);
  if (!expected.equals(bytes))
    throw refuse(`Selected record is not canonical JSON at ${path}.`);
  return read.value;
}
function refuse(message) {
  return new OperationalError("invalid-target", message);
}
var recordSelectorPath, recordAuthorityPaths;
var init_record_selection = __esm({
  "src/controls/record-selection.ts"() {
    "use strict";
    init_definition_shape();
    init_source_map();
    init_validate_definition();
    init_validate_task_register();
    init_validate_textbook_register();
    init_value_shape();
    init_operational_error();
    init_canonical_json();
    init_authority_paths();
    init_record_schema_registry();
    init_strict_json();
    recordSelectorPath = "00 Module Admin/01 Module Records.json";
    recordAuthorityPaths = [recordSelectorPath, moduleHeadPath];
  }
});

// src/controls/evidence.ts
import { createHash as createHash3 } from "node:crypto";
function byteSha256(bytes) {
  return createHash3("sha256").update(bytes).digest("hex");
}
function controlEvidence(files) {
  return files.flatMap(
    (file2) => file2.kind === "file" ? [
      {
        path: file2.path,
        byteLength: file2.bytes.byteLength,
        sha256: byteSha256(file2.bytes),
        bytesBase64: Buffer.from(file2.bytes).toString("base64")
      }
    ] : []
  );
}
var init_evidence = __esm({
  "src/controls/evidence.ts"() {
    "use strict";
  }
});

// src/controls/safe-relative-path.ts
import { posix, win32 as win322 } from "node:path";
function safeRelativePath(path) {
  return path.length > 0 && !path.includes("\\") && !path.includes("\0") && !win322.isAbsolute(path) && !posix.isAbsolute(path) && path.split("/").every((part) => part !== "" && part !== "." && part !== "..");
}
var init_safe_relative_path = __esm({
  "src/controls/safe-relative-path.ts"() {
    "use strict";
  }
});

// src/mounted/is-contained-by.ts
import { isAbsolute as isAbsolute3, relative as relative2, sep as sep2 } from "node:path";
function isContainedBy(root, candidate) {
  const pathFromRoot = relative2(root, candidate);
  return pathFromRoot === "" || pathFromRoot !== ".." && !pathFromRoot.startsWith(`..${sep2}`) && !isAbsolute3(pathFromRoot);
}
var init_is_contained_by = __esm({
  "src/mounted/is-contained-by.ts"() {
    "use strict";
  }
});

// src/mounted/observe-module-controls.ts
import { constants } from "node:fs";
import { lstat as lstat2, open, realpath as realpath2 } from "node:fs/promises";
import { join as join2 } from "node:path";
async function observeControlFiles(root, paths, present) {
  const observed = await Promise.all(
    paths.map((path) => observe(root, path, present?.has(path) ?? false))
  );
  return observed.filter(
    (file2) => file2 !== void 0
  );
}
async function observe(root, path, observedInInventory) {
  try {
    if (!safeRelativePath(path)) throw new Error("Unsafe relative path.");
    let current = root;
    const observed = [];
    const components = path.split("/");
    for (const [index, component] of components.entries()) {
      current = join2(current, component);
      const metadata = await lstat2(current);
      if (metadata.isSymbolicLink() || (index === components.length - 1 ? !metadata.isFile() : !metadata.isDirectory()) || !isContainedBy(root, await realpath2(current)))
        throw new Error(
          "Control is not a contained regular file without symbolic links."
        );
      observed.push({ path: current, metadata });
    }
    const handle = await open(
      current,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    try {
      const metadata = await handle.stat();
      const expected = observed.at(-1)?.metadata;
      if (!metadata.isFile() || metadata.dev !== expected?.dev || metadata.ino !== expected?.ino)
        throw new Error("Control identity changed before its bytes were read.");
      if (metadata.size > 8 * 1024 * 1024)
        throw new Error("Control is not a regular file of at most 8 MiB.");
      const bytes = await handle.readFile();
      if (bytes.byteLength > 8 * 1024 * 1024)
        throw new Error("Control exceeds 8 MiB.");
      const after = await handle.stat();
      if (after.size !== metadata.size || after.mtimeMs !== metadata.mtimeMs)
        throw new Error("Control content changed while being read.");
      for (const item of observed) {
        const after2 = await lstat2(item.path);
        if (after2.isSymbolicLink() || after2.dev !== item.metadata.dev || after2.ino !== item.metadata.ino || !isContainedBy(root, await realpath2(item.path)))
          throw new Error("Control path changed while being read.");
      }
      return { kind: "file", path, bytes };
    } finally {
      await handle.close();
    }
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT" && !observedInInventory)
      return void 0;
    return {
      kind: "unreadable",
      failure: error instanceof Error && "code" in error ? "io" : "unsafe",
      path,
      reason: error instanceof Error ? error.message : String(error)
    };
  }
}
var init_observe_module_controls = __esm({
  "src/mounted/observe-module-controls.ts"() {
    "use strict";
    init_control_paths();
    init_authority_paths();
    init_safe_relative_path();
    init_is_contained_by();
  }
});

// src/mounted/read-mounted-record-selection.ts
async function readMountedRecordSelection(root, module, expectedSemester) {
  const observeAuthority = async () => readRecordAuthority(
    module,
    await observeControlFiles(root, recordAuthorityPaths)
  );
  const authority = await observeAuthority();
  if (authority.kind !== "selected") return authority;
  if (expectedSemester !== void 0 && authority.selector.identity.semester !== semesterNumber(expectedSemester))
    throw new OperationalError(
      "invalid-target",
      `Selected record identity differs from configured semester ${expectedSemester}.`
    );
  const paths = selectedRecordReferences(authority.selector).map(
    ({ path }) => path
  );
  const files = await observeControlFiles(root, paths);
  const selected = readSelectedModuleRecords(authority, files);
  const after = await observeAuthority();
  if (after.kind !== "selected" || after.selectorSha256 !== authority.selectorSha256)
    throw new OperationalError(
      "invalid-target",
      "Module record authority changed during observation."
    );
  return { ...authority, ...selected, evidence: controlEvidence(files) };
}
var init_read_mounted_record_selection = __esm({
  "src/mounted/read-mounted-record-selection.ts"() {
    "use strict";
    init_validate_definition();
    init_record_selection();
    init_evidence();
    init_operational_error();
    init_observe_module_controls();
  }
});

// src/mounted/read-selected-control.ts
var read_selected_control_exports = {};
__export(read_selected_control_exports, {
  readSelectedControls: () => readSelectedControls,
  selectedControl: () => selectedControl,
  selectedControlEvidence: () => selectedControlEvidence
});
async function readSelectedControls(root, module, semester) {
  const selection = await readMountedRecordSelection(root, module, semester);
  if (selection.kind === "legacy") return void 0;
  if (selection.kind !== "selected")
    throw new OperationalError(
      "invalid-target",
      "Module uses a different control authority; retained YAML is not authoritative."
    );
  return selection;
}
function selectedControl(selection, kind) {
  const reference = selectedRecordReferences(selection.selector).find(
    (entry) => entry.kind === kind
  );
  const record = selection.records.get(kind);
  if (reference === void 0 || record === void 0)
    throw new OperationalError(
      "invalid-target",
      `Selected ${kind} is missing.`
    );
  return {
    path: reference.path,
    sha256: reference.digest,
    text: kind === "source-map" ? orderedSourceMapText(record) : JSON.stringify(record)
  };
}
function selectedControlEvidence(selection) {
  return {
    selectorPath: recordSelectorPath,
    selectorSha256: selection.selectorSha256,
    records: selectedRecordReferences(selection.selector).map(
      ({ kind, path, digest: digest2 }) => ({ kind, path, sha256: digest2 })
    ),
    sourceMapUnitOrder: selection.unitOrder
  };
}
function orderedSourceMapText(record) {
  const units = record.units;
  return `{"units":{${units.map(({ unit, source }) => `${JSON.stringify(unit)}:${JSON.stringify(source)}`).join(",")}}${record.exercise_sets === void 0 ? "" : `,"exercise_sets":${JSON.stringify(record.exercise_sets)}`}}`;
}
var init_read_selected_control = __esm({
  "src/mounted/read-selected-control.ts"() {
    "use strict";
    init_record_selection();
    init_operational_error();
    init_read_mounted_record_selection();
  }
});

// src/cheatsheet/canonical-assets.ts
var canonicalTemplateAssets = {
  "sha256": "7b9ac3038a6e6cfcb91e20e493d11afb6e7411545f4871bafe52d1ee3799f05a",
  "mathematics-cheatsheet-authoring": "\\documentclass[a4paper]{article}\n% ACADEMIC-OS-CANONICAL-TEMPLATE {{LOCK}} {{MODE}}\n\\newcommand{\\SheetLayout}{{{MODE}}}\n{{LOGO}}\n{{PREAMBLE}}\n\\begin{document}\n\\SheetSetup{title={Assessment cheatsheet}}\n\\begin{CheatSheet}\n% ACADEMIC-OS-CONTENT-BEGIN\n{{CONTENT}}\n% ACADEMIC-OS-CONTENT-END\n\\end{CheatSheet}\n\\end{document}\n",
  "mathematics-cheatsheet-preamble": "% Set these before loading the preamble when the manifest requires different native layout.\n\\providecommand{\\SheetLayout}{dense}\n\\newif\\ifSheetOpenBook\n\\newif\\ifSheetMultiColumn\n\\newcommand{\\SheetOpenBookName}{open-book}\n\\ifx\\SheetLayout\\SheetOpenBookName\n  \\SheetOpenBooktrue\n  \\newcommand{\\SheetColumns}{2}\n  \\newcommand{\\SheetBodyPointSize}{8}\n  \\providecommand{\\SheetLeftMargin}{9mm}\n  \\providecommand{\\SheetRightMargin}{9mm}\n  \\providecommand{\\SheetTopMargin}{9mm}\n  \\providecommand{\\SheetBottomMargin}{9mm}\n  \\providecommand{\\SheetColumnGap}{3.5mm}\n  \\providecommand{\\SheetHeaderBaseline}{4mm}\n  \\providecommand{\\SheetFooterBaseline}{4mm}\n  \\providecommand{\\SheetBodyLeading}{10}\n\\fi\n\\providecommand{\\SheetCompactFlow}{1}\n\\providecommand{\\SheetLeftMargin}{1.8mm}\n\\providecommand{\\SheetRightMargin}{1.8mm}\n\\providecommand{\\SheetTopMargin}{4mm}\n\\providecommand{\\SheetBottomMargin}{5.47mm}\n\\providecommand{\\SheetColumns}{4}\n\\providecommand{\\SheetBodyPointSize}{4}\n\\providecommand{\\SheetBodyLeading}{4.1}\n\\providecommand{\\SheetMathScriptPointSize}{\\fpeval{0.75*\\SheetBodyPointSize}}\n\\providecommand{\\SheetMathScriptScriptPointSize}{\\fpeval{0.6*\\SheetBodyPointSize}}\n\\providecommand{\\SheetColumnGap}{0.6mm}\n\\providecommand{\\SheetHeaderBaseline}{2mm}\n\\providecommand{\\SheetFooterBaseline}{1.6mm}\n\\providecommand{\\SheetNavigationGap}{1.5mm}\n\\providecommand{\\SheetNavigationPointSize}{\\SheetBodyPointSize}\n\\providecommand{\\SheetNavigationLeading}{\\SheetBodyLeading}\n\\providecommand{\\SheetOpeningLines}{3}\n\\usepackage[a4paper,left=\\SheetLeftMargin,right=\\SheetRightMargin,top=\\SheetTopMargin,bottom=\\SheetBottomMargin]{geometry}\n\\usepackage[T1]{fontenc}\n\\usepackage{lmodern}\n\\renewcommand{\\familydefault}{\\rmdefault}\n\\usepackage{amsmath,amssymb,mathtools}\n% lmodern's omxlmex.fd selects lmex10 with sfixed*, which leaves large\n% operators and delimiters at 10pt in a 4pt document. Load that family once,\n% then restore an ordinary scalable shape. This changes font selection only;\n% it does not geometrically scale individual math objects.\n\\makeatletter\n\\input{omxlmex.fd}\n\\DeclareFontShape{OMX}{lmex}{m}{n}{<->lmex10}{}\n\\makeatother\n\\usepackage{multicol}\n\\usepackage{array,booktabs}\n\\usepackage{enumitem}\n\\usepackage{needspace}\n\\usepackage{xcolor}\n\\usepackage{soul}\n\\usepackage[normalem]{ulem}\n\\definecolor{SheetNavigation}{HTML}{233D57}\n\\definecolor{SheetStatement}{HTML}{0037B3}\n\\definecolor{SheetReasoning}{HTML}{006343}\n\\definecolor{SheetWarning}{HTML}{9C2500}\n\\definecolor{SheetHighlighttheorem}{HTML}{DCEAFF}\n\\definecolor{SheetHighlightlemma}{HTML}{ECDDFF}\n\\definecolor{SheetHighlightexercise}{HTML}{CCF0DB}\n\\definecolor{SheetHighlightterm}{HTML}{FFF0A8}\n\\definecolor{SheetHighlightpaper}{HTML}{F8DAE6}\n\\definecolor{SheetHighlightproposition}{HTML}{F8D2BF}\n\\definecolor{SheetHighlightcorollary}{HTML}{DCEAB9}\n\\definecolor{SheetHighlightremark}{HTML}{E3E8EF}\n\\definecolor{SheetHighlightexample}{HTML}{CBECF2}\n\\definecolor{SheetHighlighttest}{HTML}{D9DFFC}\n\\definecolor{SheetHighlightmethod}{HTML}{BFE9DD}\n\\definecolor{SheetHighlightcheck}{HTML}{FFDEB9}\n\\definecolor{SheetHighlightanswer}{HTML}{F4CDEB}\n\\definecolor{SheetInklemma}{HTML}{4F246E}\n\\definecolor{SheetInkexercise}{HTML}{004C35}\n\\definecolor{SheetInkterm}{HTML}{594200}\n\\definecolor{SheetInkpaper}{HTML}{741943}\n\\definecolor{SheetInkproposition}{HTML}{662600}\n\\definecolor{SheetInkcorollary}{HTML}{314500}\n\\definecolor{SheetInkremark}{HTML}{303849}\n\\definecolor{SheetInkexample}{HTML}{004457}\n\\definecolor{SheetInktest}{HTML}{30336B}\n\\definecolor{SheetInkmethod}{HTML}{004638}\n\\definecolor{SheetInkcheck}{HTML}{633300}\n\\definecolor{SheetInkanswer}{HTML}{602154}\n\\colorlet{SheetInktheorem}{SheetStatement}\n\\usepackage{tikz}\n\\usetikzlibrary{svg.path,arrows.meta,positioning}\n\\usepackage{eso-pic}\n\\usepackage{keyval}\n\\usepackage[hidelinks]{hyperref}\n\n% A derivative may preload \\ChatGPTLogo or set this portable text-asset path\n% before loading the preamble (for example, ../../templates/chatgpt-logo.tex).\n\\providecommand{\\ChatGPTLogoAsset}{chatgpt-logo.tex}\n\\makeatletter\n\\@ifundefined{ChatGPTLogo}{\\input{\\ChatGPTLogoAsset}}{}\n\\makeatother\n\n% Keep text and operators native-sized so dense pages remain inspectable without geometric distortion.\n\\newcommand{\\SheetBodyFont}{\\fontsize{\\SheetBodyPointSize}{\\SheetBodyLeading}\\selectfont}\n\\newcommand{\\SheetNavigationFont}{\\sffamily\\fontsize{\\SheetNavigationPointSize}{\\SheetNavigationLeading}\\selectfont}\n\\DeclareMathSizes{\\SheetBodyPointSize}{\\SheetBodyPointSize}{\\SheetMathScriptPointSize}{\\SheetMathScriptScriptPointSize}\n\\setlength{\\parindent}{0pt}\n\\setlength{\\parskip}{0pt}\n\\setlength{\\columnsep}{\\SheetColumnGap}\n\\setlength{\\columnseprule}{0pt}\n\\setlength{\\multicolsep}{0pt}\n% The package's exact \\Needspace page-goal probe can eject an almost empty\n% physical page inside multicols.  Its approximate lowercase form is the\n% multicol-safe heading guard used here.\n\\newcommand{\\SheetNeedspace}[1]{\\needspace{#1}}\n\\setlength{\\abovedisplayskip}{0.45pt}\n\\setlength{\\belowdisplayskip}{0.45pt}\n\\setlength{\\abovedisplayshortskip}{0.2pt}\n\\setlength{\\belowdisplayshortskip}{0.2pt}\n\\setlength{\\jot}{0.25pt}\n\\setlength{\\tabcolsep}{1.1pt}\n\\renewcommand{\\arraystretch}{0.9}\n\\setlist{nosep,leftmargin=7pt,labelsep=1pt,topsep=0pt,partopsep=0pt,parsep=0pt,itemsep=0pt}\n\\raggedcolumns\n\\emergencystretch=.8em\n\\pagestyle{empty}\n\n\\makeatletter\n\\def\\sheet@title{MHXXXX <Test name> Cheatsheet}\n\\def\\sheet@credit{}\n\\def\\sheet@disclaimer{}\n\\def\\sheet@publisher{}\n\\def\\sheet@logo{}\n\\def\\sheet@topnavigation{}\n\\def\\sheet@bottomnavigation{}\n\\newif\\ifsheet@furniture\n\\newif\\ifsheet@highlighting\n\\newcount\\sheet@keepdepth\n\\newbox\\sheet@highlightbox\n\\newdimen\\sheet@highlightdepth\n\\define@key{sheet}{title}{\\gdef\\sheet@title{#1}}\n\\define@key{sheet}{credit}{\\gdef\\sheet@credit{#1}}\n\\define@key{sheet}{disclaimer}{\\gdef\\sheet@disclaimer{#1}}\n\\define@key{sheet}{publisher}{\\gdef\\sheet@publisher{#1}}\n\\define@key{sheet}{logo}{\\gdef\\sheet@logo{#1}}\n\\define@key{sheet}{top-navigation}{\\gdef\\sheet@topnavigation{#1}}\n\\define@key{sheet}{bottom-navigation}{\\gdef\\sheet@bottomnavigation{#1}}\n\\newcommand{\\SheetSetup}[1]{\\setkeys{sheet}{#1}}\n\\newcommand{\\SheetFurniture}{%\n  \\ifsheet@furniture\\else\n  \\global\\sheet@furnituretrue\n  \\AddToShipoutPictureFG{%\n    \\AtPageUpperLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{-\\SheetHeaderBaseline}){\\makebox[0pt][l]{\\SheetNavigationFont\\bfseries\\sheet@title}}}%\n    \\AtPageUpperLeft{\\put(\\LenToUnit{\\dimexpr\\paperwidth-\\SheetRightMargin\\relax},\\LenToUnit{-\\SheetHeaderBaseline}){\\makebox[0pt][r]{\\SheetNavigationFont\\raisebox{.45ex}[0pt][0pt]{\\sheet@logo}\\kern.7mm\\sheet@credit}}}%\n    \\AtPageUpperLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{\\dimexpr-\\SheetHeaderBaseline-\\SheetNavigationGap\\relax}){\\makebox[0pt][l]{\\SheetNavigationFont\\sffamily\\bfseries\\sheet@topnavigation}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{\\SheetFooterBaseline}){\\makebox[0pt][l]{\\SheetNavigationFont\\sheet@disclaimer}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\dimexpr\\paperwidth/2\\relax},\\LenToUnit{\\SheetFooterBaseline}){\\makebox[0pt][c]{\\SheetNavigationFont\\thepage}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\dimexpr\\paperwidth-\\SheetRightMargin\\relax},\\LenToUnit{\\SheetFooterBaseline}){\\makebox[0pt][r]{\\SheetNavigationFont\\sheet@publisher}}}%\n    \\AtPageLowerLeft{\\put(\\LenToUnit{\\SheetLeftMargin},\\LenToUnit{\\dimexpr\\SheetFooterBaseline+\\SheetNavigationGap\\relax}){\\makebox[0pt][l]{\\SheetNavigationFont\\itshape\\sheet@bottomnavigation}}}%\n  }%\n  \\fi\n}\n% Nested semantic wrappers reserve opening lines once and leave long reasoning breakable.\n\\newcommand{\\KeepBlock}[1]{%\n  \\begingroup\\par\n  \\ifnum\\sheet@keepdepth=0\\relax\\SheetNeedspace{\\SheetOpeningLines\\baselineskip}\\fi\n  \\advance\\sheet@keepdepth by1\\relax\n  #1%\n  \\par\\endgroup\n}\n\\newcommand{\\PassageHighlight}[2]{%\n  \\par\\begingroup\n  \\ifsheet@highlighting\n    \\noindent#2\\par\n  \\else\n    \\sheet@highlightingtrue\n    \\setbox\\sheet@highlightbox=\\vtop{%\n      \\hsize=\\linewidth\n      \\noindent{\\color{SheetInk#1}#2\\par}%\n      \\global\\sheet@highlightdepth=\\prevdepth\n    }%\n    \\setlength{\\fboxsep}{0pt}%\n    \\noindent\\colorbox{SheetHighlight#1}{\\box\\sheet@highlightbox}\\par\n    % Preserve the leading from the last line of the passage to the next line.\n    \\prevdepth=\\sheet@highlightdepth\n  \\fi\n  \\endgroup\n}\n\\newcommand{\\HighlightTag}[2]{%\n  \\leavevmode\\begingroup\n  \\ifsheet@highlighting\n    \\textbf{#2}%\n  \\else\n    \\sheet@highlightingtrue\n    \\setlength{\\fboxsep}{0pt}%\n    \\colorbox{SheetHighlight#1}{\\color{SheetInk#1}\\textbf{#2}}%\n  \\fi\n  \\endgroup\n}\n\\newcommand{\\SheetItemStart}{%\n  \\ifSheetOpenBook\n    \\par\\addvspace{2pt}\\SheetNeedspace{2\\baselineskip}%\n  \\else\n    \\ifhmode\\unskip\\space\\fi\n  \\fi\n}\n\\newcommand{\\SheetSolutionItem}[2]{%\n  \\ifnum\\SheetCompactFlow=1\\relax\n    \\SheetItemStart#1%\n  \\else\n    #2%\n  \\fi\n}\n\\newcommand{\\NamedDefinition}[3]{%\n  \\SheetItemStart\\phantomsection\\HighlightTag{term}{\\SheetRunIn{Def.~#1\\ (#2).}}\\ #3%\n}\n\\newcommand{\\NamedResult}[5]{%\n  \\SheetItemStart\\phantomsection\n  \\HighlightTag{#1}{\\SheetRunIn{#2~#3\\ (#4).}}%\n  \\begingroup\n    \\sethlcolor{SheetHighlight#1}\\color{SheetInk#1}\\ %\n    \\hl{#5}%\n  \\endgroup\n}\n\\makeatother\n\n\\newcommand{\\SourceRef}[1]{\\hyperlink{source:#1}{[\\textbf{#1}]}}\n\\newcommand{\\SourceItemRef}[3]{\\hyperref[#3]{\\textsf{\\textbf{#1~#2}}}}\n\\newcommand{\\ConceptRef}[1]{\\textbf{#1}}\n\\newcommand{\\SheetPageRef}[1]{p.\\,\\pageref*{#1}}\n\\newcommand{\\SheetMapItem}[2]{\\hyperlink{topic:#1}{\\textbf{#1} #2}}\n\\newcommand{\\SheetMap}[1]{\\par\\textbf{Map:}\\ #1\\par\\vspace{.2pt}\\hrule\\vspace{.2pt}}\n\\newcommand{\\MajorBlock}[2]{%\n  \\SheetNeedspace{12pt}\\par\\vspace{0.15pt}%\n  \\hypertarget{source:#1}{}\\hypertarget{topic:#1}{}%\n  {\\setlength{\\fboxsep}{0.35pt}\\colorbox{SheetNavigation}{\\parbox{\\dimexpr\\linewidth-2\\fboxsep\\relax}{\\color{white}\\sffamily\\bfseries\\SheetBodyFont #1\\enspace #2}}}%\n  \\par\\vspace{0.05pt}%\n}\n\\newcommand{\\SourceBlock}[2]{%\n  \\SheetNeedspace{8pt}\\par\\vspace{0.1pt}\\hypertarget{source:#1}{}\\hypertarget{topic:#1}{}%\n  {\\color{SheetNavigation}\\sffamily #1\\enspace\\bfseries #2}\\par\\vspace{-1.45pt}{\\color{SheetNavigation}\\rule{\\linewidth}{0.15pt}}\\par\\vspace{0.05pt}%\n}\n\\newcommand{\\Topic}[2][]{%\n  \\SheetNeedspace{11pt}\\par\\vspace{0.15pt}\\phantomsection%\n  \\if\\relax\\detokenize{#1}\\relax\\else\\hypertarget{topic:#1}{}\\fi%\n  {\\color{SheetNavigation}\\sffamily\\bfseries\\if\\relax\\detokenize{#1}\\relax\\else #1\\enspace\\fi #2}\\par\\vspace{-1.55pt}{\\color{SheetNavigation}\\rule{\\linewidth}{0.2pt}}\\par\\vspace{0.05pt}%\n}\n\\newcommand{\\SheetRunIn}[2][0.24pt]{%\n  \\textbf{\\renewcommand{\\ULthickness}{#1}\\uline{#2}}%\n}\n\\newcommand{\\DisplayStatementKind}[1]{#1}\n\\NewDocumentCommand{\\Statement}{s m m +m}{%\n  \\KeepBlock{\\IfBooleanT{#1}{\\color{SheetStatement}}%\n    \\phantomsection\\SheetRunIn[\\IfBooleanTF{#1}{0.40pt}{0.24pt}]{\\DisplayStatementKind{#2} #3.}\\ #4}%\n}\n\\newcommand{\\HighlightedStatement}[4]{%\n  \\PassageHighlight{#1}{\\phantomsection\\SheetRunIn[0.40pt]{\\DisplayStatementKind{#2} #3.}\\ #4}%\n}\n\\newcommand{\\TaggedStatement}[4]{%\n  \\KeepBlock{\\phantomsection\\HighlightTag{#1}{\\SheetRunIn[0.40pt]{\\DisplayStatementKind{#2} #3.}}\\ #4}%\n}\n\\NewDocumentCommand{\\FormalStatement}{s m m m m +m}{%\n  \\par{\\IfBooleanT{#1}{\\color{SheetStatement}}%\n    \\SheetRunIn[\\IfBooleanTF{#1}{0.40pt}{0.24pt}]{#2 #3}\\ \\SourceRef{#4}\\if\\relax\\detokenize{#5}\\relax.\\else\\ (\\textbf{#5}).\\fi\\ #6}\\par\n}\n\\newcommand{\\Assumption}[1]{\\par\\textbf{Assumption.}\\ #1\\par}\n\\newcommand{\\Proof}[1]{\\SheetSolutionItem{\\SheetRunIn{Pf.}\\ #1\\enspace$\\square$}{\\KeepBlock{\\SheetRunIn{Pf.}\\ #1\\hfill$\\square$}}}\n\\newcommand{\\ProofStep}[2]{\\ifhmode\\unskip\\space\\fi\\textbf{#1.}\\ #2\\ifnum\\SheetCompactFlow=0\\relax\\par\\fi}\n\\newcommand{\\Hypothesis}[1]{{\\color{SheetStatement}\\bfseries\\boldmath #1}}\n\\newcommand{\\Example}[2]{\\KeepBlock{\\phantomsection\\textbf{Eg. #1.}\\ #2}}\n\\newcommand{\\Exercise}[2]{\\KeepBlock{\\phantomsection\\textbf{Ex. #1.}\\ #2}}\n\\newcommand{\\Counterexample}[2]{\\KeepBlock{\\phantomsection\\textbf{Counterexample #1.}\\ #2}}\n\\newcommand{\\Correction}[1]{\\KeepBlock{\\textbf{Qualification/correction.}\\ #1}}\n\\newcommand{\\DisplayQuestionID}[1]{#1}\n\\newcommand{\\QuestionBadge}[1]{\\raisebox{.1ex}[0pt][0pt]{{\\color{SheetNavigation}\\setlength{\\fboxrule}{0.15pt}\\setlength{\\fboxsep}{0.15pt}\\fbox{\\rule{0pt}{.55ex}\\rule{.55ex}{0pt}}}}\\kern.3pt{\\sffamily\\bfseries\\DisplayQuestionID{#1}}}\n\\newcommand{\\Question}[3]{\\SheetNeedspace{11pt}\\par\\QuestionBadge{Q#1}\\ \\SourceRef{#2}\\ #3\\par}\n\\newcommand{\\QuestionPart}[5]{%\n  \\def\\SheetQuestionText{\\QuestionBadge{(#1)}\\ {\\sffamily\\bfseries #2}\\ \\SourceRef{#3}\\ #4\\ \\SheetRunIn{Sol.}\\ #5}%\n  \\SheetSolutionItem{\\SheetQuestionText}{\\SheetNeedspace{9pt}\\par\\SheetQuestionText\\par}%\n}\n\\newcommand{\\Worked}[4]{%\n  \\def\\SheetQuestionText{\\QuestionBadge{#1}\\ {\\sffamily\\bfseries #2.}\\ #3\\ \\SheetRunIn{Sol.}\\ #4}%\n  \\SheetSolutionItem{\\SheetQuestionText}{\\SheetNeedspace{9pt}\\par\\SheetQuestionText\\par}%\n}\n\\newcommand{\\Result}[1]{{\\color{SheetStatement}\\bfseries\\boldmath #1}}\n\\newcommand{\\Method}[1]{{\\color{SheetReasoning}\\bfseries\\boldmath #1}}\n\\NewDocumentCommand{\\KeyTerm}{s m}{%\n  \\IfBooleanTF{#1}{\\HighlightTag{term}{\\SheetRunIn{#2}}}{\\HighlightTag{term}{#2}}%\n}\n\\newcommand{\\Pitfall}[1]{{\\color{SheetWarning}\\bfseries\\boldmath #1}}\n\\newcommand{\\Conclusion}[1]{\\Result{#1}}\n\\newcommand{\\KeyFormula}[1]{\\textcolor{SheetStatement}{\\boxed{#1}}}\n\\newcommand{\\Alternative}[2]{\\par\\textbf{Alt. (#1).}\\ #2\\par}\n\\newcommand{\\Caution}[1]{\\par\\textbf{Caution.}\\ #1\\par}\n\\newcommand{\\Continuation}[1]{\\par\\textbf{#1 continued.}\\ }\n\\newcommand{\\ContinueInline}[1]{\\textbf{[#1 cont.]}\\ }\n\\newcommand{\\ContinueBlock}[1]{\\par\\SheetNeedspace{2\\baselineskip}\\textbf{[#1 cont.]}\\par}\n\\newcommand{\\Identity}[2]{\\par\\textbf{#1:}\\ $#2$\\par}\n\\newcommand{\\CompactTable}[1]{\\par\\begingroup\\centering\\SheetBodyFont\\renewcommand{\\arraystretch}{0.9}#1\\par\\endgroup}\n\\newcommand{\\ColumnEnd}[1]{\\par\\vspace{0.4pt}\\hfill\\textsf{\\bfseries [column #1 end]}\\par}\n\n\\newenvironment{CheatSheet}{\\SheetFurniture\\normalfont\\SheetBodyFont\\baselineskip=\\SheetBodyLeading pt\\lineskip=.15pt\\lineskiplimit=.1pt%\n  \\ifSheetOpenBook\\else\\spaceskip=.92pt plus .52pt minus .18pt\\xspaceskip=1pt plus .52pt minus .18pt\\fi\n  \\setlength{\\abovedisplayskip}{0.45pt}\\setlength{\\belowdisplayskip}{0.45pt}%\n  \\setlength{\\abovedisplayshortskip}{0.2pt}\\setlength{\\belowdisplayshortskip}{0.2pt}%\n  \\typeout{CHEATSHEET-BODY-PT=\\SheetBodyPointSize}%\n  \\typeout{CHEATSHEET-COLUMNS=\\SheetColumns}%\n  \\typeout{CHEATSHEET-LAYOUT=\\SheetLayout}%\n  \\ReportMathFonts%\n  \\ifnum\\SheetColumns>1\\relax\\SheetMultiColumntrue\\begin{multicols}{\\SheetColumns}\\fi\n}{\\ifSheetMultiColumn\\end{multicols}\\fi}\n\n\\newcommand{\\ReportMathFonts}{%\n  \\begingroup\\setbox0=\\hbox{$\\displaystyle\\sum_{i=1}^{n}x_i$}%\n  \\typeout{CHEATSHEET-TEXTFONT3=\\fontname\\textfont3}%\n  \\typeout{CHEATSHEET-SCRIPTFONT3=\\fontname\\scriptfont3}%\n  \\typeout{CHEATSHEET-SCRIPTSCRIPTFONT3=\\fontname\\scriptscriptfont3}%\n  \\endgroup}\n",
  "chatgpt-logo": "% OpenAI black monoblossom, transcribed without geometric alteration from\n% OpenAI-Logos-2025.zip/OpenAI-logos(new)/SVGs/OpenAI-black-monoblossom.svg.\n% Official download: https://cdn.openai.com/brand/OpenAI-Logos-2025.zip\n% Brand guidance: https://openai.com/brand/\n\\newcommand{\\ChatGPTLogo}{%\n  \\begin{tikzpicture}[baseline=(current bounding box.center),xscale=0.01388,yscale=-0.01388]\n    \\path[fill=black] svg {M304.246 294.611V249.028C304.246 245.189 305.687 242.309 309.044 240.392L400.692 187.612C413.167 180.415 428.042 177.058 443.394 177.058C500.971 177.058 537.44 221.682 537.44 269.182C537.44 272.54 537.44 276.379 536.959 280.218L441.954 224.558C436.197 221.201 430.437 221.201 424.68 224.558L304.246 294.611ZM518.245 472.145V363.224C518.245 356.505 515.364 351.707 509.608 348.349L389.174 278.296L428.519 255.743C431.877 253.826 434.757 253.826 438.115 255.743L529.762 308.523C556.154 323.879 573.905 356.505 573.905 388.171C573.905 424.636 552.315 458.225 518.245 472.141V472.145ZM275.937 376.182L236.592 353.152C233.235 351.235 231.794 348.354 231.794 344.515V238.956C231.794 187.617 271.139 148.749 324.4 148.749C344.555 148.749 363.264 155.468 379.102 167.463L284.578 222.164C278.822 225.521 275.942 230.319 275.942 237.039V376.186L275.937 376.182ZM360.626 425.122L304.246 393.455V326.283L360.626 294.616L417.002 326.283V393.455L360.626 425.122ZM396.852 570.989C376.698 570.989 357.989 564.27 342.151 552.276L436.674 497.574C442.431 494.217 445.311 489.419 445.311 482.699V343.552L485.138 366.582C488.495 368.499 489.936 371.379 489.936 375.219V480.778C489.936 532.117 450.109 570.985 396.852 570.985V570.989ZM283.134 463.99L191.486 411.211C165.094 395.854 147.343 363.229 147.343 331.562C147.343 294.616 169.415 261.509 203.48 247.593V356.991C203.48 363.71 206.361 368.508 212.117 371.866L332.074 441.437L292.729 463.99C289.372 465.907 286.491 465.907 283.134 463.99ZM277.859 542.68C223.639 542.68 183.813 501.895 183.813 451.514C183.813 447.675 184.294 443.836 184.771 439.997L279.295 494.698C285.051 498.056 290.812 498.056 296.568 494.698L417.002 425.127V470.71C417.002 474.549 415.562 477.429 412.204 479.346L320.557 532.126C308.081 539.323 293.206 542.68 277.854 542.68H277.859ZM396.852 599.776C454.911 599.776 503.37 558.513 514.41 503.812C568.149 489.896 602.696 439.515 602.696 388.176C602.696 354.587 588.303 321.962 562.392 298.45C564.791 288.373 566.231 278.296 566.231 268.224C566.231 199.611 510.571 148.267 446.274 148.267C433.322 148.267 420.846 150.184 408.37 154.505C386.775 133.392 357.026 119.958 324.4 119.958C266.342 119.958 217.883 161.22 206.843 215.921C153.104 229.837 118.557 280.218 118.557 331.557C118.557 365.146 132.95 397.771 158.861 421.283C156.462 431.36 155.022 441.437 155.022 451.51C155.022 520.123 210.682 571.466 274.978 571.466C287.931 571.466 300.407 569.549 312.883 565.228C334.473 586.341 364.222 599.776 396.852 599.776Z};\n  \\end{tikzpicture}%\n}\n"
};

// src/cheatsheet/canonical-content.ts
var canonicalContentCommands = `
SheetSetup SheetMapItem SheetPageRef SheetMap MajorBlock SourceBlock Topic
NamedDefinition NamedResult Statement FormalStatement TaggedStatement HighlightedStatement
PassageHighlight HighlightTag Example Exercise SourceItemRef SourceRef ConceptRef
Proof ProofStep Hypothesis Method KeyTerm Pitfall Result Conclusion KeyFormula Worked
Question QuestionPart Caution Counterexample Correction KeepBlock ContinueBlock ContinueInline
Continuation Identity Alternative CompactTable Assumption label ref pageref eqref
begin end par text textbf textit emph mathrm mathbf mathit mathsf mathtt mathbb mathcal mathfrak
operatorname operatornamewithlimits boldsymbol frac dfrac tfrac cfrac binom dbinom tbinom
sqrt left right middle big Big bigg Bigg bigl bigr Bigl Bigr biggl biggr Biggl Biggr
sum prod coprod int iint iiint iiiint oint lim limsup liminf sup inf max min arg det dim gcd
sin cos tan cot sec csc arcsin arccos arctan sinh cosh tanh coth exp log ln lg
alpha beta gamma delta epsilon varepsilon zeta eta theta vartheta iota kappa lambda mu nu
xi omicron pi varpi rho varrho sigma varsigma tau upsilon phi varphi chi psi omega
Gamma Delta Theta Lambda Xi Pi Sigma Upsilon Phi Psi Omega
infty partial nabla ell hbar imath jmath wp Re Im aleph emptyset varnothing
forall exists nexists neg land lor wedge vee bigwedge bigvee implies impliedby iff
in notin ni subset supset subseteq supseteq subsetneq supsetneq setminus smallsetminus
cup cap bigcup bigcap sqcup sqcap bigsqcup uplus times cdot cdots ldots vdots ddots
pm mp div ast star circ bullet oplus otimes odot bigoplus bigotimes
le leq ge geq ne neq equiv sim simeq approx cong propto ll gg prec succ preceq succeq
perp parallel mid nmid models vdash dashv top bot angle triangle square Box diamond
rightarrow leftarrow leftrightarrow Rightarrow Leftarrow Leftrightarrow mapsto to gets
longrightarrow longleftarrow longleftrightarrow Longrightarrow Longleftarrow Longleftrightarrow
hookrightarrow hookleftarrow uparrow downarrow updownarrow nearrow searrow nwarrow swarrow
langle rangle lceil rceil lfloor rfloor lvert rvert lVert rVert vert Vert
bar overline vec hat widehat tilde widetilde dot ddot check breve acute grave
underbrace overbrace overset underset stackrel substack mod bmod pmod pod
quad qquad enspace space strut phantom vphantom hphantom
`.trim().split(/\s+/u);
var canonicalContentEnvironments = [
  "aligned",
  "alignedat",
  "gathered",
  "cases",
  "matrix",
  "pmatrix",
  "bmatrix",
  "Bmatrix",
  "vmatrix",
  "Vmatrix",
  "smallmatrix",
  "equation",
  "equation*",
  "align",
  "align*",
  "gather",
  "gather*",
  "split"
];
var canonicalHighlightRoles = [
  "theorem",
  "lemma",
  "proposition",
  "corollary",
  "remark",
  "example",
  "exercise",
  "term",
  "test",
  "paper",
  "method",
  "check",
  "answer"
];
var highlightRoles = new Set(canonicalHighlightRoles);
var roleCommands = /* @__PURE__ */ new Set([
  "NamedResult",
  "TaggedStatement",
  "HighlightedStatement",
  "PassageHighlight",
  "HighlightTag"
]);
var positionEnvironments = /* @__PURE__ */ new Set(["aligned", "alignedat", "gathered"]);
var commands = new Set(canonicalContentCommands);
var environments = new Set(canonicalContentEnvironments);
var symbols = /* @__PURE__ */ new Set([
  "\\",
  "%",
  "&",
  "_",
  "#",
  "$",
  "{",
  "}",
  ",",
  ";",
  ":",
  "!",
  " ",
  "	",
  "\n",
  "\r",
  "|",
  ".",
  "[",
  "]"
]);
function afterTrivia(body, start) {
  let index = start;
  while (index < body.length) {
    if (/\s/u.test(body[index] ?? "")) index++;
    else if (body[index] === "%") {
      const newline = body.indexOf("\n", index);
      index = newline === -1 ? body.length : newline + 1;
    } else break;
  }
  return index;
}
function assertCanonicalCheatsheetContent(body) {
  if (body.includes("^^"))
    throw new Error("Canonical content rejects TeX character-code rewriting.");
  for (let index = 0; index < body.length; index++) {
    const character = body[index];
    if (character === "%") {
      const newline = body.indexOf("\n", index);
      if (newline === -1) return;
      index = newline;
      continue;
    }
    if (character !== "\\") continue;
    const start = ++index;
    while (/[A-Za-z]/u.test(body[index] ?? "")) index++;
    if (index === start) {
      const symbol = body[index];
      if (symbol === void 0 || !symbols.has(symbol))
        throw new Error(
          "Canonical content contains an unsupported control symbol."
        );
      if (symbol === "\\" && body[afterTrivia(body, index + 1)] === "[")
        throw new Error("Canonical content rejects custom line-break spacing.");
      continue;
    }
    const command2 = body.slice(start, index);
    if (!commands.has(command2))
      throw new Error(
        `Canonical content does not support \\${command2}; use the fixed semantic interface.`
      );
    if (roleCommands.has(command2)) {
      const role = /^\{([a-z]+)\}/u.exec(
        body.slice(afterTrivia(body, index))
      )?.[1];
      if (role === void 0 || !highlightRoles.has(role))
        throw new Error(
          "Canonical semantic highlights require one literal enumerated palette role."
        );
    }
    if (command2 === "begin" || command2 === "end") {
      const environment = /^\s*\{([A-Za-z*]+)\}/u.exec(body.slice(index));
      if (environment?.[1] === void 0 || !environments.has(environment[1]))
        throw new Error(
          "Canonical content contains an unsupported environment."
        );
      if (command2 === "begin") {
        const remainder = body.slice(
          afterTrivia(body, index + environment[0].length)
        );
        if (remainder.startsWith("[") && (!positionEnvironments.has(environment[1]) || !/^\[[tcb]\]/u.test(remainder)))
          throw new Error(
            "Canonical math environments permit only literal t, c or b positioning where supported."
          );
      }
    }
    index--;
  }
}

// src/cheatsheet/canonical-template.ts
var canonicalTemplateIdentity = {
  id: "academic-os-cheatsheet/1",
  sha256: canonicalTemplateAssets.sha256
};
var contentSlot = "{{CONTENT}}";
var marker = "ACADEMIC-OS-CANONICAL-TEMPLATE";
var sample = String.raw`\SheetSetup{title={Module assessment cheatsheet}}
\Topic{Replace with the source topic}
\NamedDefinition{1}{lookup term}{Replace with the complete definition.}
\NamedResult{theorem}{Thm.}{2}{Recognizable name}{Replace with hypotheses and conclusion.}
\Proof{State the hypotheses. Use a \KeyTerm{decisive step} and justify the conclusion.}
\Worked{Q1}{Method choice}{Replace with the complete question.}{Identify the \KeyTerm{method cue}, carry out the reasoning and check the result.}`;
function canonicalCheatsheetTemplate(mode) {
  return canonicalTemplateAssets["mathematics-cheatsheet-authoring"].replace("{{LOCK}}", canonicalTemplateIdentity.sha256).replaceAll("{{MODE}}", mode).replace(
    "{{LOGO}}",
    () => canonicalTemplateAssets["chatgpt-logo"].trimEnd()
  ).replace(
    "{{PREAMBLE}}",
    () => canonicalTemplateAssets["mathematics-cheatsheet-preamble"].trimEnd()
  );
}
function renderCanonicalCheatsheetTemplate(mode) {
  return canonicalCheatsheetTemplate(mode).replace(contentSlot, () => sample);
}
function assertCanonicalCheatsheetTemplate(input) {
  if (!input.source.includes(marker)) {
    if (input.required)
      throw new Error(
        "Canonical cheatsheet template required; start with cheatsheet-tool template."
      );
    return "legacy";
  }
  const mode = input.constraints.mode;
  if (mode === void 0)
    throw new Error("Canonical cheatsheet template requires constraints.mode.");
  const [prefix, suffix] = canonicalCheatsheetTemplate(mode).split(contentSlot);
  if (prefix === void 0 || suffix === void 0 || !input.source.startsWith(prefix) || !input.source.endsWith(suffix))
    throw new Error(
      "Canonical cheatsheet template bytes differ from the installed lock or declared mode."
    );
  const body = input.source.slice(prefix.length, -suffix.length);
  assertCanonicalCheatsheetContent(body);
  if (body.includes("ACADEMIC-OS-"))
    throw new Error(
      "Canonical content must stay inside its single document envelope."
    );
  if (input.constraints.columns !== (mode === "dense" ? 4 : 2) || input.constraints.bodyPt.preferred !== (mode === "dense" ? 4 : 8) || input.constraints.bodyPt.floor !== (mode === "dense" ? 4 : 8) || input.constraints.color !== "color")
    throw new Error(
      "Canonical cheatsheet constraints differ from the fixed layout profile."
    );
  return "canonical";
}

// src/cheatsheet/cli.ts
import { readFile as readFile11 } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { execFile as execFile4 } from "node:child_process";
import { promisify as promisify4 } from "node:util";

// src/checksum.ts
import { createHash } from "node:crypto";
function sha256(contents) {
  return createHash("sha256").update(contents, "utf8").digest("hex");
}
function sha256Bytes(bytes) {
  return createHash("sha256").update(bytes).digest("hex");
}

// src/cheatsheet/construction.ts
import { readFile as readFile2 } from "node:fs/promises";

// src/cheatsheet/exact-text.ts
import { readFile } from "node:fs/promises";

// src/cheatsheet/module-path.ts
import { lstat, realpath } from "node:fs/promises";
import { isAbsolute, join, relative, resolve, sep } from "node:path";
function isOutside(root, target) {
  const child = relative(root, target);
  return child === "" || child === ".." || child.startsWith(`..${sep}`) || isAbsolute(child);
}
async function resolveModuleFile(moduleRoot, path) {
  const root = resolve(moduleRoot);
  const target = resolve(root, path);
  if (isOutside(root, target)) {
    throw new Error(`${path} does not name a file inside the module folder.`);
  }
  const canonicalRoot = await realpath(root);
  const segments = relative(root, target).split(sep);
  let candidate = canonicalRoot;
  for (const [index, segment] of segments.entries()) {
    candidate = join(candidate, segment);
    const metadata = await lstat(candidate);
    if (metadata.isSymbolicLink()) {
      throw new Error(`${path} traverses a symbolic link.`);
    }
    if (index === segments.length - 1 && !metadata.isFile()) {
      throw new Error(`${path} does not name an ordinary file.`);
    }
  }
  const canonicalTarget = await realpath(candidate);
  if (isOutside(canonicalRoot, canonicalTarget)) {
    throw new Error(`${path} resolves outside the module folder.`);
  }
  return canonicalTarget;
}
async function resolveNewModuleDirectory(moduleRoot, path) {
  if (isAbsolute(path) || path.includes("\\") || path.split("/").some((part) => part === "" || part === "." || part === ".."))
    throw new Error(
      "Evidence directory must be a normalized module-relative path."
    );
  let candidate = await realpath(moduleRoot);
  const segments = path.split("/");
  for (const segment of segments.slice(0, -1)) {
    candidate = join(candidate, segment);
    const metadata = await lstat(candidate);
    if (metadata.isSymbolicLink() || !metadata.isDirectory())
      throw new Error(
        "Evidence directory traverses a symbolic link or non-directory."
      );
  }
  return join(candidate, segments.at(-1) ?? "");
}

// src/cheatsheet/exact-text.ts
function decodeCheatsheetText(bytes, name) {
  try {
    return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
      bytes
    );
  } catch {
    throw new Error(
      `${name} must contain valid UTF-8; replacement decoding is forbidden.`
    );
  }
}
async function readCheatsheetModuleText(moduleRoot, path) {
  const bytes = await readFile(await resolveModuleFile(moduleRoot, path));
  return {
    bytes,
    text: decodeCheatsheetText(bytes, path),
    sha256: sha256Bytes(bytes)
  };
}

// src/cheatsheet/construction.ts
function mapping(value, name) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error(`${name} must be a mapping.`);
  return value;
}
function digest(value, name) {
  if (typeof value !== "string" || !/^[a-f0-9]{64}$/u.test(value))
    throw new Error(`${name} must be a lowercase SHA-256 digest.`);
  return value;
}
function file(value, name) {
  const item = mapping(value, name);
  if (typeof item.path !== "string" || item.path.includes("\\") || item.path.split("/").some((segment) => segment === "" || segment === "." || segment === ".."))
    throw new Error(`${name}.path must be a normalized module-relative path.`);
  return { path: item.path, sha256: digest(item.sha256, `${name}.sha256`) };
}
function parseCheatsheetConstruction(value) {
  const construction = mapping(value, "authoring.construction");
  const recipe = file(construction.recipe, "authoring.construction.recipe");
  if (!Array.isArray(construction.inputs) || construction.inputs.length === 0)
    throw new Error("authoring.construction.inputs must name ordered inputs.");
  const paths = /* @__PURE__ */ new Set([recipe.path]);
  const inputs = construction.inputs.map((input, index) => {
    const parsed = file(input, `authoring.construction.inputs[${index}]`);
    if (paths.has(parsed.path))
      throw new Error(`Construction repeats ${parsed.path}.`);
    paths.add(parsed.path);
    return parsed;
  });
  return {
    recipe,
    inputs,
    baseTexSha256: digest(
      construction.base_tex_sha256,
      "authoring.construction.base_tex_sha256"
    ),
    outputTexSha256: digest(
      construction.output_tex_sha256,
      "authoring.construction.output_tex_sha256"
    )
  };
}
function constructionFor(authoring) {
  if (!("construction" in authoring) || authoring.construction === void 0)
    return void 0;
  if (authoring.kind !== "self-contained")
    throw new Error(
      "Construction provenance is only valid for self-contained authority."
    );
  const candidate = mapping(authoring.construction, "authoring.construction");
  return parseCheatsheetConstruction({
    ...candidate,
    base_tex_sha256: candidate.baseTexSha256,
    output_tex_sha256: candidate.outputTexSha256
  });
}
async function proveCheatsheetConstruction(moduleRoot, construction) {
  for (const input of [construction.recipe, ...construction.inputs]) {
    const bytes = await readFile2(
      await resolveModuleFile(moduleRoot, input.path)
    );
    if (sha256Bytes(bytes) !== input.sha256)
      throw new Error(
        `Construction input ${input.path} no longer matches its declared SHA-256.`
      );
  }
}
async function checkCheatsheetRegenerationCandidate(input) {
  if (!input.candidatePath.startsWith(".scratch/cheatsheets/") || input.candidatePath.split("/").some(
    (segment) => segment === "" || segment === "." || segment === ".."
  ) || input.candidatePath === input.authoring.path)
    throw new Error(
      "Regeneration candidate must be staged under .scratch/cheatsheets/; the authoritative release is never overwritten."
    );
  const release = await readFile2(
    await resolveModuleFile(input.moduleRoot, input.authoring.path)
  );
  const baseTexSha256 = sha256Bytes(release);
  if (baseTexSha256 !== input.authoring.sha256 || baseTexSha256 !== input.construction.baseTexSha256)
    throw new Error(
      "Authoritative release changed; reconcile its exact bytes before regeneration."
    );
  await proveCheatsheetConstruction(input.moduleRoot, input.construction);
  const candidate = await readFile2(
    await resolveModuleFile(input.moduleRoot, input.candidatePath)
  );
  decodeCheatsheetText(candidate, input.candidatePath);
  const candidateTexSha256 = sha256Bytes(candidate);
  if (candidateTexSha256 !== input.construction.outputTexSha256)
    throw new Error(
      "Staged candidate does not match construction output identity."
    );
  return {
    baseTexSha256,
    candidateTexSha256,
    review: "unreviewed",
    published: false
  };
}

// src/cheatsheet/revision.ts
var environments2 = /* @__PURE__ */ new Set([
  "math",
  "displaymath",
  "equation",
  "align",
  "alignat",
  "gather",
  "multline",
  "eqnarray",
  "flalign",
  "split",
  "aligned",
  "alignedat",
  "gathered",
  "cases",
  "matrix",
  "pmatrix",
  "bmatrix",
  "Bmatrix",
  "vmatrix",
  "Vmatrix",
  "smallmatrix"
]);
function texEscaped(source, index) {
  let slashes = 0;
  for (let previous = index - 1; previous >= 0 && source[previous] === "\\"; previous--)
    slashes++;
  return slashes % 2 === 1;
}
function texGroupEnd(source, start) {
  if (source[start] !== "{")
    throw new Error("Expected a balanced TeX argument.");
  let depth = 1;
  for (let index = start + 1; index < source.length; index++) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      index = source.indexOf("\n", index);
      if (index < 0) break;
    }
    if (!texEscaped(source, index)) {
      if (source[index] === "{") depth++;
      if (source[index] === "}" && --depth === 0) return index + 1;
    }
  }
  throw new Error("Unbalanced TeX argument.");
}
function texArgumentStart(source, start) {
  let index = start;
  while (index < source.length) {
    if (/\s/u.test(source[index] ?? "")) {
      index++;
      continue;
    }
    if (source[index] === "%" && !texEscaped(source, index)) {
      const newline = source.indexOf("\n", index);
      if (newline < 0) return source.length;
      index = newline + 1;
      continue;
    }
    break;
  }
  return index;
}
function environmentEnd(source, start, environment) {
  for (let index = start; index < source.length; index++) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      index = source.indexOf("\n", index);
      if (index < 0) break;
      continue;
    }
    const command2 = /^\\end(?![A-Za-z])/u.exec(source.slice(index));
    if (command2 === null || texEscaped(source, index)) continue;
    const argument = texArgumentStart(source, index + command2[0].length);
    if (source[argument] !== "{")
      throw new Error("Unsupported end-environment argument.");
    const end = texGroupEnd(source, argument);
    if (source.slice(argument + 1, end - 1) === environment) return end;
  }
  throw new Error(`Unclosed mathematics environment ${environment}.`);
}
function delimiterEnd(source, start, opener, closer) {
  for (let index = start + opener.length; index < source.length; index++) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      index = source.indexOf("\n", index);
      if (index < 0) break;
    }
    if (source.startsWith(closer, index) && !texEscaped(source, index))
      return index + closer.length;
  }
  throw new Error(`Unclosed mathematics delimiter ${opener}.`);
}
function extractCheatsheetMathematics(source) {
  const spans = [];
  for (let index = 0; index < source.length; ) {
    if (source[index] === "%" && !texEscaped(source, index)) {
      const newline = source.indexOf("\n", index);
      index = newline < 0 ? source.length : newline + 1;
      continue;
    }
    if (source.startsWith("\\verb", index) && !texEscaped(source, index)) {
      const match = /^\\verb\*?([^A-Za-z\s])/u.exec(source.slice(index));
      if (match?.[1]) {
        const end = source.indexOf(match[1], index + match[0].length);
        if (end < 0) throw new Error("Unclosed TeX verbatim token.");
        index = end + 1;
        continue;
      }
    }
    const begin = texEscaped(source, index) ? null : /^\\begin(?![A-Za-z])/u.exec(source.slice(index));
    const beginArgument = begin === null ? void 0 : texArgumentStart(source, index + begin[0].length);
    const beginEnd = beginArgument === void 0 ? void 0 : texGroupEnd(source, beginArgument);
    const environment = beginArgument === void 0 || beginEnd === void 0 ? void 0 : source.slice(beginArgument + 1, beginEnd - 1);
    if (begin !== null && environment !== void 0 && !texEscaped(source, index)) {
      if (["verbatim", "verbatim*", "lstlisting", "minted"].includes(environment)) {
        const end = source.indexOf(`\\end{${environment}}`, beginEnd);
        if (end < 0)
          throw new Error(`Unclosed verbatim environment ${environment}.`);
        index = end + environment.length + 6;
        continue;
      }
      if (environments2.has(environment.replace(/\*$/u, ""))) {
        const end = environmentEnd(
          source,
          beginEnd ?? index + begin[0].length,
          environment
        );
        spans.push({
          start: index,
          end,
          text: source.slice(index, end),
          kind: "environment"
        });
        index = end;
        continue;
      }
    }
    let opener;
    let closer;
    if (!texEscaped(source, index)) {
      if (source[index] === "$")
        opener = closer = source.startsWith("$$", index) ? "$$" : "$";
      else if (source.startsWith("\\(", index)) {
        opener = "\\(";
        closer = "\\)";
      } else if (source.startsWith("\\[", index)) {
        opener = "\\[";
        closer = "\\]";
      } else if (/^\\ensuremath(?![A-Za-z])/u.test(source.slice(index))) {
        const end = texGroupEnd(
          source,
          texArgumentStart(source, index + "\\ensuremath".length)
        );
        spans.push({
          start: index,
          end,
          text: source.slice(index, end),
          kind: "expression"
        });
        index = end;
        continue;
      }
    }
    if (opener !== void 0 && closer !== void 0) {
      const end = delimiterEnd(source, index, opener, closer);
      spans.push({
        start: index,
        end,
        text: source.slice(index, end),
        kind: "expression"
      });
      index = end;
    } else index++;
  }
  return spans;
}
function assertCheatsheetMathematicsPreserved(input) {
  const baseline = extractCheatsheetMathematics(input.baseline).map(
    (span) => span.text
  );
  const candidate = extractCheatsheetMathematics(input.candidate).map(
    (span) => span.text
  );
  let position = 0;
  for (const [index, expression] of baseline.entries()) {
    if (input.policy === "preserve-existing") {
      while (position < candidate.length && candidate[position] !== expression)
        position++;
    }
    if (candidate[position] !== expression)
      throw new Error(
        `Mathematics preservation failed at expression ${index + 1}: a complete source expression changed, disappeared or moved.`
      );
    position++;
  }
  if (input.policy !== "preserve-existing" && position !== candidate.length)
    throw new Error(
      "Mathematics preservation failed: candidate adds source expressions under the exact policy."
    );
  return {
    expressions: baseline.length,
    candidateExpressions: candidate.length,
    mathematicsSha256: sha256(JSON.stringify(baseline)),
    scope: "Exact ordered source mathematics only; macro meanings, hypotheses and semantic proof validity require independent review. Selected solver fingerprints do not repair semantic drift."
  };
}

// src/cheatsheet/references.ts
var prefixes = {
  "notes-example": "Eg.",
  exercise: "Ex.",
  definition: "Def.",
  theorem: "Thm.",
  proposition: "Prop.",
  lemma: "Lem.",
  corollary: "Cor.",
  remark: "Rem."
};
function isNumberedKind(value) {
  return typeof value === "string" && Object.hasOwn(prefixes, value);
}
function parseCheatsheetReferences(value) {
  if (typeof value !== "object" || value === null || Array.isArray(value))
    throw new Error("References must be a mapping of explicit identities.");
  const references2 = /* @__PURE__ */ Object.create(null);
  for (const [key, item] of Object.entries(value)) {
    if (!/^[A-Za-z][A-Za-z0-9_.-]*$/u.test(key) || typeof item !== "object" || item === null || !("kind" in item) || !("id" in item) || typeof item.id !== "string")
      throw new Error(`Invalid structured reference ${key}.`);
    if (item.kind === "named-result") {
      if (!("display" in item) || typeof item.display !== "string")
        throw new Error(`Named reference ${key} requires explicit display.`);
      references2[key] = { kind: item.kind, id: item.id, display: item.display };
    } else if (isNumberedKind(item.kind)) {
      const display = "display" in item ? item.display : void 0;
      if (display !== void 0 && typeof display !== "string")
        throw new Error(`Reference ${key} display must be plain text.`);
      references2[key] = {
        kind: item.kind,
        id: item.id,
        ...display === void 0 ? {} : { display }
      };
    } else
      throw new Error(`Reference ${key} requires an explicit source kind.`);
    renderCheatsheetReference(references2[key]);
  }
  return references2;
}
function text(value) {
  if (!value.trim() || /[\\{}$%#&_^~\r\n]/u.test(value))
    throw new Error(
      "Reference display must be plain nonempty text without TeX control characters."
    );
  return value;
}
function renderCheatsheetReference(reference) {
  if (reference.kind === "named-result") {
    if (!/^[a-z][a-z0-9-]*$/u.test(reference.id))
      throw new Error("Named reference id must be a stable identity.");
    return `\\ConceptRef{${text(reference.display)}}`;
  }
  if (!/^\d+(?:\.\d+)*[A-Za-z]?(?:\([a-z0-9]+\))*(?:(?:--|–)\d+(?:\.\d+)*[A-Za-z]?(?:\([a-z0-9]+\))*)?$/u.test(
    reference.id
  ))
    throw new Error(
      "Numbered reference requires an unambiguous complete id, range and suffix."
    );
  return `\\ConceptRef{${text(reference.display ?? prefixes[reference.kind])}~${reference.id}}`;
}
var identityArguments = {
  label: 1,
  ref: 1,
  eqref: 1,
  SourceRef: 1,
  SourceItemRef: 3,
  SheetPageRef: 1,
  SheetMapItem: 1,
  ConceptRef: 1,
  Statement: 2,
  FormalStatement: 4,
  Example: 1,
  Question: 2,
  QuestionPart: 3,
  Topic: 1,
  Worked: 2,
  CE: 2,
  hypertarget: 1,
  hyperlink: 1
};
function formatCheatsheetReferences(input) {
  const mathematics = new Map(
    extractCheatsheetMathematics(input.source).map((span) => [
      span.start,
      span
    ])
  );
  let source = "";
  let formatted = 0;
  for (let index = 0; index < input.source.length; ) {
    const math = mathematics.get(index);
    if (math !== void 0) {
      source += math.text;
      index = math.end;
      continue;
    }
    if (input.source[index] === "%" && !texEscaped(input.source, index)) {
      const newline = input.source.indexOf("\n", index);
      const end2 = newline < 0 ? input.source.length : newline + 1;
      source += input.source.slice(index, end2);
      index = end2;
      continue;
    }
    const match = /^\\([A-Za-z]+)\*?/u.exec(input.source.slice(index));
    const command2 = match?.[1];
    if (match === null || command2 === void 0 || texEscaped(input.source, index)) {
      source += input.source[index];
      index++;
      continue;
    }
    let end = index + match[0].length;
    if (command2 === "verb") {
      const delimiter2 = input.source[end];
      if (delimiter2 !== void 0 && !/\s/u.test(delimiter2)) {
        const closing = input.source.indexOf(delimiter2, end + 1);
        if (closing < 0)
          throw new Error("Unclosed verbatim reference context.");
        source += input.source.slice(index, closing + 1);
        index = closing + 1;
        continue;
      }
    }
    if ([
      "newcommand",
      "renewcommand",
      "providecommand",
      "DeclareMathOperator",
      "def",
      "gdef",
      "edef",
      "xdef"
    ].includes(command2)) {
      while (end < input.source.length && input.source[end] !== "{") end++;
      if (end < input.source.length) {
        end = texGroupEnd(input.source, end);
        if ([
          "newcommand",
          "renewcommand",
          "providecommand",
          "DeclareMathOperator"
        ].includes(command2)) {
          while (end < input.source.length && /\s/u.test(input.source[end] ?? ""))
            end++;
          while (input.source[end] === "[") {
            const closing = input.source.indexOf("]", end + 1);
            if (closing < 0)
              throw new Error("Unclosed macro argument specification.");
            end = closing + 1;
            while (end < input.source.length && /\s/u.test(input.source[end] ?? ""))
              end++;
          }
          if (input.source[end] === "{") end = texGroupEnd(input.source, end);
        }
        source += input.source.slice(index, end);
        index = end;
        continue;
      }
    }
    if (command2 === "begin") {
      end = texArgumentStart(input.source, end);
      const environment = /^\{(verbatim\*?|lstlisting|minted)\}/u.exec(
        input.source.slice(end)
      )?.[1];
      if (environment !== void 0) {
        const closing = input.source.indexOf(`\\end{${environment}}`, end);
        if (closing < 0)
          throw new Error("Unclosed verbatim reference environment.");
        end = closing + environment.length + 6;
        source += input.source.slice(index, end);
        index = end;
        continue;
      }
    }
    if (command2 === "SheetRef") {
      end = texArgumentStart(input.source, end);
      const groupEnd = texGroupEnd(input.source, end);
      const key = input.source.slice(end + 1, groupEnd - 1);
      const reference = Object.hasOwn(input.references, key) ? input.references[key] : void 0;
      if (reference === void 0)
        throw new Error(`Undeclared structured reference ${key}.`);
      source += renderCheatsheetReference(reference);
      formatted++;
      index = groupEnd;
      continue;
    }
    if (command2 === "Topic") {
      while (end < input.source.length && /\s/u.test(input.source[end] ?? ""))
        end++;
      if (input.source[end] === "[") {
        const closing = input.source.indexOf("]", end + 1);
        if (closing < 0) throw new Error("Unclosed topic identity.");
        end = closing + 1;
      }
    }
    for (let remaining = identityArguments[command2] ?? 0; remaining > 0; remaining--) {
      end = texArgumentStart(input.source, end);
      if (input.source[end] !== "{") break;
      end = texGroupEnd(input.source, end);
    }
    source += input.source.slice(index, end);
    index = end;
  }
  return { source, formatted };
}

// src/cheatsheet/manifest.ts
var import_yaml = __toESM(require_dist(), 1);

// src/cheatsheet/types.ts
var cheatsheetAuthorities = [
  "owner-constraint",
  "issued-current",
  "official-solution",
  "module-derived",
  "registered-textbook",
  "historical",
  "original-example"
];
var cheatsheetLayouts = ["dense", "open-book"];

// src/cheatsheet/manifest.ts
var sha256Pattern = /^[a-f0-9]{64}$/u;
var idPattern = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;
var sourceIdPattern = /^[A-Za-z0-9]+(?:[-_.][A-Za-z0-9]+)*$/u;
function objectAt(value, path) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error(`${path} must be a mapping.`);
  }
  return value;
}
function stringAt(value, path) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${path} must be a non-empty string.`);
  }
  return value;
}
function numberAt(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${path} must be a number.`);
  }
  return value;
}
function sha256At(value, path) {
  const digest2 = stringAt(value, path);
  if (!sha256Pattern.test(digest2)) {
    throw new Error(`${path} must be a lowercase SHA-256 digest.`);
  }
  return digest2;
}
function relativePathAt(value, path) {
  const candidate = stringAt(value, path);
  const segments = candidate.split("/");
  if (candidate.startsWith("/") || candidate.includes("\\") || segments.some(
    (segment) => segment === "" || segment === "." || segment === ".."
  )) {
    throw new Error(`${path} must be a normalized module-relative path.`);
  }
  return candidate;
}
function authoringAt(value) {
  const authoring = objectAt(value, "authoring");
  if (authoring.kind === "self-contained") {
    return {
      kind: "self-contained",
      path: relativePathAt(authoring.path, "authoring.path"),
      sha256: sha256At(authoring.sha256, "authoring.sha256"),
      ...authoring.construction === void 0 ? {} : {
        construction: parseCheatsheetConstruction(authoring.construction)
      }
    };
  }
  if (authoring.construction !== void 0)
    throw new Error(
      "Construction provenance requires self-contained authority."
    );
  if (authoring.kind !== "fragments") {
    throw new Error("authoring.kind must be self-contained or fragments.");
  }
  if (!Array.isArray(authoring.fragments) || authoring.fragments.length === 0) {
    throw new Error("authoring.fragments must name at least one fragment.");
  }
  const paths = /* @__PURE__ */ new Set();
  const fragments = authoring.fragments.map((value2, index) => {
    const fragment = objectAt(value2, `authoring.fragments[${index}]`);
    const path = relativePathAt(
      fragment.path,
      `authoring.fragments[${index}].path`
    );
    if (paths.has(path)) {
      throw new Error(`authoring.fragments repeats ${path}.`);
    }
    paths.add(path);
    return {
      path,
      sha256: sha256At(fragment.sha256, `authoring.fragments[${index}].sha256`)
    };
  });
  return { kind: "fragments", fragments };
}
function constraintsAt(value) {
  const constraints = objectAt(value, "constraints");
  if (constraints.paper !== "A4") {
    throw new Error("constraints.paper must be A4.");
  }
  const { color } = constraints;
  if (color !== "color" && color !== "monochrome") {
    throw new Error("constraints.color must be color or monochrome.");
  }
  const pages = objectAt(constraints.pages, "constraints.pages");
  const { exact, maximum, unlimited } = pages;
  const { mode } = constraints;
  if (mode !== void 0 && mode !== "dense" && mode !== "open-book")
    throw new Error("constraints.mode must be dense or open-book.");
  if ([exact, maximum, unlimited].filter((value2) => value2 !== void 0).length !== 1)
    throw new Error(
      "constraints.pages requires exactly one of exact, maximum or unlimited."
    );
  const pageLimit = (value2) => {
    const number = numberAt(value2, "constraints.pages limit");
    if (!Number.isInteger(number) || number < 1)
      throw new Error("constraints.pages limit must be a positive integer.");
    return number;
  };
  if (unlimited !== void 0 && (unlimited !== true || mode !== "open-book"))
    throw new Error(
      "constraints.pages.unlimited must be true and requires open-book mode."
    );
  const columns2 = numberAt(constraints.columns, "constraints.columns");
  if (!Number.isInteger(columns2) || columns2 < 1 || columns2 > 6) {
    throw new Error("constraints.columns must be an integer from 1 to 6.");
  }
  const bodyPt = objectAt(constraints.body_pt, "constraints.body_pt");
  const preferred = numberAt(bodyPt.preferred, "constraints.body_pt.preferred");
  const floor = numberAt(bodyPt.floor, "constraints.body_pt.floor");
  if (floor <= 0 || preferred < floor) {
    throw new Error(
      "preferred body size must be at or above its positive floor."
    );
  }
  if (mode !== void 0 && color !== "color")
    throw new Error("A declared cheatsheet mode requires color.");
  if (mode === "open-book" && (columns2 !== 2 || floor !== 8 || preferred !== 8))
    throw new Error(
      "Open-book mode requires two columns and native 8 pt type."
    );
  let layout;
  if (constraints.layout !== void 0) {
    const raw = objectAt(constraints.layout, "constraints.layout");
    const rawMargins = objectAt(
      raw.margins_mm,
      "constraints.layout.margins_mm"
    );
    const nonnegative = (value2, name) => {
      const number = numberAt(value2, name);
      if (number < 0) throw new Error(`${name} must be nonnegative.`);
      return number;
    };
    const marginsMm = {
      left: nonnegative(rawMargins.left, "constraints.layout.margins_mm.left"),
      right: nonnegative(
        rawMargins.right,
        "constraints.layout.margins_mm.right"
      ),
      top: nonnegative(rawMargins.top, "constraints.layout.margins_mm.top"),
      bottom: nonnegative(
        rawMargins.bottom,
        "constraints.layout.margins_mm.bottom"
      )
    };
    const headerBottomMm = nonnegative(
      raw.header_bottom_mm,
      "constraints.layout.header_bottom_mm"
    );
    const footerTopMm = nonnegative(
      raw.footer_top_mm,
      "constraints.layout.footer_top_mm"
    );
    if (marginsMm.left + marginsMm.right >= 210 || marginsMm.top + marginsMm.bottom >= 297 || headerBottomMm > marginsMm.top || 297 - marginsMm.bottom > footerTopMm || footerTopMm > 297 || headerBottomMm >= footerTopMm)
      throw new Error(
        "Declared A4 body margins overlap furniture bands or leave no body area."
      );
    layout = { marginsMm, headerBottomMm, footerTopMm };
  }
  return {
    paper: "A4",
    ...mode === void 0 ? {} : { mode },
    pages: unlimited === true ? { unlimited } : exact === void 0 ? { maximum: pageLimit(maximum) } : { exact: pageLimit(exact) },
    color,
    columns: columns2,
    bodyPt: { preferred, floor },
    ...layout === void 0 ? {} : { layout }
  };
}
function sourcesAt(value) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error("sources must contain at least one source.");
  }
  const ids = /* @__PURE__ */ new Set();
  return value.map((entry, index) => {
    const source = objectAt(entry, `sources[${index}]`);
    const id = stringAt(source.id, `sources[${index}].id`);
    if (!sourceIdPattern.test(id) || ids.has(id)) {
      throw new Error(`sources[${index}].id must be unique and stable.`);
    }
    ids.add(id);
    if (typeof source.authority !== "string" || !cheatsheetAuthorities.includes(
      source.authority
    )) {
      throw new Error(`sources[${index}].authority is unknown.`);
    }
    if (!Array.isArray(source.locators) || source.locators.length === 0) {
      throw new Error(`sources[${index}].locators must not be empty.`);
    }
    const locators = source.locators.map(
      (locator, locatorIndex) => stringAt(locator, `sources[${index}].locators[${locatorIndex}]`)
    );
    if (new Set(locators).size !== locators.length)
      throw new Error(`sources[${index}].locators must be unique.`);
    let requiredLocators;
    if (source.required_locators !== void 0) {
      if (!Array.isArray(source.required_locators) || source.required_locators.length === 0)
        throw new Error(
          `sources[${index}].required_locators must enumerate source items and subparts.`
        );
      requiredLocators = source.required_locators.map(
        (locator, locatorIndex) => stringAt(
          locator,
          `sources[${index}].required_locators[${locatorIndex}]`
        )
      );
      if (new Set(requiredLocators).size !== requiredLocators.length || requiredLocators.some((locator) => !locators.includes(locator)))
        throw new Error(
          `sources[${index}].required_locators must be unique members of locators.`
        );
    }
    return {
      id,
      path: relativePathAt(source.path, `sources[${index}].path`),
      sha256: sha256At(source.sha256, `sources[${index}].sha256`),
      authority: source.authority,
      locators,
      ...requiredLocators === void 0 ? {} : { requiredLocators }
    };
  });
}
function reviewAt(value) {
  const review = objectAt(value, "release.review");
  if (review.status !== "unreviewed" && review.status !== "pending" && review.status !== "passed") {
    throw new Error("release.review.status is unknown.");
  }
  if (review.status === "passed") {
    return {
      status: "passed",
      reviewedPdfSha256: sha256At(
        review.reviewed_pdf_sha256,
        "release.review.reviewed_pdf_sha256"
      )
    };
  }
  if (review.reviewed_pdf_sha256 !== void 0) {
    throw new Error("Only a passed review carries a reviewed PDF digest.");
  }
  return { status: review.status };
}
function parseCheatsheetManifest(yaml) {
  const root = objectAt((0, import_yaml.parse)(yaml), "manifest");
  if (root.schema_version !== 1) {
    throw new Error("schema_version must be 1.");
  }
  const artifact = objectAt(root.artifact, "artifact");
  const id = stringAt(artifact.id, "artifact.id");
  if (!idPattern.test(id)) {
    throw new Error("artifact.id must be a lowercase hyphenated identifier.");
  }
  const release = objectAt(root.release, "release");
  const releaseTex = relativePathAt(
    artifact.release_tex,
    "artifact.release_tex"
  );
  const releasePdf = relativePathAt(
    artifact.release_pdf,
    "artifact.release_pdf"
  );
  const support = relativePathAt(artifact.support, "artifact.support");
  const personalNotes = "10 Learning Materials/30 Personal Notes/";
  if (!releaseTex.startsWith(personalNotes) || !releasePdf.startsWith(personalNotes) || releaseTex.slice(personalNotes.length).includes("/") || releasePdf.slice(personalNotes.length).includes("/") || !releaseTex.endsWith(".tex") || !releasePdf.endsWith(".pdf") || releaseTex.slice(0, -4) !== releasePdf.slice(0, -4)) {
    throw new Error(
      "The release TeX/PDF must be one matching pair at Personal Notes top level."
    );
  }
  const expectedSupport = `${personalNotes}support/${id}`;
  if (support !== expectedSupport) {
    throw new Error(`artifact.support must be ${expectedSupport}.`);
  }
  const authoring = authoringAt(root.authoring);
  if (authoring.kind === "self-contained" && authoring.path !== releaseTex || authoring.kind === "fragments" && authoring.fragments.some(
    ({ path }) => !path.startsWith(`${support}/content/`)
  )) {
    throw new Error(
      "Authoring authority is either the release TeX or named fragments under support content."
    );
  }
  const coverage = relativePathAt(root.coverage, "coverage");
  if (coverage !== `${support}/coverage.csv`) {
    throw new Error(`coverage must be ${support}/coverage.csv.`);
  }
  const pdfSha256 = release.pdf_sha256 === void 0 ? void 0 : sha256At(release.pdf_sha256, "release.pdf_sha256");
  const review = reviewAt(release.review);
  if (review.status === "passed" && review.reviewedPdfSha256 !== pdfSha256) {
    throw new Error(
      "The passed review must name the exact released PDF digest."
    );
  }
  return {
    schemaVersion: 1,
    artifact: {
      id,
      title: stringAt(artifact.title, "artifact.title"),
      scope: stringAt(artifact.scope, "artifact.scope"),
      releaseTex,
      releasePdf,
      support
    },
    authoring,
    constraints: constraintsAt(root.constraints),
    sources: sourcesAt(root.sources),
    coverage,
    release: {
      ...release.tex_sha256 === void 0 ? {} : { texSha256: sha256At(release.tex_sha256, "release.tex_sha256") },
      ...pdfSha256 === void 0 ? {} : { pdfSha256 },
      review
    }
  };
}

// src/cheatsheet/coverage.ts
var columns = [
  "item_id",
  "source_id",
  "locator",
  "topic_id",
  "priority",
  "disposition",
  "artifact_locator",
  "note"
];
var cheatsheetCoverageHeader = columns.join(",");
var priorities = /* @__PURE__ */ new Set([
  "required",
  "high",
  "useful",
  "extension"
]);
var dispositions = /* @__PURE__ */ new Set([
  "verbatim",
  "condensed",
  "cross-reference",
  "excluded",
  "pending"
]);
function csvCells(line) {
  const cells = [];
  let cell = "";
  let quoted = false;
  for (let index = 0; index < line.length; index += 1) {
    const character = line[index];
    if (character === '"' && quoted && line[index + 1] === '"') {
      cell += '"';
      index += 1;
    } else if (character === '"') {
      quoted = !quoted;
    } else if (character === "," && !quoted) {
      cells.push(cell);
      cell = "";
    } else {
      cell += character;
    }
  }
  if (quoted) {
    throw new Error("coverage contains an unterminated quoted cell.");
  }
  cells.push(cell);
  return cells;
}
function parseCheatsheetCoverage(input) {
  const lines = input.csv.split(/\r?\n/u).filter((line) => line.trim() !== "");
  const header = lines.shift();
  if (header === void 0 || csvCells(header).join(",") !== cheatsheetCoverageHeader) {
    throw new Error(`coverage header must be ${cheatsheetCoverageHeader}.`);
  }
  const ids = /* @__PURE__ */ new Set();
  return lines.map((line, index) => {
    const cells = csvCells(line);
    if (cells.length !== columns.length) {
      throw new Error(`coverage line ${index + 2} has ${cells.length} cells.`);
    }
    const [
      id,
      sourceId,
      locator,
      topicId,
      priority,
      disposition,
      artifact,
      note
    ] = cells;
    if (!id || ids.has(id)) {
      throw new Error(`coverage line ${index + 2} requires a unique item_id.`);
    }
    ids.add(id);
    if (!sourceId || !input.sourceIds.has(sourceId)) {
      throw new Error(`coverage item ${id} names an unknown source.`);
    }
    if (!locator || !topicId) {
      throw new Error(`coverage item ${id} requires locator and topic_id.`);
    }
    if (!priorities.has(priority)) {
      throw new Error(`coverage item ${id} has unknown priority.`);
    }
    if (!dispositions.has(disposition)) {
      throw new Error(`coverage item ${id} has unknown disposition.`);
    }
    if (priority === "required" && disposition === "excluded") {
      throw new Error(`required coverage item ${id} cannot be excluded.`);
    }
    if (disposition === "excluded" && !note) {
      throw new Error(`excluded coverage item ${id} requires a reason.`);
    }
    if (disposition !== "excluded" && disposition !== "pending" && !artifact) {
      throw new Error(
        `included coverage item ${id} requires artifact_locator.`
      );
    }
    return {
      id,
      sourceId,
      locator,
      topicId,
      priority,
      disposition,
      ...artifact ? { artifactLocator: artifact } : {},
      ...note ? { note } : {}
    };
  });
}

// src/cheatsheet/evidence.ts
import { readFile as readFile3 } from "node:fs/promises";

// src/cheatsheet/authoring.ts
async function provedText(root, path, digest2) {
  const read = await readCheatsheetModuleText(root, path);
  if (read.sha256 !== digest2)
    throw new Error(`${path} no longer matches its declared SHA-256.`);
  return read;
}
async function buildCheatsheetReleaseSource(input) {
  if (input.authoring.kind === "self-contained") {
    const read = await provedText(
      input.moduleRoot,
      input.authoring.path,
      input.authoring.sha256
    );
    const construction = constructionFor(input.authoring);
    if (construction !== void 0) {
      if (construction.outputTexSha256 !== read.sha256)
        throw new Error(
          "Construction output differs from the authoritative release."
        );
      await proveCheatsheetConstruction(input.moduleRoot, construction);
    }
    return {
      source: read.text,
      bytes: read.bytes,
      sha256: read.sha256,
      inputs: [input.authoring.path]
    };
  }
  const fragments = await Promise.all(
    input.authoring.fragments.map(async (fragment) => ({
      path: fragment.path,
      ...await provedText(input.moduleRoot, fragment.path, fragment.sha256)
    }))
  );
  const source = `${fragments.map(({ text: text2 }) => text2.trimEnd()).join("\n\n")}
`;
  const bytes = Buffer.from(source, "utf8");
  return {
    source,
    bytes,
    sha256: sha256Bytes(bytes),
    inputs: fragments.map(({ path }) => path)
  };
}

// src/cheatsheet/evidence.ts
async function loadCheatsheetEvidence(input) {
  const manifestRead = await readCheatsheetModuleText(
    input.moduleRoot,
    input.manifestPath
  );
  const manifestText = manifestRead.text;
  const manifest = parseCheatsheetManifest(manifestText);
  const expectedManifestPath = `${manifest.artifact.support}/manifest.yaml`;
  if (input.manifestPath !== expectedManifestPath) {
    throw new Error(`Manifest path must be ${expectedManifestPath}.`);
  }
  const coverageRead = await readCheatsheetModuleText(
    input.moduleRoot,
    manifest.coverage
  );
  const coverageText = coverageRead.text;
  const coverage = parseCheatsheetCoverage({
    csv: coverageText.replace(/^\uFEFF/u, ""),
    sourceIds: new Set(manifest.sources.map(({ id }) => id))
  });
  for (const source of manifest.sources) {
    const bytes = await readFile3(
      await resolveModuleFile(input.moduleRoot, source.path)
    );
    if (sha256Bytes(bytes) !== source.sha256) {
      throw new Error(`${source.path} no longer matches its declared SHA-256.`);
    }
  }
  const built = await buildCheatsheetReleaseSource({
    moduleRoot: input.moduleRoot,
    authoring: manifest.authoring
  });
  const releaseRead = await readCheatsheetModuleText(
    input.moduleRoot,
    manifest.artifact.releaseTex
  );
  const releaseSource = releaseRead.text;
  if (!Buffer.from(releaseRead.bytes).equals(built.bytes)) {
    throw new Error(
      "Release TeX is stale against its declared authoring authority."
    );
  }
  assertCanonicalCheatsheetTemplate({
    source: releaseSource,
    constraints: manifest.constraints,
    required: input.requireCanonicalTemplate ?? false
  });
  validateCoverageCorrespondence(manifest, coverage, releaseSource);
  if (manifest.release.texSha256 !== built.sha256) {
    throw new Error("Release TeX digest does not describe the current source.");
  }
  const releasedPdf = await readFile3(
    await resolveModuleFile(input.moduleRoot, manifest.artifact.releasePdf)
  );
  if (manifest.release.pdfSha256 !== sha256Bytes(releasedPdf)) {
    throw new Error("Release PDF digest does not describe the current PDF.");
  }
  return {
    manifest,
    coverage,
    manifestText,
    manifestBytes: manifestRead.bytes,
    manifestSha256: manifestRead.sha256,
    coverageSha256: coverageRead.sha256,
    coverageBytes: coverageRead.bytes,
    releaseBytes: releaseRead.bytes,
    coverageText,
    releaseSource,
    releasedPdf
  };
}
function validateCoverageCorrespondence(manifest, coverage, source) {
  const labels = new Set(
    [
      ...source.replace(/(?<!\\)%[^\n]*/gu, "").matchAll(/\\label\s*\{([^{}]+)\}/gu)
    ].map((match) => match[1])
  );
  for (const source2 of manifest.sources) {
    if (!("requiredLocators" in source2) || source2.requiredLocators === void 0)
      continue;
    const required = source2.requiredLocators;
    if (!Array.isArray(required) || !required.every(
      (locator) => typeof locator === "string"
    ))
      throw new Error(
        "Required source inventory must contain locator strings."
      );
    for (const locator of required) {
      if (!coverage.some(
        (item) => item.sourceId === source2.id && item.locator === locator && item.priority === "required" && ["verbatim", "condensed", "cross-reference"].includes(
          item.disposition
        )
      )) {
        throw new Error(
          `Required source ${source2.id} locator ${locator} is absent from included required coverage.`
        );
      }
    }
  }
  for (const item of coverage) {
    const declared = manifest.sources.find(({ id }) => id === item.sourceId);
    if (!declared?.locators.includes(item.locator)) {
      throw new Error(
        `Coverage item ${item.id} locator is absent from its declared source locators.`
      );
    }
    if (item.artifactLocator !== void 0 && !labels.has(item.artifactLocator)) {
      throw new Error(
        `Coverage item ${item.id} names missing artifact label ${item.artifactLocator}.`
      );
    }
  }
}
function assertCheatsheetReleaseReady(evidence) {
  const pending = evidence.coverage.filter(
    (item) => item.priority === "required" && item.disposition === "pending"
  );
  if (evidence.coverage.length === 0 || pending.length > 0) {
    throw new Error(
      "Release requires nonempty coverage with every required item included."
    );
  }
}

// src/cheatsheet/measurement-schema.ts
function isMapping(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function objectAt2(value, path) {
  if (!isMapping(value)) throw new Error(`${path} must be an object.`);
  return value;
}
function stringAt2(value, path) {
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`${path} must be a nonempty string.`);
  }
  return value;
}
function numberAt2(value, path) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new Error(`${path} must be a finite nonnegative number.`);
  }
  return value;
}
function positiveIntegerAt(value, path) {
  const number = numberAt2(value, path);
  if (!Number.isInteger(number) || number < 1) {
    throw new Error(`${path} must be a positive integer.`);
  }
  return number;
}
function sha256At2(value, path) {
  const digest2 = stringAt2(value, path);
  if (!/^[a-f0-9]{64}$/u.test(digest2)) {
    throw new Error(`${path} must be a lowercase SHA-256 digest.`);
  }
  return digest2;
}
function artifactAt(value, path) {
  const object = objectAt2(value, path);
  const candidate = stringAt2(object.path, `${path}.path`);
  if (candidate.startsWith("/") || candidate.includes("\\") || candidate.split("/").some((part) => ["", ".", ".."].includes(part))) {
    throw new Error(`${path}.path must be a normalized module-relative path.`);
  }
  return {
    path: candidate,
    sha256: sha256At2(object.sha256, `${path}.sha256`)
  };
}
function artifactsAt(value, path) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${path} must contain retained evidence.`);
  }
  return value.map(
    (entry, index) => artifactAt(entry, `${path}[${index}]`)
  );
}
function rendersAt(value, path) {
  if (!Array.isArray(value) || value.length === 0) {
    throw new Error(`${path} must contain one render per page.`);
  }
  return value.map((entry, index) => ({
    ...artifactAt(entry, `${path}[${index}]`),
    page: positiveIntegerAt(
      objectAt2(entry, path).page,
      `${path}[${index}].page`
    )
  }));
}
function buildAt(value) {
  const build = objectAt2(value, "measurements.build");
  return {
    id: sha256At2(build.id, "measurements.build.id"),
    source: artifactAt(build.source, "measurements.build.source"),
    pdf: artifactAt(build.pdf, "measurements.build.pdf"),
    releasedPdf: artifactAt(
      build.releasedPdf,
      "measurements.build.releasedPdf"
    ),
    aux: artifactAt(build.aux, "measurements.build.aux"),
    log: artifactAt(build.log, "measurements.build.log"),
    pdfInfo: artifactAt(build.pdfInfo, "measurements.build.pdfInfo"),
    fontXml: artifactAt(build.fontXml, "measurements.build.fontXml"),
    fullXml: artifactAt(build.fullXml, "measurements.build.fullXml"),
    renders: rendersAt(build.renders, "measurements.build.renders"),
    releasedRenders: rendersAt(
      build.releasedRenders,
      "measurements.build.releasedRenders"
    )
  };
}
function observationAt(value, path, parseValue) {
  const object = objectAt2(value, path);
  if (object.kind === "unknown") {
    if ("value" in object || "method" in object || "evidence" in object) {
      throw new Error(
        `${path}: unknown observations cannot carry a value or claim evidence.`
      );
    }
    return {
      kind: "unknown",
      reason: stringAt2(object.reason, `${path}.reason`)
    };
  }
  if (object.kind !== "measured" && object.kind !== "manual") {
    throw new Error(`${path}.kind must be measured, manual or unknown.`);
  }
  return {
    kind: object.kind,
    value: parseValue(object.value, `${path}.value`),
    method: stringAt2(object.method, `${path}.method`),
    evidence: artifactsAt(object.evidence, `${path}.evidence`)
  };
}
function geometryAt(value, path) {
  const object = objectAt2(value, path);
  const geometry = {
    topMm: numberAt2(object.topMm, `${path}.topMm`),
    bottomMm: numberAt2(object.bottomMm, `${path}.bottomMm`),
    contentTopMm: numberAt2(object.contentTopMm, `${path}.contentTopMm`),
    contentBottomMm: numberAt2(
      object.contentBottomMm,
      `${path}.contentBottomMm`
    ),
    largestInternalGapBaselines: numberAt2(
      object.largestInternalGapBaselines,
      `${path}.largestInternalGapBaselines`
    )
  };
  if (geometry.bottomMm <= geometry.topMm || geometry.bottomMm > 297 || geometry.contentTopMm < geometry.topMm || geometry.contentBottomMm < geometry.contentTopMm || geometry.contentBottomMm > geometry.bottomMm) {
    throw new Error(
      `${path} must describe ordered content bounds within an A4 column.`
    );
  }
  return geometry;
}
function continuationAt(value, path) {
  const object = objectAt2(value, path);
  if (object.status === "none" || object.status === "unidentified") {
    return { status: object.status };
  }
  if (object.status === "identified") {
    return {
      status: "identified",
      label: stringAt2(object.label, `${path}.label`)
    };
  }
  throw new Error(`${path}.status must be none, identified or unidentified.`);
}
function parseCheatsheetMeasurementEvidence(value) {
  const root = objectAt2(value, "measurements");
  if (root.schemaVersion !== 2) {
    throw new Error(
      "measurements.schemaVersion must be 2; unsupported numeric-only measurements cannot establish release fitness."
    );
  }
  const release = objectAt2(root.release, "measurements.release");
  const metrics = objectAt2(root.metrics, "measurements.metrics");
  if (!Array.isArray(root.columns) || root.columns.length === 0) {
    throw new Error(
      "measurements.columns must describe every page and column."
    );
  }
  return {
    schemaVersion: 2,
    release: {
      artifactId: stringAt2(
        release.artifactId,
        "measurements.release.artifactId"
      ),
      manifestSha256: sha256At2(
        release.manifestSha256,
        "measurements.release.manifestSha256"
      ),
      texSha256: sha256At2(release.texSha256, "measurements.release.texSha256"),
      pdfSha256: sha256At2(release.pdfSha256, "measurements.release.pdfSha256")
    },
    build: buildAt(root.build),
    metrics: {
      pages: observationAt(
        metrics.pages,
        "measurements.metrics.pages",
        positiveIntegerAt
      ),
      bodyPt: observationAt(
        metrics.bodyPt,
        "measurements.metrics.bodyPt",
        numberAt2
      ),
      overfullBoxes: observationAt(
        metrics.overfullBoxes,
        "measurements.metrics.overfullBoxes",
        numberAt2
      ),
      missingGlyphs: observationAt(
        metrics.missingGlyphs,
        "measurements.metrics.missingGlyphs",
        numberAt2
      )
    },
    columns: root.columns.map((entry, index) => {
      const path = `measurements.columns[${index}]`;
      const column = objectAt2(entry, path);
      return {
        page: positiveIntegerAt(column.page, `${path}.page`),
        column: positiveIntegerAt(column.column, `${path}.column`),
        geometry: observationAt(
          column.geometry,
          `${path}.geometry`,
          geometryAt
        ),
        continuation: observationAt(
          column.continuation,
          `${path}.continuation`,
          continuationAt
        )
      };
    })
  };
}
var cheatsheetMeasurementSchema = {
  format: "JSON",
  schemaVersion: 2,
  release: ["artifactId", "manifestSha256", "texSha256", "pdfSha256"],
  build: {
    id: "SHA-256 of canonical build evidence digests; paths excluded",
    artifacts: [
      "source",
      "pdf",
      "releasedPdf",
      "aux",
      "log",
      "pdfInfo",
      "fontXml",
      "fullXml"
    ],
    renders: "renders and releasedRenders: [{page, path, sha256}], sequential page order"
  },
  observation: {
    known: "{kind: measured|manual, value, method, evidence: [{path, sha256}]}",
    unknown: "{kind: unknown, reason}; no value; blocks fitting"
  },
  metrics: ["pages", "bodyPt", "overfullBoxes", "missingGlyphs"],
  columns: {
    identity: ["page", "column"],
    geometryValue: [
      "topMm",
      "bottomMm",
      "contentTopMm",
      "contentBottomMm",
      "largestInternalGapBaselines"
    ],
    continuationValue: "{status: none|unidentified} or {status: identified, label}",
    evidence: "Geometry and continuation observations reference this page's retained released render; identified continuations also reference compiled AUX"
  },
  evidence: "Normalized module-relative paths beneath artifact.support; every file and SHA-256 checked. Numeric metrics corroborated by retained pdfinfo, font XML and log. Manual layout observations remain manual, not machine proof."
};

// src/cheatsheet/measurements.ts
import { readFile as readFile4 } from "node:fs/promises";

// src/cheatsheet/fit.ts
var priorityRank = {
  required: 0,
  high: 1,
  useful: 2,
  extension: 3
};
var denseDoubleSidedTailMm = 6;
function included(item) {
  return item.disposition !== "excluded" && item.disposition !== "pending";
}
function optionalCompression(item) {
  if (item.priority === "extension") return "remove";
  if (item.disposition === "verbatim") return "condense";
  if (item.disposition === "condensed") return "cross-reference";
  return void 0;
}
function planCheatsheetFit(input) {
  const requiredPending = input.coverage.filter(
    (item) => item.priority === "required" && !included(item)
  );
  const hardFailures = [
    ...requiredPending.length === 0 ? [] : [`${requiredPending.length} required coverage items are pending.`],
    ...input.measurements.bodyPt < input.constraints.bodyPt.floor ? ["Body text is below the declared font floor."] : [],
    ...input.measurements.overfullBoxes > 0 ? [`${input.measurements.overfullBoxes} overfull boxes remain.`] : [],
    ...input.measurements.missingGlyphs > 0 ? [`${input.measurements.missingGlyphs} missing glyphs remain.`] : [],
    ...input.measurements.unidentifiedContinuations > 0 ? [
      `${input.measurements.unidentifiedContinuations} column continuations are unidentified.`
    ] : []
  ];
  if (hardFailures.length > 0) {
    return { kind: "blocked", reasons: hardFailures };
  }
  const limit = input.constraints.pages.exact ?? input.constraints.pages.maximum;
  const overflow = limit !== void 0 && input.measurements.pages > limit;
  if (overflow) {
    if (input.constraints.mode === "open-book")
      return {
        kind: "user-choice",
        reason: "Complete open-book content exceeds the issued page limit at 8 pt."
      };
    const candidate = input.coverage.filter((item) => included(item) && item.priority !== "required").sort(
      (left, right) => priorityRank[right.priority] - priorityRank[left.priority]
    ).map((item) => ({ item, operation: optionalCompression(item) })).find(
      (candidate2) => candidate2.operation !== void 0
    );
    if (candidate !== void 0) {
      return {
        kind: "compress",
        itemId: candidate.item.id,
        operation: candidate.operation,
        reason: "The page limit is exceeded; change the lowest-priority included item first."
      };
    }
    const requiredCandidate = input.coverage.find(
      (item) => included(item) && item.priority === "required" && item.disposition === "verbatim"
    );
    if (requiredCandidate !== void 0) {
      return {
        kind: "compress",
        itemId: requiredCandidate.id,
        operation: "condense",
        reason: "The page limit is exceeded; shorten this required item while retaining its conditions and reasoning."
      };
    }
    if (input.measurements.bodyPt > input.constraints.bodyPt.floor) {
      const nextBodyPt = Math.max(
        input.constraints.bodyPt.floor,
        Math.round((input.measurements.bodyPt - 0.1) * 1e3) / 1e3
      );
      return {
        kind: "adjust-font",
        bodyPt: nextBodyPt,
        reason: "Content compression is exhausted; measure the next native body size before changing a hard constraint."
      };
    }
    return {
      kind: "user-choice",
      reason: `Required content still exceeds the page limit at the measured ${input.measurements.bodyPt}pt floor; page count or content scope must change.`
    };
  }
  const exactPages = input.constraints.pages.exact;
  const doubleSided = input.constraints.mode === "dense" && exactPages === 2;
  const underfilled = input.constraints.mode !== "open-book" && (input.measurements.finalColumnUnusedMm > (doubleSided ? denseDoubleSidedTailMm : 12) || input.measurements.internalVoidBaselines > 3);
  const sparse = exactPages !== void 0 && input.measurements.pages < exactPages || underfilled;
  if (sparse) {
    const candidate = input.coverage.filter((item) => item.disposition === "pending").sort(
      (left, right) => priorityRank[left.priority] - priorityRank[right.priority]
    ).at(0);
    if (candidate !== void 0) {
      return {
        kind: "expand",
        itemId: candidate.id,
        reason: "Use the highest-priority unused sourced item before adding original material."
      };
    }
    if (exactPages !== void 0 && input.measurements.pages < exactPages) {
      return {
        kind: "blocked",
        reasons: [
          `Release has ${input.measurements.pages} pages; exactly ${exactPages} are required and no sourced expansion remains.`
        ]
      };
    }
    if (doubleSided && underfilled) {
      return {
        kind: "blocked",
        reasons: [
          `Dense double-sided columns allow at most ${denseDoubleSidedTailMm} mm unused at the bottom and three empty baselines within the body.`
        ]
      };
    }
    return {
      kind: "accept",
      reason: "No sourced candidate remains; recorded whitespace does not license filler."
    };
  }
  return {
    kind: "accept",
    reason: "Coverage and supplied fit constraints pass."
  };
}

// src/cheatsheet/pdf-inspection.ts
var fontMeasurementZoom = 3;
var fontMeasurementTolerance = 0.2;
function attribute(attributes, name) {
  const value = Number(
    new RegExp(`\\b${name}="(-?[0-9.]+)"`, "u").exec(attributes)?.[1]
  );
  if (!Number.isFinite(value)) throw new Error(`PDF XML lacks finite ${name}.`);
  return value / fontMeasurementZoom;
}
function inspectPdfBoundaries(xml, layout) {
  let pages = 0;
  let textBoxes = 0;
  const mm = 72 / 25.4;
  const tolerance = 0.5;
  for (const match of xml.matchAll(/<page\b([^>]*)>([\s\S]*?)<\/page>/gu)) {
    pages += 1;
    const width = attribute(match[1] ?? "", "width");
    const height = attribute(match[1] ?? "", "height");
    for (const text2 of (match[2] ?? "").matchAll(
      /<text\b([^>]*)>([\s\S]*?)<\/text>/gu
    )) {
      if (visibleCharacterCount(text2[2] ?? "") === 0) continue;
      textBoxes += 1;
      const attributes = text2[1] ?? "";
      const left = attribute(attributes, "left");
      const top = attribute(attributes, "top");
      const right = left + attribute(attributes, "width");
      const bottom = top + attribute(attributes, "height");
      if (left < -tolerance || top < -tolerance || right > width + tolerance || bottom > height + tolerance)
        throw new Error(
          `Off-page PDF text on page ${pages}: ${[left, top, right, bottom].join(",")}.`
        );
      if (layout === void 0) continue;
      const headerBottom = layout.headerBottomMm * mm;
      const footerTop = layout.footerTopMm * mm;
      if (top < headerBottom - tolerance && bottom > headerBottom + tolerance || top < footerTop - tolerance && bottom > footerTop + tolerance)
        throw new Error(
          `PDF text crosses a header/footer clearance on page ${pages}.`
        );
      if (top >= headerBottom - tolerance && bottom <= footerTop + tolerance && (left < layout.marginsMm.left * mm - tolerance || right > width - layout.marginsMm.right * mm + tolerance || top < layout.marginsMm.top * mm - tolerance || bottom > height - layout.marginsMm.bottom * mm + tolerance))
        throw new Error(
          `PDF body text crosses its declared boundary on page ${pages}.`
        );
    }
  }
  if (pages === 0 || textBoxes === 0)
    throw new Error("PDF XML contains no inspectable pages/text.");
  return { pages, textBoxes, furnitureChecked: layout !== void 0 };
}
function visibleCharacterCount(xmlText) {
  return xmlText.replace(/<[^>]+>/gu, "").replace(/&(?:#x?[0-9A-Fa-f]+|[A-Za-z]+);/gu, "x").replace(/\s/gu, "").length;
}
function dominantBodyPointSize(xml) {
  const weights = /* @__PURE__ */ new Map();
  const pages = xml.matchAll(/<page\b[^>]*>([\s\S]*?)<\/page>/gu);
  for (const pageMatch of pages) {
    const page = pageMatch[1] ?? "";
    const sizes = /* @__PURE__ */ new Map();
    for (const font of page.matchAll(/<fontspec\b([^>]*)\/>/gu)) {
      const attributes = font[1] ?? "";
      const id = /\bid="([^"]+)"/u.exec(attributes)?.[1];
      const scaledSize = Number(/\bsize="([0-9.]+)"/u.exec(attributes)?.[1]);
      if (id !== void 0 && Number.isFinite(scaledSize)) {
        sizes.set(id, scaledSize / fontMeasurementZoom);
      }
    }
    for (const text2 of page.matchAll(/<text\b([^>]*)>([\s\S]*?)<\/text>/gu)) {
      const id = /\bfont="([^"]+)"/u.exec(text2[1] ?? "")?.[1];
      const size = id === void 0 ? void 0 : sizes.get(id);
      const weight = visibleCharacterCount(text2[2] ?? "");
      if (size !== void 0 && weight > 0) {
        weights.set(size, (weights.get(size) ?? 0) + weight);
      }
    }
  }
  const bodySize = [...weights].sort(
    ([leftSize, leftWeight], [rightSize, rightWeight]) => rightWeight - leftWeight || leftSize - rightSize
  ).at(0)?.[0];
  if (bodySize === void 0) {
    throw new Error("PDF font inspection found no visible text.");
  }
  return bodySize;
}

// src/cheatsheet/measurements.ts
function cheatsheetBuildEvidenceId(build) {
  return sha256Bytes(
    Buffer.from(
      JSON.stringify({
        source: build.source.sha256,
        pdf: build.pdf.sha256,
        releasedPdf: build.releasedPdf.sha256,
        aux: build.aux.sha256,
        log: build.log.sha256,
        pdfInfo: build.pdfInfo.sha256,
        fontXml: build.fontXml.sha256,
        fullXml: build.fullXml.sha256,
        renders: build.renders.map(({ page, sha256: sha2563 }) => ({ page, sha256: sha2563 })),
        releasedRenders: build.releasedRenders.map(({ page, sha256: sha2563 }) => ({
          page,
          sha256: sha2563
        }))
      }),
      "utf8"
    )
  );
}
function rebaseCheatsheetBuildEvidence(build, directory) {
  const rebase = (artifact) => ({
    ...artifact,
    path: `${directory}/${artifact.path}`
  });
  return {
    id: build.id,
    source: rebase(build.source),
    pdf: rebase(build.pdf),
    releasedPdf: rebase(build.releasedPdf),
    aux: rebase(build.aux),
    log: rebase(build.log),
    pdfInfo: rebase(build.pdfInfo),
    fontXml: rebase(build.fontXml),
    fullXml: rebase(build.fullXml),
    renders: build.renders.map((render) => ({
      ...rebase(render),
      page: render.page
    })),
    releasedRenders: build.releasedRenders.map((render) => ({
      ...rebase(render),
      page: render.page
    }))
  };
}
function references(observation) {
  return observation.kind === "unknown" ? [] : observation.evidence;
}
function assertReference(observation, artifact, description) {
  if (observation.kind !== "unknown" && !observation.evidence.some(
    ({ path, sha256: sha2563 }) => path === artifact.path && sha2563 === artifact.sha256
  )) {
    throw new Error(`${description} must reference ${artifact.path}.`);
  }
}
function valueOrUnknown(observation, description, reasons) {
  if (observation.kind === "unknown") {
    reasons.push(`${description} is unknown: ${observation.reason}`);
    return void 0;
  }
  return observation.value;
}
function assertReleaseIdentity(measurement, release) {
  const identity = measurement.release;
  if (identity.artifactId !== release.manifest.artifact.id || identity.manifestSha256 !== sha256Bytes(Buffer.from(release.manifestText, "utf8")) || identity.texSha256 !== release.manifest.release.texSha256 || identity.pdfSha256 !== release.manifest.release.pdfSha256) {
    throw new Error(
      "Measurements are stale or describe a different manifest/release TeX/PDF."
    );
  }
  if (measurement.build.id !== cheatsheetBuildEvidenceId(measurement.build) || measurement.build.source.sha256 !== identity.texSha256 || measurement.build.releasedPdf.sha256 !== identity.pdfSha256) {
    throw new Error(
      "Build evidence identity is stale or does not describe this release."
    );
  }
}
async function fitCheatsheetRelease(input) {
  const release = await loadCheatsheetEvidence(input);
  const measurement = parseCheatsheetMeasurementEvidence(
    JSON.parse(
      new TextDecoder("utf-8", { fatal: true }).decode(
        await readFile4(input.measurementsPath)
      )
    )
  );
  assertReleaseIdentity(measurement, release);
  const { build, metrics } = measurement;
  const artifacts = [
    build.source,
    build.pdf,
    build.releasedPdf,
    build.aux,
    build.log,
    build.pdfInfo,
    build.fontXml,
    build.fullXml,
    ...build.renders,
    ...build.releasedRenders,
    ...Object.values(metrics).flatMap(references),
    ...measurement.columns.flatMap((column) => [
      ...references(column.geometry),
      ...references(column.continuation)
    ])
  ];
  const files = /* @__PURE__ */ new Map();
  for (const artifact of artifacts) {
    if (!artifact.path.startsWith(`${release.manifest.artifact.support}/`)) {
      throw new Error(
        `Retained evidence ${artifact.path} must be beneath artifact.support.`
      );
    }
    let bytes = files.get(artifact.path);
    if (bytes === void 0) {
      bytes = await readFile4(
        await resolveModuleFile(input.moduleRoot, artifact.path)
      );
      files.set(artifact.path, bytes);
    }
    if (bytes.length === 0 || sha256Bytes(bytes) !== artifact.sha256) {
      throw new Error(
        `Retained evidence ${artifact.path} is empty, stale or has the wrong SHA-256.`
      );
    }
  }
  const text2 = (artifact) => {
    const bytes = files.get(artifact.path);
    if (bytes === void 0)
      throw new Error(`Missing retained evidence ${artifact.path}.`);
    return bytes.toString("utf8");
  };
  const reportedPages = Number(
    /^Pages:\s+(\d+)$/mu.exec(text2(build.pdfInfo))?.[1]
  );
  if (!Number.isInteger(reportedPages) || reportedPages < 1) {
    throw new Error("Retained pdfinfo must report a positive page count.");
  }
  for (const [index, render] of build.renders.entries()) {
    const released = build.releasedRenders[index];
    if (render.page !== index + 1 || released?.page !== index + 1 || render.sha256 !== released.sha256) {
      throw new Error(
        "Fresh build and released renders must match for every sequential page."
      );
    }
  }
  if (build.renders.length !== reportedPages || build.releasedRenders.length !== reportedPages) {
    throw new Error(
      "Retained renders do not cover exactly the compiled pages."
    );
  }
  const expectedColumns = reportedPages * release.manifest.constraints.columns;
  if (measurement.columns.length !== expectedColumns) {
    throw new Error(
      "Measurements must describe every compiled page and column exactly once."
    );
  }
  const reasons = [];
  const pages = valueOrUnknown(metrics.pages, "Page count", reasons);
  const bodyPt = valueOrUnknown(metrics.bodyPt, "Body size", reasons);
  const overfullBoxes = valueOrUnknown(
    metrics.overfullBoxes,
    "Overfull box count",
    reasons
  );
  const missingGlyphs = valueOrUnknown(
    metrics.missingGlyphs,
    "Missing glyph count",
    reasons
  );
  assertReference(metrics.pages, build.pdfInfo, "Page count");
  assertReference(metrics.bodyPt, build.fontXml, "Body size");
  assertReference(metrics.overfullBoxes, build.log, "Overfull box count");
  assertReference(metrics.missingGlyphs, build.log, "Missing glyph count");
  const log = text2(build.log);
  const actualOverfull = [...log.matchAll(/Overfull \\[hv]box/gu)].length;
  const actualMissing = [...log.matchAll(/Missing character:/gu)].length;
  const actualBodyPt = dominantBodyPointSize(text2(build.fontXml));
  if (pages !== void 0 && pages !== reportedPages || bodyPt !== void 0 && (bodyPt <= 0 || Math.abs(bodyPt - actualBodyPt) > fontMeasurementTolerance) || overfullBoxes !== void 0 && overfullBoxes !== actualOverfull || missingGlyphs !== void 0 && missingGlyphs !== actualMissing) {
    throw new Error(
      "Numeric observations contradict the retained compiled PDF/log evidence."
    );
  }
  let unidentifiedContinuations = 0;
  let internalVoidBaselines = 0;
  let maximumColumnUnusedMm = 0;
  const columnIdentities = /* @__PURE__ */ new Set();
  const labels = new Set(
    [...text2(build.aux).matchAll(/\\newlabel\{([^{}]+)\}/gu)].map(
      (match) => match[1]
    )
  );
  for (const column of measurement.columns) {
    const identity = `page ${column.page}, column ${column.column}`;
    if (column.page > reportedPages || column.column > release.manifest.constraints.columns || columnIdentities.has(identity)) {
      throw new Error(`Invalid or duplicate ${identity}.`);
    }
    columnIdentities.add(identity);
    const render = build.releasedRenders[column.page - 1];
    if (render === void 0)
      throw new Error(`Missing render for ${identity}.`);
    assertReference(column.geometry, render, `Geometry for ${identity}`);
    assertReference(
      column.continuation,
      render,
      `Continuation for ${identity}`
    );
    const geometry = valueOrUnknown(
      column.geometry,
      `Geometry for ${identity}`,
      reasons
    );
    const continuation = valueOrUnknown(
      column.continuation,
      `Continuation for ${identity}`,
      reasons
    );
    if (geometry !== void 0) {
      internalVoidBaselines = Math.max(
        internalVoidBaselines,
        geometry.largestInternalGapBaselines
      );
      maximumColumnUnusedMm = Math.max(
        maximumColumnUnusedMm,
        geometry.bottomMm - geometry.contentBottomMm
      );
    }
    if (continuation?.status === "unidentified") unidentifiedContinuations += 1;
    if (continuation?.status === "identified") {
      assertReference(
        column.continuation,
        build.aux,
        `Identified continuation for ${identity}`
      );
      if (!labels.has(continuation.label))
        throw new Error(
          `Continuation label ${continuation.label} is absent from compiled AUX.`
        );
    }
  }
  const decision = pages === void 0 || bodyPt === void 0 || overfullBoxes === void 0 || missingGlyphs === void 0 || reasons.length > 0 ? { kind: "blocked", reasons } : planCheatsheetFit({
    constraints: release.manifest.constraints,
    coverage: release.coverage,
    measurements: {
      pages,
      bodyPt,
      overfullBoxes,
      missingGlyphs,
      unidentifiedContinuations,
      internalVoidBaselines,
      finalColumnUnusedMm: maximumColumnUnusedMm
    }
  });
  return {
    ...decision,
    measurementEvidence: measurement,
    evidenceBoundary: "Artifact identities and numeric corroboration checked; retained manual/measured layout observations keep their declared method and do not establish machine measurement or semantic proof."
  };
}

// src/cheatsheet/prepare.ts
init_control_document();
init_definition_shape();
import { createHash as createHash4 } from "node:crypto";
import { createReadStream } from "node:fs";
import { lstat as lstat3, opendir, realpath as realpath3 } from "node:fs/promises";
import { extname, join as join3, posix as posix2 } from "node:path";

// src/conformance/markdown-control-helpers.ts
function validateHeadingSubsequence(source, expected) {
  const actual = source.split(/\r?\n/).flatMap((line) => line.startsWith("## ") ? [line.slice(3)] : []);
  const duplicates = [
    ...new Set(
      actual.filter((heading, index) => actual.indexOf(heading) !== index)
    )
  ];
  const expectedHeadings = new Set(expected);
  const anchors = actual.filter((heading) => expectedHeadings.has(heading));
  const problems = [];
  if (duplicates.length > 0) {
    problems.push(
      `Section headings must be unique; repeated ${JSON.stringify(duplicates)}.`
    );
  }
  if (anchors.length !== expected.length || anchors.some((heading, index) => heading !== expected[index])) {
    problems.push(
      `Required section headings appear as ${JSON.stringify(anchors)}; expected ordered anchors ${JSON.stringify(expected)}.`
    );
  }
  return problems;
}
function sectionBody(source, heading) {
  const match = new RegExp(
    `(?:^|\\n)## ${escapeRegex(heading)}\\r?\\n([\\s\\S]*?)(?=\\r?\\n## |$)`,
    "u"
  ).exec(source);
  return match?.[1] ?? "";
}
function firstDirectTableRows(source) {
  const lines = source.split(/\r?\n/);
  const firstNestedHeading = lines.findIndex((line) => /^#{3,6} /u.test(line));
  const directLines = firstNestedHeading === -1 ? lines : lines.slice(0, firstNestedHeading);
  const start = directLines.findIndex((line) => line.trim().startsWith("|"));
  if (start === -1) return [];
  const rows = [];
  for (const line of directLines.slice(start)) {
    if (!line.trim().startsWith("|")) break;
    rows.push(line);
  }
  return rows.map(splitTableRow);
}
function namedRowsForTable(rows) {
  return new Map(
    rows.slice(2).flatMap(
      (row) => row.length >= 2 ? [[row[0] ?? "", row[1] ?? ""]] : []
    )
  );
}
function splitTableRow(line) {
  return line.trim().replace(/^\||\|$/g, "").split("|").map((cell) => cell.trim());
}
function renderColumns(columns2) {
  return columns2 === void 0 ? "<missing>" : columns2.join(" | ");
}
function escapeRegex(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

// src/cheatsheet/prepare.ts
init_source_map();
init_validate_definition();

// src/conformance/validate-profile.ts
init_importer_citations();
init_control_finding();
init_control_paths();
var profilePath = writtenControlPaths.profile;
var profileSections = [
  "Offering",
  "Scope",
  "Teaching Structure",
  "Assessment Structure",
  "Source Authority",
  "Workspaces",
  "Known Gaps"
];
var fixedProfileTables = /* @__PURE__ */ new Map([
  ["Offering", ["Field", "Value", "Evidence"]],
  ["Workspaces", ["Workspace", "Purpose", "Pointer"]],
  ["Known Gaps", ["Gap", "Consequence", "Next evidence"]]
]);
function validateProfile(source, definition, importerRoots) {
  if (source === void 0) {
    return [
      failedControl("MF-PROFILE-001", profilePath, [
        `No readable control exists at ${profilePath}.`
      ])
    ];
  }
  const problems = validateProfileShape(source);
  const findings = [
    problems.length === 0 ? controlFinding(
      "MF-PROFILE-001",
      profilePath,
      "pass",
      "Profile title, headings, and required tables match the current contract version.",
      "The Profile has the locked structure and allows prose in its prose sections."
    ) : failedControl("MF-PROFILE-001", profilePath, problems),
    validateProfileEvidence(source, importerRoots)
  ];
  if (definition !== void 0 && problems.length === 0) {
    findings.push(validateProfileAgreement(source, definition));
  }
  return findings;
}
function validateProfileEvidence(source, importerRoots) {
  const problems = [
    ...evidenceTableProblems(source, importerRoots),
    ...explicitUnknownProblems(source)
  ];
  return problems.length === 0 ? controlFinding(
    "MF-PROFILE-002",
    profilePath,
    "pass",
    "Profile facts cite evidence and unsupported details use explicit unknowns.",
    "Human-facing claims remain evidence-bearing without invented certainty."
  ) : controlFinding(
    "MF-PROFILE-002",
    profilePath,
    "requires-decision",
    problems.join(" "),
    "Profile claims need evidence or an explicit unknown before they can be trusted."
  );
}
function evidenceTableProblems(source, importerRoots) {
  return ["Offering", "Assessment Structure", "Source Authority"].flatMap(
    (section) => {
      const rows = firstDirectTableRows(sectionBody(source, section));
      const header = rows[0] ?? [];
      const provenanceIndex = header.findIndex(
        (column) => section === "Source Authority" ? column === "Evidence" || column === "Checked" : column === "Evidence"
      );
      if (provenanceIndex === -1) return [];
      return rows.slice(2).filter((row) => row.length === header.length).flatMap((row) => {
        const subject = row[0] === "" || row[0] === void 0 ? "row" : row[0];
        const evidence = row[provenanceIndex]?.trim() ?? "";
        if (evidence === "") {
          return [`${section} ${JSON.stringify(subject)} has no evidence.`];
        }
        return citesImporterInterior(evidence, importerRoots) ? [
          `${section} ${JSON.stringify(subject)} cites an importer interior; cite a landmark, file name, or document in words.`
        ] : [];
      });
    }
  );
}
function explicitUnknownProblems(source) {
  const ambiguous = /^(?:n\/?a|tbc|tbd|\?)$/iu;
  return [
    ...fixedProfileTables.keys(),
    "Assessment Structure",
    "Source Authority"
  ].flatMap(
    (section) => firstDirectTableRows(sectionBody(source, section)).slice(2).flatMap(
      (row, rowIndex) => row.flatMap(
        (cell, columnIndex) => cell.trim() === "" || ambiguous.test(cell.trim()) ? [
          `${section} row ${rowIndex + 1}, column ${columnIndex + 1} uses ${JSON.stringify(cell)}; write unknown explicitly.`
        ] : []
      )
    )
  );
}
function validateProfileShape(source) {
  const problems = validateHeadingSubsequence(source, profileSections);
  const title = source.split(/\r?\n/, 1)[0] ?? "";
  if (!/^# [A-Z]{2,4}\d{4}[A-Z]? — \S.+$/u.test(title)) {
    problems.push(
      `Profile title is ${JSON.stringify(title)}; expected # MODULE_CODE \u2014 Module Title.`
    );
  }
  for (const [section, columns2] of fixedProfileTables) {
    validateFixedTable(
      sectionBody(source, section),
      section,
      columns2,
      problems
    );
  }
  validateAssessmentTable(
    sectionBody(source, "Assessment Structure"),
    problems
  );
  validateSourceAuthorityTable(
    sectionBody(source, "Source Authority"),
    problems
  );
  for (const section of ["Scope", "Teaching Structure"]) {
    if (sectionBody(source, section).trim() === "") {
      problems.push(`${section} has no prose or bullets.`);
    }
  }
  return problems;
}
function validateFixedTable(body, section, columns2, problems) {
  const rows = firstDirectTableRows(body);
  const header = rows[0];
  if (header === void 0 || header.length !== columns2.length || header.some((column, index) => column !== columns2[index])) {
    problems.push(
      `${section} table columns are ${renderColumns(header)}; expected ${columns2.join(" | ")}.`
    );
  }
  validateFullWidthRows(rows, section, problems, columns2.length);
}
function validateAssessmentTable(body, problems) {
  const rows = firstDirectTableRows(body);
  const header = rows[0] ?? [];
  const timing = header.filter(
    (column) => /^Timing(?:\b| and )/iu.test(column)
  );
  const required = ["Component", "Weight", "Evidence"];
  if (required.some((column) => !header.includes(column)) || header[0] !== "Component" || header[1] !== "Weight" || timing.length !== 1 || header.some((column) => column === "") || new Set(header).size !== header.length || header.at(-1) !== "Evidence") {
    problems.push(
      `Assessment Structure table columns are ${renderColumns(rows[0])}; require unique Component, Weight, one Timing column, optional detail columns, and final Evidence.`
    );
  }
  validateFullWidthRows(rows, "Assessment Structure", problems);
}
function validateSourceAuthorityTable(body, problems) {
  const rows = firstDirectTableRows(body);
  const header = rows[0] ?? [];
  const required = ["Rank", "Source", "Role", "Governs"];
  const provenance = header.at(-1);
  if (header.slice(0, 4).some((column, index) => column !== required[index]) || !["Evidence", "Checked"].includes(provenance ?? "") || header.length !== 5) {
    problems.push(
      `Source Authority table columns are ${renderColumns(rows[0])}; expected Rank | Source | Role | Governs | Evidence or Checked.`
    );
  }
  validateFullWidthRows(rows, "Source Authority", problems);
}
function validateFullWidthRows(rows, section, problems, width = rows[0]?.length ?? 0) {
  if (rows.length < 3 || width === 0 || rows[1]?.length !== width || !rows[1].every((cell) => /^:?-{3,}:?$/u.test(cell)) || rows.slice(2).some((row) => row.length !== width)) {
    problems.push(
      `${section} table requires a full-width separator and full-width data rows.`
    );
  }
}
function validateProfileAgreement(source, definition) {
  const expectedHeading = `# ${definition.code} \u2014 ${definition.title}`;
  const actualHeading = source.split(/\r?\n/, 1)[0];
  const offering = namedRowsForTable(
    firstDirectTableRows(sectionBody(source, "Offering"))
  );
  const contradictions = [
    ...actualHeading === expectedHeading ? [] : [
      `Profile heading is ${JSON.stringify(actualHeading)}; Definition requires ${JSON.stringify(expectedHeading)}.`
    ],
    ...sameAcademicYear(offering.get("Academic year"), definition.academicYear) ? [] : [
      `Profile Academic year is ${JSON.stringify(offering.get("Academic year"))}; Definition says ${definition.academicYear}.`
    ],
    ...offering.get("Semester") === String(definition.semester) ? [] : [
      `Profile Semester is ${JSON.stringify(offering.get("Semester"))}; Definition says ${definition.semester}.`
    ]
  ];
  return contradictions.length === 0 ? controlFinding(
    "MF-PROFILE-003",
    profilePath,
    "pass",
    "Profile identity and Offering values agree with the Definition.",
    "Human-facing and machine-readable controls agree."
  ) : controlFinding(
    "MF-PROFILE-003",
    profilePath,
    "requires-decision",
    contradictions.join(" "),
    "Profile and Definition evidence contradict each other."
  );
}
function sameAcademicYear(actual, expected) {
  const normalize = (value) => value?.replace(/[–—]/gu, "-");
  return normalize(actual) === normalize(expected);
}

// src/cheatsheet/prepare.ts
init_value_shape();
var sourceExtensions = /* @__PURE__ */ new Set([
  ".csv",
  ".doc",
  ".docx",
  ".gdoc",
  ".gslides",
  ".heic",
  ".html",
  ".ipynb",
  ".jpeg",
  ".jpg",
  ".key",
  ".md",
  ".odp",
  ".odt",
  ".pdf",
  ".png",
  ".ppt",
  ".pptx",
  ".tex",
  ".txt",
  ".url",
  ".webloc",
  ".xlsx",
  ".zip"
]);
async function inventorySources(moduleRoot, mapped) {
  const root = await realpath3(moduleRoot);
  const unmappedFiles = [];
  const gaps = [];
  async function visit2(relativePath) {
    const path = join3(root, relativePath);
    try {
      if (!(await lstat3(path)).isDirectory()) {
        gaps.push(relativePath);
        return;
      }
      for await (const entry of await opendir(path)) {
        if (entry.name.startsWith(".")) continue;
        const relative5 = posix2.join(relativePath, entry.name);
        if (relative5 === "70 Learning/templates") continue;
        if (entry.isDirectory()) await visit2(relative5);
        else if (entry.isSymbolicLink()) gaps.push(relative5);
        else if (entry.isFile() && !mapped.has(relative5) && sourceExtensions.has(extname(entry.name).toLowerCase())) {
          unmappedFiles.push(relative5);
        }
      }
    } catch {
      gaps.push(relativePath || ".");
    }
  }
  await visit2("");
  return { unmappedFiles: unmappedFiles.sort(), gaps: gaps.sort() };
}
async function prepareCheatsheet(input) {
  const paths = {
    profile: "00 Module Admin/00 Module Profile.md",
    definition: "00 Module Admin/10 Module Definition.yaml",
    sourceMap: "00 Module Admin/40 Source Map.yaml"
  };
  const { readSelectedControls: readSelectedControls2, selectedControl: selectedControl2, selectedControlEvidence: selectedControlEvidence2 } = await Promise.resolve().then(() => (init_read_selected_control(), read_selected_control_exports));
  const selected = await readSelectedControls2(
    input.moduleRoot,
    input.moduleCode
  );
  const controls = await Promise.all(
    Object.entries(paths).map(async ([kind, path]) => ({
      kind,
      path,
      ...selected && (kind === "definition" || kind === "sourceMap") ? selectedControl2(
        selected,
        kind === "definition" ? "definition" : "source-map"
      ) : await readCheatsheetModuleText(input.moduleRoot, path)
    }))
  );
  const profile = controls.find(({ kind }) => kind === "profile")?.text ?? "";
  const definition = readControlDocument(
    controls.find(({ kind }) => kind === "definition")?.text ?? ""
  );
  const identity = "value" in definition && isRecord(definition.value) ? readDefinitionIdentity(definition.value) : void 0;
  if (identity?.code !== input.moduleCode)
    throw new Error("Requested module disagrees with Definition identity.");
  const definitionValidation = validateDefinition(
    controls.find(({ kind }) => kind === "definition")?.text,
    input.moduleCode,
    `S${identity.semester}`
  );
  const controlFindings = [
    ...definitionValidation.findings,
    ...validateProfile(profile, identity, definitionValidation.importerRoots)
  ];
  const sourceMap = controls.find(({ kind }) => kind === "sourceMap")?.text ?? "";
  const read = readSourceMap(sourceMap);
  if (read.kind === "invalid") throw new Error(read.finding.evidence);
  const units = selected ? selected.unitOrder.flatMap(
    (unit) => read.units.filter((entry) => entry.unit === unit)
  ) : read.units;
  const candidates = units.flatMap(declaredCandidates);
  const digests = /* @__PURE__ */ new Map();
  for (const candidate of candidates) {
    try {
      let digest2 = digests.get(candidate.path);
      if (digest2 === void 0) {
        const hash = createHash4("sha256");
        const path = await resolveModuleFile(input.moduleRoot, candidate.path);
        for await (const chunk of createReadStream(path)) hash.update(chunk);
        digest2 = hash.digest("hex");
        digests.set(candidate.path, digest2);
      }
      candidate.sha256 = digest2;
      candidate.availability = "observed";
    } catch (error) {
      candidate.reason = error instanceof Error ? error.message : String(error);
    }
  }
  const inventory = await inventorySources(
    input.moduleRoot,
    /* @__PURE__ */ new Set([...candidates.map(({ path }) => path), ...Object.values(paths)])
  );
  const rows = firstDirectTableRows(
    sectionBody(profile, "Assessment Structure")
  );
  const header = rows[0] ?? [];
  const component = header.indexOf("Component");
  const requested = input.assessment.trim().toLowerCase();
  if (requested === "") throw new Error("An assessment name is required.");
  const componentName = (row) => (row[component] ?? "").trim().toLowerCase();
  const exactMatches = rows.slice(2).filter((row) => componentName(row) === requested);
  const assessments = (exactMatches.length > 0 ? exactMatches : rows.slice(2).filter((row) => componentName(row).includes(requested))).map(
    (row) => Object.fromEntries(header.map((key, index) => [key, row[index] ?? ""]))
  );
  const unresolved = [
    ...controlFindings.filter(({ status }) => status !== "pass" && status !== "not-applicable").map(({ ruleId, evidence }) => `${ruleId}: ${evidence}`),
    ...assessments.length === 1 ? [] : [
      `Assessment request matches ${assessments.length} Profile rows; select the assessment.`
    ],
    ...assessments.some(
      (row) => Object.values(row).some((cell) => /\bunknown\b/iu.test(cell))
    ) ? [
      "Assessment has explicit unknown facts; resolve those affecting scope or exam constraints."
    ] : [],
    ...candidates.length === 0 ? ["Source Map has no candidate sources."] : [],
    ...candidates.some(({ availability }) => availability === "unavailable") ? [
      "Some mapped sources are unreadable; resolve required-source gaps before authoring."
    ] : []
  ];
  return {
    status: unresolved.length > 0 ? "needs-choice" : "context-discovered",
    module: identity,
    ...selected ? { selectedControls: selectedControlEvidence2(selected) } : {},
    assessmentRequest: input.assessment,
    assessments,
    controlFindings,
    controls: controls.map(({ path, sha256: sha2563 }) => ({
      path,
      sha256: sha2563
    })),
    context: {
      scope: sectionBody(profile, "Scope"),
      sourceAuthority: sectionBody(profile, "Source Authority"),
      knownGaps: sectionBody(profile, "Known Gaps")
    },
    candidates,
    inventory,
    unresolved,
    limits: [
      "Mapped file digests prove local availability. The module inventory supplies additional paths for source selection; it does not establish scope, authority, pairing, or upstream completeness.",
      "Read cited assessment evidence to establish page, font, permitted-content and exam constraints; mathematical and visual review remain semantic work."
    ]
  };
}
function declaredCandidates({
  unit,
  source
}) {
  const candidate = {
    unit,
    topics: [...source.topics],
    availability: "unavailable"
  };
  return Object.keys(source).flatMap((role) => {
    switch (role) {
      case "lectures":
      case "textbook":
      case "supplementary_materials":
      case "past_papers":
      case "practice_tests":
      case "historical_reference":
        return (source[role] ?? []).map((path) => ({
          ...candidate,
          path,
          locator: "whole file",
          role,
          missing: []
        }));
      case "tutorials":
        return source.tutorials.flatMap(
          (tutorial) => typeof tutorial === "string" ? [
            {
              ...candidate,
              path: tutorial,
              locator: "whole file",
              role,
              missing: []
            }
          ] : tutorial.sources.map((entry) => ({
            ...candidate,
            path: entry.file,
            locator: entry.locator,
            role: entry.role,
            missing: [...entry.missing ?? []]
          }))
        );
      default:
        return [];
    }
  });
}

// src/cheatsheet/portable-release.ts
import { execFile as execFile2 } from "node:child_process";
import {
  mkdtemp,
  mkdir,
  readFile as readFile7,
  readdir,
  rm,
  writeFile as writeFile2
} from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join as join7 } from "node:path";
import { promisify as promisify2 } from "node:util";

// src/cheatsheet/structure.ts
var explanationArguments = { Proof: 1, Worked: 4, QuestionPart: 5 };
var explanationCue = /\\(?:KeyTerm|Method|Hypothesis|Result|Conclusion|Pitfall|KeyFormula)(?![A-Za-z@])\*?\s*\{\s*[^}\s]/gu;
function assertCheatsheetExplanationCues(source) {
  const uncommented = source.replace(
    /(^|[^\\])(?:\\\\)*%[^\n]*/gmu,
    (comment) => comment.slice(0, comment.indexOf("%"))
  );
  const document = /\\begin\s*\{document\}/u.exec(uncommented);
  if (!document) return;
  const remaining = uncommented.slice(document.index + document[0].length);
  const end = /\\end\s*\{document\}/u.exec(remaining);
  const body = remaining.slice(0, end?.index);
  function argumentsAt(start, count) {
    const groups = [];
    let end2 = start;
    for (let index = 0; index < count; index++) {
      const brace = texArgumentStart(body, end2);
      if (body[brace] !== "{") return groups;
      end2 = texGroupEnd(body, brace);
      groups.push({
        start: brace + 1,
        end: end2 - 1,
        text: body.slice(brace + 1, end2 - 1)
      });
    }
    return groups;
  }
  const highlights = [
    ...body.matchAll(/\\(HighlightTag|PassageHighlight)(?![A-Za-z@])/gu)
  ].flatMap((match) => {
    if (texEscaped(body, match.index)) return [];
    const [role, content] = argumentsAt(match.index + match[0].length, 2);
    if (!role || !content || !content.text.trim()) return [];
    const prior = body.slice(Math.max(0, match.index - 24), match.index);
    const name = role.text.trim();
    if (/^\s*\d+(?:\.\d+)*\.?\s*$/u.test(content.text) && (/^(?:theorem|lemma|exercise|paper)$/u.test(name) || /\b(?:Def|Thm|Lem|Prop|Ex|Eg)\.?\s*$/iu.test(prior))) {
      throw new Error(
        "A highlight contains only the number of a typed item. Tag the complete label, including its type."
      );
    }
    return name === "paper" || /^\s*(?:Pf|Sol|Proof|Solution)\.?\s*$/iu.test(content.text) ? [] : [{ ...content, passage: match[1] === "PassageHighlight" }];
  });
  for (const match of body.matchAll(
    /\\(Proof|Worked|QuestionPart)(?![A-Za-z@])/gu
  )) {
    if (texEscaped(body, match.index)) continue;
    const count = explanationArguments[match[1]];
    const arguments_ = argumentsAt(match.index + match[0].length, count);
    const explanation = arguments_[count - 1];
    if (!explanation) continue;
    const emphasized = highlights.some(
      (highlight) => highlight.start >= explanation.start && highlight.end <= explanation.end || highlight.passage && highlight.start <= explanation.start && highlight.end >= explanation.end
    );
    const inline = [...explanation.text.matchAll(explanationCue)].some(
      (cue) => !texEscaped(explanation.text, cue.index)
    );
    if (!emphasized && !inline) {
      const identity = match[1] === "Proof" ? explanation.text.trim().replace(/\s+/gu, " ").slice(0, 60) : arguments_[0]?.text.trim().slice(0, 60);
      throw new Error(
        `\\${match[1]} ${identity ?? ""} needs a semantic color cue inside the explanation body.`
      );
    }
  }
}
function assertCheatsheetParagraphStructure(source) {
  const definition = /\\(?:re)?newcommand\s*\{\\KeepBlock\}\s*\[1\]\s*\{\s*\\par\s*\\noindent\b/u;
  if (!definition.test(source)) return;
  for (const match of source.matchAll(/\\KeepBlock\s*\{/gu)) {
    let depth = 1;
    const start = (match.index ?? 0) + match[0].length;
    for (let index = start; index < source.length && depth > 0; index += 1) {
      if (source[index] === "\\") {
        index += 1;
        continue;
      }
      if (source[index] === "{") depth += 1;
      if (source[index] === "}") depth -= 1;
      if (depth === 0 && /\\KeepBlock\s*\{/u.test(source.slice(start, index)))
        throw new Error(
          "Nested KeepBlock uses a paragraph-opening noindent. Remove that wrapper's empty paragraph before fitting or reducing font size."
        );
    }
  }
}

// src/cheatsheet/retained-build.ts
import { copyFile, readFile as readFile5, writeFile } from "node:fs/promises";
import { join as join4 } from "node:path";
async function retainCheatsheetBuild(input) {
  const copy = async (from, path) => {
    await copyFile(from, join4(input.destination, path));
    return {
      path,
      sha256: sha256Bytes(await readFile5(join4(input.destination, path)))
    };
  };
  const save = async (body, path) => {
    await writeFile(join4(input.destination, path), body, { flag: "wx" });
    return { path, sha256: sha256Bytes(Buffer.from(body, "utf8")) };
  };
  const artifacts = {
    source: await copy(input.source, "source.tex"),
    pdf: await copy(input.pdf, "built.pdf"),
    releasedPdf: await copy(input.releasedPdf, "released.pdf"),
    aux: await copy(input.aux, "build.aux"),
    log: await copy(input.log, "build.log"),
    pdfInfo: await save(input.pdfInfo, "pdfinfo.txt"),
    fontXml: await save(input.fontXml, "fonts.xml"),
    fullXml: await save(input.fullXml, "full.xml"),
    renders: await Promise.all(
      input.renders.map(async (path, index) => ({
        ...await copy(path, `built-page-${index + 1}.png`),
        page: index + 1
      }))
    ),
    releasedRenders: await Promise.all(
      input.releasedRenders.map(async (path, index) => ({
        ...await copy(path, `released-page-${index + 1}.png`),
        page: index + 1
      }))
    )
  };
  const build = { id: cheatsheetBuildEvidenceId(artifacts), ...artifacts };
  await save(`${JSON.stringify(build, null, 2)}
`, "build-identity.json");
  return build;
}

// src/cheatsheet/portable-build.ts
import { execFile } from "node:child_process";
import { readFile as readFile6, realpath as realpath4 } from "node:fs/promises";
import { dirname, isAbsolute as isAbsolute4, join as join6, relative as relative3, resolve as resolve2, sep as sep3 } from "node:path";
import { promisify } from "node:util";

// src/cheatsheet/toolchain.ts
import { accessSync, constants as constants2 } from "node:fs";
import { homedir } from "node:os";
import { delimiter, join as join5 } from "node:path";
var cheatsheetExecutables = [
  "latexmk",
  "kpsewhich",
  "pdfinfo",
  "pdffonts",
  "pdftotext",
  "pdftoppm",
  "pdftohtml"
];
function cheatsheetExecutablePath(env = process.env) {
  if (env.ACADEMIC_OS_TOOL_PATH !== void 0) return env.ACADEMIC_OS_TOOL_PATH;
  const dependencies = join5(
    homedir(),
    ".cache/codex-runtimes/codex-primary-runtime/dependencies"
  );
  return [
    ...new Set(
      [
        ...(env.PATH ?? "").split(delimiter),
        ...process.platform === "darwin" ? ["/Library/TeX/texbin", "/opt/homebrew/bin", "/usr/local/bin"] : [],
        join5(dependencies, "bin/override"),
        join5(dependencies, "bin/fallback"),
        join5(dependencies, "native/poppler/poppler/bin"),
        join5(homedir(), "Library/TinyTeX/bin/universal-darwin"),
        join5(homedir(), ".TinyTeX/bin/universal-darwin")
      ].filter(Boolean)
    )
  ].join(delimiter);
}
function findCheatsheetExecutable(executable, env = process.env) {
  for (const directory of cheatsheetExecutablePath(env).split(delimiter).filter(Boolean)) {
    const path = join5(directory, executable);
    try {
      accessSync(path, constants2.X_OK);
      return path;
    } catch {
    }
  }
  return void 0;
}
function requireCheatsheetExecutable(executable) {
  const path = findCheatsheetExecutable(executable);
  if (path === void 0)
    throw new Error(
      `Missing cheatsheet executable: ${executable}. Set PATH or ACADEMIC_OS_TOOL_PATH to the complete TeX/Poppler toolchain.`
    );
  return path;
}

// src/cheatsheet/portable-build.ts
var run = promisify(execFile);
async function compilePortableSource(root, filename) {
  const workspace = dirname(root);
  const env = {
    PATH: cheatsheetExecutablePath(),
    HOME: workspace,
    TMPDIR: workspace,
    TEXMFHOME: join6(workspace, "texmf-home"),
    TEXMFCONFIG: join6(workspace, "texmf-config"),
    TEXMFVAR: join6(workspace, "texmf-var"),
    openin_any: "p",
    openout_any: "p",
    shell_escape: "f"
  };
  const command2 = async (executable, args) => (await run(requireCheatsheetExecutable(executable), args, {
    cwd: root,
    env,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024
  })).stdout;
  const distributionRoots = [];
  for (const variable of [
    "TEXMFDIST",
    "TEXMFMAIN",
    "TEXMFDEBIAN",
    "TEXMFSYSVAR",
    "TEXMFSYSCONFIG"
  ]) {
    let path;
    try {
      path = (await command2("kpsewhich", [`-var-value=${variable}`])).trim();
    } catch (error) {
      if (variable !== "TEXMFDIST" && error instanceof Error && "code" in error && error.code === 1 && "stdout" in error && typeof error.stdout === "string" && error.stdout.trim() === "" && "stderr" in error && typeof error.stderr === "string" && error.stderr.trim() === "")
        continue;
      throw error;
    }
    if (path === "" && variable !== "TEXMFDIST") continue;
    if (!isAbsolute4(path))
      throw new Error(`TeX distribution path ${variable} is not absolute.`);
    try {
      distributionRoots.push(await realpath4(path));
    } catch (error) {
      if (!(error instanceof Error && "code" in error && error.code === "ENOENT"))
        throw error;
    }
  }
  if (distributionRoots.length === 0)
    throw new Error("TeX distribution resources are unavailable.");
  const configurations = await Promise.all(
    (await command2("kpsewhich", ["-all", "texmf.cnf"])).trim().split(/\r?\n/u).filter(Boolean).map((path) => realpath4(path))
  );
  await command2("latexmk", [
    "-norc",
    "-pdf",
    "-bibtex-",
    "-interaction=nonstopmode",
    "-halt-on-error",
    "-no-shell-escape",
    "-recorder",
    "-auxdir=aux",
    `./${filename}`
  ]);
  const recorder = await readFile6(
    join6(root, "aux", filename.replace(/\.tex$/u, ".fls")),
    "utf8"
  );
  const buildRoot = await realpath4(root);
  const source = await realpath4(join6(root, filename));
  const inputs = /* @__PURE__ */ new Set();
  for (const line of recorder.split(/\r?\n/u)) {
    if (!line.startsWith("INPUT ")) continue;
    const input = await realpath4(resolve2(root, line.slice(6)));
    inputs.add(input);
    if (!within(buildRoot, input) && !distributionRoots.some((directory) => within(directory, input)) && !configurations.includes(input))
      throw new Error(
        `Portable release depends on an external input: ${input}`
      );
  }
  if (!inputs.has(source))
    throw new Error("TeX recorder did not observe the release source.");
  return inputs.size;
}
function within(directory, path) {
  const suffix = relative3(directory, path);
  return suffix === "" || !isAbsolute4(suffix) && suffix !== ".." && !suffix.startsWith(`..${sep3}`);
}

// src/cheatsheet/portable-release.ts
var run2 = promisify2(execFile2);
async function command(executable, arguments_, cwd) {
  const result = await run2(
    requireCheatsheetExecutable(executable),
    arguments_,
    {
      env: { ...process.env, PATH: cheatsheetExecutablePath() },
      cwd,
      encoding: "utf8",
      maxBuffer: 16 * 1024 * 1024
    }
  );
  return result.stdout;
}
function pagesFrom(pdfinfo) {
  const match = /^Pages:\s+(\d+)$/mu.exec(pdfinfo);
  if (match?.[1] === void 0) {
    throw new Error("pdfinfo did not report a page count.");
  }
  return Number(match[1]);
}
async function portraitA4Info({
  pdf,
  cwd,
  label
}) {
  const pageCount = pagesFrom(await command("pdfinfo", [pdf], cwd));
  if (pageCount < 1) throw new Error(`${label} has no pages.`);
  const pdfinfo = await command(
    "pdfinfo",
    ["-f", "1", "-l", String(pageCount), "-box", pdf],
    cwd
  );
  const sizes = [...pdfinfo.matchAll(/^Page\s+(\d+) size:\s+(.+)$/gmu)];
  const rotations = [...pdfinfo.matchAll(/^Page\s+(\d+) rot:\s+(-?\d+)$/gmu)];
  if (sizes.length !== pageCount || rotations.length !== pageCount)
    throw new Error(`${label} has incomplete per-page geometry evidence.`);
  for (let index = 0; index < pageCount; index += 1) {
    const page = String(index + 1);
    if (sizes[index]?.[1] !== page || rotations[index]?.[1] !== page || !/^595\.\d+ x 841\.\d+ pts \(A4\)$/u.test(sizes[index]?.[2] ?? "") || Number(rotations[index]?.[2]) % 180 !== 0)
      throw new Error(`${label} page ${page} is not portrait A4.`);
  }
  return { pdfinfo, pageCount };
}
function assertPageLimit(pages, constraints) {
  if (constraints.pages.exact !== void 0 && pages !== constraints.pages.exact) {
    throw new Error(
      `Release has ${pages} pages; expected exactly ${constraints.pages.exact}.`
    );
  }
  if (constraints.pages.maximum !== void 0 && pages > constraints.pages.maximum) {
    throw new Error(
      `Release has ${pages} pages; maximum is ${constraints.pages.maximum}.`
    );
  }
}
function fontsAreEmbedded(pdffonts) {
  const resources = pdffonts.split(/\r?\n/u).map(
    (line) => /\s+(yes|no)\s+(yes|no)\s+(yes|no)\s+\d+\s+\d+\s*$/u.exec(line)
  ).filter((match) => match !== null);
  return resources.length > 0 && resources.every((match) => match[1] === "yes");
}
async function renderedDigests(root, pdf, prefix) {
  await command("pdftoppm", ["-png", "-r", "180", pdf, prefix], root);
  const names = (await readdir(root)).filter((name) => name.startsWith(`${prefix}-`) && name.endsWith(".png")).sort();
  return Promise.all(
    names.map(async (name) => sha256Bytes(await readFile7(join7(root, name))))
  );
}
async function assertRenderedColor(root, pdf, pageCount, layout) {
  await command("pdftoppm", ["-r", "90", pdf, "color-proof"], root);
  const names = (await readdir(root)).filter((name) => /^color-proof-\d+\.ppm$/u.test(name)).sort((a, b) => a.localeCompare(b, void 0, { numeric: true }));
  if (names.length !== pageCount)
    throw new Error("Incomplete PDF color render.");
  for (const [index, name] of names.entries()) {
    const raster = await readFile7(join7(root, name));
    const header = /^P6\n(\d+) (\d+)\n255\n/u.exec(
      raster.subarray(0, 64).toString("ascii")
    );
    const width = Number(header?.[1]);
    const height = Number(header?.[2]);
    const start = header?.[0].length ?? 0;
    if (!header || width < 1 || height < 1 || raster.length !== start + width * height * 3) {
      throw new Error(`Invalid color render for PDF page ${index + 1}.`);
    }
    const top = Math.round((layout?.marginsMm.top ?? 0) * height / 297);
    const bottom = height - Math.round((layout?.marginsMm.bottom ?? 0) * height / 297);
    const left = Math.round((layout?.marginsMm.left ?? 0) * width / 210);
    const right = width - Math.round((layout?.marginsMm.right ?? 0) * width / 210);
    let hasColor = false;
    for (let y = top; y < bottom && !hasColor; y++) {
      for (let x = left; x < right; x++) {
        const offset = start + (y * width + x) * 3;
        const r = raster[offset];
        const g = raster[offset + 1];
        const b = raster[offset + 2];
        if (Math.max(r, g, b) - Math.min(r, g, b) > 12) {
          hasColor = true;
          break;
        }
      }
    }
    if (!hasColor)
      throw new Error(
        `PDF page ${index + 1} has no visible color in its checked area.`
      );
  }
}
async function verifyPortableCheatsheetRelease(input) {
  const templateStatus = assertCanonicalCheatsheetTemplate({
    source: input.source,
    constraints: input.constraints,
    required: input.requireCanonicalTemplate ?? true
  });
  assertCheatsheetParagraphStructure(input.source);
  if (input.constraints.color === "color")
    assertCheatsheetExplanationCues(input.source);
  if (/\\(?:resizebox|scalebox)\b/u.test(input.source)) {
    throw new Error("Release source uses hidden geometric scaling.");
  }
  if (input.evidenceDestination !== void 0)
    await mkdir(input.evidenceDestination);
  const workspace = await mkdtemp(join7(tmpdir(), "cheatsheet-portable-"));
  try {
    const buildRoot = join7(workspace, "build");
    const referenceRoot = join7(workspace, "reference");
    const renderRoot = join7(workspace, "renders");
    const texName = basename(input.filename);
    if (!texName.endsWith(".tex")) {
      throw new Error("Release filename must end in .tex.");
    }
    const builtPdfName = texName.replace(/\.tex$/u, ".pdf");
    await Promise.all([
      mkdir(join7(buildRoot, "aux"), { recursive: true }),
      mkdir(referenceRoot),
      mkdir(renderRoot)
    ]);
    const referencePdf = join7(referenceRoot, "released.pdf");
    await Promise.all([
      writeFile2(join7(buildRoot, texName), input.source, "utf8"),
      writeFile2(referencePdf, input.releasedPdf)
    ]);
    const recordedInputs = await compilePortableSource(buildRoot, texName);
    const latexLog = await readFile7(
      join7(buildRoot, "aux", texName.replace(/\.tex$/u, ".log")),
      "utf8"
    );
    if ((input.requiredLabels?.length ?? 0) > 0) {
      const auxiliary = await readFile7(
        join7(buildRoot, "aux", texName.replace(/\.tex$/u, ".aux")),
        "utf8"
      );
      const compiledLabels = new Set(
        [...auxiliary.matchAll(/\\newlabel\{([^{}]+)\}/gu)].map(
          (match) => match[1]
        )
      );
      for (const label of input.requiredLabels ?? []) {
        if (!compiledLabels.has(label))
          throw new Error(
            `Included artifact label ${label} is absent from compiled auxiliary evidence.`
          );
      }
    }
    if (/Overfull \\[hv]box|Missing character:/u.test(latexLog)) {
      throw new Error(
        "Isolated build reports an overfull box or missing glyph."
      );
    }
    if (/undefined references|Reference .+ undefined|pdfTeX warning \(dest\):/u.test(
      latexLog.replace(/\s+/gu, " ")
    ))
      throw new Error(
        "Isolated build has unresolved references or PDF destinations."
      );
    const declaredBodyPointSize = /^CHEATSHEET-BODY-PT=([0-9]+(?:\.[0-9]+)?)$/mu.exec(latexLog)?.[1];
    if (input.constraints.mode !== void 0) {
      const declarations = [
        ["LAYOUT", input.constraints.mode],
        ["COLUMNS", String(input.constraints.columns)]
      ];
      for (const [field, expected] of declarations) {
        const values = [
          ...latexLog.matchAll(new RegExp(`^CHEATSHEET-${field}=(.+)$`, "gmu"))
        ].map((match) => match[1]);
        if (values.length === 0 || values.some((value) => value !== expected))
          throw new Error(
            `Isolated build must report CHEATSHEET-${field}=${expected}.`
          );
      }
      const nativeSize = Number(declaredBodyPointSize);
      if (!Number.isFinite(nativeSize) || nativeSize < input.constraints.bodyPt.floor || nativeSize > input.constraints.bodyPt.preferred)
        throw new Error(
          "Isolated build must declare a native size within its layout constraints."
        );
    }
    const builtPdf = join7(buildRoot, builtPdfName);
    const fontXml = await command(
      "pdftohtml",
      [
        "-xml",
        "-i",
        "-q",
        "-zoom",
        String(fontMeasurementZoom),
        "-noroundcoord",
        "-stdout",
        builtPdf
      ],
      buildRoot
    );
    const bodyPointSize = dominantBodyPointSize(fontXml);
    const mathFontLines = [
      ...latexLog.matchAll(
        /^CHEATSHEET-(TEXT|SCRIPT|SCRIPTSCRIPT)FONT3=(.+)$/gmu
      )
    ];
    const mathSizes = mathFontLines.slice(-3).map(
      (match) => Number(/ at ([0-9.]+)pt$/u.exec(match[2] ?? "")?.[1] ?? 10)
    );
    if (mathFontLines.length > 0 && (mathSizes.length !== 3 || Math.abs((mathSizes[0] ?? 0) - bodyPointSize) > fontMeasurementTolerance || (mathSizes[1] ?? 0) > (mathSizes[0] ?? 0) || (mathSizes[2] ?? 0) > (mathSizes[1] ?? 0) || mathSizes.some((size) => !Number.isFinite(size) || size <= 0)))
      throw new Error(
        "Reported native mathematics extension fonts do not match body/script sizing."
      );
    const fullXml = await command(
      "pdftohtml",
      [
        "-xml",
        "-hidden",
        "-i",
        "-q",
        "-zoom",
        String(fontMeasurementZoom),
        "-noroundcoord",
        "-stdout",
        builtPdf
      ],
      buildRoot
    );
    const boundaries = inspectPdfBoundaries(fullXml, input.constraints.layout);
    if (declaredBodyPointSize !== void 0 && Math.abs(bodyPointSize - Number(declaredBodyPointSize)) > fontMeasurementTolerance) {
      throw new Error(
        `Declared body size ${declaredBodyPointSize}pt does not match the PDF's dominant text size ${bodyPointSize}pt.`
      );
    }
    if (bodyPointSize + fontMeasurementTolerance < input.constraints.bodyPt.floor) {
      throw new Error(
        `Release body size ${bodyPointSize}pt is below the ${input.constraints.bodyPt.floor}pt floor.`
      );
    }
    const { pdfinfo, pageCount } = await portraitA4Info({
      pdf: builtPdf,
      cwd: buildRoot,
      label: "Rebuilt PDF"
    });
    assertPageLimit(pageCount, input.constraints);
    const releasedGeometry = await portraitA4Info({
      pdf: referencePdf,
      cwd: referenceRoot,
      label: "Released PDF"
    });
    if (releasedGeometry.pageCount !== pageCount)
      throw new Error("Released PDF does not match the isolated source build.");
    const fontsEmbedded = fontsAreEmbedded(
      await command("pdffonts", [builtPdf], buildRoot)
    );
    if (!fontsEmbedded) {
      throw new Error("The isolated PDF has an unembedded font.");
    }
    const [builtText, releasedText] = await Promise.all([
      command("pdftotext", ["-layout", builtPdf, "-"], buildRoot),
      command("pdftotext", ["-layout", referencePdf, "-"], referenceRoot)
    ]);
    const [builtRenders, releasedRenders] = await Promise.all([
      renderedDigests(renderRoot, builtPdf, "built"),
      renderedDigests(renderRoot, referencePdf, "released")
    ]);
    const textMatches = builtText === releasedText;
    const rendersMatch = builtRenders.length === releasedRenders.length && builtRenders.every((digest2, index) => digest2 === releasedRenders[index]);
    if (!textMatches || !rendersMatch) {
      throw new Error("Released PDF does not match the isolated source build.");
    }
    if (input.constraints.color === "color") {
      await assertRenderedColor(
        renderRoot,
        referencePdf,
        pageCount,
        input.constraints.layout
      );
    }
    const builtPdfBytes = await readFile7(builtPdf);
    const renderPaths = async (prefix) => (await readdir(renderRoot)).filter(
      (name) => name.startsWith(`${prefix}-`) && name.endsWith(".png")
    ).sort((a, b) => a.localeCompare(b, void 0, { numeric: true })).map((name) => join7(renderRoot, name));
    const buildEvidence = input.evidenceDestination === void 0 ? void 0 : await retainCheatsheetBuild({
      destination: input.evidenceDestination,
      source: join7(buildRoot, texName),
      pdf: builtPdf,
      releasedPdf: referencePdf,
      aux: join7(buildRoot, "aux", texName.replace(/\.tex$/u, ".aux")),
      log: join7(buildRoot, "aux", texName.replace(/\.tex$/u, ".log")),
      pdfInfo: pdfinfo,
      fontXml,
      fullXml,
      renders: await renderPaths("built"),
      releasedRenders: await renderPaths("released")
    });
    const verification = {
      ...buildEvidence === void 0 ? {} : { buildEvidence },
      texSha256: sha256Bytes(Buffer.from(input.source, "utf8")),
      pdfSha256: sha256Bytes(input.releasedPdf),
      pageCount,
      fontsEmbedded,
      textMatches,
      rendersMatch,
      isolatedBuild: true,
      evidence: [
        templateStatus === "canonical" ? `canonical template ${canonicalTemplateIdentity.id} SHA-256 ${canonicalTemplateIdentity.sha256}` : "Historical compatibility: canonical-template adoption is not established",
        `isolated ${texName} compiled`,
        `${recordedInputs} recorded inputs confined to the release workspace and installed TeX distribution`,
        `${pageCount} portrait A4 page${pageCount === 1 ? "" : "s"}`,
        "all fonts embedded",
        mathFontLines.length === 0 ? "Native mathematics extension-font diagnostics absent; requires font/visual inspection" : mathFontLines.map((match) => match[0]).join("; "),
        `${boundaries.textBoxes} full XML text boxes checked against page bounds; header/footer geometry ${boundaries.furnitureChecked ? "checked" : "not declared, requires visual review"}`,
        `${input.requiredLabels?.length ?? 0} declared included labels checked against compiled auxiliary evidence`,
        declaredBodyPointSize === void 0 ? `PDF dominant text size ${bodyPointSize}pt (measurement tolerance ${fontMeasurementTolerance}pt)` : `PDF dominant text size ${bodyPointSize}pt corroborates declared body size ${declaredBodyPointSize}pt`,
        "extracted text and 180 dpi renders match released PDF",
        ...input.constraints.color === "color" ? [
          `visible color found on every page${input.constraints.layout ? " within declared body margins" : ""}`
        ] : [],
        `rebuilt PDF bytes ${sha256Bytes(builtPdfBytes)}`
      ]
    };
    if (input.evidenceDestination !== void 0)
      await writeFile2(
        join7(input.evidenceDestination, "verification.json"),
        `${JSON.stringify(verification, null, 2)}
`,
        { flag: "wx" }
      );
    return verification;
  } catch (error) {
    if (input.evidenceDestination !== void 0)
      await writeFile2(
        join7(input.evidenceDestination, "failure.json"),
        JSON.stringify({
          error: error instanceof Error ? error.message : String(error)
        }),
        { flag: "wx" }
      );
    throw error;
  } finally {
    await rm(workspace, { recursive: true, force: true });
  }
}

// src/cheatsheet/review-package.ts
import { randomUUID } from "node:crypto";
import { lstat as lstat5, mkdir as mkdir4, readFile as readFile10, rm as rm2, writeFile as writeFile4 } from "node:fs/promises";
import { basename as basename3, dirname as dirname4, join as join10 } from "node:path";

// src/cheatsheet/package-publication.ts
import { mkdir as mkdir3, readFile as readFile9, readdir as readdir3, realpath as realpath5 } from "node:fs/promises";
import { basename as basename2, dirname as dirname3, join as join9, resolve as resolve4 } from "node:path";

// src/mounted/seed-target-state.ts
import { lstat as lstat4, mkdir as mkdir2, readFile as readFile8, readdir as readdir2, writeFile as writeFile3 } from "node:fs/promises";
import { dirname as dirname2, isAbsolute as isAbsolute5, join as join8, relative as relative4, resolve as resolve3 } from "node:path";

// src/conformance/contextual-structure.ts
init_artifact_homes();
init_control_document();
init_value_shape();
var assessmentPaths = {
  quizzes: artifactHomes.quiz,
  tests: artifactHomes.test,
  assignments: artifactHomes.assignment
};
var workspacePaths = {
  projects: artifactHomes.project,
  labs: artifactHomes.lab
};

// src/conformance/audit-universal-structure.ts
init_universal_structure();

// src/conformance/required-paths.ts
init_rule_enforcement();

// src/conformance/audit-universal-structure.ts
init_rule_enforcement();

// src/conformance/audit-contextual-structure.ts
init_rule_enforcement();

// src/contract/learning-workspace.ts
var learningWorkspacePaths = [
  ["70 Learning/10 Lectures", "directory"],
  ["70 Learning/10 Lectures/records", "directory"],
  ["70 Learning/20 Tutorials", "directory"],
  ["70 Learning/20 Tutorials/records", "directory"],
  ["70 Learning/30 Revision", "directory"],
  ["70 Learning/30 Revision/records", "directory"],
  ["70 Learning/40 Past Papers", "directory"],
  ["70 Learning/40 Past Papers/records", "directory"],
  ["70 Learning/GLOSSARY.md", "file"],
  ["70 Learning/RESOURCES.md", "file"],
  ["70 Learning/REVISIT.md", "file"],
  ["70 Learning/templates", "directory"],
  ["70 Learning/templates/chatgpt-logo.tex", "file"],
  ["70 Learning/templates/graded-feedback.tex", "file"],
  ["70 Learning/templates/lecture-walkthrough.tex", "file"],
  ["70 Learning/templates/mathematics-cheatsheet-preamble.tex", "file"],
  ["70 Learning/templates/mathematics-cheatsheet.tex", "file"],
  ["70 Learning/templates/preamble.tex", "file"],
  ["70 Learning/templates/preferences.md", "file"],
  ["70 Learning/templates/reference-sheet.tex", "file"],
  ["70 Learning/templates/revision-notes.tex", "file"],
  ["70 Learning/templates/tutorial-concepts-consolidation.tex", "file"],
  ["70 Learning/templates/tutorial-solution-writeup.tex", "file"]
];

// src/conformance/selected-control-authority.ts
init_record_selection();
init_control_paths();
var roles = [
  [moduleControlPaths.definition, "definition"],
  [moduleControlPaths.sourceMap, "source-map"],
  [moduleControlPaths.taskRegister, "task-register"],
  [moduleControlPaths.textbookRegister, "textbook-register"]
];

// src/conformance/validate-agents.ts
init_control_finding();
init_pinned_documents();
var agentsPath = pinnedDocumentPaths.agents;

// src/conformance/validate-claude.ts
init_control_finding();
init_control_paths();
var claudePath = writtenControlPaths.claude;

// src/conformance/validate-context.ts
init_control_finding();
init_control_paths();
var contextPath = writtenControlPaths.context;

// src/conformance/validate-curation-register.ts
init_control_finding();
init_control_paths();
init_value_shape();
var registerPath3 = writtenControlPaths.curationRegister;
var version1Decisions = ["curated", "source-only", "requires-decision"];
var version2Decisions = [...version1Decisions, "rederived"];
var version3Decisions = [...version2Decisions, "withdrawn"];
var decisionsByVersion = /* @__PURE__ */ new Map([
  [1, version1Decisions],
  [2, version2Decisions],
  [3, version3Decisions]
]);
var supportedVersions = [...decisionsByVersion.keys()];

// src/conformance/audit-module-controls.ts
init_validate_definition();

// src/conformance/validate-pinned-documents.ts
init_pinned_documents();
init_control_finding();

// src/conformance/validate-source-map.ts
init_source_map();

// src/conformance/audit-module-controls.ts
init_validate_task_register();
init_validate_textbook_register();

// src/conformance/audit-curated-naming.ts
init_textbook_chapters();

// src/conformance/contract-paths.ts
init_artifact_homes();
import { posix as posix3 } from "node:path";
init_universal_structure();
init_control_paths();
var controlPaths = new Map(
  Object.values(moduleControlPaths).filter(isGovernedControlHome).sort().map((path) => [posix3.basename(path), path])
);
var fixedPaths = new Map(
  [...universalStructurePaths, ...learningWorkspacePaths].map(([path]) => [
    path.toLowerCase(),
    path
  ])
);
var assessmentHomes = /* @__PURE__ */ new Set([
  artifactHomes.quiz,
  artifactHomes.test,
  artifactHomes.midterm,
  artifactHomes.final,
  artifactHomes.assignment
]);

// src/conformance/finding.ts
init_rule_enforcement();

// src/conformance/audit-structural-placement.ts
init_universal_structure();

// src/conformance/audit-textbook-chapters.ts
init_textbook_chapters();

// src/conformance/module-contract.ts
init_universal_structure();
init_rule_enforcement();
init_validate_definition();

// src/conformance/plan-module-conformance.ts
init_pinned_documents();

// src/observation/validate-audit-observation.ts
init_rule_enforcement();

// src/conformance/plan-module-conformance.ts
init_validate_definition();

// src/conformance/plan-research-project-conformance.ts
init_control_document();

// src/conformance/validate-research-project-definition.ts
init_control_document();
init_value_shape();

// src/conformance/research-project-controls/deliverables.ts
init_value_shape();

// src/conformance/research-project-controls/shared.ts
init_control_document();
init_value_shape();

// src/conformance/research-project-controls/profile.ts
init_control_document();
init_value_shape();

// src/conformance/research-project-controls/research-map.ts
init_value_shape();

// src/conformance/research-project-controls/meetings.ts
var import_yaml3 = __toESM(require_dist(), 1);
init_value_shape();

// src/conformance/research-project-controls/sources.ts
init_value_shape();

// src/conformance/research-project-controls/tasks.ts
init_task_register();
init_do_date();
init_value_shape();

// src/conformance/plan-research-project-conformance.ts
init_value_shape();

// src/conformance/index.ts
init_validate_definition();
init_validate_task_register();
init_validate_textbook_register();

// src/mounted/seed-target-state.ts
init_control_paths();

// src/contract/load-module-contract.ts
init_operational_error();
init_seed_source_template_path();
init_pinned_documents();
var seedTemplateRoot = new URL("../../../seed-templates/", import.meta.url);

// src/seed/seed-operation-bytes.ts
init_operational_error();
function seedFileBytes(operation) {
  if (operation.kind !== "file") {
    throw new OperationalError(
      "invalid-config",
      `Directory seed operation cannot carry bytes: ${operation.path}.`
    );
  }
  if (operation.contentsBase64 === void 0) {
    return Buffer.from(operation.contents ?? "", "utf8");
  }
  if (operation.contents !== void 0 || !isCanonicalBase64(operation.contentsBase64)) {
    throw new OperationalError(
      "invalid-config",
      `Binary seed operation is not canonical: ${operation.path}.`
    );
  }
  return Buffer.from(operation.contentsBase64, "base64");
}
function isCanonicalBase64(source) {
  if (source.length % 4 !== 0) return false;
  return Buffer.from(source, "base64").toString("base64") === source;
}

// src/mounted/ensure-materialized.ts
init_operational_error();
import { execFile as execFile3 } from "node:child_process";
import { promisify as promisify3 } from "node:util";
var executeFile = promisify3(execFile3);

// src/mounted/resolve-target.ts
init_is_contained_by();
init_operational_error();

// src/mounted/resolve-configured-roots.ts
init_operational_error();
init_is_contained_by();

// src/mounted/seed-target-state.ts
init_operational_error();

// src/mounted/read-module-controls.ts
init_control_paths();
init_operational_error();
init_is_contained_by();

// src/mounted/seed-target-state.ts
async function createSeedOperation(root, operation) {
  const path = containedSeedPath(root, operation.path);
  if (operation.kind === "directory") {
    await mkdir2(path);
    return;
  }
  await mkdir2(dirname2(path), { recursive: true });
  await writeFile3(path, seedFileBytes(operation), { flag: "wx" });
}
async function optionalLstat(path) {
  try {
    return await lstat4(path);
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return void 0;
    throw error;
  }
}
function containedSeedPath(root, operationPath) {
  const candidate = resolve3(root, operationPath);
  const pathFromRoot = relative4(root, candidate);
  if (pathFromRoot === "" || pathFromRoot === ".." || pathFromRoot.startsWith(`..${process.platform === "win32" ? "\\" : "/"}`) || isAbsolute5(pathFromRoot)) {
    throw new OperationalError(
      "out-of-root",
      `Seed operation escapes its target root: ${operationPath}.`
    );
  }
  return candidate;
}
function isNodeError(error) {
  return error instanceof Error;
}

// src/cheatsheet/package-publication.ts
async function publishCheatsheetPackage(staging, destination, checkpoint) {
  const requested = resolve4(destination);
  const root = join9(await realpath5(dirname3(requested)), basename2(requested));
  await mkdir3(root);
  const identities = /* @__PURE__ */ new Map();
  try {
    const claim = await recordDirectoryIdentity(root, identities);
    await verifyDirectories(identities);
    await createSeedOperation(root, {
      kind: "file",
      path: ".package-publication.json",
      contents: `${JSON.stringify({
        schemaVersion: 1,
        ...claim,
        state: "claimed; completion requires package checksums and verification"
      })}
`
    });
    await checkpoint?.();
    await copyTree(staging, root, "", identities);
    await verifyDirectories(identities);
  } catch (error) {
    throw new Error(
      `Package publication incomplete; destination retained for reconciliation at ${root}. ${error instanceof Error ? error.message : String(error)}`,
      { cause: error }
    );
  }
}
async function copyTree(staging, destination, path, identities) {
  for (const entry of (await readdir3(join9(staging, path), { withFileTypes: true })).sort((a, b) => a.name.localeCompare(b.name))) {
    const child = path === "" ? entry.name : `${path}/${entry.name}`;
    await verifyDirectories(identities);
    let operation;
    if (entry.isDirectory()) operation = { kind: "directory", path: child };
    else if (entry.isFile())
      operation = {
        kind: "file",
        path: child,
        contentsBase64: (await readFile9(join9(staging, child))).toString(
          "base64"
        )
      };
    else
      throw new Error(`Staged package contains a nonordinary entry: ${child}.`);
    await verifyDirectories(identities);
    await createSeedOperation(destination, operation);
    if (operation.kind === "directory") {
      await recordDirectoryIdentity(join9(destination, child), identities);
      await copyTree(staging, destination, child, identities);
    }
    await verifyDirectories(identities);
  }
}
async function recordDirectoryIdentity(path, identities) {
  const metadata = await optionalLstat(path);
  if (metadata === void 0 || !metadata.isDirectory() || metadata.isSymbolicLink() || await realpath5(path) !== path)
    throw new Error(
      "Package directory identity is unavailable or traverses a symbolic link."
    );
  const identity = { device: metadata.dev, inode: metadata.ino };
  identities.set(path, identity);
  return identity;
}
async function verifyDirectories(identities) {
  for (const [path, expected] of identities) {
    const metadata = await optionalLstat(path);
    if (metadata === void 0 || !metadata.isDirectory() || metadata.isSymbolicLink() || metadata.dev !== expected.device || metadata.ino !== expected.inode || await realpath5(path) !== path)
      throw new Error(
        "Package directory identity changed; publication refused."
      );
  }
}

// src/cheatsheet/review-package.ts
async function addFile(input) {
  const destination = join10(input.root, input.path);
  await mkdir4(dirname4(destination), { recursive: true });
  await writeFile4(destination, input.bytes);
  input.checksums.push(
    `${sha256Bytes(await readFile10(destination))}  ${input.path}`
  );
}
async function verifyChecksums(root, checksums) {
  for (const line of checksums) {
    const separator = line.indexOf("  ");
    const expected = line.slice(0, separator);
    const path = line.slice(separator + 2);
    if (sha256Bytes(await readFile10(join10(root, path))) !== expected) {
      throw new Error(`Packaged checksum failed for ${path}.`);
    }
  }
}
async function createCheatsheetReviewPackage(input) {
  const evidence = await loadCheatsheetEvidence({
    ...input,
    requireCanonicalTemplate: input.requireCanonicalTemplate ?? true
  });
  assertCheatsheetReleaseReady(evidence);
  try {
    await lstat5(input.destination);
    throw new Error("Review package destination already exists.");
  } catch (error) {
    if (error.code !== "ENOENT") throw error;
  }
  const parent = dirname4(input.destination);
  await mkdir4(parent, { recursive: true });
  const staging = join10(parent, `.cheatsheet-review-${randomUUID()}`);
  await mkdir4(staging);
  try {
    const checksums = [];
    const texName = basename3(evidence.manifest.artifact.releaseTex);
    const pdfName = basename3(evidence.manifest.artifact.releasePdf);
    await addFile({
      root: staging,
      path: texName,
      bytes: evidence.releaseBytes,
      checksums
    });
    await addFile({
      root: staging,
      path: pdfName,
      bytes: evidence.releasedPdf,
      checksums
    });
    await addFile({
      root: staging,
      path: "evidence/manifest.yaml",
      bytes: evidence.manifestBytes,
      checksums
    });
    await addFile({
      root: staging,
      path: "evidence/coverage.csv",
      bytes: evidence.coverageBytes,
      checksums
    });
    const authoringFiles = [];
    const sourceFiles = [];
    const sourceProvenance = [];
    for (const [index, source] of evidence.manifest.sources.entries()) {
      const bytes = await readFile10(
        await resolveModuleFile(input.moduleRoot, source.path)
      );
      if (sha256Bytes(bytes) !== source.sha256)
        throw new Error(`${source.path} changed before packaging.`);
      const packagedPath = `evidence/sources/${String(index + 1).padStart(4, "0")}/${basename3(source.path)}`;
      await addFile({ root: staging, path: packagedPath, bytes, checksums });
      sourceFiles.push(packagedPath);
      sourceProvenance.push({ ...source, packagedPath });
    }
    await addFile({
      root: staging,
      path: "evidence/source-provenance.json",
      bytes: `${JSON.stringify(sourceProvenance, null, 2)}
`,
      checksums
    });
    if (evidence.manifest.authoring.kind === "fragments") {
      for (const fragment of evidence.manifest.authoring.fragments) {
        const relativeFragment = fragment.path.slice(
          evidence.manifest.artifact.support.length + 1
        );
        const bundlePath = `authoring/${relativeFragment}`;
        const bytes = await readFile10(
          await resolveModuleFile(input.moduleRoot, fragment.path)
        );
        if (sha256Bytes(bytes) !== fragment.sha256) {
          throw new Error(
            `${fragment.path} no longer matches its declared SHA-256.`
          );
        }
        await addFile({
          root: staging,
          path: bundlePath,
          bytes,
          checksums
        });
        authoringFiles.push(bundlePath);
      }
    }
    const construction = constructionFor(evidence.manifest.authoring);
    if (construction !== void 0) {
      const packagedInputs = [];
      for (const [index, inputFile] of [
        construction.recipe,
        ...construction.inputs
      ].entries()) {
        const bytes = await readFile10(
          await resolveModuleFile(input.moduleRoot, inputFile.path)
        );
        if (sha256Bytes(bytes) !== inputFile.sha256)
          throw new Error(`${inputFile.path} changed before packaging.`);
        const packagedPath = `construction/${String(index).padStart(4, "0")}/${basename3(inputFile.path)}`;
        await addFile({ root: staging, path: packagedPath, bytes, checksums });
        authoringFiles.push(packagedPath);
        packagedInputs.push({
          ...inputFile,
          role: index === 0 ? "recipe" : "input",
          packagedPath
        });
      }
      const provenancePath = "evidence/construction-provenance.json";
      await addFile({
        root: staging,
        path: provenancePath,
        bytes: `${JSON.stringify({ ...construction, packagedInputs }, null, 2)}
`,
        checksums
      });
      authoringFiles.push(provenancePath);
    }
    const verification = await verifyPortableCheatsheetRelease({
      requireCanonicalTemplate: input.requireCanonicalTemplate ?? true,
      source: decodeCheatsheetText(
        await readFile10(join10(staging, texName)),
        texName
      ),
      releasedPdf: await readFile10(join10(staging, pdfName)),
      filename: texName,
      constraints: evidence.manifest.constraints,
      requiredLabels: evidence.coverage.flatMap(
        ({ artifactLocator }) => artifactLocator === void 0 ? [] : [artifactLocator]
      )
    });
    const verificationPath = "evidence/package-verification.json";
    await addFile({
      root: staging,
      path: verificationPath,
      bytes: `${JSON.stringify(verification, null, 2)}
`,
      checksums
    });
    checksums.sort();
    await writeFile4(
      join10(staging, "SHA256SUMS"),
      `${checksums.join("\n")}
`,
      "utf8"
    );
    await verifyChecksums(staging, checksums);
    await writeFile4(
      join10(staging, "README.md"),
      `# Cheatsheet review package

This exact package passed isolated compilation and release comparison. Recompile its single dependency-free top-level release source from this directory:

\`\`\`sh
latexmk -norc -pdf -interaction=nonstopmode -halt-on-error -no-shell-escape ./*.tex
\`\`\`

Exact cited source bytes and module-relative locators are packaged under \`evidence/sources/\` with \`evidence/source-provenance.json\`. Coverage completeness and mathematical correctness require semantic review. Review state is recorded in \`evidence/manifest.yaml\`; package verification is in \`${verificationPath}\`. A passed review names this package's exact PDF digest.
`,
      "utf8"
    );
    await publishCheatsheetPackage(staging, input.destination);
    await verifyChecksums(input.destination, checksums);
    await rm2(staging, { recursive: true, force: true });
    return {
      files: [
        texName,
        pdfName,
        "evidence/manifest.yaml",
        "evidence/coverage.csv",
        ...sourceFiles,
        "evidence/source-provenance.json",
        ...authoringFiles,
        verificationPath,
        "SHA256SUMS",
        "README.md",
        ".package-publication.json"
      ],
      checksums,
      verification
    };
  } catch (error) {
    await rm2(staging, { recursive: true, force: true });
    throw error;
  }
}

// src/cheatsheet/cli.ts
var usage = `Usage:
  cheatsheet-tool schema
  cheatsheet-tool template --mode dense|open-book
  cheatsheet-tool doctor
  cheatsheet-tool prepare --module-root <absolute-path> --module-code <code> --assessment <name>
  cheatsheet-tool audit --module-root <absolute-path> --manifest <module-relative-path> [--template canonical|historical]
  cheatsheet-tool fit --module-root <absolute-path> --manifest <module-relative-path> --measurements <json-path>
  cheatsheet-tool verify --module-root <absolute-path> --manifest <module-relative-path> [--evidence-directory <new-module-relative-support-directory>] [--template canonical|historical]
  cheatsheet-tool present-references --module-root <absolute-path> --source <module-relative-tex> --references <module-relative-json>
  cheatsheet-tool preservation --module-root <absolute-path> --manifest <module-relative-path> --baseline-tex <module-relative-path> --baseline-sha256 <digest> [--policy exact|preserve-existing]
  cheatsheet-tool regeneration-check --module-root <absolute-path> --manifest <module-relative-path> --candidate <scratch-module-relative-path> --construction <module-relative-json-path>
  cheatsheet-tool package-review --module-root <absolute-path> --manifest <module-relative-path> --destination <absolute-path> [--template canonical|historical]`;
var inputSchema = {
  runtime: {
    minimumNodeMajor: 24,
    requiredExecutables: cheatsheetExecutables,
    discovery: "PATH plus conventional bundled locations; ACADEMIC_OS_TOOL_PATH overrides discovery"
  },
  commands: {
    doctor: [],
    template: ["--mode"],
    prepare: ["--module-root", "--module-code", "--assessment"],
    audit: ["--module-root", "--manifest", "--template"],
    fit: ["--module-root", "--manifest", "--measurements"],
    verify: [
      "--module-root",
      "--manifest",
      "--evidence-directory",
      "--template"
    ],
    "present-references": ["--module-root", "--source", "--references"],
    preservation: [
      "--module-root",
      "--manifest",
      "--baseline-tex",
      "--baseline-sha256",
      "--policy"
    ],
    "regeneration-check": [
      "--module-root",
      "--manifest",
      "--candidate",
      "--construction"
    ],
    "package-review": [
      "--module-root",
      "--manifest",
      "--destination",
      "--template"
    ]
  },
  canonicalTemplate: canonicalTemplateIdentity,
  canonicalContent: {
    roles: canonicalHighlightRoles,
    commands: canonicalContentCommands,
    environments: canonicalContentEnvironments
  },
  manifest: {
    format: "YAML",
    schemaVersion: 1,
    requiredTopLevel: [
      "schema_version",
      "artifact",
      "authoring",
      "constraints",
      "sources",
      "coverage",
      "release"
    ],
    sourceAuthorities: cheatsheetAuthorities,
    layouts: {
      mode: cheatsheetLayouts,
      pages: ["exact", "maximum", "unlimited"],
      openBook: { columns: 2, bodyPt: 8 }
    },
    releaseReview: {
      status: ["unreviewed", "pending", "passed"],
      passedReviewDigestKey: "reviewed_pdf_sha256"
    }
  },
  coverage: {
    format: "CSV",
    exactHeader: cheatsheetCoverageHeader
  },
  measurements: cheatsheetMeasurementSchema
};
async function doctor() {
  const run3 = promisify4(execFile4);
  const executables = await Promise.all(
    cheatsheetExecutables.map(async (name) => {
      const path = findCheatsheetExecutable(name);
      if (path === void 0) return { name, status: "missing" };
      try {
        const arguments_ = name === "latexmk" ? ["-norc", "-version"] : name === "kpsewhich" ? ["--version"] : ["-v"];
        const result = await run3(path, arguments_, {
          encoding: "utf8",
          timeout: 15e3,
          env: { ...process.env, PATH: cheatsheetExecutablePath() }
        });
        return {
          name,
          path,
          status: "available",
          version: `${result.stdout}${result.stderr}`.trim().slice(0, 4096)
        };
      } catch (error) {
        return {
          name,
          path,
          status: "failed",
          error: error instanceof Error ? error.message : String(error)
        };
      }
    })
  );
  const nodeReady = Number(process.versions.node.split(".")[0]) >= inputSchema.runtime.minimumNodeMajor;
  const node = {
    executable: process.execPath,
    version: process.version,
    minimumMajor: inputSchema.runtime.minimumNodeMajor,
    status: nodeReady ? "available" : "unsupported"
  };
  const ready = nodeReady && executables.every(({ status }) => status === "available");
  process.stdout.write(
    `${JSON.stringify({ schemaVersion: 1, status: ready ? "ready" : "incomplete", entrypointSha256: sha256Bytes(await readFile11(fileURLToPath(import.meta.url))), node, executables }, null, 2)}
`
  );
  if (!ready) process.exitCode = 2;
}
function flags(arguments_) {
  const parsed = /* @__PURE__ */ new Map();
  for (let index = 0; index < arguments_.length; index += 2) {
    const flag = arguments_[index];
    const value = arguments_[index + 1];
    if (flag === void 0 || !flag.startsWith("--") || value === void 0) {
      throw new Error(usage);
    }
    if (parsed.has(flag)) throw new Error(`Duplicate ${flag}.`);
    parsed.set(flag, value);
  }
  return parsed;
}
function requiredFlag(parsed, name) {
  const value = parsed.get(name);
  if (value === void 0) throw new Error(`Missing ${name}.
${usage}`);
  return value;
}
async function main() {
  const [operation, ...rest] = process.argv.slice(2);
  if (operation === "schema" && rest.length === 0) {
    process.stdout.write(
      `${JSON.stringify({ ...inputSchema, entrypointSha256: sha256Bytes(await readFile11(fileURLToPath(import.meta.url))) }, null, 2)}
`
    );
    return;
  }
  if (operation === "doctor" && rest.length === 0) {
    await doctor();
    return;
  }
  if (operation !== "template" && operation !== "prepare" && operation !== "audit" && operation !== "fit" && operation !== "verify" && operation !== "present-references" && operation !== "preservation" && operation !== "regeneration-check" && operation !== "package-review") {
    throw new Error(usage);
  }
  const parsed = flags(rest);
  const allowed = inputSchema.commands[operation];
  for (const flag of parsed.keys()) {
    if (!allowed.includes(flag))
      throw new Error(`Unknown ${flag}.`);
  }
  if (operation === "template") {
    const mode = requiredFlag(parsed, "--mode");
    if (mode !== "dense" && mode !== "open-book")
      throw new Error("Template mode must be dense or open-book.");
    process.stdout.write(renderCanonicalCheatsheetTemplate(mode));
    return;
  }
  const selectedTemplate = parsed.get("--template");
  if (selectedTemplate !== void 0 && selectedTemplate !== "canonical" && selectedTemplate !== "historical")
    throw new Error(
      "--template must be canonical or historical. Historical is for unchanged prior releases."
    );
  const requireCanonicalTemplate = selectedTemplate === "canonical" || selectedTemplate !== "historical" && (operation === "verify" || operation === "package-review");
  const moduleRoot = requiredFlag(parsed, "--module-root");
  if (operation === "prepare") {
    const result2 = await prepareCheatsheet({
      moduleRoot,
      moduleCode: requiredFlag(parsed, "--module-code"),
      assessment: requiredFlag(parsed, "--assessment")
    });
    process.stdout.write(`${JSON.stringify(result2, null, 2)}
`);
    if (result2.status === "needs-choice") process.exitCode = 2;
    return;
  }
  if (operation === "present-references") {
    const source = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--source")
    );
    const references2 = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--references")
    );
    const result2 = formatCheatsheetReferences({
      source: source.text,
      references: parseCheatsheetReferences(JSON.parse(references2.text))
    });
    process.stdout.write(
      `${JSON.stringify({ ...result2, sourceSha256: source.sha256, referencesSha256: references2.sha256, candidateSha256: sha256Bytes(Buffer.from(result2.source, "utf8")), published: false }, null, 2)}
`
    );
    return;
  }
  const manifestPath = requiredFlag(parsed, "--manifest");
  if (operation === "package-review") {
    const result2 = await createCheatsheetReviewPackage({
      moduleRoot,
      manifestPath,
      destination: requiredFlag(parsed, "--destination"),
      requireCanonicalTemplate
    });
    process.stdout.write(`${JSON.stringify(result2, null, 2)}
`);
    return;
  }
  if (operation === "fit") {
    const result2 = await fitCheatsheetRelease({
      moduleRoot,
      manifestPath,
      measurementsPath: requiredFlag(parsed, "--measurements")
    });
    process.stdout.write(`${JSON.stringify(result2, null, 2)}
`);
    if (result2.kind === "blocked" || result2.kind === "user-choice")
      process.exitCode = 2;
    return;
  }
  if (operation === "regeneration-check") {
    const manifestDocument = await readCheatsheetModuleText(
      moduleRoot,
      manifestPath
    );
    const manifest = parseCheatsheetManifest(manifestDocument.text);
    if (manifestPath !== `${manifest.artifact.support}/manifest.yaml`)
      throw new Error(
        "Regeneration manifest must be the selected artifact support manifest."
      );
    if (manifest.authoring.kind !== "self-contained")
      throw new Error(
        "Staged transformed regeneration applies to self-contained authority."
      );
    if (manifest.release.texSha256 !== manifest.authoring.sha256)
      throw new Error(
        "Regeneration base TeX digest disagrees with its authoring authority."
      );
    const receipt = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--construction")
    );
    const result2 = await checkCheatsheetRegenerationCandidate({
      moduleRoot,
      authoring: manifest.authoring,
      candidatePath: requiredFlag(parsed, "--candidate"),
      construction: parseCheatsheetConstruction(JSON.parse(receipt.text))
    });
    process.stdout.write(
      `${JSON.stringify({ ...result2, scope: "Staged candidate and current authoritative TeX only; full audit and verification are required after promotion." }, null, 2)}
`
    );
    return;
  }
  const evidence = await loadCheatsheetEvidence({
    moduleRoot,
    manifestPath,
    requireCanonicalTemplate
  });
  if (operation === "preservation") {
    const baseline = await readCheatsheetModuleText(
      moduleRoot,
      requiredFlag(parsed, "--baseline-tex")
    );
    if (baseline.sha256 !== requiredFlag(parsed, "--baseline-sha256"))
      throw new Error(
        "Typography baseline no longer matches its frozen SHA-256."
      );
    const policy = parsed.get("--policy") ?? "exact";
    if (policy !== "exact" && policy !== "preserve-existing")
      throw new Error(
        "Preservation policy must be exact or preserve-existing."
      );
    const result2 = assertCheatsheetMathematicsPreserved({
      baseline: baseline.text,
      candidate: evidence.releaseSource,
      policy
    });
    process.stdout.write(
      `${JSON.stringify({ ...result2, baselineTexSha256: baseline.sha256, candidateTexSha256: sha256Bytes(evidence.releaseBytes), pdfSha256: evidence.manifest.release.pdfSha256 }, null, 2)}
`
    );
    return;
  }
  if (operation === "audit") {
    process.stdout.write(
      `${JSON.stringify(
        {
          artifact: evidence.manifest.artifact.id,
          template: {
            status: assertCanonicalCheatsheetTemplate({
              source: evidence.releaseSource,
              constraints: evidence.manifest.constraints
            }),
            ...evidence.releaseSource.includes(
              "ACADEMIC-OS-CANONICAL-TEMPLATE"
            ) ? canonicalTemplateIdentity : {}
          },
          coverageItems: evidence.coverage.length,
          texSha256: evidence.manifest.release.texSha256,
          pdfSha256: evidence.manifest.release.pdfSha256,
          review: evidence.manifest.release.review,
          completenessInventory: {
            status: evidence.manifest.sources.every(
              (source) => source.requiredLocators !== void 0
            ) ? "declared-bounded" : evidence.manifest.sources.some(
              (source) => source.requiredLocators !== void 0
            ) ? "partly-declared" : "undeclared",
            sourceIds: evidence.manifest.sources.filter((source) => source.requiredLocators !== void 0).map(({ id }) => id),
            scope: "Declared inventory only; original-source completeness requires independent review."
          }
        },
        null,
        2
      )}
`
    );
    return;
  }
  assertCheatsheetReleaseReady(evidence);
  const evidenceDirectory = parsed.get("--evidence-directory");
  if (evidenceDirectory !== void 0 && (!evidenceDirectory.startsWith(`${evidence.manifest.artifact.support}/`) || evidenceDirectory.includes("\\") || evidenceDirectory.split("/").some((part) => ["", ".", ".."].includes(part)))) {
    throw new Error(
      "--evidence-directory must be a normalized new directory beneath artifact.support."
    );
  }
  const result = await verifyPortableCheatsheetRelease({
    requireCanonicalTemplate,
    source: evidence.releaseSource,
    releasedPdf: evidence.releasedPdf,
    filename: evidence.manifest.artifact.releaseTex,
    constraints: evidence.manifest.constraints,
    requiredLabels: evidence.coverage.flatMap(
      ({ artifactLocator }) => artifactLocator === void 0 ? [] : [artifactLocator]
    ),
    ...evidenceDirectory === void 0 ? {} : {
      evidenceDestination: await resolveNewModuleDirectory(
        moduleRoot,
        evidenceDirectory
      )
    }
  });
  if (evidenceDirectory !== void 0 && result.buildEvidence !== void 0) {
    result.buildEvidence = rebaseCheatsheetBuildEvidence(
      result.buildEvidence,
      evidenceDirectory
    );
  }
  process.stdout.write(`${JSON.stringify(result, null, 2)}
`);
}
try {
  await main();
} catch (error) {
  const message = error instanceof Error ? error.message : String(error);
  process.stdout.write(
    `${JSON.stringify({ schemaVersion: 1, status: "failed", error: { code: "cheatsheet-operation-failed", message } })}
`
  );
  process.exitCode = 1;
}
