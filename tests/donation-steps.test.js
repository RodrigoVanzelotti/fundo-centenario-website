const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const crypto = require('node:crypto').webcrypto;

const html = fs.readFileSync('frontend/como-apoiar/index.html', 'utf8');
assert.match(html, /id="paymentStage" hidden/);
assert(!html.includes("data-progress"));
assert(!html.includes('??'));
assert(html.indexOf('id="customAmount"') < html.indexOf('id="donorName"'));
assert(html.indexOf('name="program"') < html.indexOf('id="donorName"'));

async function check(method, missingReturnSession = false, optionsFailure = false, restoreLocal = false, failedPayment = false) {
  const nodes = new Map();
  const node = (selector) => {
    if (!nodes.has(selector)) nodes.set(selector, {
      value: '', hidden: false, disabled: false, checked: false,
      dataset: {}, validity: { badInput: false, valid: true }, listeners: {},
      classList: { toggle() {}, remove() {}, add() {} },
      addEventListener(type, callback) { this.listeners[type] = callback; },
      querySelector(selector) {
        if (selector === 'input') return this.radio;
        if (selector.startsWith("input[name='method']")) {
          return radios.find(radio => !radio.disabled && (!selector.includes(':checked') || radio.checked));
        }
        return node('#submit');
      },
      reportValidity() { return true; },
      setAttribute() {}, removeAttribute() {}, focus() {},
    });
    return nodes.get(selector);
  };
  const form = node('#donationQuestionnaire');
  const radios = ['pix', 'card', 'boleto'].map(value => ({ value, disabled: false, checked: value === (method === 'card_recurring' ? 'card' : method) }));
  const methodOptions = radios.map(radio => ({ ...node(`option-${radio.value}`), radio }));
  form.elements = { method: { get value() { return radios.find(radio => radio.checked && !radio.disabled)?.value || ''; } }, program: { value: 'geral' } };
  node('#monthlyFrequency').checked = method === 'card_recurring';
  node('#anonymousDonation').checked = method === 'card_recurring';
  node('#restartContribution').hidden = true;
  node('#paymentStage').hidden = node('#successStage').hidden = true;
  node('#donorName').value = 'Test Donor';
  node('#donorCourse').value = 'Engenharia Civil';
  if (method === 'card_recurring') {
    node('#graduationYear').value = '2020';
    node('#graduationInstitution').value = ' Instituição de Teste ';
  }
  node('#donorEmail').value = 'test@example.com';
  node('#donorCpf').value = '52998224725';
  node('#formStatus').textContent = 'Stale error';
  const requests = [];
  const timers = [];
  const windowListeners = {};
  let restoredUrl = null;
  let status = 'pending';
  let failFinalize = false;
  let persisted = true;
  let clearedTimers = 0;
  let failIntent = true;
  vm.runInNewContext(fs.readFileSync('frontend/assets/js/donation.js', 'utf8'), {
    crypto,
    document: { querySelector: node, querySelectorAll: selector => selector === '#paymentMethodOptions .payment-method-option' ? methodOptions : [], hidden: false },
    window: {
      location: { href: `https://example.com/como-apoiar/${missingReturnSession ? '?donation_id=old&keep=1#contribuir' : ''}`, assign(url) { requests.push({ redirect: url }); } },
      addEventListener(type, callback) { windowListeners[type] = callback; },
      scrollTo() {}, setInterval(callback) { timers.push(callback); return 1; }, clearInterval() { clearedTimers++; },
    },
    sessionStorage: {
      getItem() { return restoreLocal ? JSON.stringify({ donation_id: 'test', status_token: 'token',
        donor: { name: 'Test Donor' }, payment: { method, amount_cents: 25000,
          redirect_url: 'https://checkout.stripe.com/c/pay/test' } }) : null; },
      setItem() {}, removeItem() {},
    },
    history: { replaceState(state, title, url) { restoredUrl = url; } }, URL, Intl, setTimeout(callback) { callback(); },
    async fetch(url, options) {
      requests.push({ url, options });
      if (url.endsWith('/options')) return { ok: !optionsFailure, json: async () => ({ methods: ['pix', 'card', 'card_recurring', 'boleto'] }) };
      if (url.endsWith('/intents') && failIntent) return { ok: false, json: async () => ({ detail: 'Try again' }) };
      if (url.endsWith('/finalize') && failFinalize) return { ok: false, json: async () => ({ detail: 'Temporary finalize failure' }) };
      return { ok: true, json: async () => ({
        donation_id: 'test', status_token: 'token', method, amount_cents: 25000,
        program_label: 'General', status, persisted: status === 'paid' && persisted,
        redirect_url: 'https://checkout.stripe.com/c/pay/test',
      }) };
    },
  });
  // Options are fetched asynchronously before the form can create a payment.
  await new Promise(resolve => setImmediate(resolve));
  if (restoreLocal) {
    assert.equal(node('#paymentStage').hidden, false);
    assert(requests.some(request => request.url?.endsWith('/status')));
    assert(!requests.some(request => request.url?.endsWith('/intents')));
    assert(!requests.some(request => request.redirect)); // Reload must not force another PSP redirect.
    assert.equal(node('#redirectButton').href, 'https://checkout.stripe.com/c/pay/test');
    return;
  }
  if (optionsFailure) {
    assert.equal(node('#submit').disabled, true);
    assert.equal(node('#formStatus').hidden, false);
    await form.listeners.submit({ preventDefault() {} });
    assert(!requests.some(request => request.url?.endsWith('/intents')));
    return;
  }
  assert.equal(node('#monthlyOption').hidden, false);
  assert.equal(node('#donationTotal').textContent, method === 'card_recurring' ? 'R$\u00a0100,00 por mês' : 'R$\u00a0100,00');
  assert.equal(methodOptions.find(option => option.radio.value === 'boleto').hidden, false);
  const intentRequests = () => requests.filter(request => request.url?.endsWith('/intents'));
  if (missingReturnSession) {
    assert.equal(node('#formStatus').hidden, false);
    assert.equal(restoredUrl, '/como-apoiar/?keep=1#contribuir');
  } else {
    assert.equal(node('#formStatus').hidden, true);
    assert.equal(node('#formStatus').textContent, '');
  }
  const submit = () => form.listeners.submit({ preventDefault() {} });
  node('#customAmount').value = '-5';
  node('#customAmount').reportValidity = () => false;
  await submit();
  assert.equal(node('#paymentStage').hidden, true);
  assert.equal(intentRequests().length, 0);
  for (const type of ['input', 'change', 'click', 'reset']) {
    assert.equal(node('#formStatus').hidden, false);
    form.listeners[type]({ target: {} });
    assert.equal(node('#formStatus').hidden, true);
    assert.equal(node('#formStatus').textContent, '');
    await submit(); // An invalid submission still displays a fresh error.
  }
  windowListeners.pageshow({ persisted: true });
  assert.equal(node('#formStatus').hidden, true);
  node('#customAmount').value = '1000000';
  node('#customAmount').reportValidity = () => true;
  await submit();
  assert.equal(node('#paymentStage').hidden, true);
  assert.equal(intentRequests().length, 0);
  node('#customAmount').value = '250';
  node('#customAmount').reportValidity = () => true;
  form.reportValidity = () => false;
  await submit();
  assert.equal(intentRequests().length, 0);
  form.reportValidity = () => true;
  const taxIdInput = node('#donorCpf');
  taxIdInput.setSelectionRange = (start) => { taxIdInput.selectionStart = start; };
  const enterTaxId = (value, cursor = value.length) => {
    taxIdInput.value = value;
    taxIdInput.selectionStart = cursor;
    taxIdInput.listeners.input({ target: taxIdInput });
  };
  if (method === 'pix') {
    enterTaxId('5299822');
    assert.equal(taxIdInput.value, '529.982.2');
    enterTaxId('11222333000');
    assert.equal(taxIdInput.value, '112.223.330-00');
    enterTaxId('112.223.330-001');
    assert.equal(taxIdInput.value, '11.222.333/0001');
    enterTaxId('11.222.333/000');
    assert.equal(taxIdInput.value, '112.223.330-00');
    enterTaxId('12abc34501de3599');
    assert.equal(taxIdInput.value, '12.ABC.345/01DE-35');
    enterTaxId('112.223.330-00', 3);
    enterTaxId('1129.223.330-00', 4);
    assert.equal(taxIdInput.value, '11.292.233/3000');
    assert.equal(taxIdInput.selectionStart, 5);
  }
  node('#donorCpf').value = '11111111111';
  await submit();
  assert.equal(intentRequests().length, 0);
  node('#donorCpf').value = '12.ABC.345/01DE-36';
  await submit();
  assert.equal(intentRequests().length, 0);
  const taxIds = { pix: '529.982.247-25', card: '11.222.333/0001-81', card_recurring: '12.abc.345/01de-35', boleto: '52998224725' };
  enterTaxId(taxIds[method]);
  await submit();
  assert.equal(node('#paymentStage').hidden, true);
  assert.equal(node('#submit').disabled, false);
  failIntent = false;
  const creating = submit();
  await submit(); // Double submission must not create another intent.
  await creating;
  assert.equal(requests.filter(r => r.url?.endsWith('/intents')).length, 2);
  assert.equal(intentRequests()[0].options.headers['X-Idempotency-Key'], intentRequests()[1].options.headers['X-Idempotency-Key']);
  const payload = JSON.parse(requests.findLast(r => r.url?.endsWith('/intents')).options.body);
  assert.equal(payload.amount_cents, 25000);
  assert.equal(payload.method, method);
  assert.equal(payload.donor.cpf, taxIds[method].replace(/[./-]/g, '').toUpperCase());
  assert.equal(payload.donor.anonymous, method === 'card_recurring');
  assert.equal(payload.donor.engineering_course, 'Engenharia Civil');
  assert.equal(payload.donor.graduation_year, method === 'card_recurring' ? 2020 : null);
  assert.equal(payload.donor.graduation_institution, method === 'card_recurring' ? 'Instituição de Teste' : null);
  assert.equal(node('#paymentStage').hidden, false);
  assert.equal(node('#successStage').hidden, true);
  assert.equal(requests.some(r => r.redirect === 'https://checkout.stripe.com/c/pay/test'), method !== 'boleto');
  if (method === 'boleto') {
    assert.equal(node('#redirectButton').target, '_blank');
    await new Promise(resolve => setImmediate(resolve));
    status = 'awaiting_boleto';
    await timers[0]();
    assert.equal(node('#redirectPaymentView').hidden, true);
    assert.equal(node('#successStage').hidden, true);
  }
  await new Promise(resolve => setImmediate(resolve));
  if (failedPayment) {
    status = 'failed';
    await timers[0]();
    assert.equal(node('#restartContribution').hidden, false);
    assert.equal(node('#redirectPaymentView').hidden, true);
    assert.equal(node('#successStage').hidden, true);
    node('#restartContribution').listeners.click();
    assert.equal(node('#restartContribution').hidden, true);
    assert.equal(node('#paymentStage').hidden, true);
    assert.equal(node('#detailsStage').hidden, false);
    assert.equal(node('#donorName').value, 'Test Donor');
    return;
  }
  status = 'paid';
  persisted = false;
  failFinalize = true;
  const previouslyCleared = clearedTimers;
  await timers[0]();
  assert.equal(node('#successStage').hidden, true);
  assert.equal(clearedTimers, previouslyCleared); // Failed finalization must keep polling active.
  failFinalize = false;
  await timers[0]();
  assert.equal(node('#successStage').hidden, false);
}

(async () => {
  for (const method of ['pix', 'card', 'card_recurring', 'boleto']) await check(method);
  await check('pix', true);
  await check('card_recurring', false, true);
  await check('pix', false, false, true);
  await check('card_recurring', false, false, true);
  await check('pix', false, false, false, true);
  console.log('donation form: ok');
})().catch(error => { console.error(error); process.exitCode = 1; });
