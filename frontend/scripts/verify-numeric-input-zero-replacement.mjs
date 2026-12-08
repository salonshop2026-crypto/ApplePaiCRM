import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const ts = require('typescript');
const source = fs.readFileSync(new URL('../src/components/ui/input.tsx', import.meta.url), 'utf8');
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.React, esModuleInterop: true },
}).outputText;
const exports = {};
const React = {
  createElement: (type, props) => ({ type, props }),
  forwardRef: render => render,
};

vm.runInNewContext(compiled, {
  exports,
  require: name => name === 'react' ? React : { cn: (...values) => values.filter(Boolean).join(' ') },
});

let selections = 0;
const numeric = exports.Input({ type: 'number', value: 0 }, null);
numeric.props.onFocus({ currentTarget: { value: '0', select: () => { selections += 1; } }, defaultPrevented: false });
numeric.props.onClick({ currentTarget: { value: '0.00', select: () => { selections += 1; } }, defaultPrevented: false });
assert.equal(selections, 2, 'Zero-valued numeric inputs select their contents for keyboard and touch entry');

const nonZero = exports.Input({ type: 'number', value: 12 }, null);
nonZero.props.onFocus({ currentTarget: { value: '12', select: () => { selections += 1; } }, defaultPrevented: false });
const text = exports.Input({ type: 'text', value: '0' }, null);
text.props.onFocus({ currentTarget: { value: '0', select: () => { selections += 1; } }, defaultPrevented: false });
assert.equal(selections, 2, 'Non-zero numeric and ordinary text inputs retain normal cursor behavior');

let callerFocus = 0;
const composed = exports.Input({ type: 'number', value: 0, onFocus: () => { callerFocus += 1; } }, null);
composed.props.onFocus({ currentTarget: { value: '0', select: () => { selections += 1; } }, defaultPrevented: false });
assert.equal(callerFocus, 1, 'Existing field focus handlers are preserved');
assert.equal(selections, 3);

console.log('Numeric input zero replacement checks passed: zero selects on focus/tap without changing non-zero or text fields.');
