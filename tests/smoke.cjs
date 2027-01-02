const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const html = read('index.html');
const script = html.split('<script>')[1]?.split('</script>')[0];
assert.ok(script && html.includes('<style>'));
assert.doesNotMatch(html, /<(script|link)\b[^>]*(src|href)=/i);
for (const id of ['editor','query','limitDialog','paper','fullscreen']) {
  assert.ok(html.includes('id="' + id + '"'), id);
}

// Small, in-memory stand-ins for the DOM and the drawing context.
const noop = () => {};
const context = new Proxy({
  measureText: text => ({ width: String(text).length * 7 })
}, { get: (obj, name) => obj[name] ?? noop });

function element() {
  return {
    value: '', children: [], style: { setProperty: noop },
    firstChild: { style: {} }, lastChild: {},
    append(child) { this.children.push(child); },
    replaceChildren(...children) { this.children = children; },
    set innerHTML(value) { this.children = [element(), element(), element(), element()]; },
    getContext: () => context, clientWidth: 903, clientHeight: 621,
    addEventListener: noop, insertBefore: noop, setAttribute: noop,
    select: noop, click: noop, close: noop
  };
}

let resize;
const elements = new Map();
const sandbox = {
  document: {
    documentElement: { classList: { toggle: noop } },
    querySelector(selector) {
      if (!elements.has(selector)) elements.set(selector, element());
      return elements.get(selector);
    },
    querySelectorAll: () => [], createElement: element, addEventListener: noop
  },
  window: { addEventListener: noop }, devicePixelRatio: 1, Option: function () {},
  ResizeObserver: class { constructor(callback) { resize = callback; } observe() {} }
};
vm.createContext(sandbox);
const run = code => vm.runInContext(code, sandbox, { timeout: 5000 });
run(script);
resize();
assert.equal(run('active.size'), 0, 'Open with an empty canvas');
assert.equal(run('visible.size'), 0);
assert.equal(run('pins.length'), 0);
assert.equal(run("$('#lookup').disabled"), true);


const { parse, differentiate, estimate, active, add, update, $, pins, guides } =
  run('({parse, differentiate, estimate, active, add, update, $, pins, guides})');
function near(actual, expected) {
  assert.ok(Math.abs(actual - expected) < 1e-7, actual + ' != ' + expected);
}

near(parse('2x+1')(3), 7);
near(parse('-x^2')(-2), -4);
near(parse('cot(π/4)')(0), 1);
near(parse('arcsin(x)')(1), Math.PI / 2);
assert.throws(() => parse('sin('));
near(differentiate(parse('sin(x^2)').tree, 2)[1], 4 * Math.cos(4));
near(estimate(parse('(1-cos(x))/x^2'), 0, 1, false), 0.5);
near(estimate(parse('(1+1/x)^x'), 0, 1, true), Math.E);
assert.equal(estimate(parse('1/x'), 0, -1, false), -Infinity);

active.clear();
add('cot(x)', '#1376bf');
update();
assert.ok(run('guides.some(g => Math.abs(g.x) < 1e-8)'));
active.clear();
add('x^2', '#1376bf');
update();
$('#known').value = 'y';
$('#which').value = 'x^2';
$('#given').value = '4';
$('#queryForm').onsubmit({ preventDefault: noop });
assert.equal($('#found').children.length, 2);
$('#found').children[0].onclick();
near(run('pins[0].x'), -2);
near(run('pins[0].y'), 4);
console.log('Function Plotter smoke tests passed.');

run('reset()');
for (const [,key,color] of run('curveSamples')) {
  active.clear();
  add(key,color);
  update();
  const curve=active.get(key);
  assert.ok(curve.segs.length>50,key);
  assert.ok(run('curveSolutions([...active.values()][0], true, 0)').length>=1,key);
}
active.clear();
add('x^2+y^2=4','#abcabc');
update();
const circle=active.get('x^2+y^2=4');
const ys=run('curveSolutions([...active.values()][0],true,0)');
assert.equal(ys.length,2);
near(ys[0].y,-2);
near(ys[1].y,2);
near(run("readCurve('r=1-sin(theta)').at(3*Math.PI/2)[1]"),-2);
near(run("readCurve('x=cos(t);y=sin(t)').at(0)[0]"),1);
console.log('Advanced curves passed.');
