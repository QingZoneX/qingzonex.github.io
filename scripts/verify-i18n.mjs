import fs from 'node:fs';
import { runInNewContext } from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEFAULT_LOCALE, LOCALE_STORAGE_KEY, availableLocalesForPath, ensureTrailingSlash, inferLocaleFromPath, localeBootstrapScript, localePath, normalizeLocaleTag, resolvePreferredLocale } from '../src/lib/i18n.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const expect = (actual, expected, label) => { if (actual !== expected) errors.push(`${label}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`); };

for (const [input, expected] of [['zh-CN','zh-cn'],['zh-SG','zh-cn'],['zh-Hans','zh-cn'],['zh','zh-cn'],['zh-TW','zh-tw'],['zh-HK','zh-tw'],['zh-MO','zh-tw'],['zh-Hant','zh-tw'],['en-US','en'],['en-GB','en'],['fr-FR','fr'],['ru-RU','ru'],['ja-JP','ja'],['ko-KR','ko'],['ar-EG','ar'],['he-IL','ar'],['de-DE',undefined]]) expect(normalizeLocaleTag(input), expected, `normalize ${input}`);
expect(resolvePreferredLocale('en',['zh-CN']), 'en', 'stored locale overrides browser');
expect(resolvePreferredLocale(null,['zh-HK','en-US']), 'zh-tw', 'browser language order');
expect(resolvePreferredLocale(null,['fr-FR']), 'fr', 'supported browser fallback');
expect(resolvePreferredLocale(null,['de-DE']), DEFAULT_LOCALE, 'unsupported browser fallback');
expect(ensureTrailingSlash('/zh-tw'), '/zh-tw/', 'trailing slash helper');
expect(localePath('zh-cn','','/'), '/', 'root zh-cn homepage');
expect(localePath('zh-tw','','/'), '/zh-tw/', 'root zh-tw homepage');
expect(localePath('en','','/'), '/en/', 'root en homepage');
expect(localePath('zh-cn','docs/','/'), '/docs/', 'root zh-cn path');
expect(localePath('zh-tw','docs/','/'), '/zh-tw/docs/', 'root zh-tw path');
expect(localePath('en','qtable/','/qingzonex.github.io/'), '/qingzonex.github.io/en/qtable/', 'project-site en path');
expect(localePath('zh-tw','','/qingzonex.github.io/'), '/qingzonex.github.io/zh-tw/', 'project-site zh-tw homepage');
expect(localePath('en','','/qingzonex.github.io/'), '/qingzonex.github.io/en/', 'project-site en homepage');
expect(inferLocaleFromPath('/qingzonex.github.io/zh-tw/docs/','/qingzonex.github.io/'), 'zh-tw', 'infer zh-tw with base');
expect(inferLocaleFromPath('/qingzonex.github.io/en/docs/','/qingzonex.github.io/'), 'en', 'infer en with base');
expect(inferLocaleFromPath('/qingzonex.github.io/docs/','/qingzonex.github.io/'), 'zh-cn', 'infer root locale with base');

// Blog indexes exist in all locales; article bodies exist in three.
for (const locale of ['ar','fr','ru','ja','ko']) {
  expect(localePath(locale,'blog/why-qtable/','/'), '/en/blog/why-qtable/', `article fallback ${locale}`);
  expect(localePath(locale,'blog/','/'), `/${locale}/blog/`, `localized blog index ${locale}`);
}
expect(availableLocalesForPath('blog/why-qtable/').join(','), 'zh-cn,zh-tw,en', 'article language switcher and hreflang');
expect(availableLocalesForPath('blog/').length, 8, 'index keeps all languages');
expect(localePath('ja','blog/why-qtable/','/qingzonex.github.io/'), '/qingzonex.github.io/en/blog/why-qtable/', 'article fallback with project base');
function browserRedirect(pathname, preferred, base='/') {
  const redirects=[];
  const handlers={};
  const window={addEventListener:(name,fn)=>{handlers[name]=fn;}};
  runInNewContext(localeBootstrapScript(base), {
    navigator:{languages:[preferred]}, localStorage:{getItem:()=>preferred},
    location:{pathname,search:'?ref=blog',hash:'#section',replace:(value)=>redirects.push(value)},
    window, document:{addEventListener:()=>{}},
  });
  return {redirects,handlers};
}
expect(browserRedirect('/blog/why-qtable/','ja').redirects.join(','), '/en/blog/why-qtable/?ref=blog#section', 'browser preference falls back to English article');
const englishFallback=browserRedirect('/en/blog/why-qtable/','ja');
expect(englishFallback.redirects.length, 0, 'English article fallback does not redirect to itself');
englishFallback.handlers.storage({key:LOCALE_STORAGE_KEY,newValue:'fr'});
expect(englishFallback.redirects.length, 0, 'storage event does not redirect English fallback to itself');
expect(browserRedirect('/blog/','ja').redirects.join(','), '/ja/blog/?ref=blog#section', 'blog index retains localized preference');
expect(browserRedirect('/qingzonex.github.io/blog/why-qtable/','ja','/qingzonex.github.io/').redirects.join(','), '/qingzonex.github.io/en/blog/why-qtable/?ref=blog#section', 'browser fallback with project base');

const portalPages = ['index.astro','qtable.astro','qtable-ui.astro','examples.astro','roadmap.astro'];
const portalPrefixes = ['', 'en', 'zh-tw', 'ar', 'fr', 'ru', 'ja', 'ko'];
for (const page of portalPages) {
  for (const prefix of portalPrefixes) {
    const file = path.join(root, 'src/pages', prefix, page);
    if (!fs.existsSync(file)) errors.push(`missing localized portal page: ${path.relative(root,file)}`);
  }
}
for (const prefix of portalPrefixes.slice(1)) {
  const blogIndex = path.join(root, 'src/pages', prefix, 'blog', 'index.astro');
  if (!fs.existsSync(blogIndex)) errors.push(`missing localized blog index: ${path.relative(root, blogIndex)}`);
}

function markdownSet(dir) {
  const out=[];
  const walk=(current)=>{ for(const entry of fs.readdirSync(current,{withFileTypes:true})){ const full=path.join(current,entry.name); if(entry.isDirectory()) walk(full); else if(/\.mdx?$/.test(entry.name)) out.push(path.relative(dir,full).replaceAll(path.sep,'/')); }};
  walk(dir); return out.sort();
}
const docRoots = [
  path.join(root,'src/content/docs/docs'),
  path.join(root,'src/content/docs/zh-tw/docs'),
  path.join(root,'src/content/docs/en/docs'),
  path.join(root,'src/content/docs/ar/docs'),
  path.join(root,'src/content/docs/fr/docs'),
  path.join(root,'src/content/docs/ru/docs'),
  path.join(root,'src/content/docs/ja/docs'),
  path.join(root,'src/content/docs/ko/docs'),
];
if (docRoots.every(fs.existsSync)) {
  const baseline=markdownSet(docRoots[0]);
  for (const dir of docRoots.slice(1)) {
    const current=markdownSet(dir);
    if (JSON.stringify(current)!==JSON.stringify(baseline)) errors.push(`documentation locale parity mismatch for ${path.relative(root,dir)}`);
  }
} else errors.push('one or more localized documentation roots are missing');

const contentSource=fs.readFileSync(path.join(root,'src/lib/portal-content.ts'),'utf8');
for(const marker of ["'zh-cn':", "'zh-tw':", 'en: {', 'ar: {', 'fr: {', 'ru: {', 'ja: {', 'ko: {']) if(!contentSource.includes(marker)) errors.push(`portal content dictionary missing ${marker}`);

const switcherPath = path.join(root, 'src/components/LocaleSwitcher.astro');
const starlightSwitcherPath = path.join(root, 'src/components/StarlightLanguageSwitcher.astro');
for (const file of [switcherPath, starlightSwitcherPath]) if (!fs.existsSync(file)) errors.push(`missing language switcher component: ${path.relative(root, file)}`);
if (fs.existsSync(switcherPath)) {
  const switcher = fs.readFileSync(switcherPath, 'utf8');
  for (const marker of ['data-locale-trigger','data-locale-menu','data-locale-option','aria-haspopup="menu"','role="menuitemradio"','ArrowDown','Escape']) if (!switcher.includes(marker)) errors.push(`custom locale switcher missing behavior marker: ${marker}`);
}
const astroConfig = fs.readFileSync(path.join(root,'astro.config.mjs'),'utf8');
if (!astroConfig.includes("LanguageSelect: './src/components/StarlightLanguageSwitcher.astro'")) errors.push('Starlight is not configured to use the shared custom language switcher.');

const bootstrap=localeBootstrapScript('/qingzonex.github.io/');
for(const marker of [LOCALE_STORAGE_KEY,'navigator.languages','starlight-lang-select','data-locale-option','location.search','location.hash',"addEventListener('storage'",'ensureSlash']) if(!bootstrap.includes(marker)) errors.push(`locale bootstrap missing behavior marker: ${marker}`);
if (!bootstrap.includes("pathname + '/'")) errors.push('locale bootstrap does not enforce a trailing slash for generated page routes.');

if(errors.length){ console.error(errors.join('\n')); process.exit(1); }
console.log(`i18n contract verified: ${docRoots.length} portal locales, ${markdownSet(docRoots[0]).length} docs per locale, trailing-slash-safe routes, browser detection, persisted preference and accessible custom switchers.`);
