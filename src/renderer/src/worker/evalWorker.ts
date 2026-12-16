import type { RequestMessageData, ResponseMessageData } from './eval';


// https://stackoverflow.com/a/10796616/6519037
// https://github.com/Zirak/SO-ChatBot/blob/master/source/eval.js
// https://github.com/Zirak/SO-ChatBot/blob/master/source/codeWorker.js

// `this` doesn't seem to work when transpiling, so use globalThis instead
// https://developer.mozilla.org/en-US/docs/Web/JavaScript/Reference/Global_Objects/globalThis
const myGlobal = globalThis;


const wl = {
  self: 1,
  onmessage: 1,
  postMessage: 1,
  global: 1,
  wl: 1,
  eval: 1,
  Array: 1,
  Boolean: 1,
  Date: 1,
  Function: 1,
  Number: 1,
  Object: 1,
  RegExp: 1,
  String: 1,
  Error: 1,
  EvalError: 1,
  RangeError: 1,
  ReferenceError: 1,
  SyntaxError: 1,
  TypeError: 1,
  URIError: 1,
  decodeURI: 1,
  decodeURIComponent: 1,
  encodeURI: 1,
  encodeURIComponent: 1,
  isFinite: 1,
  isNaN: 1,
  parseFloat: 1,
  parseInt: 1,
  Infinity: 1,
  JSON: 1,
  Math: 1,
  NaN: 1,
  undefined: 1,

  // harmless utilities (no I/O) from `WorkerGlobalScope`, which templates and expressions may use
  atob: 1,
  btoa: 1,
  crypto: 1,
  structuredClone: 1,
  performance: 1,

  // Chrome errors if you attempt to write over either of these properties, so put them in the whitelist
  // https://github.com/owl-factory/lantern/blob/addda28034d5d30a7ea720646aa56fefa8f05cf4/archive/src/nodes/sandbox/workers/sandboxed-code.worker.ts#L47
  TEMPORARY: 1,
  PERSISTENT: 1,
};

// Block everything that is not whitelisted, on the global object and on its whole prototype chain:
// e.g. `fetch`, `importScripts` and `setTimeout` are not on the global object or its prototype, but on `WorkerGlobalScope.prototype`, one level further up
for (let obj: object | null = myGlobal; obj != null && obj !== Object.prototype; obj = Object.getPrototypeOf(obj) as object | null) {
  const target = obj;
  Object.getOwnPropertyNames(target).forEach((prop) => {
    if (!Object.hasOwn(wl, prop)) {
      Object.defineProperty(target, prop, {
        get() {
          // eslint-disable-next-line no-throw-literal, @typescript-eslint/only-throw-error
          throw `Security Exception: cannot access ${prop}`;
        },
        configurable: false,
      });
    }
  });
}

// Array(5000000000).join("adasdadadasd") instantly crashing some browser tabs
// eslint-disable-next-line no-extend-native
Object.defineProperty(Array.prototype, 'join', {
  writable: false,
  configurable: false,
  enumerable: false,
  // eslint-disable-next-line @stylistic/wrap-iife, func-names
  value: function (old) {
    // eslint-disable-next-line func-names
    return function (arg?: unknown[]) {
      // @ts-expect-error dunno how to fix
      // eslint-disable-next-line unicorn-js/no-this-outside-of-class -- TODO fix (new rule in @mifi/lint-config)
      if (this.length > 500 || (arg && arg.length > 500)) {
        // eslint-disable-next-line no-throw-literal, @typescript-eslint/only-throw-error
        throw 'Exception: too many items';
      }

      // @ts-expect-error dunno how to fix
      // eslint-disable-next-line unicorn/prefer-reflect-apply, prefer-rest-params, unicorn-js/no-this-outside-of-class -- TODO fix (new rule in @mifi/lint-config)
      return old.apply(this, arguments);
    };
  }(Array.prototype.join),
});


// eslint-disable-next-line @stylistic/wrap-iife, func-names, unicorn-js/prefer-block-statement-over-iife -- TODO fix (new rule in @mifi/lint-config)
(function () {
  onmessage = (event: MessageEvent<RequestMessageData>) => {
    'use strict';

    const { code, id, context: contextStr } = event.data;
    const context = { ...JSON.parse(contextStr) };

    try {
      // https://stackoverflow.com/questions/8403108/calling-eval-in-particular-context
      // eslint-disable-next-line unicorn/new-for-builtins, no-new-func, @typescript-eslint/no-implied-eval
      const result = Function(`\nwith (this) { return (${code}); }`).call(context);
      postMessage({ id, data: result } satisfies ResponseMessageData);
    } catch (e) {
      postMessage({ id, error: `${e}` } satisfies ResponseMessageData);
    }
  };
})();
