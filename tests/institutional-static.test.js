const fs = require('fs');
const path = require('path');
const assert = require('assert');
const crypto = require('crypto');

const routes = ['quem-somos', 'quem-apoia', 'projetos'];
const programs = [
  'edital-de-projetos', 'programa-bolsa-de-permanencia', 'programa-de-mentoria',
  'comunidade-alumni', 'vagas-e-carreira',
];
const pages = ['', 'como-apoiar', ...routes, ...programs];
const navigation = [
  ['/projetos/', 'Projetos'],
  ['/quem-somos/', 'Quem somos'],
  ['/quem-apoia/', 'Quem apoia'],
  ['/como-apoiar/', 'Apoiar o Fundo'],
];
const sitemap = fs.readFileSync('frontend/sitemap.xml', 'utf8');
const siteCss = fs.readFileSync('frontend/assets/css/site.css');
const siteVersion = crypto.createHash('sha256').update(siteCss).digest('hex').slice(0, 12);
const css = siteCss.toString('utf8');

for (const page of pages) {
  const file = path.join('frontend', page, 'index.html');
  const html = fs.readFileSync(file, 'utf8');
  assert(html.includes(`href="/assets/css/site.css?v=${siteVersion}"`), `${file}: outdated site stylesheet`);
  const nav = html.match(/<nav class="nav"[\s\S]*?<\/nav>/)[0];
  const links = [...nav.matchAll(/<a\b[^>]*href="([^"]+)"[^>]*>([^<]+)<\/a>/g)];
  assert.deepStrictEqual(links.map(([, href, label]) => [href, label]), navigation, file);
  const activeRoute = programs.includes(page) ? 'projetos' : page;
  const current = links.filter(([link]) => link.includes('aria-current="page"'));
  assert.deepStrictEqual(current.map(([, href]) => href), page ? [`/${activeRoute}/`] : [], file);
  assert.strictEqual((html.match(/<h1\b/g) || []).length, 1, `${file}: one main heading`);
  assert(!/\p{L}\?\p{L}|\?\?|\uFFFD/u.test(html.replace(/<[^>]*>/g, ' ')), `${file}: broken encoding`);
  for (const program of programs) {
    assert(!html.includes(`href="https://www.fundocentenario.com.br/${program}"`), `${file}: external internal page`);
  }

  const localForms = { 'comunidade-alumni': '/api/alumni', 'vagas-e-carreira': '/api/vagas' };
  for (const [, attr, value] of html.matchAll(/\b(href|src|action)="([^"]+)"/g)) {
    const url = new URL(value, `https://local.test/${page ? page + '/' : ''}`);
    if (url.origin !== 'https://local.test') continue;
    if (attr === 'action' && value === localForms[page]) continue;
    let target = path.join('frontend', decodeURIComponent(url.pathname));
    if (url.pathname.endsWith('/')) target = path.join(target, 'index.html');
    assert(fs.existsSync(target), `${file}: missing ${attr} target ${value}`);
    if (url.hash) {
      const content = fs.readFileSync(target, 'utf8');
      assert(content.includes(`id="${url.hash.slice(1)}"`), `${file}: missing anchor ${value}`);
    }
  }
  if (routes.includes(page) || programs.includes(page)) {
    assert(html.includes('class="skip-link"'));
    assert(!html.includes('/assets/css/institutional.css'), `${file}: use the shared stylesheet`);
    for (const name of ['reading-page', 'reading-content', 'reading-end', 'program-facts', 'application-steps', 'program-actions', 'program-note']) {
      if (new RegExp(`class="[^"]*\\b${name}\\b`).test(html)) {
        assert(new RegExp(`\\.${name}\\b`).test(css), `${file}: missing styles for ${name}`);
      }
    }
    assert(sitemap.includes(`https://fundocentenario.com.br/${page}/`));
  }
}

for (const page of ['', 'projetos']) {
  const html = fs.readFileSync(path.join('frontend', page, 'index.html'), 'utf8');
  for (const program of programs) {
    assert(html.includes(`href="/${program}/"`), `${page}: missing local program link`);
  }
}

const about = fs.readFileSync('frontend/quem-somos/index.html', 'utf8');
for (let year = 2019; year <= 2025; year++) {
  assert(about.includes(`<strong>${year}</strong>`), `Missing annual report: ${year}`);
}
console.log('institutional pages: navigation, assets, anchors, encoding and reports ok');
