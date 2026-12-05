import {jsonApi} from './session.js';

const byId=id=>document.getElementById(id);
const endpoint='/api/service-groups';
const fullName=person=>person.firstName+' '+person.lastName;
const initials=person=>[person.firstName,person.lastName].map(name=>Array.from(name)[0]).join('').toLocaleUpperCase('it');
const personCount=count=>count===1 ? '1 membro' : count+' membri';
const sortText=(a,b)=>a.localeCompare(b,'it',{sensitivity:'base'});
const matches=(value,query)=>value.toLocaleLowerCase('it').includes(query.trim().toLocaleLowerCase('it'));
const icons={
  info:'<circle cx="12" cy="12" r="9"/><path d="M12 11v5m0-8h.01"/>',
  edit:'<path d="m15 5 4 4M4 20l4.5-1 11-11a2.8 2.8 0 0 0-4-4l-11 11L4 20Z"/>'
};

function element(tag,text='',className='') {
  const node=document.createElement(tag);
  node.textContent=text;
  if (className) node.className=className;
  return node;
}

function iconButton(kind,label,action) {
  const button=element('button','','square');
  button.type='button';
  button.title=label;
  button.setAttribute('aria-label',label);
  button.innerHTML='<svg class="action-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'+icons[kind]+'</svg>';
  button.onclick=action;
  return button;
}

let groups=[], members=[], view='groups', ready=false, loading=false;
let editingGroup, editingMember, selected=new Map();

function membershipChips(personId) {
  const chips=element('div','','sg-chips');
  for (const group of groups) {
    const assignment=group.members.find(member=>member.memberId===personId);
    if (assignment) chips.append(element('span',group.name+(assignment.leader ? ' · Responsabile' : ''),'sg-chip'));
  }
  if (!chips.childElementCount) chips.append(element('span','Nessun gruppo','sg-empty'));
  return chips;
}

function renderGroups() {
  const target=byId('sg-groups');
  const membersById=new Map(members.map(person=>[person.id,person]));
  target.replaceChildren(...groups.map(group=>{
    const card=element('article','','sg-card');
    const head=element('header','','sg-card-head');
    const title=element('div');
    const count=group.members.length;
    const countLabel=group.idealSize ? count+' su '+group.idealSize+' membri (obiettivo)' : personCount(count);
    title.append(element('h3',group.name),element('span',countLabel,'sg-count'));
    const actions=element('div','','sg-card-actions');
    actions.append(
      iconButton('info','Informazioni · '+group.name,()=>{
        byId('sg-details-heading').textContent=group.name;
        byId('sg-details-text').textContent=group.details || 'Nessuna informazione per questo gruppo.';
        byId('sg-group-details').showModal();
      }),
      iconButton('edit','Modifica · '+group.name,()=>openGroup(group)));
    head.append(title,actions);
    card.append(head);
    if (!count) {
      card.append(element('p','Nessun membro assegnato.','sg-empty'));
      return card;
    }
    const names=element('ul','','sg-names');
    const assignments=[...group.members].sort((a,b)=>Number(b.leader)-Number(a.leader) ||
      sortText(fullName(membersById.get(a.memberId)),fullName(membersById.get(b.memberId))));
    for (const {memberId,leader} of assignments) {
      const row=element('li');
      const person=membersById.get(memberId);
      const mark=element('span',initials(person),'sg-initials');
      mark.setAttribute('aria-hidden','true');
      const name=element('div','','sg-roster-name');
      name.append(element('span',fullName(person),'sg-name'));
      if (leader) name.append(element('span','Responsabile','sg-leader'));
      row.append(mark,name);
      names.append(row);
    }
    card.append(names);
    return card;
  }));
  if (!groups.length) target.append(element('p','Nessun gruppo creato.','sg-empty'));
}

function renderMembers() {
  const target=byId('sg-members');
  const query=byId('sg-find-member').value;
  const found=members.filter(person=>matches(fullName(person)+' '+person.lastName+' '+person.firstName,query));
  const counter=byId('sg-member-count');
  counter.textContent=String(members.length);
  counter.hidden=false;
  counter.setAttribute('aria-label',personCount(members.length)+' in totale');
  byId('sg-search-count').textContent=query.trim() ? found.length+' di '+personCount(members.length) : '';
  target.replaceChildren(...found.map(person=>{
    const row=element('article','','sg-member-row');
    row.dataset.memberId=person.id;
    const mark=element('span',initials(person),'sg-initials');
    mark.setAttribute('aria-hidden','true');
    const details=element('div','','sg-member-main');
    details.append(element('strong',fullName(person),'sg-name'),membershipChips(person.id));
    row.append(mark,details,iconButton('edit','Modifica · '+fullName(person),()=>openMember(person)));
    return row;
  }));
  if (!found.length) target.append(element('p',members.length ? 'Nessun membro trovato.' : 'Nessun membro ancora registrato.','sg-empty'));
}

function setView(next) {
  view=next;
  byId('sg-groups').hidden=view!=='groups';
  byId('sg-directory').hidden=view!=='members';
  for (const button of byId('service-groups-panel').querySelectorAll('[data-sg-view]')) {
    button.setAttribute('aria-pressed',String(button.dataset.sgView===view));
  }
  byId('sg-new').textContent=view==='groups' ? '＋ Nuovo gruppo' : '＋ Nuovo membro';
}

function renderRoster() {
  const query=byId('sg-find-roster').value;
  const target=byId('sg-roster-options');
  const people=members.filter(person=>matches(fullName(person)+' '+person.lastName+' '+person.firstName,query));
  target.replaceChildren(...people.map(person=>{
    const row=element('div','','sg-option');
    const join=element('input'), leader=element('input');
    const label=element('label'), leaderLabel=element('label');
    join.type=leader.type='checkbox';
    join.checked=selected.has(person.id);
    leader.checked=selected.get(person.id)===true;
    leader.disabled=!join.checked;
    leader.setAttribute('aria-label','Responsabile · '+fullName(person));
    join.onchange=()=>{
      if (join.checked) selected.set(person.id,false);
      else selected.delete(person.id);
      leader.disabled=!join.checked;
      leader.checked=false;
    };
    leader.onchange=()=>selected.set(person.id,leader.checked);
    label.append(join,fullName(person));
    leaderLabel.append(leader,'Responsabile');
    row.append(label,leaderLabel);
    return row;
  }));
  if (!people.length) target.append(element('p',members.length ? 'Nessun membro trovato.' : 'Aggiungi prima i membri nell’anagrafica.','sg-empty'));
}

function openGroup(group) {
  editingGroup=group;
  const form=byId('sg-group-form');
  form.reset();
  form.elements.name.value=group?.name ?? '';
  form.elements.idealSize.value=group?.idealSize ?? '';
  form.elements.details.value=group?.details ?? '';
  form.querySelector('.sg-delete').hidden=!group;
  form.querySelector('.sg-error').textContent='';
  selected=new Map((group?.members ?? []).map(({memberId,leader})=>[memberId,leader]));
  renderRoster();
  byId('sg-group-heading').textContent=group ? 'Modifica gruppo' : 'Nuovo gruppo';
  byId('sg-group-editor').showModal();
}

function openMember(person) {
  editingMember=person;
  const form=byId('sg-member-form');
  form.reset();
  for (const field of ['firstName','lastName','email','birthDate']) form.elements[field].value=person?.[field] ?? '';
  form.elements.birthDate.max=new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin'}).format();
  form.querySelector('.sg-delete').hidden=!person;
  form.querySelector('.sg-error').textContent='';
  byId('sg-member-editor-groups').replaceChildren(...(person ? [element('strong','Gruppi di appartenenza'),membershipChips(person.id)] : []));
  byId('sg-member-heading').textContent=person ? 'Modifica membro' : 'Nuovo membro';
  byId('sg-member-editor').showModal();
}

function showSavedMember(member,creating) {
  members=members.filter(person=>person.id!==member.id);
  members.push(member);
  members.sort((a,b)=>sortText(a.lastName,b.lastName)||sortText(a.firstName,b.firstName));
  if (creating) byId('sg-find-member').value='';
  renderMembers();
  renderGroups();
  byId('sg-status').textContent=creating ? 'Membro aggiunto.' : 'Membro aggiornato.';
  if (creating) {
    const row=byId('sg-members').querySelector('[data-member-id="'+CSS.escape(member.id)+'"]');
    if (row) {
      row.tabIndex=-1;
      row.focus({preventScroll:true});
      row.scrollIntoView({block:'nearest'});
    }
  }
}

async function change(form,action,record,fields={}) {
  const submit=form.querySelector('button[type=submit]');
  if (submit.disabled) return;
  const dialog=form.closest('dialog');
  const controls=[submit,form.querySelector('.sg-delete'),dialog.querySelector('[method=dialog] button')];
  for (const control of controls) control.disabled=true;
  const message=form.querySelector('.sg-error');
  message.textContent='';
  try {
    const result=await jsonApi(endpoint,{action,...fields,...(record && {id:record.id,version:record.version})});
    dialog.close();
    if (action==='saveMember' && result.member) showSavedMember(result.member,!record);
    else {
      if (action==='saveMember' && !record) byId('sg-find-member').value='';
      await loadServiceGroups('Modifiche salvate.');
    }
  } catch (error) {
    if (error.status===409) await loadServiceGroups();
    message.textContent=error.message;
  } finally {
    for (const control of controls) control.disabled=false;
  }
}

function bindControls() {
  for (const button of byId('service-groups-panel').querySelectorAll('[data-sg-view]')) {
    button.onclick=()=>setView(button.dataset.sgView);
  }
  byId('sg-new').onclick=()=>view==='groups' ? openGroup() : openMember();
  byId('sg-find-member').oninput=renderMembers;
  byId('sg-find-roster').oninput=renderRoster;
  const groupForm=byId('sg-group-form'), memberForm=byId('sg-member-form');
  for (const form of [groupForm,memberForm]) form.closest('dialog').addEventListener('cancel',event=>{
    if (form.querySelector('button[type=submit]').disabled) event.preventDefault();
  });
  groupForm.onsubmit=event=>{
    event.preventDefault();
    const {name,idealSize,details}=Object.fromEntries(new FormData(groupForm));
    change(groupForm,'saveGroup',editingGroup,{
      name,details,idealSize:idealSize ? Number(idealSize) : null,
      members:[...selected].map(([memberId,leader])=>({memberId,leader}))
    });
  };
  memberForm.onsubmit=event=>{
    event.preventDefault();
    change(memberForm,'saveMember',editingMember,Object.fromEntries(new FormData(memberForm)));
  };
  groupForm.querySelector('.sg-delete').onclick=()=>{
    if (confirm('Eliminare il gruppo «'+editingGroup.name+'»?')) change(groupForm,'deleteGroup',editingGroup);
  };
  memberForm.querySelector('.sg-delete').onclick=()=>{
    if (confirm('Eliminare «'+fullName(editingMember)+'» dall’anagrafica e da tutti i suoi gruppi?')) change(memberForm,'deleteMember',editingMember);
  };
}

export async function loadServiceGroups(message='') {
  if (loading) return;
  const status=byId('sg-status');
  loading=true;
  status.textContent='Caricamento…';
  try {
    const result=await jsonApi(endpoint);
    members=result.members.sort((a,b)=>sortText(a.lastName,b.lastName)||sortText(a.firstName,b.firstName));
    groups=result.groups.sort((a,b)=>sortText(a.name,b.name));
    if (!ready) bindControls();
    ready=true;
    renderGroups();
    renderMembers();
    setView(view);
    byId('sg-new').disabled=false;
    status.textContent=message;
  } catch (error) { status.textContent=error.message; }
  finally { loading=false; }
}
