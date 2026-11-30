import {isAdmin, jsonApi} from './session.js';

const byId = id => document.getElementById(id);
const modules = {
  panoramica: {title: 'Panoramica', description: 'Controlla lo stato dell’Agenda e apri le funzioni di gestione.'},
  sistema: {title: 'Stato sistema', trigger: 'open-system', panel: 'system-dialog', description: 'Controlla API, database, spazio degli allegati e servizi collegati.'},
  utenti: {title: 'Utenti e accessi', trigger: 'manage-users', panel: 'user-admin', description: 'Gestisci account, ruoli e inviti della comunità.'},
  attivita: {title: 'Registro attività', trigger: 'open-activity', panel: 'activity-dialog', description: 'Consulta e filtra la cronologia delle operazioni sull’Agenda.'},
  backup: {title: 'Backup database', trigger: 'open-backup', panel: 'backup-dialog', description: 'Verifica la configurazione ed esporta una copia del database.'},
  email: {title: 'Storico email', trigger: 'open-mail-history', panel: 'mail-history-dialog', description: 'Consulta lo storico degli invii e dei promemoria.'}
};
const overview = 'panoramica';
const links = new Map();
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
  const icon = byId(entry.trigger)?.querySelector('svg');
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
  const available = Number.isFinite(attachments?.bytes) && limit > 0;
  meter.hidden = !available;
  if (available) {
    const ratio = attachments.bytes / limit;
    meter.value = Math.min(100, ratio * 100);
    label.textContent = 'Spazio allegati: ' + percentage.format(ratio) + ' del limite app';
  } else {
    label.textContent = 'Spazio allegati: dato non disponibile';
  }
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
    const data = await jsonApi('/api/system');
    const metrics = data.metrics;
    const healthy = data.status === 'ok';
    status.dataset.state = healthy ? 'ok' : 'warning';
    status.textContent = healthy ? 'Servizi operativi' : 'Verifica parziale dei servizi';
    const checkedAt = new Date(typeof data.checkedAt === 'number' ? data.checkedAt * 1000 : data.checkedAt);
    time.textContent = Number.isNaN(checkedAt.getTime()) ? '' : 'Ultimo controllo ' + checkedAt.toLocaleString('it-IT');
    byId('admin-event-count').textContent = formatValue(metrics?.events?.total);
    byId('admin-user-count').textContent = formatValue(metrics?.users?.active);
    renderStorage(data);
    byId('admin-activity-count').textContent = formatValue(metrics?.activity?.total);
  } catch (error) {
    status.dataset.state = 'warning';
    status.textContent = 'Riepilogo non disponibile';
    time.textContent = error.message;
  } finally {
    refresh.disabled = false;
    loadingOverview = false;
  }
}

function showModule(key, {updateUrl = false, focus = false} = {}) {
  if (!isAdmin() || key === activeModule) return;
  if (updateUrl) history.pushState(null, '', moduleUrl(key));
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
  else byId(modules[key].trigger).click();
  if (focus) byId('admin-page-title').focus({preventScroll: true});
}

export function openAdminPanel(dialog) {
  if (!isAdminPage()) {
    dialog.showModal();
    return;
  }
  const key = dialog.dataset.adminPanel;
  if (!key || !isAdmin()) return;
  showModule(key, {updateUrl: true, focus: true});
  if (!dialog.open) dialog.show();
}

export function initAdminPage() {
  if (!isAdminPage() || !isAdmin() || links.size) return;
  const workspace = byId('admin-workspace');
  const navigation = byId('admin-navigation');
  const destination = byId('admin-module-content');
  for (const [key, entry] of Object.entries(modules)) {
    const link = buildLink(key);
    links.set(key, link);
    navigation.append(link);
    if (!entry.panel) continue;
    const panel = byId(entry.panel);
    panel.dataset.adminPanel = key;
    destination.append(panel);
  }
  const quickLinks = byId('admin-quick-links');
  for (const key of ['sistema', 'utenti', 'attivita']) quickLinks.append(buildLink(key, true));
  workspace.addEventListener('click', event => {
    const link = event.target.closest('a[data-admin-module]');
    if (!link || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    navigate(link.dataset.adminModule, true, true);
  });
  byId('admin-refresh').addEventListener('click', refreshOverview);
  window.addEventListener('popstate', () => navigate(routeFromUrl(), false, true));
  workspace.hidden = false;
  navigate(routeFromUrl(), false, false);
}
