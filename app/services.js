import {notice} from './toast.js';
import {shownInServices} from './service-settings.js';
import {calendarEventColor} from './event-types.js';
import {apiFetch, isAdmin, jsonApi, mayEdit} from './session.js';
import {agendaPdf, pdfLogoReady} from './agenda-pdf.js';

const byId = id => document.getElementById(id);
const roles = [['responsible', 'Conduzione'], ['speaker', 'Relatore']];
const keyOf = value => String(value ?? '').trim().normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('it');
const dateFormat = new Intl.DateTimeFormat('it-IT', {dateStyle: 'medium', timeZone: 'UTC'});
const monthFormat = new Intl.DateTimeFormat('it-IT', {month: 'long', year: 'numeric', timeZone: 'UTC'});
const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Berlin'}).format(new Date());
const validMonth = value => /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value ?? '') && !value.startsWith('0000');
const capitalize = value => value.charAt(0).toLocaleUpperCase('it-IT')+value.slice(1);
const dateText = value => dateFormat.formatToParts(new Date(value + 'T12:00:00Z'))
  .map(part => part.type === 'month' ? capitalize(part.value) : part.value).join('');
const monthTitle = value => capitalize(monthFormat.format(new Date(value + '-01T12:00:00Z')));
const displayTime = event => [event.time, event.endTime ?? event.churchtools?.endTime].filter(Boolean).join(' – ');
const sortedEvents = (a, b) => a.date.localeCompare(b.date) || (a.time || '').localeCompare(b.time || '') || a.title.localeCompare(b.title, 'it');
const isCancelled = event => event.status === 'Annullato';
const missing = event => !isCancelled(event) && roles.some(([key]) => !event[key]?.trim());
const assignments = event => ({responsible: event.responsible || '', speaker: event.speaker || ''});
const make = (tag, text, className) => {
  const element = document.createElement(tag);
  if (text) element.textContent = text;
  if (className) element.className = className;
  return element;
};
const set = (id, value) => { byId(id).textContent = value; };
const drafts = new Map();
const exportUrls = [];
let month;
let events = [];
let catalog = [];
let visibility = {};
let speakerEmails = new Map();
let refreshing = false;
let lastRefresh = 0;
let ready = false;
let busy = false;
let lastInput;
const weekdayFormat = new Intl.DateTimeFormat('it-IT', {weekday:'short', timeZone:'UTC'});
const monthShort = new Intl.DateTimeFormat('it-IT', {month:'short', timeZone:'UTC'});

function monthBounds(value) {
  const [year, part] = value.split('-').map(Number);
  const end = new Date(value + '-01T12:00:00Z');
  end.setUTCFullYear(year, part, 0);
  return [value+'-01', value+'-'+String(end.getUTCDate()).padStart(2,'0')];
}

function selectMonth(value) {
  if (!validMonth(value)) return;
  month = value;
  const url = new URL(location.href);
  url.searchParams.set('mese', month);
  url.hash = '';
  history.replaceState(null, '', url);
  byId('services-month').value = month.slice(5);
  updateYearChoices();
  byId('services-prev').disabled = month === '0001-01';
  byId('services-next').disabled = month === '9999-12';
  lastInput = null;
  renderEvents();
  if (ready) load();
}

function updateYearChoices() {
  const select = byId('services-year');
  const current = Number(month.slice(0,4));
  const now = Number(today().slice(0,4));
  const years = new Set([current]);
  for (const center of [current,now]) {
    for (let year = Math.max(1,center-5); year <= Math.min(9999,center+5); year++) years.add(year);
  }
  for (const event of events) {
    for (const date of [event.date,event.end]) if (date) years.add(Number(date.slice(0,4)));
  }
  const options = [...years].filter(year => Number.isInteger(year) && year >= 1 && year <= 9999).sort((a,b) => a-b).map(year => {
    const option = make('option', String(year));
    option.value = String(year).padStart(4,'0');
    return option;
  });
  select.replaceChildren(...options);
  select.value = month.slice(0,4);
}

function eventDetailsUrl(id) {
  const url = new URL('./', location.href);
  url.searchParams.set('event', id);
  url.hash = 'team';
  return url.href;
}

function stepMonth(delta) {
  const date = new Date(month+'-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+delta);
  selectMonth(date.toISOString().slice(0,7));
}

function forPeriod(from, to, source = events) {
  return source.filter(event => shownInServices(event.type, visibility) && event.date && event.date <= to && (event.end || event.date) >= from).sort(sortedEvents);
}

function showCounts() {
  const monthly = forPeriod(...monthBounds(month)).map(event => ({...event, ...drafts.get(event.id)}));
  const pending = monthly.filter(missing).length;
  const cancelled = monthly.filter(isCancelled).length;
  set('services-summary', monthly.length+' appuntamenti · '+pending+' da completare'+(cancelled ? ' · '+cancelled+' annullati' : ''));
  byId('services-save').disabled = busy || !drafts.size || !mayEdit();
  set('services-save', drafts.size ? 'Salva assegnazioni ('+drafts.size+')' : 'Salva assegnazioni');
}

function markCard(card, event) {
  const current = {...event, ...drafts.get(event.id)};
  const absent = roles.filter(([key]) => !current[key]?.trim()).length;
  const state = card.querySelector('.services-event-state');
  card.dataset.state = isCancelled(event) ? 'cancelled' : absent ? 'missing' : 'complete';
  state.textContent = isCancelled(event) ? 'Annullato' : absent ? (absent === 2 ? 'Mancano 2 incarichi' : 'Manca 1 incarico') : 'Completo';
  for (const input of card.querySelectorAll('input')) input.toggleAttribute('data-missing', !isCancelled(event) && !input.value.trim());
}

function renderEvents() {
  const target = byId('services-events');
  target.replaceChildren();
  set('services-period', monthTitle(month));
  showCounts();
  if (!ready) {
    target.append(make('p', 'Carica il calendario per vedere gli appuntamenti.', 'services-empty'));
    return;
  }
  const monthly = forPeriod(...monthBounds(month));
  const list = byId('services-missing').checked ? monthly.filter(event => missing({...event,...drafts.get(event.id)})) : monthly;
  if (!list.length) {
    target.append(make('p', monthly.length ? 'Tutti gli incarichi di questo mese sono completi.' : 'Nessun appuntamento in questo mese.', 'services-empty'));
    return;
  }
  for (const event of list) {
    const card = make('article', '', 'services-event');
    card.dataset.color = calendarEventColor(event, catalog);
    const date = new Date(event.date+'T12:00:00Z');
    const tile = make('time', '', 'services-date-tile');
    tile.dateTime = event.date;
    tile.setAttribute('aria-label', dateText(event.date));
    tile.append(make('span', weekdayFormat.format(date)), make('strong', String(date.getUTCDate())), make('span', capitalize(monthShort.format(date))));
    const open = make('a', '', 'services-event-link');
    open.href = eventDetailsUrl(event.id);
    open.title = 'Apri scheda evento';
    open.setAttribute('aria-label', 'Apri scheda: '+event.title+' · '+dateText(event.date));
    open.append(tile);
    card.append(open);
    const header = make('header');
    const info = make('div');
    info.append(make('h3', event.title));
    const timeLabel = [displayTime(event), event.end && event.end !== event.date ? 'fino al '+dateText(event.end) : ''].filter(Boolean).join(' · ');
    if (timeLabel) info.append(make('p', timeLabel, 'services-event-date'));
    header.append(info, make('span', '', 'services-event-state'));
    card.append(header);
    if (event.description?.trim()) card.append(make('p', event.description, 'services-event-description'));
    const fields = make('div', '', 'services-fields');
    for (const [key, title] of roles) {
      const field = make('label', title);
      const input = make('input');
      input.value = (drafts.get(event.id) ?? event)[key] || '';
      input.maxLength = 5000;
      input.placeholder = 'Da assegnare';
      input.setAttribute('list', 'services-names');
      input.disabled = busy || !mayEdit();
      installDropTarget(input);
      input.addEventListener('focus', () => { lastInput = input; });
      input.addEventListener('input', () => {
        const updated = {...(drafts.get(event.id) ?? assignments(event)), [key]: input.value.trim()};
        if (roles.every(([role]) => updated[role] === (event[role] || ''))) drafts.delete(event.id);
        else drafts.set(event.id, updated);
        markCard(card, event);
        showCounts();
      });
      field.append(input);
      fields.append(field);
    }
    card.append(fields);
    markCard(card, event);
    target.append(card);
  }
}

function installDropTarget(input) {
  const acceptsPerson = event => !input.disabled && Array.from(event.dataTransfer.types).includes('application/x-agenda-person');
  input.addEventListener('dragover', event => {
    if (!acceptsPerson(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    input.classList.add('services-drop-target');
  });
  input.addEventListener('dragleave', () => input.classList.remove('services-drop-target'));
  input.addEventListener('drop', event => {
    if (!acceptsPerson(event)) return;
    event.preventDefault();
    input.classList.remove('services-drop-target');
    input.value = event.dataTransfer.getData('application/x-agenda-person');
    input.dispatchEvent(new Event('input'));
    input.focus();
  });
}

async function sendProgram(person, button) {
  if (!mayEdit() || button.disabled) return;
  if (drafts.size || busy) {
    set('services-status', 'Salva le assegnazioni prima di inviare il programma.');
    return;
  }
  const period = month;
  const subject = 'Programma servizi · '+monthTitle(period);
  button.disabled = true;
  set('services-status', 'Preparazione del programma da inviare…');
  try {
    const [from,to] = monthBounds(period);
    const [latest] = await Promise.all([getCalendar(), refreshSettings()]);
    const email = speakerEmails.get(keyOf(person.name));
    if (!email) throw new Error('Nessuna email salvata in Relatori per questa persona.');
    const items = forPeriod(from, to, latest).filter(event => !isCancelled(event));
    if (!items.length) throw new Error('Nessun appuntamento da inviare per questo mese.');
    const personal = event => roles.filter(([key]) => keyOf(event[key]) === keyOf(person.name));
    const schedule = event => [dateText(event.date), displayTime(event), event.title].filter(Boolean).join(' · ');
    const duties = items.flatMap(event => personal(event).map(([,label]) => '► '+schedule(event)+' · '+label.toLocaleUpperCase('it')));
    const fullProgram = items.map(event => schedule(event)+'\n'+roles.map(([key,label]) =>
      label+': '+(event[key] || 'Da assegnare')+(keyOf(event[key]) === keyOf(person.name) ? ' ◄ IL TUO INCARICO' : '')).join(' | '));
    const greeting = 'Ciao '+person.name+',\n\necco il programma servizi di '+monthTitle(period)+'.\n\nI TUOI INCARICHI\n';
    const signature = '\n\nChristliche Gemeinde Ruchheim';
    const url = new URL('./servizi.html', location.href);
    url.searchParams.set('mese', period);
    const own = duties.join('\n') || 'Nessun incarico assegnato.';
    const full = greeting+own+'\n\nPROGRAMMA COMPLETO\n'+fullProgram.join('\n\n')+signature;
    const fallback = greeting+own+'\n\nProgramma completo nell’Agenda: '+url.href+signature;
    const body = full.length <= 6000 ? full : fallback;
    if (body.length > 6000) throw new Error('Il riepilogo è troppo lungo per il servizio email.');
    if (!confirm('Inviare '+subject+' a '+person.name+' ('+email+')?')) {
      set('services-status', '');
      return;
    }
    await pdfLogoReady();
    const programRows = items.map(event => ({
      date:dateText(event.date), time:displayTime(event), title:event.title,
      responsible:event.responsible || '', speaker:event.speaker || '',
      color:calendarEventColor(event,catalog),
      ownResponsible:keyOf(event.responsible) === keyOf(person.name),
      ownSpeaker:keyOf(event.speaker) === keyOf(person.name)
    }));
    const eventsForPdf = programRows.map(row => ({title:row.title, fields:[
      ['Data',row.date], ['Orario',row.time],
      ['Guida/Conduzione',row.responsible], ['Relatore',row.speaker]
    ]}));
    const title = monthTitle(period);
    const pdf = agendaPdf('Programma servizi',[],{monthly:[{label:title,events:eventsForPdf}]});
    if (pdf.size > 450000) throw new Error('Il PDF è troppo grande per l’invio. Puoi scaricarlo dal programma.');
    const bytes = new Uint8Array(await pdf.arrayBuffer());
    let binary = '';
    for (let offset = 0; offset < bytes.length; offset += 16384) {
      binary += String.fromCharCode(...bytes.subarray(offset,offset+16384));
    }
    const result = await jsonApi('/api/mail', {
      id:crypto.randomUUID(), action:'program', to:email, subject, body,
      program:{name:person.name, period:title, rows:programRows, filename:'programma-servizi-'+period+'.pdf', pdf:btoa(binary)}
    });
    const messages = {sent:'Programma inviato a '+person.name+'.', pending:'Email in coda.', sending:'Invio in corso.', failed:'Il servizio email ha rifiutato l’invio.', unknown:'Esito non confermato. Controlla prima di riprovare.'};
    set('services-status', '');
    notice(messages[result.status] || messages.unknown, result.status === 'sent' || result.status === 'pending' ? 'success' : 'error');
  } catch (error) {
    set('services-status', error.message);
  } finally { button.disabled = false; }
}

function peopleIndex() {
  const people = new Map();
  for (const entry of catalog) {
    if (entry.kind !== 'speaker' || entry.removed) continue;
    const name = [entry.firstName, entry.lastName].filter(Boolean).join(' ');
    if (name) people.set(keyOf(name), {name, history:{}});
  }
  const past = today();
  for (const event of events) {
    if (!event.date || (event.end || event.date) >= past || isCancelled(event)) continue;
    for (const [role] of roles) {
      const person = people.get(keyOf(event[role]));
      if (!person) continue;
      const previous = person.history[role];
      if (!previous || sortedEvents(previous,event) < 0) person.history[role] = event;
    }
  }
  return [...people.values()].sort((a,b) => a.name.localeCompare(b.name,'it'));
}

function closePersonTooltip() {
  const tip = byId('services-person-tooltip');
  tip.hidden = true;
}

function showPersonTooltip(anchor, person) {
  const tip = byId('services-person-tooltip');
  tip.replaceChildren(make('strong', 'Ultimi servizi · '+person.name));
  for (const [key,label] of roles) {
    const event = person.history[key];
    const line = make('div', '', 'services-tooltip-row');
    line.append(make('strong', label), make('span', event ? dateText(event.date)+' · '+event.title : 'Nessun servizio precedente'));
    tip.append(line);
  }
  tip.hidden = false;
  const rect = anchor.getBoundingClientRect();
  const viewport = document.documentElement;
  const width = tip.offsetWidth;
  const height = tip.offsetHeight;
  const left = rect.left - width - 8 >= 8 ? rect.left - width - 8 : rect.right + 8;
  const top = rect.top + height <= viewport.clientHeight - 8 ? rect.top : viewport.clientHeight - height - 8;
  tip.style.left = Math.max(8,Math.min(left,viewport.clientWidth-width-8))+'px';
  tip.style.top = Math.max(8,top)+'px';
}

function showPersonAssignments(person) {
  closePersonTooltip();
  const personKey = keyOf(person.name);
  const recent = events.filter(event => event.date && !isCancelled(event))
    .sort((a,b) => sortedEvents(b,a))
    .flatMap(event => roles.filter(([role]) => (event[role] || '').split(',').some(name => keyOf(name) === personKey))
      .map(([,label]) => ({event,label}))).slice(0,3);
  set('services-history-person', person.name);
  const list = byId('services-history-list');
  list.replaceChildren();
  const currentDate = today();
  for (const {event,label} of recent) {
    const item = make('li');
    const link = make('a', event.title);
    link.href = eventDetailsUrl(event.id);
    const date = make('time',dateText(event.date));
    date.dateTime = event.date;
    const badge = make('span',label);
    badge.className = 'services-history-badge';
    item.append(date, link, badge);
    const completed = (event.end || event.date) < currentDate;
    item.append(make('span', completed ? 'Concluso' : 'Programmato',
      'services-history-badge '+(completed ? 'services-history-completed' : 'services-history-future')));
    list.append(item);
  }
  if (!recent.length) list.append(make('li','Nessun incarico salvato.'));
  byId('services-history-dialog').showModal();
}

function renderPeople() {
  closePersonTooltip();
  const people = peopleIndex();
  byId('services-names').replaceChildren(...people.map(({name}) => {
    const option = make('option');
    option.value = name;
    return option;
  }));
  const target = byId('services-people');
  target.replaceChildren();
  const count = byId('services-people-count');
  count.textContent = String(people.length);
  count.hidden = !people.length;
  if (!people.length) target.append(make('p', 'Nessuna persona nell’anagrafica Relatori.'));
  for (const person of people) {
    const row = make('div', '', 'services-person-row');
    const name = make('button', person.name, 'services-person-name');
    name.type = 'button';
    name.draggable = mayEdit();
    name.setAttribute('aria-describedby', 'services-person-tooltip');
    name.addEventListener('pointerenter', event => { if (event.pointerType === 'mouse') showPersonTooltip(name,person); });
    name.addEventListener('pointerleave', closePersonTooltip);
    name.addEventListener('focus', () => showPersonTooltip(name,person));
    name.addEventListener('blur', closePersonTooltip);
    name.addEventListener('dragstart', event => {
      closePersonTooltip();
      event.dataTransfer.setData('application/x-agenda-person', person.name);
      event.dataTransfer.setData('text/plain', person.name);
      event.dataTransfer.effectAllowed = 'copy';
    });
    name.onclick = () => {
      if (!mayEdit() || !lastInput?.isConnected || lastInput.disabled) {
        showPersonTooltip(name, person);
        return;
      }
      lastInput.value = person.name;
      lastInput.dispatchEvent(new Event('input'));
      lastInput.focus();
    };
    const historyButton = make('button', '', 'services-person-history');
    historyButton.type = 'button';
    historyButton.title = 'Ultimi 3 incarichi';
    historyButton.setAttribute('aria-label','Ultimi 3 incarichi di '+person.name);
    historyButton.setAttribute('aria-haspopup','dialog');
    historyButton.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9 8h6m-6 4h6m-6 4h4"/></svg>';
    historyButton.onclick = () => showPersonAssignments(person);
    row.append(name,historyButton);
    if (mayEdit()) {
      const email = make('button', '', 'services-person-mail');
      email.type = 'button';
      email.disabled = !speakerEmails.has(keyOf(person.name));
      const label = email.disabled ? 'Email mancante in Relatori per '+person.name : 'Invia il programma del mese a '+person.name;
      email.setAttribute('aria-label', label);
      email.title = label;
      email.innerHTML = '<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" aria-hidden="true"><rect x="3" y="5" width="18" height="14" rx="3"/><path d="m4 7 8 6 8-6"/></svg>';
      email.onclick = () => sendProgram(person, email);
      row.append(email);
    }
    target.append(row);
  }
}

async function getCalendar() {
  const fresh = await jsonApi('/api/events');
  if (!Array.isArray(fresh)) throw new Error('Calendario non disponibile.');
  return fresh;
}

async function refreshSettings() {
  const result = await jsonApi('/api/service-settings');
  visibility = result.visibility ?? {};
  speakerEmails = new Map((result.contacts ?? []).map(({name,email}) => [name,email]));
}

async function load() {
  if (busy || refreshing || drafts.size || document.hidden) return;
  refreshing = true;
  if (!ready) set('services-status', 'Caricamento del calendario…');
  try {
    const [calendar, names, rules] = await Promise.allSettled([
      getCalendar(), jsonApi('/api/catalog'), refreshSettings()
    ]);
    if (busy) return;
    if (calendar.status === 'rejected') throw calendar.reason;
    if (drafts.size) return;
    const nextCatalog = names.status === 'fulfilled' ? names.value : catalog;
    const nextSnapshot = JSON.stringify([calendar.value, nextCatalog, visibility, [...speakerEmails]]);
    const changed = nextSnapshot !== lastRefresh;
    const first = !ready;
    events = calendar.value;
    catalog = nextCatalog;
    lastRefresh = nextSnapshot;
    ready = true;
    if (first) set('services-status', mayEdit() ? '' : 'Il tuo account può consultare ed esportare il programma.');
    if (rules.status === 'rejected' && first) set('services-status', 'Impostazioni condivise temporaneamente non disponibili.');
    if (changed) {
      updateYearChoices();
      renderEvents();
      renderPeople();
    }
  } catch (error) {
    if (!ready) set('services-status', error.message);
  } finally { refreshing = false; }
}

async function save() {
  if (!drafts.size || !mayEdit() || busy) return;
  busy = true;
  set('services-status', 'Salvataggio delle assegnazioni…');
  renderEvents();
  let savedCount = 0;
  const errors = [];
  const conflicts = new Set();
  try {
    for (const [id, draft] of drafts) {
      const index = events.findIndex(event => event.id === id);
      const event = events[index];
      if (!event) continue;
      try {
        const response = await apiFetch('/api/events', {
          method: 'PUT', headers: {'Content-Type': 'application/json'},
          body: JSON.stringify({...event, ...draft})
        });
        const saved = await response.json();
        if (!response.ok) {
          if (response.status === 409) conflicts.add(id);
          throw new Error(saved.error || 'Salvataggio non riuscito.');
        }
        events[index] = saved;
        drafts.delete(id);
        savedCount++;
      } catch (error) {
        errors.push(event.title+': '+error.message);
      }
    }
    if (conflicts.size) {
      try {
        const latest = await getCalendar();
        for (const id of conflicts) {
          const index = events.findIndex(event => event.id === id);
          const fresh = latest.find(event => event.id === id);
          const old = events[index];
          if (!fresh) {
            events.splice(index, 1);
            drafts.delete(id);
            continue;
          }
          events[index] = fresh;
          const previousDraft = drafts.get(id);
          const nextDraft = assignments(fresh);
          for (const [key] of roles) {
            if (previousDraft[key] !== (old[key] || '') && (fresh[key] || '') === (old[key] || '')) nextDraft[key] = previousDraft[key];
          }
          if (roles.some(([key]) => nextDraft[key] !== (fresh[key] || ''))) drafts.set(id, nextDraft);
          else drafts.delete(id);
        }
        errors.push('Calendario aggiornato per gli eventi in conflitto. Controlla gli incarichi prima di salvare di nuovo.');
      } catch {
        errors.push('Aggiornamento non riuscito. Riprova dopo aver ricaricato il calendario.');
      }
    }
    set('services-status', errors.join(' '));
    if (savedCount) notice(savedCount === 1 ? 'Assegnazione salvata nel calendario.' : savedCount+' eventi aggiornati nel calendario.');
    renderPeople();
  } finally {
    busy = false;
    renderEvents();
  }
}

function download(blob, filename, target) {
  const url = URL.createObjectURL(blob);
  const link = make('a', 'Scarica '+filename);
  link.href = url;
  link.download = filename;
  if (target) {
    exportUrls.push(url);
    target.append(link);
  } else {
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }
}

function imageText(ctx, text, maxWidth) {
  const chars = Array.from(text);
  if (ctx.measureText(text).width <= maxWidth) return text;
  while (chars.length && ctx.measureText(chars.join('')+'…').width > maxWidth) chars.pop();
  return chars.join('')+'…';
}

function programImage(title, items, page) {
  const canvas = make('canvas');
  canvas.width = 1200;
  canvas.height = 192 + items.length*108;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Immagine non disponibile in questo browser.');
  ctx.fillStyle = '#f0f5f9';
  ctx.fillRect(0,0,canvas.width,canvas.height);
  ctx.fillStyle = '#173654';
  ctx.fillRect(0,0,1200,152);
  ctx.fillStyle = '#d8eaf5';
  ctx.font = '600 23px system-ui';
  ctx.fillText('AGENDA RUCHHEIM  ·  PROGRAMMA SERVIZI',40,45);
  ctx.fillStyle = '#fff';
  ctx.font = '700 35px system-ui';
  ctx.fillText(imageText(ctx,title,1120),40,102);
  ctx.font = '500 18px system-ui';
  if(page) ctx.fillText(page,40,132);
  items.forEach((event,index) => {
    const y = 172+index*108;
    ctx.fillStyle = '#fff';
    ctx.fillRect(32,y,1136,96);
    ctx.fillStyle = '#285774';
    ctx.font = '600 19px system-ui';
    ctx.fillText([dateText(event.date),displayTime(event),isCancelled(event) ? 'Annullato' : ''].filter(Boolean).join(' · '),50,y+25);
    ctx.fillStyle = '#173654';
    ctx.font = '700 25px system-ui';
    ctx.fillText(imageText(ctx,event.title,1095),50,y+55);
    ctx.font = '500 21px system-ui';
    roles.forEach(([key,label],i) => {
      ctx.fillText(imageText(ctx,label+': '+(event[key] || 'Da assegnare'),535),50+i*555,y+82);
    });
  });
  return new Promise((resolve,reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(new Error('Esportazione immagine non riuscita.')), 'image/png'));
}

async function exportProgram(event) {
  event.preventDefault();
  const custom = byId('services-export-scope').value === 'range';
  const [from,to] = custom ? [byId('services-from').value,byId('services-to').value] : monthBounds(month);
  if (!from || !to || from > to) {
    set('services-export-status','Indica un intervallo valido.');
    return;
  }
  if (drafts.size || busy) {
    set('services-export-status','Salva le assegnazioni prima di esportare.');
    return;
  }
  busy = true;
  renderEvents();
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  for (const button of buttons) button.disabled = true;
  const output = byId('services-export-files');
  output.replaceChildren();
  exportUrls.splice(0).forEach(url => URL.revokeObjectURL(url));
  set('services-export-status','Preparazione del programma…');
  try {
    const [fresh] = await Promise.all([getCalendar(), refreshSettings()]);
    events = fresh;
    const items = forPeriod(from,to);
    if (!items.length) {
      set('services-export-status','Nessun appuntamento nel periodo selezionato.');
      return;
    }
    const exportMonth = from.slice(0,7);
    const label = custom ? dateText(from)+' – '+dateText(to) : monthTitle(exportMonth);
    const filename = 'programma-servizi-'+(custom ? from+'_'+to : exportMonth);
    if (event.submitter?.value !== 'png') {
      await pdfLogoReady();
      const groups = new Map();
      for (const item of items) {
        const firstMonth = (item.date > from ? item.date : from).slice(0,7);
        const last = item.end || item.date;
        const lastMonth = (last < to ? last : to).slice(0,7);
        const date = new Date(firstMonth+'-01T12:00:00Z');
        for (let key = firstMonth; key <= lastMonth; ) {
          if (!groups.has(key)) groups.set(key, []);
          groups.get(key).push({
            title:item.title+(isCancelled(item) ? ' (Annullato)' : ''),
            fields:[['Data',dateText(item.date)],['Orario',displayTime(item)],['Guida/Conduzione',item.responsible || ''],['Relatore',item.speaker || '']]
          });
          if (key === lastMonth) break;
          date.setUTCMonth(date.getUTCMonth()+1);
          key = date.toISOString().slice(0,7);
        }
      }
      const monthly = [...groups.keys()].sort().map(key => ({label:monthTitle(key), events:groups.get(key)}));
      download(agendaPdf('Programma servizi',[],{monthly}),filename+'.pdf');
    } else {
      const pageSize = 24;
      const pageCount = Math.ceil(items.length/pageSize);
      for (let i=0; i<pageCount; i++) {
        const page = await programImage(label,items.slice(i*pageSize,(i+1)*pageSize),pageCount>1 ? 'Parte '+(i+1)+' di '+pageCount : '');
        download(page,filename+(pageCount>1 ? '-'+(i+1) : '')+'.png',pageCount>1 ? output : null);
      }
    }
    if (output.childElementCount) set('services-export-status','Scarica le immagini del periodo qui sotto.');
    else {
      byId('services-export-dialog').close();
      notice('Programma scaricato.');
    }
  } catch (error) {
    set('services-export-status',error.message);
  } finally {
    busy = false;
    for (const button of buttons) button.disabled = false;
    renderEvents();
    renderPeople();
  }
}

export function initServices() {
  byId('services-page').hidden = false;
  document.body.append(byId('notice'));
  const tooltip = make('div', '', 'services-person-tooltip');
  tooltip.id = 'services-person-tooltip';
  tooltip.setAttribute('role','tooltip');
  tooltip.hidden = true;
  document.body.append(tooltip);
  window.addEventListener('scroll', closePersonTooltip, true);
  window.addEventListener('resize', closePersonTooltip);
  document.addEventListener('keydown', event => { if (event.key === 'Escape') closePersonTooltip(); });
  const catalogDialog = byId('catalog-dialog');
  byId('services-edit-people').hidden = !isAdmin();
  byId('services-edit-people').onclick = () => document.querySelector('[data-catalog="speaker"]').click();
  catalogDialog.addEventListener('close', async () => {
    try {
      catalog = await jsonApi('/api/catalog');
      try { await refreshSettings(); } catch {}
      renderPeople();
    } catch (error) { notice(error.message,'error'); }
  });
  const exportDialog = byId('services-export-dialog');
  byId('services-export-open').onclick = () => exportDialog.showModal();
  const monthSelect = byId('services-month');
  const labels = new Intl.DateTimeFormat('it-IT',{month:'long',timeZone:'UTC'});
  for (let i=0; i<12; i++) {
    const option = make('option',capitalize(labels.format(new Date(Date.UTC(2026,i,1)))));
    option.value = String(i+1).padStart(2,'0');
    monthSelect.append(option);
  }
  const year = byId('services-year');
  const fromControls = () => {
    if (year.value && monthSelect.value) selectMonth(year.value+'-'+monthSelect.value);
  };
  monthSelect.onchange = year.onchange = fromControls;
  byId('services-prev').onclick = () => stepMonth(-1);
  byId('services-next').onclick = () => stepMonth(1);
  byId('services-current').onclick = () => selectMonth(today().slice(0,7));
  byId('services-missing').onchange = renderEvents;
  const refreshWhenIdle = () => {
    if (!document.activeElement?.matches('#services-page :is(input, select, button, summary)') && !catalogDialog.open && !exportDialog.open && !byId('services-history-dialog').open) load();
  };
  document.addEventListener('visibilitychange', refreshWhenIdle);
  window.addEventListener('focus', refreshWhenIdle);
  setInterval(refreshWhenIdle, 45000);
  byId('services-save').onclick = save;
  byId('services-export').onsubmit = exportProgram;
  byId('services-export-scope').onchange = event => {
    const custom = event.target.value === 'range';
    byId('services-range').hidden = !custom;
    const [from,to] = monthBounds(month);
    if (custom && !byId('services-from').value) {
      byId('services-from').value = from;
      byId('services-to').value = to;
    }
  };
  window.addEventListener('beforeunload',event=>{
    if (drafts.size) { event.preventDefault(); event.returnValue = true; }
  });
  const requested = new URL(location.href).searchParams.get('mese');
  selectMonth(validMonth(requested) ? requested : today().slice(0,7));
  load();
}
