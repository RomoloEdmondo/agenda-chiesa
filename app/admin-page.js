import {serviceTypeKey, shownInServices} from './service-settings.js';
import {isAdmin, jsonApi} from './session.js';

export const mailStates = {pending:'Programmato',sending:'In invio',sent:'Inviato',failed:'Rifiutato',unknown:'Esito non confermato',cancelled:'Annullato'};

export const activityLabels = {
  'event.create':'Evento creato',
  'attachment.add':'Allegato caricato',
  'series.create':'Serie creata',
  'series.edit':'Serie modificata',
  'series.delete':'Serie eliminata',
  'attachment.delete':'Allegato rimosso',
  'event.edit':'Evento modificato',
  'event.delete':'Evento eliminato',
  'speaker.add':'Relatore aggiunto',
  'speaker.rename':'Relatore rinominato',
  'speaker.remove':'Relatore eliminato',
  'type.add':'Tipo di evento aggiunto',
  'type.rename':'Tipo di evento rinominato',
  'type.remove':'Tipo di evento eliminato',
  'type.color':'Colore del tipo di evento modificato',
  'user.invite':'Invito creato',
  'user.reset':'Reimpostazione password richiesta',
  'user.disable':'Account disattivato',
  'user.role':'Permessi modificati',
  'mail.request':'Invio email richiesto',
  'mail.schedule':'Email programmata',
  'mail.cancel':'Invio email annullato',
  'mail.sent':'Email inviata',
  'mail.failed':'Invio email fallito',
  'mail.unknown':'Esito invio email non confermato'
};

const byId = id => document.getElementById(id);
const modules = {
  panoramica: {title: 'Panoramica', description: 'Controlla lo stato dell’Agenda e apri le funzioni di gestione.'},
  sistema: {title: 'Stato sistema', trigger: 'open-system', panel: 'system-dialog', description: 'Controlla API, database, spazio degli allegati e servizi collegati.'},
  utenti: {title: 'Utenti e accessi', trigger: 'manage-users', panel: 'user-admin', description: 'Gestisci account, ruoli e inviti della comunità.'},
  attivita: {title: 'Registro attività', trigger: 'open-activity', panel: 'activity-dialog', description: 'Consulta e filtra la cronologia delle operazioni sull’Agenda.'},
  servizi: {title: 'Programma servizi', iconSelector: '.services-menu-link svg', panel: 'admin-services-dialog', open: loadServiceVisibility, description: 'Scegli quali tipi compaiono nel Programma servizi e nelle esportazioni.'},
  backup: {title: 'Backup database', trigger: 'open-backup', panel: 'backup-dialog', description: 'Verifica la configurazione ed esporta una copia del database.'},
  email: {title: 'Storico email', trigger: 'open-mail-history', panel: 'mail-history-dialog', description: 'Consulta lo storico degli invii e dei promemoria.'}
};
const overview = 'panoramica';
const links = new Map();
const panelHomes = new Map();
const themeStorageKey = 'agenda.admin.theme';
let activeModule;
let loadingOverview = false;

export const isAdminPage = () => document.body.dataset.page === 'admin';

function moduleUrl(key) {
  const url = new URL('./admin.html', location.href);
  if (key !== overview) url.searchParams.set('modulo', key);
  return url;
}

function routeFromUrl() {
  const key = new URL(location.href).searchParams.get('modulo');
  return Object.hasOwn(modules, key) ? key : overview;
}

function buildLink(key, quickLink = false) {
  const entry = modules[key];
  const link = document.createElement('a');
  link.href = moduleUrl(key).href;
  link.dataset.adminModule = key;
  const icon = entry.iconSelector ? document.querySelector(entry.iconSelector) : byId(entry.trigger)?.querySelector('svg');
  if (quickLink) {
    if (icon) {
      const badge = document.createElement('span');
      badge.className = 'admin-quick-icon';
      badge.append(icon.cloneNode(true));
      link.append(badge);
    }
    const title = document.createElement('strong');
    const description = document.createElement('small');
    title.textContent = entry.title;
    description.textContent = entry.description;
    link.append(title, description);
  } else {
    link.className = 'admin-module-link';
    if (icon) link.append(icon.cloneNode(true));
    else if (key === overview) link.insertAdjacentHTML('beforeend', '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="3" width="7" height="7" rx="1.4"/><rect x="14" y="3" width="7" height="7" rx="1.4"/><rect x="3" y="14" width="7" height="7" rx="1.4"/><rect x="14" y="14" width="7" height="7" rx="1.4"/></svg>');
    link.append(entry.title);
  }
  return link;
}

const number = new Intl.NumberFormat('it-IT', {maximumFractionDigits: 2});
const formatValue = value => Number.isFinite(value) ? number.format(value) : '—';

const percentage = new Intl.NumberFormat('it-IT', {maximumFractionDigits: 1, style: 'percent'});

function formatSize(bytes) {
  return Number.isFinite(bytes) ? formatValue(bytes / (1024 * 1024)) + ' MB' : '—';
}

function renderStorage(data) {
  const database = data.database?.sizeBytes;
  const attachments = data.metrics?.attachments;
  const limit = data.attachments?.limitBytes;
  byId('admin-database-size').textContent = formatSize(database);
  byId('admin-attachment-size').textContent = formatSize(attachments?.bytes);
  const count = attachments?.total;
  const files = Number.isFinite(count) ? formatValue(count) + ' file' : 'Numero di file non disponibile';
  byId('admin-attachment-detail').textContent = files + (limit > 0 ? ' · limite app ' + formatSize(limit) : '');

  const scale = Math.max(database ?? 0, attachments?.bytes ?? 0, 1);
  for (const [id, bytes] of [['admin-database-chart', database], ['admin-attachment-chart', attachments?.bytes]]) {
    const bar = byId(id);
    bar.hidden = !Number.isFinite(bytes);
    bar.max = scale;
    bar.value = bytes ?? 0;
    bar.setAttribute('aria-valuetext', formatSize(bytes));
  }

  const meter = byId('admin-storage-meter');
  const label = byId('admin-storage-usage');
  const capacity = byId('admin-storage-capacity');
  const ceiling = byId('admin-storage-ceiling');
  const available = Number.isFinite(attachments?.bytes) && Number.isFinite(limit) && limit > 0;
  meter.hidden = !available;
  if (available) {
    const ratio = attachments.bytes / limit;
    meter.value = Math.min(100, ratio * 100);
    label.textContent = 'Spazio allegati · ' + percentage.format(ratio) + ' utilizzato';
    capacity.textContent = formatSize(attachments.bytes) + ' usati su ' + formatSize(limit) +
      ' · ' + formatSize(Math.max(0, limit - attachments.bytes)) + ' disponibili';
    ceiling.textContent = formatSize(limit) + ' · 100%';
    meter.setAttribute('aria-valuetext', capacity.textContent);
  } else {
    label.textContent = 'Spazio allegati';
    capacity.textContent = 'Capacità non disponibile';
    ceiling.textContent = '';
  }
}

const berlinTime = new Intl.DateTimeFormat('it-IT', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Berlin'
});

function timestamp(value) {
  if (value == null) return '';
  const date = new Date(typeof value === 'number' ? value * 1000 : value);
  return Number.isNaN(date.getTime()) ? '' : berlinTime.format(date);
}

function showSignal(id, ready, labels) {
  const signal = byId(id);
  signal.dataset.state = ready == null ? 'unknown' : ready ? 'ok' : 'warning';
  signal.textContent = ready == null ? 'Non disponibile' : labels[ready ? 0 : 1];
}

function renderFeed(id, entries, key, describe, emptyMessage) {
  const list = byId(id);
  const message = byId(id + '-message');
  message.hidden = Boolean(entries?.length);
  message.textContent = entries ? emptyMessage : 'Dati non disponibili. Usa “Aggiorna dati” per riprovare.';
  const rows = (entries ?? []).slice(0, 2).map(entry => {
    const {title, detail, state} = describe(entry);
    const row = document.createElement('li');
    const link = document.createElement('a');
    link.href = moduleUrl(key).href;
    link.dataset.adminModule = key;
    const text = document.createElement('span');
    const label = document.createElement('strong');
    const meta = document.createElement('small');
    label.textContent = title;
    meta.textContent = detail;
    text.append(label, meta);
    link.append(text);
    if (state) {
      const badge = document.createElement('span');
      badge.className = 'admin-signal';
      badge.dataset.state = entry.status === 'sent' ? 'ok' : ['failed', 'unknown'].includes(entry.status) ? 'warning' : 'unknown';
      badge.textContent = state;
      link.append(badge);
    }
    row.append(link);
    return row;
  });
  list.replaceChildren(...rows);
}

async function refreshOverview() {
  if (!isAdmin() || loadingOverview) return;
  loadingOverview = true;
  const refresh = byId('admin-refresh');
  const status = byId('admin-health-status');
  const time = byId('admin-health-time');
  refresh.disabled = true;
  time.textContent = 'Aggiornamento in corso…';
  try {
    const [system, backup, activity, mail] = await Promise.allSettled([
      jsonApi('/api/system'), jsonApi('/api/backups'),
      jsonApi('/api/activity?page=1'), jsonApi('/api/mail?view=history&page=1')
    ]);
    const data = system.value;
    const healthy = data?.status === 'ok';
    status.dataset.state = healthy ? 'ok' : 'warning';
    status.textContent = data ? (healthy ? 'Sistema operativo' : 'Verifica parziale del sistema') : 'Stato sistema non disponibile';
    const checkedAt = timestamp(data?.checkedAt);
    time.textContent = checkedAt ? 'Ultimo controllo ' + checkedAt : '';
    const metrics = data?.metrics;
    byId('admin-event-count').textContent = formatValue(metrics?.events?.total);
    byId('admin-user-count').textContent = formatValue(metrics?.users?.active);
    byId('admin-activity-count').textContent = formatValue(metrics?.activity?.total);
    byId('admin-mail-pending').textContent = formatValue(metrics?.mail?.pending);
    renderStorage(data ?? {});
    showSignal('admin-service-api', data ? healthy && data.database?.status === 'ok' : null, ['Operativo', 'Da verificare']);
    showSignal('admin-service-backup', backup.value?.configured, ['Pronto', 'Da configurare']);
    showSignal('admin-service-churchtools', data?.churchtools?.configured, ['Configurato', 'Da configurare']);
    showSignal('admin-service-mail', data?.mail?.configured ?? data?.configuration?.email, ['Configurato', 'Da configurare']);
    renderFeed('admin-recent-activity', activity.value?.entries, 'attivita', entry => ({
      title: activityLabels[entry.action] ?? entry.action,
      detail: [entry.target, entry.actor, timestamp(entry.time)].filter(Boolean).join(' · ')
    }), 'Nessuna attività registrata.');
    renderFeed('admin-recent-mail', mail.value?.jobs, 'email', job => ({
      title: job.subject || 'Email senza oggetto',
      detail: [job.recipient, timestamp(job.claimed ?? job.due)].filter(Boolean).join(' · '),
      state: mailStates[job.status] || 'Stato sconosciuto'
    }), 'Nessuna email nello storico.');
  } finally {
    refresh.disabled = false;
    loadingOverview = false;
  }
}

function showModule(key, {updateUrl = false, focus = false} = {}) {
  if (!isAdmin() || key === activeModule) return;
  if (updateUrl) {
    history.pushState(null, '', moduleUrl(key));
    window.dispatchEvent(new Event('agenda:admin-route'));
  }
  const previous = byId(modules[activeModule]?.panel);
  if (previous?.open) previous.close();
  activeModule = key;
  const module = modules[key];
  byId('admin-overview').hidden = key !== overview;
  byId('admin-page-title').textContent = module.title;
  byId('admin-page-description').textContent = module.description;
  byId('admin-location').textContent = module.title;
  for (const [moduleKey, link] of links) {
    if (moduleKey === key) link.setAttribute('aria-current', 'page');
    else link.removeAttribute('aria-current');
  }
  const panel = byId(module.panel);
  if (panel && !panel.open) panel.show();
  if (focus) {
    byId('admin-page-title').focus({preventScroll: true});
    window.scrollTo(0, 0);
  }
}

function navigate(key, updateUrl, focus) {
  if (key === activeModule) return;
  showModule(key, {updateUrl, focus});
  if (key === overview) refreshOverview();
  else if (modules[key].open) modules[key].open();
  else byId(modules[key].trigger).click();
  if (focus) byId('admin-page-title').focus({preventScroll: true});
}

export function openAdminPanel(dialog) {
  if (!isAdminPage()) {
    dialog.showModal();
    return;
  }
  const key = dialog.dataset.adminPanel;
  if (!isAdmin()) return;
  if (!key) {
    dialog.showModal();
    return;
  }
  showModule(key, {updateUrl: true, focus: true});
  if (!dialog.open) dialog.show();
}

function initAdminTheme(workspace) {
  const toggle = byId('admin-theme-toggle');
  let chosenTheme = 'dark';
  try {
    if (localStorage.getItem(themeStorageKey) === 'light') chosenTheme = 'light';
  } catch {
    // The theme can still be changed for the current page.
  }

  function applyTheme(theme) {
    chosenTheme = theme;
    workspace.dataset.theme = theme;
    toggle.setAttribute('aria-checked', String(theme === 'dark'));
  }

  applyTheme(chosenTheme);
  toggle.addEventListener('click', () => {
    applyTheme(chosenTheme === 'dark' ? 'light' : 'dark');
    try {
      localStorage.setItem(themeStorageKey, chosenTheme);
    } catch {
      // Storage may be disabled in the browser.
    }
  });
}

async function loadServiceVisibility() {
  const target = byId('admin-services-types');
  const message = byId('admin-services-status');
  const save = byId('admin-services-save');
  const form = byId('admin-services-form');
  target.replaceChildren();
  save.disabled = true;
  message.textContent = 'Caricamento dei tipi di evento…';
  try {
    const [settings, catalog, events] = await Promise.all([
      jsonApi('/api/service-settings'), jsonApi('/api/catalog'), jsonApi('/api/events')
    ]);
    const names = new Map();
    for (const name of [...events.map(event => event.type), ...catalog.filter(entry => entry.kind === 'type' && !entry.removed).map(entry => entry.firstName)]) {
      if (name) names.set(serviceTypeKey(name), name);
    }
    const checks = [...names.values()].sort((a,b) => a.localeCompare(b,'it')).map(type => {
      const label = document.createElement('label');
      const check = document.createElement('input');
      check.type = 'checkbox';
      check.value = type;
      check.checked = shownInServices(type, settings.visibility ?? {});
      label.append(check, type);
      target.append(label);
      return check;
    });
    message.textContent = checks.length ? '' : 'Nessun tipo di evento disponibile.';
    save.disabled = !checks.length;
    form.onsubmit = async event => {
      event.preventDefault();
      if (save.disabled) return;
      save.disabled = true;
      const entries = checks.map(check => ({type:check.value, visible:check.checked}));
      checks.forEach(check => { check.disabled = true; });
      try {
        await jsonApi('/api/service-settings', {kind:'visibility',entries});
        message.textContent = 'Visibilità aggiornata.';
      } catch (error) {
        message.textContent = error.message;
      } finally {
        checks.forEach(check => { check.disabled = false; });
        save.disabled = false;
      }
    };
  } catch (error) {
    message.textContent = error.message;
  }
}

export function leaveAdminPage() {
  for (const [panel,home] of panelHomes) {
    if (panel.open) panel.close();
    home.after(panel);
  }
  activeModule = undefined;
  byId('admin-workspace').hidden = true;
}

export function initAdminPage() {
  if (!isAdminPage() || !isAdmin()) return;
  const workspace = byId('admin-workspace');
  const destination = byId('admin-module-content');
  if (!links.size) {
    initAdminTheme(workspace);
    const navigation = byId('admin-navigation');
    for (const [key, entry] of Object.entries(modules)) {
      const link = buildLink(key);
      links.set(key, link);
      navigation.append(link);
      if (!entry.panel) continue;
      const panel = byId(entry.panel);
      const home = document.createComment('admin panel home');
      panel.before(home);
      panelHomes.set(panel,home);
      panel.dataset.adminPanel = key;
    }
    const quickLinks = byId('admin-quick-links');
    for (const key of ['sistema', 'utenti', 'attivita']) quickLinks.append(buildLink(key, true));
    workspace.addEventListener('click', event => {
      const link = event.target.closest('a[data-admin-module]');
      if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      event.preventDefault();
      const key = link.dataset.adminModule;
      if (link.dataset.adminSection) {
        history.pushState(null,'',link.href);
        window.dispatchEvent(new Event('agenda:admin-route'));
        if (key===activeModule) byId(modules[key].trigger).click();
        else navigate(key,false,true);
      } else navigate(key,true,true);
    });
    byId('admin-refresh').addEventListener('click', refreshOverview);
  }
  for (const panel of panelHomes.keys()) {
    if (panel.parentElement!==destination) destination.append(panel);
  }
  workspace.hidden = false;
  navigate(routeFromUrl(), false, false);
}
