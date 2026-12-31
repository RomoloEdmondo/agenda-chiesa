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
function warnBeforeUnload(event) {
  event.preventDefault();
  event.returnValue = true;
}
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
let openEventEditor;
const weekdayFormat = new Intl.DateTimeFormat('it-IT', {weekday:'short', timeZone:'UTC'});
const monthShort = new Intl.DateTimeFormat('it-IT', {month:'short', timeZone:'UTC'});

function monthBounds(value) {
  const [year, part] = value.split('-').map(Number);
  const end = new Date(value + '-01T12:00:00Z');
  end.setUTCFullYear(year, part, 0);
  return [value+'-01', value+'-'+String(end.getUTCDate()).padStart(2,'0')];
}

function yearRange() {
  const year = Number(today().slice(0,4));
  return {first:Math.max(1,year-3), last:Math.min(9999,year+4)};
}

function selectMonth(value, {preserveHash=false}={}) {
  if (!validMonth(value)) return;
  const {first,last} = yearRange();
  const firstMonth = String(first).padStart(4,'0')+'-01';
  const lastMonth = String(last).padStart(4,'0')+'-12';
  month = value < firstMonth ? firstMonth : value > lastMonth ? lastMonth : value;
  const url = new URL(location.href);
  url.searchParams.set('mese', month);
  if (!preserveHash) url.hash = '';
  history.replaceState(null, '', url);
  byId('services-month').value = month.slice(5);
  updateYearChoices(first,last);
  byId('services-prev').disabled = month === firstMonth;
  byId('services-next').disabled = month === lastMonth;
  lastInput = null;
  renderEvents();
  if (ready) load();
}

function updateYearChoices(first,last) {
  const select = byId('services-year');
  if (select.options[0]?.value !== String(first).padStart(4,'0')) {
    const options = [];
    for (let year = first; year <= last; year++) {
      const option = make('option', String(year));
      option.value = String(year).padStart(4,'0');
      options.push(option);
    }
    select.replaceChildren(...options);
  }
  select.value = month.slice(0,4);
}

function applyEventChange(id, saved) {
  const index = events.findIndex(event => event.id === id);
  if (index < 0) return;
  if (saved) {
    const draft = drafts.get(id);
    if (draft) {
      const current = assignments(events[index]);
      const updated = assignments(saved);
      const rebased = {...updated};
      for (const [key] of roles) {
        if (draft[key] !== current[key]) rebased[key] = draft[key];
      }
      if (roles.some(([key]) => rebased[key] !== updated[key])) drafts.set(id, rebased);
      else drafts.delete(id);
    }
    events[index] = saved;
  } else {
    events.splice(index, 1);
    drafts.delete(id);
  }
  lastInput = null;
  renderEvents();
  renderPeople();
  const button = byId('services-events').querySelector('[data-services-event="'+CSS.escape(id)+'"]');
  if (button && !byId('services-history-dialog').open) button.focus({preventScroll:true});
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
  if (drafts.size) window.addEventListener('beforeunload', warnBeforeUnload);
  else window.removeEventListener('beforeunload', warnBeforeUnload);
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

let responses=[];
let substitution;

const responseLabels={pending:'In attesa',confirmed:'Confermato',declined:'Non disponibile'};
let responseUpdate=0;

const pickerIcons={
  chevron:'<path d="m6 9 6 6 6-6"/>',
  pending:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
  confirmed:'<path d="m5 12 4 4L19 6"/>',
  declined:'<circle cx="12" cy="12" r="9"/><path d="M8 12h8"/>'
};
const pickerIcon=key=>'<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+pickerIcons[key]+'</svg>';
let pickerAnchor;

function closeServicePicker(restoreFocus=false) {
  if(!pickerAnchor)return;
  const anchor=pickerAnchor;
  pickerAnchor=null;
  anchor.setAttribute('aria-expanded','false');
  byId('services-picker').hidePopover();
  if(restoreFocus && anchor.isConnected)anchor.focus({preventScroll:true});
}

function positionServicePicker() {
  const panel=byId('services-picker');
  if(!pickerAnchor.isConnected){closeServicePicker();return;}
  const rect=pickerAnchor.getBoundingClientRect();
  const viewport=window.visualViewport;
  const edge=8, gap=5;
  const left=viewport?.offsetLeft??0, top=viewport?.offsetTop??0;
  const right=left+(viewport?.width??document.documentElement.clientWidth);
  const bottom=top+(viewport?.height??window.innerHeight);
  if(rect.bottom<top || rect.top>bottom){closeServicePicker();return;}
  const people=panel.dataset.kind==='people';
  const width=Math.min(right-left-edge*2,Math.max(people?215:205,rect.width));
  const below=bottom-rect.bottom-gap-edge, above=rect.top-top-gap-edge;
  panel.style.width=width+'px';
  panel.style.maxHeight='none';
  const naturalHeight=panel.offsetHeight;
  const openAbove=below<naturalHeight && above>below;
  const available=people?bottom-top-edge*2:Math.min(350,(bottom-top)*.6,openAbove?above:below);
  panel.style.maxHeight=Math.max(0,available)+'px';
  const y=openAbove?rect.top-gap-panel.offsetHeight:rect.bottom+gap;
  panel.style.left=Math.max(left+edge,Math.min(rect.left,right-width-edge))+'px';
  panel.style.top=Math.max(top+edge,Math.min(y,bottom-edge-panel.offsetHeight))+'px';
}

function preparePickerTrigger(button,label) {
  button.type='button';
  button.setAttribute('aria-label',label);
  button.setAttribute('aria-haspopup','menu');
  button.setAttribute('aria-expanded','false');
  button.setAttribute('aria-controls','services-picker-options');
}

function openServicePicker(anchor,{kind,label,options,selected,onPick,focusLast=false}) {
  if(pickerAnchor===anchor){closeServicePicker(true);return;}
  closeServicePicker();
  const panel=byId('services-picker'), menu=byId('services-picker-options');
  panel.dataset.kind=kind;
  byId('services-picker-title').textContent=label;
  menu.replaceChildren();
  for(const {value,title,icon} of options){
    const option=make('button','','services-picker-option');
    option.type='button';
    option.tabIndex=-1;
    if(icon)option.dataset.tone=icon;
    option.setAttribute('role','menuitemradio');
    const checked=(kind==='people'?keyOf(value):value)===selected;
    option.setAttribute('aria-checked',String(checked));
    if(icon)option.innerHTML=pickerIcon(icon);
    option.append(make('span',title,'services-picker-label'));
    if(checked)option.insertAdjacentHTML('beforeend',pickerIcon('confirmed'));
    option.onclick=()=>{
      closeServicePicker(kind==='status');
      onPick(value);
    };
    menu.append(option);
  }
  if(!options.length)menu.append(make('p','Nessun nome in elenco. Puoi scriverlo nel campo.','services-picker-empty'));
  pickerAnchor=anchor;
  anchor.setAttribute('aria-expanded','true');
  panel.showPopover();
  positionServicePicker();
  if(!pickerAnchor)return;
  const choices=menu.querySelectorAll('button');
  const focus=focusLast?choices[choices.length-1]:menu.querySelector('[aria-checked="true"]')??choices[0];
  (focus??menu).focus({preventScroll:true});
  if(focus && panel.scrollHeight>panel.clientHeight){
    const item=focus.getBoundingClientRect(), bounds=panel.getBoundingClientRect();
    const titleBottom=byId('services-picker-title').getBoundingClientRect().bottom;
    panel.scrollTop+=Math.max(0,item.bottom-bounds.bottom)+Math.min(0,item.top-titleBottom);
  }
}

function bindServicePicker() {
  const panel=byId('services-picker');
  panel.onkeydown=event=>{
    if(event.key==='Escape' || event.key==='Tab'){
      if(event.key==='Escape')event.preventDefault();
      closeServicePicker(true);
      return;
    }
    const options=[...byId('services-picker-options').querySelectorAll('button')];
    if(!options.length || !['ArrowUp','ArrowDown','Home','End'].includes(event.key))return;
    event.preventDefault();
    const index=options.indexOf(document.activeElement);
    const next=event.key==='Home'?0:event.key==='End'?options.length-1:
      (index+(event.key==='ArrowDown'?1:options.length-1))%options.length;
    options[next].focus();
  };
  document.addEventListener('pointerdown',event=>{
    if(pickerAnchor && !pickerAnchor.contains(event.target) && !panel.contains(event.target))closeServicePicker();
  });
  const reposition=()=>{if(pickerAnchor)positionServicePicker();};
  window.addEventListener('scroll',event=>{if(!(event.target instanceof Node) || !panel.contains(event.target))reposition();},true);
  window.addEventListener('resize',reposition);
  window.visualViewport?.addEventListener('resize',reposition);
  window.visualViewport?.addEventListener('scroll',reposition);
}

function assignmentPicker(input,title) {
  const button=make('button','','services-assignment-picker');
  button.innerHTML=pickerIcon('chevron');
  preparePickerTrigger(button,'Scegli un nome per '+title);
  button.disabled=input.disabled;
  const open=(focusLast=false)=>openServicePicker(button,{
    kind:'people',label:'Scegli per '+title,
    options:peopleIndex().map(({name})=>({value:name,title:name})),
    selected:keyOf(input.value),
    focusLast,
    onPick:name=>{
      input.value=name;
      lastInput=input;
      input.dispatchEvent(new Event('input'));
      button.focus({preventScroll:true});
    }
  });
  button.onclick=()=>open();
  for(const control of [button,input])control.addEventListener('keydown',event=>{
    if(!['ArrowDown','ArrowUp'].includes(event.key) || input.disabled)return;
    event.preventDefault();
    open(event.key==='ArrowUp');
  });
  return button;
}

function renderResponseControls(statuses,replacements,event,role,title) {
  statuses.replaceChildren();
  replacements.replaceChildren();
  const draft=drafts.get(event.id);
  if(!mayEdit() || isCancelled(event) || (draft && (draft[role]||'')!==(event[role]||'')))return;
  const assigned=namesForRole(event[role]);
  for(const name of assigned){
    const person=keyOf(name);
    const matches=reply=>reply.eventId===event.id && reply.role===role && reply.person===person;
    const value=responses.find(matches)?.status||'pending';
    const label=assigned.length>1?name+' · '+responseLabels[value]:responseLabels[value];
    const editable=isAdmin();
    const badge=make(editable?'button':'span','','services-response');
    badge.innerHTML=pickerIcon(value);
    badge.dataset.tooltip=label;
    badge.dataset.status=value;
    if(editable){
      const accessibleLabel='Stato '+title+' di '+name+', '+responseLabels[value];
      preparePickerTrigger(badge,accessibleLabel);
      badge.disabled=busy;
      const saveStatus=async status=>{
        if(status===value)return;
        const buttons=[...statuses.querySelectorAll('button.services-response')];
        buttons.forEach(button=>{button.disabled=true;});
        const restoreFocus=document.activeElement===badge;
        responseUpdate++;
        try {
          const result=await jsonApi('/api/service-responses',{eventId:event.id,role,person,status,revision:event.revision??0});
          responses=responses.filter(reply=>!matches(reply));
          if(result.status!=='pending')responses.push(result);
          if(byId('services-missing').checked)renderEvents();
          else if(statuses.isConnected){
            const returnFocus=restoreFocus && (document.activeElement===document.body || document.activeElement===badge);
            renderResponseControls(statuses,replacements,event,role,title);
            if(returnFocus)statuses.querySelectorAll('button.services-response')[assigned.indexOf(name)]?.focus({preventScroll:true});
          }
          notice('Stato dell’incarico aggiornato.');
        } catch(error) {
          notice(error.message,'error');
        } finally {
          responseUpdate++;
          buttons.forEach(button=>{button.disabled=busy;});
        }
      };
      const open=(focusLast=false)=>openServicePicker(badge,{
        kind:'status',label:'Stato dell’incarico',
        options:Object.entries(responseLabels).map(([status,title])=>({value:status,title,icon:status})),
        selected:value,focusLast,onPick:saveStatus
      });
      badge.onclick=()=>open();
      badge.onkeydown=event=>{
        if(!['ArrowDown','ArrowUp'].includes(event.key))return;
        event.preventDefault();
        open(event.key==='ArrowUp');
      };
    } else {
      badge.setAttribute('role','img');
      badge.setAttribute('aria-label',label);
      badge.tabIndex=0;
    }
    statuses.append(badge);
    if(value==='declined'){
      const replace=make('button','','plain services-replace');
      replace.type='button';
      replace.title='Sostituisci '+name;
      replace.setAttribute('aria-label',replace.title);
      replace.innerHTML='<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 7h15m-4-4 4 4-4 4M20 17H5m4-4-4 4 4 4"/></svg>';
      replace.disabled=busy;
      replace.onclick=()=>openSubstitution(event,role,name);
      replacements.append(replace);
    }
  }
}

function openSubstitution(event,role,name) {
  const form=byId('services-replace-form'),select=form.elements.replacement;
  const assigned=namesForRole((drafts.get(event.id)??event)[role]).map(keyOf);
  const choices=peopleIndex().map(person=>person.name).filter(candidate=>!assigned.includes(keyOf(candidate)));
  select.replaceChildren(new Option('Seleziona una persona',''),...choices.map(candidate=>new Option(candidate,candidate)));
  substitution={event,role,name};
  set('services-replace-context',event.title+' · '+dateText(event.date)+' · '+roles.find(([key])=>key===role)[1]);
  set('services-replace-person',name);
  byId('services-replace-dialog').showModal();
}

function bindSubstitution() {
  const dialog=byId('services-replace-dialog'),form=byId('services-replace-form');
  byId('services-replace-cancel').onclick=()=>dialog.close();
  form.onsubmit=event=>{
    event.preventDefault();
    if(!substitution||!mayEdit()||busy)return;
    const {event:appointment,role,name}=substitution;
    const replacement=form.elements.replacement.value;
    if(!replacement)return;
    const draft={...(drafts.get(appointment.id)??assignments(appointment))};
    draft[role]=namesForRole(draft[role]).map(person=>keyOf(person)===keyOf(name)?replacement:person).join(', ');
    drafts.set(appointment.id,draft);
    dialog.close();
    renderEvents();
    notice('Sostituto selezionato. Salva le assegnazioni per aggiornare il programma.');
  };
}

function renderEvents() {
  closeServicePicker();
  const target = byId('services-events');
  target.replaceChildren();
  set('services-period', monthTitle(month));
  showCounts();
  if (!ready) {
    target.append(make('p', 'Carica il calendario per vedere gli appuntamenti.', 'services-empty'));
    return;
  }
  const monthly = forPeriod(...monthBounds(month));
  const list = byId('services-missing').checked ? monthly.filter(event => missing({...event,...drafts.get(event.id)}) || responses.some(reply=>reply.eventId===event.id && reply.status==='declined')) : monthly;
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
    const open = make('button', '', 'services-event-link');
    open.type = 'button';
    open.dataset.servicesEvent = event.id;
    open.onclick = () => openEventEditor(event,list,applyEventChange);
    open.title = 'Apri scheda evento';
    open.setAttribute('aria-label', 'Apri scheda: '+event.title+' · '+dateText(event.date));
    open.append(tile);
    card.append(open);
    const header = make('header');
    const info = make('div');
    info.append(make('h3', event.title));
    const timeLabel = [displayTime(event), event.end && event.end !== event.date ? 'fino al '+dateText(event.end) : ''].filter(Boolean).join(' · ');
    if (timeLabel) info.append(make('p', timeLabel, 'services-event-date'));
    if (event.description?.trim()) info.append(make('p', event.description, 'services-event-description'));
    header.append(info, make('span', '', 'services-event-state'));
    card.append(header);
    const fields = make('div', '', 'services-fields');
    for (const [key, title] of roles) {
      const heading=make('div','','services-assignment-heading');
      const statuses=make('div','','services-responses');
      const replacements=make('div','','services-replacements');
      heading.append(make('span',title,'services-assignment-title'),replacements);
      renderResponseControls(statuses,replacements,event,key,title);
      const input = make('input');
      input.value = (drafts.get(event.id) ?? event)[key] || '';
      input.maxLength = 5000;
      input.placeholder = 'Da assegnare';
      input.setAttribute('aria-label',title);
      input.disabled = busy || !mayEdit();
      const mirror = make('span', '', 'services-field-value');
      mirror.setAttribute('aria-hidden','true');
      const reflectValue = () => {
        mirror.textContent = input.value || input.placeholder;
        mirror.toggleAttribute('data-placeholder',!input.value);
      };
      reflectValue();
      installDropTarget(input);
      input.addEventListener('focus', () => { lastInput = input; });
      input.addEventListener('input', () => {
        reflectValue();
        const updated = {...(drafts.get(event.id) ?? assignments(event)), [key]: input.value.trim()};
        if (roles.every(([role]) => updated[role] === (event[role] || ''))) drafts.delete(event.id);
        else drafts.set(event.id, updated);
        renderResponseControls(statuses,replacements,event,key,title);
        markCard(card, event);
        showCounts();
      });
      const control = make('div', '', 'services-field-control');
      control.append(input,mirror,statuses);
      if(mayEdit())control.append(assignmentPicker(input,title));
      const assignment=make('div','','services-assignment');
      assignment.append(heading,control);
      fields.append(assignment);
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

function namesForRole(value) {
  return String(value || '').split(/[,;/\n]+/).map(name => name.trim().replace(/\s+/g,' ')).filter(Boolean);
}

function assignedPeople(items) {
  const people = new Map();
  for (const event of items) {
    for (const [key] of roles) {
      for (const name of namesForRole(event[key])) people.set(keyOf(name),name);
    }
  }
  for (const {kind,removed,firstName,lastName} of catalog) {
    const name = [firstName,lastName].filter(Boolean).join(' ');
    if (kind === 'speaker' && !removed && people.has(keyOf(name))) people.set(keyOf(name),name);
  }
  return [...people.values()].sort((a,b) => a.localeCompare(b,'it')).map(name => ({
    name, email:speakerEmails.get(keyOf(name))
  }));
}

const calendarOffset = new Intl.DateTimeFormat('en-GB',{
  timeZone:'Europe/Berlin', timeZoneName:'longOffset', hour:'numeric'
});
const calendarStamp = date => date.toISOString().replace(/[-:]|\.\d{3}/g,'');
const calendarText = value => String(value).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g,'')
  .replace(/\\/g,'\\\\').replace(/\r\n|\r|\n/g,'\\n').replace(/[,;]/g,'\\$&');
const nextDate = date => new Date(Date.parse(date+'T00:00:00Z')+86400000).toISOString().slice(0,10);
const hasTime = value => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(value || '');

function berlinStamp(date,time) {
  const wallTime = new Date(date+'T'+time+':00Z');
  const offset = instant => {
    const name = calendarOffset.formatToParts(instant).find(part => part.type === 'timeZoneName').value;
    const match = name.match(/GMT([+-])(\d{2}):(\d{2})/);
    return match ? (match[1] === '-' ? -1 : 1) * (Number(match[2])*60+Number(match[3]))*60000 : 0;
  };
  const initialOffset = offset(new Date(wallTime.getTime()-4*3600000));
  const candidate = new Date(wallTime.getTime()-initialOffset);
  const actualOffset = offset(candidate);
  const adjusted = new Date(wallTime.getTime()-actualOffset);
  return calendarStamp(offset(adjusted) === actualOffset ? adjusted : candidate);
}

function makeCalendar(items,personal) {
  const lines = ['BEGIN:VCALENDAR','VERSION:2.0','PRODID:-//Agenda Ruchheim//Programma Servizi//IT','CALSCALE:GREGORIAN','METHOD:PUBLISH'];
  const stamp = calendarStamp(new Date());
  for (const event of items) {
    const duties = personal(event);
    if (!duties.length) continue;
    const end = event.end && event.end >= event.date ? event.end : event.date;
    const endTime = event.endTime || event.churchtools?.endTime;
    lines.push('BEGIN:VEVENT','UID:'+encodeURIComponent(event.id)+'@agenda-ruchheim','DTSTAMP:'+stamp,
      'SUMMARY:'+calendarText('Servizio '+event.title),
      'LOCATION:'+calendarText(event.place?.trim() || 'Christliche Gemeinde Ruchheim, Oggersheimer Str. 2, 67071 Ludwigshafen'),
      'DESCRIPTION:'+calendarText('Incarico: '+duties.map(([,label]) => label).join(' e ')));
    if (hasTime(event.time)) {
      const first = berlinStamp(event.date,event.time);
      const last = hasTime(endTime) ? berlinStamp(end,endTime) : end > event.date ? berlinStamp(nextDate(end),'00:00') : '';
      lines.push('DTSTART:'+first);
      if (last > first) lines.push('DTEND:'+last);
    } else {
      lines.push('DTSTART;VALUE=DATE:'+event.date.replaceAll('-',''));
      lines.push('DTEND;VALUE=DATE:'+nextDate(end).replaceAll('-',''));
    }
    lines.push('END:VEVENT');
  }
  if (!lines.includes('BEGIN:VEVENT')) return '';
  lines.push('END:VCALENDAR');
  const encoder = new TextEncoder();
  const folded = lines.map(line => {
    let output = '';
    let width = 0;
    for (const char of line) {
      const bytes = encoder.encode(char).length;
      if (width+bytes > 75) { output += '\r\n '; width = 1; }
      output += char;
      width += bytes;
    }
    return output;
  });
  return encodeBytes(encoder.encode(folded.join('\r\n')+'\r\n'));
}

function encodeBytes(bytes) {
  let binary = '';
  for (let offset = 0; offset < bytes.length; offset += 16384) {
    binary += String.fromCharCode(...bytes.subarray(offset,offset+16384));
  }
  return btoa(binary);
}

async function prepareMailProgram(from,to,custom) {
  const [fresh] = await Promise.all([getCalendar(),refreshSettings()]);
  const items = forPeriod(from,to,fresh).filter(event => !isCancelled(event));
  if (!items.length) throw new Error('Nessun appuntamento nel periodo selezionato.');
  if (items.length > 200) throw new Error('Scegli un intervallo con al massimo 200 appuntamenti.');
  const period = custom ? dateText(from)+' – '+dateText(to) : monthTitle(from.slice(0,7));
  const filePeriod = custom ? from+'_'+to : from.slice(0,7);
  return {from,to,period,filePeriod,items,people:assignedPeople(items)};
}

async function mailProgramFile({items,from,to}) {
  await pdfLogoReady();
  const pdf = agendaPdf('Programma servizi',[],{monthly:programPdfMonths(items,from,to)});
  if (pdf.size > 450000) throw new Error('Il PDF è troppo grande per l’invio. Scegli un periodo più breve.');
  return encodeBytes(new Uint8Array(await pdf.arrayBuffer()));
}

async function sendPersonalProgram({name,email},{items,from,period,filePeriod},pdf,{requestResponses=false}={}) {
  const key = keyOf(name);
  const isOwn = value => namesForRole(value).some(assigned => keyOf(assigned) === key);
  const personal = event => roles.filter(([role]) => isOwn(event[role]));
  const ics = makeCalendar(items,personal);
  const schedule = items.flatMap(event => personal(event).map(([,label]) =>
    [dateText(event.date),displayTime(event),event.title,label].filter(Boolean).join(' · ')));
  const url = new URL('./servizi.html', location.href);
  url.searchParams.set('mese',from.slice(0,7));
  const greeting = 'Ciao '+name+',\n\necco il programma servizi per il periodo '+period+'.';
  const attachment = ics ? '\nApri il file .ics allegato per aggiungere i tuoi incarichi al calendario.' : '';
  const signature = '\n\nProgramma completo in allegato e nell’Agenda: '+url.href+'\n\nChristliche Gemeinde Ruchheim';
  const detailed = greeting+'\n\nI TUOI INCARICHI\n'+(schedule.join('\n') || 'Nessun incarico assegnato.')+attachment+signature;
  const body = detailed.length <= 6000 ? detailed : greeting+attachment+signature;
  return jsonApi('/api/mail', {
    id:crypto.randomUUID(), action:ics ? 'program-calendar' : 'program', to:email, subject:'Programma servizi · '+period, body,
    program:{
      name,period,filename:'programma-servizi-'+filePeriod+'.pdf',pdf,ics,requestResponses,
      rows:items.map(event => ({
        ...(requestResponses?{eventId:event.id}:{}),date:dateText(event.date),time:displayTime(event),title:event.title,
        responsible:event.responsible || '',speaker:event.speaker || '',
        color:calendarEventColor(event,catalog),ownResponsible:isOwn(event.responsible),ownSpeaker:isOwn(event.speaker)
      }))
    }
  });
}

async function sendProgram(person, button) {
  if (!mayEdit() || button.disabled) return;
  if (drafts.size || busy) {
    notice('Salva le assegnazioni prima di inviare il programma.','error');
    return;
  }
  button.disabled = true;
  try {
    const details = await prepareMailProgram(...monthBounds(month),false);
    const email = speakerEmails.get(keyOf(person.name));
    if (!email) throw new Error('Nessuna email salvata in Relatori per questa persona.');
    if (!confirm('Inviare il programma di '+details.period+' a '+person.name+' ('+email+')?')) return;
    const result = await sendPersonalProgram({...person,email},details,await mailProgramFile(details),{requestResponses:true});
    const messages = {sent:'Programma inviato a '+person.name+'.', pending:'Email in coda.', sending:'Invio in corso.', failed:'Il servizio email ha rifiutato l’invio.', unknown:'Esito non confermato. Controlla prima di riprovare.'};
    notice(messages[result.status] || messages.unknown, result.status === 'sent' || result.status === 'pending' ? 'success' : 'error');
  } catch (error) { notice(error.message,'error'); }
  finally { button.disabled = !speakerEmails.has(keyOf(person.name)); }
}

function initBulkMail() {
  const dialog = byId('services-mail-dialog');
  const open = byId('services-mail-open');
  const form = byId('services-mail-form');
  const scope = byId('services-mail-scope');
  const from = byId('services-mail-from');
  const to = byId('services-mail-to');
  const confirmations = byId('services-mail-confirmations');
  const preview = byId('services-mail-preview');
  const send = byId('services-mail-send');
  const close = byId('services-mail-close');
  const report = byId('services-mail-result');
  byId('services-mail-result-close').onclick = () => { report.hidden = true; open.focus(); };
  const status = message => set('services-mail-status',message);
  let snapshot;
  let sending = false;
  const reset = () => {
    snapshot = undefined;
    send.hidden = true;
    status('');
    byId('services-mail-warning').hidden = true;
  };
  open.hidden = !mayEdit();
  open.onclick = () => {
    if (drafts.size || busy) {
      notice('Salva le assegnazioni prima di inviare il programma.','error');
      return;
    }
    reset();
    scope.options[0].textContent = monthTitle(month);
    scope.value = 'month';
    confirmations.checked = false;
    [from.value,to.value] = monthBounds(month);
    byId('services-mail-range').hidden = true;
    dialog.showModal();
  };
  form.oninput = event => {
    if (event.target === confirmations) return;
    reset();
    byId('services-mail-range').hidden = scope.value !== 'range';
  };
  form.onsubmit = async event => {
    event.preventDefault();
    reset();
    const custom = scope.value === 'range';
    const bounds = custom ? [from.value,to.value] : monthBounds(month);
    if (!bounds[0] || !bounds[1] || bounds[0] > bounds[1]) {
      status('Indica un intervallo valido.');
      return;
    }
    const query = [scope.value,...bounds].join('|');
    preview.disabled = true;
    status('Controllo dei destinatari…');
    try {
      const details = await prepareMailProgram(...bounds,custom);
      const selected = scope.value === 'range' ? [from.value,to.value] : monthBounds(month);
      if (!dialog.open || query !== [scope.value,...selected].join('|')) return;
      const recipients = details.people.filter(person => person.email);
      const missing = details.people.filter(person => !person.email).map(person => person.name);
      const count = recipients.length;
      const warning = byId('services-mail-warning');
      status(count ? details.period+' · '+count+(count === 1 ? ' destinatario con email' : ' destinatari con email') : '');
      warning.hidden = true;
      if (!count || missing.length) {
        const heading = !details.people.length ? 'Nessuna persona assegnata nel periodo' :
          !count ? 'Nessun destinatario ha un indirizzo email' :
          missing.length === 1 ? '1 indirizzo email mancante' : missing.length+' indirizzi email mancanti';
        set('services-mail-warning-title',heading);
        set('services-mail-missing',missing.join(', '));
        set('services-mail-warning-hint',missing.length ? 'Puoi aggiungere gli indirizzi in Relatori.' : '');
        warning.hidden = false;
      }
      if (recipients.length) {
        snapshot = {details,recipients,missing};
        send.hidden = false;
        set('services-mail-send-label','Invia '+count+' email');
      }
    } catch (error) { status(error.message); }
    finally { preview.disabled = false; }
  };
  dialog.addEventListener('cancel',event => { if (sending) event.preventDefault(); });
  send.onclick = async () => {
    if (!snapshot || sending || drafts.size || busy || !mayEdit()) return;
    const {details,recipients,missing} = snapshot;
    const requestResponses = confirmations.checked;
    snapshot = undefined;
    sending = true;
    send.disabled = preview.disabled = close.disabled = scope.disabled = from.disabled = to.disabled = confirmations.disabled = true;
    let sent = 0;
    const queued = [], failed = [], uncertain = [], skipped = [];
    let problem = '';
    let summary;
    try {
      status('Preparazione degli allegati…');
      const pdf = await mailProgramFile(details);
      for (const [index,person] of recipients.entries()) {
        status('Invio '+(index+1)+' di '+recipients.length+' · '+person.name);
        try {
          const result = await sendPersonalProgram(person,details,pdf,{requestResponses});
          if (result.status === 'sent') sent++;
          else if (['pending','sending'].includes(result.status)) queued.push(person.name);
          else if (result.status === 'failed') failed.push(person.name);
          else uncertain.push(person.name);
        } catch (error) {
          const oldBackend = error.status === 400 && error.message === 'Azione non valida.';
          if (oldBackend || [401,403,429,503].includes(error.status)) {
            problem = oldBackend ? 'La nuova versione del servizio email non è ancora attiva.' : error.message;
            skipped.push(...recipients.slice(index).map(({name}) => name));
            break;
          }
          (error.status && error.status < 500 && error.status !== 409 ? failed : uncertain).push(person.name);
        }
      }
      summary = [sent+' email '+(sent === 1 ? 'inviata' : 'inviate'),
        ...(queued.length ? ['In coda: '+queued.join(', ')] : []),
        ...(failed.length ? ['Non riuscite: '+failed.join(', ')] : []),
        ...(uncertain.length ? ['Esito da verificare: '+uncertain.join(', ')] : []),
        ...(skipped.length ? ['Invio non tentato: '+skipped.join(', ')] : []),problem].filter(Boolean).join(' · ');
    } catch (error) { summary = error.message; }
    finally {
      sending = false;
      send.hidden = true;
      send.disabled = preview.disabled = close.disabled = scope.disabled = from.disabled = to.disabled = confirmations.disabled = false;
      dialog.close();
      report.hidden = false;
      set('services-mail-result-summary',summary);
      set('services-mail-result-missing',missing.length ? missing.length+' email mancanti: '+missing.join(', ') : '');
    }
  };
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

function recentAssignments(name, kind, currentDate, source) {
  const cutoff = new Date(currentDate+'T00:00:00Z');
  cutoff.setUTCDate(cutoff.getUTCDate()-365);
  const from = cutoff.toISOString().slice(0,10);
  const key = keyOf(name);
  return source.filter(event => event.date && (event.end || event.date) >= from && !isCancelled(event))
    .sort(sortedEvents)
    .flatMap(event => {
      if (kind==='type') return keyOf(event.type)===key ? [{event,duties:[]}] : [];
      const duties = roles.filter(([role]) => namesForRole(event[role]).some(person => keyOf(person) === key));
      return duties.length ? [{event,duties}] : [];
    });
}

export async function openCatalogHistory(kind,name,openEvent,shouldOpen) {
  const source = await getCalendar();
  if (!shouldOpen()) return;
  const render = () => showAssignments(kind,name,source,openEvent,(id,saved)=>{
    const index = source.findIndex(event=>event.id===id);
    if (saved && index>=0) source[index] = saved;
    else if (index>=0) source.splice(index,1);
    render();
  });
  render();
}

function showPersonAssignments(person) {
  closePersonTooltip();
  showAssignments('speaker',person.name,events,openEventEditor,(id,saved)=>{
    applyEventChange(id,saved);
    showPersonAssignments(person);
  });
}

function showAssignments(kind,name,source,openEvent,onChange) {
  const currentDate = today();
  const isType = kind==='type';
  const assignments = recentAssignments(name,kind,currentDate,source);
  set('services-history-heading',isType ? 'Ultimi eventi' : 'Ultimi incarichi');
  set('services-history-person',name);
  byId('services-history-person-icon').style.display = isType ? 'none' : '';
  const dialog = byId('services-history-dialog');
  const scroll = byId('services-history-scroll');
  const opening = !dialog.open;
  const previousScroll = scroll.scrollTop;
  const list = byId('services-history-list');
  const empty = byId('services-history-empty');
  list.hidden = !assignments.length;
  empty.hidden = assignments.length > 0;
  empty.textContent = isType ? 'Nessun evento di questo tipo negli ultimi 365 giorni o in programma.' :
    'Nessun incarico negli ultimi 365 giorni o in programma.';
  scroll.setAttribute('aria-label', isType ? 'Elenco cronologico degli eventi' : 'Elenco cronologico degli incarichi');
  const sequence = assignments.map(({event}) => event);

  const rows = document.createDocumentFragment();
  for (const {event,duties} of assignments) {
    const item = make('li');
    const upcoming = (event.end || event.date) >= currentDate;
    item.dataset.state = upcoming ? 'future' : 'completed';

    const open = make('button','', 'services-history-event');
    open.type = 'button';
    open.onclick = () => openEvent(event,sequence,onChange);
    const heading = make('span','', 'services-history-event-meta');
    const date = make('time',dateText(event.date));
    date.dateTime = event.date;
    heading.append(date);
    if (upcoming) heading.append(make('span','In programma','services-history-status'));

    const badges = make('span','', 'services-history-duties');
    for (const [role,label] of duties) {
      const badge = make('span',label,'services-history-badge');
      badge.dataset.role = role;
      badges.append(badge);
    }
    const details = make('span','', 'services-history-event-details');
    details.append(make('span',event.title,'services-history-event-title'),badges);
    open.append(heading,details);
    item.append(open);
    rows.append(item);
  }
  list.replaceChildren(rows);
  if (opening) dialog.showModal();
  scroll.scrollTop = opening ? scroll.scrollHeight : previousScroll;
}

function renderPeople() {
  closePersonTooltip();
  const people = peopleIndex();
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
    historyButton.title = 'Ultimi incarichi';
    historyButton.setAttribute('aria-label','Ultimi incarichi di '+person.name);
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
  if (busy || refreshing || drafts.size || byId('services-replace-dialog').open || document.hidden || byId('services-page').hidden) return;
  refreshing = true;
  if (!ready) set('services-status', 'Caricamento del calendario…');
  try {
    const requestedMonth=month;
    const previousResponseUpdate=responseUpdate;
    const [calendar, names, rules, replies] = await Promise.allSettled([
      getCalendar(), jsonApi('/api/catalog'), refreshSettings(),
      mayEdit()?jsonApi('/api/service-responses?mese='+encodeURIComponent(requestedMonth)):Promise.resolve({responses:[]})
    ]);
    if (busy || pickerAnchor || byId('editor').open) return;
    if(requestedMonth!==month){setTimeout(load,0);return;}
    if (calendar.status === 'rejected') throw calendar.reason;
    if (drafts.size) return;
    const nextCatalog = names.status === 'fulfilled' ? names.value : catalog;
    if(replies.status==='fulfilled' && previousResponseUpdate===responseUpdate)responses=replies.value.responses;
    const nextSnapshot = JSON.stringify([calendar.value, nextCatalog, visibility, [...speakerEmails], responses]);
    const changed = nextSnapshot !== lastRefresh;
    const first = !ready;
    events = calendar.value;
    catalog = nextCatalog;
    lastRefresh = nextSnapshot;
    ready = true;
    if (first) set('services-status', mayEdit() ? '' : 'Il tuo account può consultare ed esportare il programma.');
    if (rules.status === 'rejected' && first) set('services-status', 'Impostazioni condivise temporaneamente non disponibili.');
    if (changed) {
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
    if(!drafts.size)load();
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

function programPdfMonths(items,from,to) {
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
  return [...groups.keys()].sort().map(key => ({label:monthTitle(key), events:groups.get(key)}));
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
      const monthly = programPdfMonths(items,from,to);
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

function keepAssignmentVisible() {
  const page = byId('services-page');
  const viewport = window.visualViewport;
  const mobile = window.matchMedia('(max-width:760px), (max-width:1100px) and (hover:none) and (pointer:coarse)');
  const header = document.querySelector('#protected-app > .top');
  const navigation = header?.querySelector('.agenda-nav');
  let frame = 0;

  const alignField = () => {
    frame = 0;
    const field = document.activeElement;
    if (!mobile.matches || !field?.matches('#services-page .services-field-control input')) return;
    if (viewport && Math.abs(viewport.scale-1)>.02) return;

    const top = viewport?.offsetTop ?? 0;
    const bottom = top + (viewport?.height ?? window.innerHeight);
    const headerBottom = header?.getBoundingClientRect().bottom ?? top;
    const navTop = navigation && window.getComputedStyle(navigation).position === 'fixed' ? navigation.getBoundingClientRect().top : bottom;
    const visibleTop = Math.max(top,headerBottom)+10;
    const visibleBottom = Math.min(bottom,navTop)-20;
    const rect = field.getBoundingClientRect();
    if (visibleBottom-visibleTop < rect.height) return;

    const shift = rect.bottom > visibleBottom ? rect.bottom-visibleBottom :
      rect.top < visibleTop ? rect.top-visibleTop : 0;
    if (Math.abs(shift)>1) window.scrollBy({top:shift,left:0,behavior:'instant'});
  };
  const scheduleAlignment = () => { if (!frame) frame = requestAnimationFrame(alignField); };
  page.addEventListener('focusin',scheduleAlignment);
  viewport?.addEventListener('resize',scheduleAlignment);
  viewport?.addEventListener('scroll',scheduleAlignment);
}

export function initServices(showEvent) {
  openEventEditor = showEvent;
  keepAssignmentVisible();
  const editor = byId('editor');
  byId('services-page').hidden = false;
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
      await load();
    } catch (error) { notice(error.message,'error'); }
  });
  initBulkMail();
  bindSubstitution();
  bindServicePicker();
  const exportDialog = byId('services-export-dialog');
  exportDialog.addEventListener('cancel',event=>{if (busy) event.preventDefault();});
  byId('services-export-open').onclick = () => {
    byId('services-export-scope').options[0].textContent = monthTitle(month);
    exportDialog.showModal();
  };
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
    if (!pickerAnchor && !document.activeElement?.matches('#services-page :is(input, select, button, summary)') && !catalogDialog.open && !exportDialog.open && !byId('services-mail-dialog').open && !byId('services-history-dialog').open && !editor.open) load();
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
  function activate() {
    const requested = new URL(location.href).searchParams.get('mese');
    selectMonth(validMonth(requested) ? requested : (month || today().slice(0,7)), {preserveHash:true});
    if (!ready) load();
  }
  activate();
  return {
    activate,
    routeUrl: url => {
      const target = new URL(url);
      target.searchParams.set('mese',month);
      return target;
    },
    confirmLeave: () => !busy && (!drafts.size || window.confirm('Ci sono assegnazioni non salvate. Vuoi uscire e perdere le modifiche?')),
    leave: () => {
      closeServicePicker();
      drafts.clear();
      lastInput = null;
      closePersonTooltip();
      window.removeEventListener('beforeunload',warnBeforeUnload);
      renderEvents();
    },
    allowUnload: () => window.removeEventListener('beforeunload',warnBeforeUnload)
  };
}
