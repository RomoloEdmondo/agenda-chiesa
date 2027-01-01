import {createHash} from 'node:crypto';
import {mkdirSync,copyFileSync,writeFileSync,readFileSync} from 'node:fs';
const api = process.env.API_BASE?.trim().replace(/\/$/,'') || '';
if (!api && process.env.CI) throw new Error('Imposta la variabile repository CLOUDFLARE_API_URL.');
if (api && !/^https:\/\/[a-z0-9.-]+(?::\d+)?$/i.test(api)) throw new Error('API_BASE deve essere un’origine HTTPS.');
mkdirSync('public',{recursive:true});
for (const file of ['style.css','login.js','session.js','event-types.js','service-role-icons.js','logo-ruchheim.webp','simbolo-ruchheim.webp','trash.svg','toast.js','favicon.png','condivisione.jpg','annual-program-fonts.mjs','annual-font-license.txt']) copyFileSync('app/'+file,'public/'+file);
const agenda = readFileSync('app/client.js','utf8');
const version = createHash('sha256').update(agenda).update(readFileSync('app/agenda-pdf.js')).update(readFileSync('app/service-role-icons.js')).update(readFileSync('app/annual-program-pdf.mjs')).update(readFileSync('app/annual-program-fonts.mjs')).update(readFileSync('app/style.css')).update(readFileSync('app/login.js')).update(readFileSync('app/session.js')).update(readFileSync('app/toast.js')).update(readFileSync('app/system-status.js')).update(readFileSync('app/churchtools-import.js')).update(readFileSync('app/dialog-scroll-lock.js')).update(readFileSync('app/admin-page.js')).update(readFileSync('app/index.html')).update(readFileSync('app/services.js')).update(readFileSync('app/event-types.js')).update(readFileSync('app/service-settings.js')).update(readFileSync('app/service-groups.js')).update(readFileSync('app/external-speakers.js')).update(readFileSync('app/my-services.js')).update(readFileSync('app/attachment-preview.js')).digest('hex').slice(0,12);
writeFileSync('public/agenda.js',agenda.replace('./service-role-icons.js','./service-role-icons.js?v='+version).replace('./annual-program-pdf.mjs','./annual-program-pdf.mjs?v='+version).replace('./attachment-preview.js','./attachment-preview.js?v='+version).replace('./dialog-scroll-lock.js','./dialog-scroll-lock.js?v='+version).replace('./event-types.js','./event-types.js?v='+version).replace('./churchtools-import.js','./churchtools-import.js?v='+version).replace('./system-status.js','./system-status.js?v='+version).replace('./agenda-pdf.js','./agenda-pdf.js?v='+version).replace('./session.js','./session.js?v='+version).replace('./admin-page.js','./admin-page.js?v='+version).replaceAll('./services.js','./services.js?v='+version));
writeFileSync('public/agenda-pdf.js',readFileSync('app/agenda-pdf.js','utf8').replace('./service-role-icons.js','./service-role-icons.js?v='+version));
writeFileSync('public/annual-program-pdf.mjs',readFileSync('app/annual-program-pdf.mjs','utf8').replace('./annual-program-fonts.mjs','./annual-program-fonts.mjs?v='+version));
writeFileSync('public/login.js',readFileSync('app/login.js','utf8').replace('./dialog-scroll-lock.js','./dialog-scroll-lock.js?v='+version).replace('./agenda.js','./agenda.js?v='+version).replaceAll('./services.js','./services.js?v='+version).replaceAll('./service-groups.js','./service-groups.js?v='+version).replaceAll('./external-speakers.js','./external-speakers.js?v='+version).replaceAll('./my-services.js','./my-services.js?v='+version).replace('./session.js','./session.js?v='+version).replace('./admin-page.js','./admin-page.js?v='+version));
writeFileSync('public/system-status.js',readFileSync('app/system-status.js','utf8').replace('./session.js','./session.js?v='+version).replace('./admin-page.js','./admin-page.js?v='+version));
writeFileSync('public/churchtools-import.js',readFileSync('app/churchtools-import.js','utf8').replace('./session.js','./session.js?v='+version).replace('./admin-page.js','./admin-page.js?v='+version));
copyFileSync('app/dialog-scroll-lock.js','public/dialog-scroll-lock.js');
writeFileSync('public/config.js','export const API_BASE = '+JSON.stringify(api)+';\n');

const csp = "default-src 'self'; script-src 'self'; img-src 'self' blob:; frame-src blob:; style-src 'self'; object-src 'none'; base-uri 'none'; form-action 'none'; connect-src "+(api || "'self'");
const html = readFileSync('app/index.html','utf8').replace('./login.js','./login.js?v='+version).replace('./style.css','./style.css?v='+version).replace('<meta charset="utf-8">','<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="'+csp+'">').replaceAll('href="./gruppi.html"','href="./gruppi.html?v='+version+'"').replaceAll('href="./gruppi.html?vista=membri"','href="./gruppi.html?v='+version+'&amp;vista=membri"')
  .replaceAll('href="./servizi.html"','href="./servizi.html?v='+version+'"')
  .replaceAll('href="./i-miei-servizi.html"','href="./i-miei-servizi.html?v='+version+'"')
  .replaceAll('href="./relatori-esterni.html"','href="./relatori-esterni.html?v='+version+'"')
  .replaceAll('href="./admin.html"','href="./admin.html?v='+version+'"');
writeFileSync('public/index.html', html);



writeFileSync('public/admin-page.js', readFileSync('app/admin-page.js', 'utf8').replace('./attachment-preview.js','./attachment-preview.js?v='+version).replace('./session.js','./session.js?v='+version).replace('./service-settings.js','./service-settings.js?v='+version));
writeFileSync('public/admin.html', html.replace('<body>', '<body data-page="admin">').replace('<title>Agenda', '<title>Amministrazione'));

writeFileSync('public/services.js', readFileSync('app/services.js','utf8').replace('./service-settings.js','./service-settings.js?v='+version).replace('./event-types.js','./event-types.js?v='+version).replace('./session.js','./session.js?v='+version).replace('./agenda-pdf.js','./agenda-pdf.js?v='+version));
writeFileSync('public/servizi.html', html.replace('<body>', '<body data-page="services">').replace('<title>Agenda', '<title>Programma servizi'));

copyFileSync('app/service-settings.js','public/service-settings.js');

writeFileSync('public/service-groups.js',readFileSync('app/service-groups.js','utf8').replace('./event-types.js','./event-types.js?v='+version).replace('./dialog-scroll-lock.js','./dialog-scroll-lock.js?v='+version).replace('./session.js','./session.js?v='+version));

writeFileSync('public/gruppi.html',html.replace('<body>', '<body data-page="groups">').replace('<title>Agenda', '<title>Gruppi Servizi'));

writeFileSync('public/attachment-preview.js',readFileSync('app/attachment-preview.js','utf8').replace('./session.js','./session.js?v='+version));

writeFileSync('public/external-speakers.js',readFileSync('app/external-speakers.js','utf8').replace('./session.js','./session.js?v='+version).replace('./dialog-scroll-lock.js','./dialog-scroll-lock.js?v='+version));
writeFileSync('public/relatori-esterni.html',html.replace('<body>', '<body data-page="external-speakers">').replace('<title>Agenda','<title>Relatori esterni'));

writeFileSync('public/my-services.js',readFileSync('app/my-services.js','utf8').replace('./service-role-icons.js','./service-role-icons.js?v='+version).replace('./session.js','./session.js?v='+version));
writeFileSync('public/i-miei-servizi.html',html.replace('<body>', '<body data-page="my-services">').replace('<title>Agenda','<title>I miei servizi'));
