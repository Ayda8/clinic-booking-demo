const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const html = fs.readFileSync(path.join(__dirname, '../index.html'), 'utf8');
class Element {
  constructor() { this.children = []; this.events = {}; this.hidden = false; this.disabled = false; }
  setAttribute(name,value) { this[name]=value; }
  removeAttribute(name) { delete this[name]; }
  classList = { toggle() {} };
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = items; }
  addEventListener(type, cb) { this.events[type] = cb; }
  emit(type, target = {}) { this.events[type]({ target, preventDefault() {} }); }
  focus() { this.focused = true; }
  reset() {}
  querySelector() { return this.children[0].children[0]; }
}
const setup = () => {
  const elements = Object.fromEntries([...html.matchAll(/<([a-z]+)[^>]*\sid="([^"]+)"[^>]*>/g)].map(([tag, markup, id]) => {
     const node = new Element();
     node.hidden = /\s+hidden(?=\s|>)/.test(tag);
     node.disabled = /\s+disabled(?=\s|>)/.test(tag);
     return [id, node];
  }));
  vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/booking.js'), 'utf8'), {
    document: { getElementById: id => elements[id], createElement: () => new Element(), querySelectorAll: () => [new Element(), new Element(), new Element()] },
    Date, Intl,
  });
  return elements;
};
test('requires a valid time and resets after changing the day', () => {
  const el=setup();
  assert.equal(el.days.children.length,4);
  assert(el.reserve.disabled);
  el.days.emit('change',{value:'0'});
  assert.equal(el['time-field'].hidden,false);
  el.times.emit('change',{value:'09:20'});
  assert.match(el.summary.textContent,/۰۹:۲۰/);
  assert.equal(el.reserve.disabled,false);
  el.days.emit('change',{value:'1'});
  assert(el.reserve.disabled);
  assert.equal(el.times.children[0].children[0].value,'15:00');
  el.times.emit('change',{value:'09:20'});
  el['booking-form'].emit('submit');
  assert(el.confirmation.hidden);
});
test('confirms, focuses confirmation, and returns to a clean booking form', () => {
  const el=setup();
  el.days.emit('change',{value:'1'});
  el.times.emit('change',{value:'15:00'});
  el['booking-form'].emit('submit');
  assert(el['booking-form'].hidden);
  assert.equal(el.confirmation.hidden,false);
  assert(el.confirmation.focused);
  assert.match(el.receipt.textContent,/۱۵:۰۰/);
  el.reset.emit('click');
  assert(el.confirmation.hidden);
  assert.equal(el['empty-times'].hidden,false);
  assert(el.reserve.disabled);
  assert.equal(el['booking-form'].hidden,false);
  assert(el.days.children[0].children[0].focused);
});
