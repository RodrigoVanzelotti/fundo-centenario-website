const fs = require('fs');
const assert = require('assert');

const html = fs.readFileSync('frontend/como-apoiar/index.html', 'utf8');
const js = fs.readFileSync('frontend/assets/js/donation.js', 'utf8');

for (const label of [
  'Nome completo',
  'E-mail',
  'CPF/CNPJ',
  'Edital de projetos',
  'Programa de Bolsas de Permanência',
  'Programa de Desenvolvimento e Inserção Profissional',
  'Contribuição geral',
  'Pix',
  'Cartão de crédito',
  'Continuar doando mensalmente',
  'Não divulgar meu nome publicamente',
  'Ano de Formação (opcional)',
  'Instituição de Formação (opcional)',
  'Boleto bancário',
  'Curso de Engenharia (opcional)',
]) {
  assert(html.includes(label), `Missing UI label: ${label}`);
}

assert.match(html, /name="program" value="geral" checked/);
assert(html.indexOf('value="geral" checked') < html.indexOf('value="edital-projetos"'));
assert.match(html, /type="checkbox" name="frequency" id="monthlyFrequency" checked/);
assert.match(html, /type="checkbox" name="anonymous" id="anonymousDonation"/);
for (const asset of ['pix', 'cartao_de_credito', 'boleto', 'visa', 'mastercard']) {
  assert(html.includes(`/assets/img/${asset}.svg`));
  assert(fs.existsSync(`frontend/assets/img/${asset}.svg`));
}
assert(!html.includes('pix_automatico'));
assert(!html.includes('donation-progress'));
assert(!html.includes('Programa de Mentoria'));
assert(!html.includes('Masterclasses'));
assert.equal((html.match(/<option>Engenharia /g) || []).length, 18);
assert(!html.includes('mockConfirmButton'));
assert(js.includes('/api/donations/intents'));
assert(js.includes('/api/donations/options'));
assert(js.includes('/status'));
assert(js.includes('/finalize'));
console.log('frontend static checks: ok');
