import {apiFetch, isAdmin, jsonApi, mayEdit} from './session.js';
import {agendaPdf, pdfLogoReady} from './agenda-pdf.js';

const byId = id => document.getElementById(id);
const roles = [['responsible', 'Conduzione'], ['speaker', 'Relatore']];
const keyOf = value => String(value ?? '').trim().normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('it');
const dateFormat = new Intl.DateTimeFormat('it-IT', {dateStyle: 'medium', timeZone: 'UTC'});
const monthFormat = new Intl.DateTimeFormat('it-IT', {month: 'long', year: 'numeric', timeZone: 'UTC'});
const today = () => new Intl.DateTimeFormat('sv-SE', {timeZone: 'Europe/Berlin'}).format(new Date());
const validMonth = value => /^[0-9]{4}-(0[1-9]|1[0-2])$/.test(value ?? '') && !value.startsWith('0000');
const dateText = value => dateFormat.format(new Date(value + 'T12:00:00Z'));
const monthTitle = value => monthFormat.format(new Date(value + '-01T12:00:00Z'));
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
let ready = false;
let busy = false;
let rosterBusy = false;
let lastInput;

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
  byId('services-year').value = month.slice(0,4);
  byId('services-prev').disabled = month === '0001-01';
  byId('services-next').disabled = month === '9999-12';
  lastInput = null;
  renderEvents();
}

function stepMonth(delta) {
  const date = new Date(month+'-01T12:00:00Z');
  date.setUTCMonth(date.getUTCMonth()+delta);
  selectMonth(date.toISOString().slice(0,7));
}

function forPeriod(from, to) {
  return events.filter(event => event.date && event.date <= to && (event.end || event.date) >= from).sort(sortedEvents);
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
    const header = make('header');
    const info = make('div');
    info.append(make('p', [dateText(event.date), event.end && event.end !== event.date ? dateText(event.end) : '', displayTime(event)].filter(Boolean).join(' · '), 'services-event-date'));
    info.append(make('h3', event.title));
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

function peopleIndex() {
  const people = new Map();
  for (const entry of catalog) {
    if (entry.kind !== 'speaker') continue;
    const name = [entry.firstName, entry.lastName].filter(Boolean).join(' ');
    people.set(keyOf(name), {name, shared: !entry.removed, removed: Boolean(entry.removed), history: {}});
  }
  const past = today();
  for (const event of events) {
    for (const [role] of roles) {
      const name = event[role]?.trim();
      if (!name) continue;
      const key = keyOf(name);
      const person = people.get(key) ?? {name, shared: false, removed: false, history: {}};
      people.set(key, person);
      if (!event.date || (event.end || event.date) >= past || isCancelled(event)) continue;
      const old = person.history[role];
      if (!old || sortedEvents(old, event) < 0) person.history[role] = event;
    }
  }
  return [...people.values()].filter(person => !person.removed).sort((a,b) => a.name.localeCompare(b.name,'it'));
}

function renderPeople() {
  const people = peopleIndex();
  const search = keyOf(byId('services-search').value);
  const datalist = byId('services-names');
  datalist.replaceChildren(...people.map(person => {
    const option = make('option');
    option.value = person.name;
    return option;
  }));
  const target = byId('services-people');
  const results = people.filter(person => keyOf(person.name).includes(search));
  target.replaceChildren();
  if (!results.length) target.append(make('p', search ? 'Nessun nome trovato.' : 'Nessuna persona nell’elenco.'));
  for (const person of results) {
    const details = make('details', '', 'services-person');
    const summary = make('summary', person.name);
    const panel = make('div', '', 'services-person-info');
    for (const [key, title] of roles) {
      const event = person.history[key];
      const line = make('p');
      line.append(make('strong', title), make('span', event ? dateText(event.date)+' · '+event.title : 'Nessun incarico passato'));
      panel.append(line);
    }
    if (mayEdit()) {
      const action = make('button', 'Usa nel campo selezionato', 'plain');
      action.type = 'button';
      action.onclick = () => {
        if (!lastInput?.isConnected || lastInput.disabled) {
          set('services-status', 'Seleziona prima un campo Conduzione o Relatore.');
          return;
        }
        lastInput.value = person.name;
        lastInput.dispatchEvent(new Event('input'));
        lastInput.focus();
      };
      panel.append(action);
    }
    if (isAdmin() && person.shared) {
      const remove = make('button', 'Rimuovi dall’elenco', 'plain');
      remove.type = 'button';
      remove.onclick = () => {
        if (confirm('Rimuovere «'+person.name+'» dall’elenco condiviso?')) {
          changeRoster({firstName:person.name, remove:true});
        }
      };
      panel.append(remove);
    }
    const preview = make('div', '', 'services-person-preview');
    preview.setAttribute('aria-hidden','true');
    for (const line of panel.querySelectorAll('p')) preview.append(line.cloneNode(true));
    details.append(summary, panel);
    const row = make('div', '', 'services-person-row');
    row.append(details, preview);
    target.append(row);
  }
}

async function changeRoster(data) {
  if (!isAdmin() || rosterBusy) return false;
  rosterBusy = true;
  try {
    await jsonApi('/api/catalog', {kind:'speaker', ...data});
    catalog = await jsonApi('/api/catalog');
    renderPeople();
    set('services-status', 'Elenco condiviso aggiornato.');
    return true;
  } catch (error) {
    set('services-status', error.message);
    return false;
  } finally { rosterBusy = false; }
}

async function getCalendar() {
  const fresh = await jsonApi('/api/events');
  if (!Array.isArray(fresh)) throw new Error('Calendario non disponibile.');
  return fresh;
}

async function load() {
  if (busy) return;
  if (drafts.size && !confirm('Ricaricare il calendario e scartare le assegnazioni non salvate?')) return;
  busy = true;
  byId('services-refresh').disabled = true;
  set('services-status', 'Caricamento del calendario…');
  try {
    const [calendar, names] = await Promise.allSettled([getCalendar(), jsonApi('/api/catalog')]);
    if (calendar.status === 'rejected') throw calendar.reason;
    events = calendar.value;
    ready = true;
    drafts.clear();
    if (names.status === 'fulfilled') catalog = names.value;
    set('services-status', names.status === 'rejected' ? 'Elenco condiviso non disponibile. Puoi usare i nomi già presenti nel calendario.' : mayEdit() ? '' : 'Il tuo account può consultare ed esportare il programma.');
    renderPeople();
  } catch (error) {
    set('services-status', error.message);
  } finally {
    busy = false;
    byId('services-refresh').disabled = false;
    renderEvents();
  }
}

async function save() {
  if (!drafts.size || !mayEdit() || busy) return;
  busy = true;
  byId('services-refresh').disabled = true;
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
    set('services-status', [savedCount ? savedCount+' assegnazioni evento salvate nel calendario.' : '', ...errors].filter(Boolean).join(' '));
    renderPeople();
  } finally {
    busy = false;
    byId('services-refresh').disabled = false;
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
  byId('services-refresh').disabled = true;
  renderEvents();
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  for (const button of buttons) button.disabled = true;
  const output = byId('services-export-files');
  output.replaceChildren();
  exportUrls.splice(0).forEach(url => URL.revokeObjectURL(url));
  set('services-export-status','Preparazione del programma…');
  try {
    events = await getCalendar();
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
      const rows = items.map(item => ({
        title: item.title+(isCancelled(item) ? ' (Annullato)' : ''),
        fields: [['Data',dateText(item.date)],['Orario',displayTime(item)],['Guida/Conduzione',item.responsible || ''],['Relatore',item.speaker || '']]
      }));
      download(agendaPdf('Programma servizi · '+label,rows),filename+'.pdf');
    } else {
      const pageSize = 24;
      const pageCount = Math.ceil(items.length/pageSize);
      for (let i=0; i<pageCount; i++) {
        const page = await programImage(label,items.slice(i*pageSize,(i+1)*pageSize),pageCount>1 ? 'Parte '+(i+1)+' di '+pageCount : '');
        download(page,filename+(pageCount>1 ? '-'+(i+1) : '')+'.png',pageCount>1 ? output : null);
      }
    }
    set('services-export-status',output.childElementCount ? 'Scarica le immagini del periodo qui sotto.' : 'Programma pronto.');
  } catch (error) {
    set('services-export-status',error.message);
  } finally {
    busy = false;
    byId('services-refresh').disabled = false;
    for (const button of buttons) button.disabled = false;
    renderEvents();
    renderPeople();
  }
}

export function initServices() {
  byId('services-page').hidden = false;
  byId('services-manage').hidden = !isAdmin();
  const monthSelect = byId('services-month');
  const labels = new Intl.DateTimeFormat('it-IT',{month:'long',timeZone:'UTC'});
  for (let i=0; i<12; i++) {
    const option = make('option',labels.format(new Date(Date.UTC(2026,i,1))));
    option.value = String(i+1).padStart(2,'0');
    monthSelect.append(option);
  }
  const year = byId('services-year');
  const fromControls = () => {
    if (!year.reportValidity()) return;
    selectMonth(year.value.padStart(4,'0')+'-'+monthSelect.value);
  };
  monthSelect.onchange = year.onchange = fromControls;
  byId('services-prev').onclick = () => stepMonth(-1);
  byId('services-next').onclick = () => stepMonth(1);
  byId('services-current').onclick = () => selectMonth(today().slice(0,7));
  byId('services-missing').onchange = renderEvents;
  byId('services-search').oninput = renderPeople;
  byId('services-refresh').onclick = load;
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
  byId('services-person-form').onsubmit = async event => {
    event.preventDefault();
    const form = event.currentTarget;
    if (await changeRoster(Object.fromEntries(new FormData(form)))) form.reset();
  };
  window.addEventListener('beforeunload',event=>{
    if (drafts.size) { event.preventDefault(); event.returnValue = true; }
  });
  const requested = new URL(location.href).searchParams.get('mese');
  selectMonth(validMonth(requested) ? requested : today().slice(0,7));
  load();
}
