import {API_BASE} from './config.js';
import {initAdminPage, leaveAdminPage, isAdminPage, openAdminPanel} from './admin-page.js';
import {initDialogScrollLock, markDialogFormClean} from './dialog-scroll-lock.js';
import {notice} from './toast.js';
import {currentToken,setSession,jsonApi} from './session.js';

initDialogScrollLock();

const $ = id => document.getElementById(id);
const form = $('login-form');
const accountMenu = $('account-menu');
document.addEventListener('click',event=>{
  if (!accountMenu.contains(event.target) || event.target.closest('#account-menu button')) accountMenu.open = false;
});
accountMenu.addEventListener('keydown',event=>{
  if (event.key==='Escape' && accountMenu.open) {
    accountMenu.open = false;
    accountMenu.querySelector('summary').focus();
  }
});
const adminMenu = $('admin-menu');
document.addEventListener('click',event=>{
  if (!adminMenu.contains(event.target) || event.target.closest('.admin-menu-items button')) adminMenu.open = false;
});
adminMenu.addEventListener('keydown',event=>{
  if (event.key==='Escape' && adminMenu.open) {
    adminMenu.open = false;
    adminMenu.querySelector('summary').focus();
  }
});
const linkParams = new URLSearchParams(location.hash.slice(1));
const resetCode = linkParams.get('reset');
const code = resetCode || linkParams.get('invito');
let mode = code ? 'activate' : 'login';
if (code) history.replaceState(null,'',location.pathname+location.search);

const passkeyLogin = $('passkey-login');
const passkeyDialog = $('passkey-dialog');
const passkeyStatus = $('passkey-status');
const passkeysSupported = Boolean(window.PublicKeyCredential && navigator.credentials);
passkeyDialog.addEventListener('cancel',event=>{if ($('create-passkey').disabled) event.preventDefault();});
$('password-dialog').addEventListener('cancel',event=>{if ($('password-form').querySelector('[type=submit]').disabled) event.preventDefault();});

function credentialOptions(options,registration) {
  const decode = value => Uint8Array.from(atob(value.replace(/-/g,'+').replace(/_/g,'/')),character=>character.charCodeAt(0));
  const list = values => values?.map(item=>({...item,id:decode(item.id)}));
  const publicKey = {...options,challenge:decode(options.challenge)};
  if (registration) {
    publicKey.user={...options.user,id:decode(options.user.id)};
    publicKey.excludeCredentials=list(options.excludeCredentials);
  } else {
    publicKey.allowCredentials=list(options.allowCredentials);
  }
  return publicKey;
}

function credentialJSON(credential,registration) {
  const encode = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g,'-').replace(/\//g,'_').replace(/=+$/,'');
  const {response} = credential;
  return {
    id:credential.id,rawId:encode(credential.rawId),type:credential.type,
    authenticatorAttachment:credential.authenticatorAttachment,
    clientExtensionResults:credential.getClientExtensionResults(),
    response:{
      clientDataJSON:encode(response.clientDataJSON),
      ...(registration ? {
        attestationObject:encode(response.attestationObject),transports:response.getTransports?.()
      } : {
        authenticatorData:encode(response.authenticatorData),signature:encode(response.signature),
        userHandle:response.userHandle ? encode(response.userHandle) : undefined
      })
    }
  };
}

async function exchangePasskey(registration,request) {
  const path = '/api/passkeys/'+(registration?'register':'login');
  const {id,options} = await jsonApi(path+'/options',request);
  const data = {publicKey:credentialOptions(options,registration)};
  const credential = await (registration ? navigator.credentials.create(data) : navigator.credentials.get(data));
  if (!credential) throw new Error('Operazione annullata.');
  return jsonApi(path+'/verify',{id,response:credentialJSON(credential,registration),...(registration ? {name:request.name} : {})});
}

const passkeyMessage = error => error.name==='NotAllowedError'
  ? 'Operazione annullata o passkey non disponibile su questo dispositivo.' : error.message;

passkeyLogin.onclick = async () => {
  passkeyLogin.disabled = $('login-submit').disabled = true;
  setLoginMessage('');
  try {
    const {token,user,expires} = await exchangePasskey(false,{});
    setSession(token,user,expires);
    await openAgenda(user);
  } catch (error) { setLoginMessage(passkeyMessage(error)); }
  finally { passkeyLogin.disabled = $('login-submit').disabled = false; }
};

async function showPasskeys() {
  const keys = await jsonApi('/api/passkeys');
  const list = $('passkey-list');
  list.replaceChildren();
  for (const {id,name,created,last_used} of keys) {
    const row = document.createElement('li');
    const when = seconds => new Date(seconds*1000).toLocaleDateString('it-IT');
    const label = document.createElement('span');
    label.textContent = 'Creata il '+when(created)+(last_used ? ' · Ultimo accesso '+when(last_used) : '');
    const remove = document.createElement('button');
    remove.type = 'button';
    remove.className = 'plain';
    remove.textContent = 'Rimuovi';
    remove.onclick = async () => {
      if (!confirm('Rimuovere questa passkey dall’Agenda?')) return;
      remove.disabled = true;
      try {
        await jsonApi('/api/passkeys/revoke',{id});
        await showPasskeys();
        passkeyStatus.textContent = 'Passkey rimossa.';
      } catch (error) { passkeyStatus.textContent = error.message; }
      finally { remove.disabled = false; }
    };
    const details = document.createElement('div');
    const title = document.createElement('strong');
    title.textContent = name;
    details.append(title,label);
    row.append(details,remove);
    list.append(row);
  }
}

$('manage-passkeys').onclick = async () => {
  $('passkey-list').replaceChildren();
  passkeyStatus.textContent = '';
  $('passkey-form').reset();
  markDialogFormClean($('passkey-form'));
  passkeyDialog.showModal();
  try { await showPasskeys(); }
  catch (error) { passkeyStatus.textContent = error.message; }
};
$('passkey-form').onsubmit = async event => {
  event.preventDefault();
  const input = event.currentTarget.elements.password;
  const button = $('create-passkey');
  button.disabled = true;
  const password = input.value;
  input.value = '';
  passkeyStatus.textContent = '';
  try {
    await exchangePasskey(true,{password,name:event.currentTarget.elements.name.value.trim()});
    $('passkey-form').reset();
    markDialogFormClean($('passkey-form'));
    await showPasskeys();
    passkeyStatus.textContent = 'Passkey attivata.';
  } catch (error) { passkeyStatus.textContent = passkeyMessage(error); }
  finally { button.disabled = false; }
};

function setLoginMessage(message,kind='error') {
  const box = $('login-message');
  box.dataset.kind = kind;
  box.textContent = message;
}
function renderLogin() {
  $('passkey-divider').hidden = passkeyLogin.hidden = mode!=='login' || !passkeysSupported;
  $('login-title').textContent = {login:'Accedi all’agenda',setup:'Configura amministratore',activate:resetCode?'Reimposta password':'Attiva il tuo account'}[mode];
  $('login-submit').textContent = mode==='login' ? 'Accedi' : 'Imposta password';
  $('login-email').hidden = mode==='activate';
  form.elements.email.required = mode!=='activate';
  $('confirm-password').hidden = mode!=='activate';
  form.elements.confirmation.disabled = mode!=='activate';
  form.elements.confirmation.required = mode==='activate';
  $('setup-code').hidden = mode!=='setup';
  form.elements.code.required = mode==='setup';
  form.elements.password.autocomplete = mode==='login' ? 'current-password' : 'new-password';
  form.elements.password.minLength = mode==='login' ? 0 : 12;
}

let servicesNavigation;

function initDesktopSidebar(user) {
  const admin = user.role==='admin';
  $('sidebar-groups-link').hidden = false;
  $('sidebar-members-link').hidden = !admin;
  $('sidebar-admin').hidden = !admin;
  $('sidebar-passkeys').hidden = !passkeysSupported;
  $('sidebar-account-name').textContent = user.email.split('@')[0];
  $('sidebar-account-role').textContent = labels[user.role] || user.role;
  $('sidebar-account-name').title = user.email;

  const sidebar = document.querySelector('.desktop-sidebar');
  const profile = $('sidebar-account');
  sidebar.addEventListener('click', event=>{
    const action = event.target.closest('[data-sidebar-action]');
    if (!action) return;
    const target = $(action.dataset.sidebarAction);
    if (action.closest('.sidebar-admin') && !admin) return;
    profile.open = false;
    target?.click();
  });
  document.addEventListener('click',event=>{
    if (profile.open && !profile.contains(event.target)) profile.open = false;
  });
  profile.addEventListener('keydown',event=>{
    if (event.key==='Escape' && profile.open) {
      profile.open = false;
      profile.querySelector('summary').focus();
    }
  });
}


let agendaModule;
let groupsModule;
let externalSpeakersModule;
let servicesModule;
let currentPage;
let currentRoute;
let signedInUser;

function routePage(url) {
  const name = url.pathname.split('/').pop();
  if (name==='i-miei-servizi.html') return 'my-services';
  if (name==='servizi.html') return 'services';
  if (name==='relatori-esterni.html') return 'external-speakers';
  if (name==='gruppi.html') return 'groups';
  if (name==='admin.html') return 'admin';
  return 'agenda';
}

function updateNavigation(page, groupView) {
  for (const [id,target] of [
    ['sidebar-my-services-link','my-services'],['mobile-my-services-link','my-services'],
    ['sidebar-external-speakers-link','external-speakers'],['mobile-external-speakers-link','external-speakers'],
    ['sidebar-services-link','services'],['sidebar-groups-link','groups'],
    ['sidebar-admin-link','admin'],['service-groups-link','groups'],
    ['sidebar-members-link','members'],['service-members-link','members']
  ]) {
    const active=page==='groups' && groupView==='members' ? target==='members' : page===target;
    if (active) $(id).setAttribute('aria-current','page');
    else $(id).removeAttribute('aria-current');
  }
  const servicesLink = document.querySelector('.agenda-nav .services-menu-link');
  if (page==='services') servicesLink.setAttribute('aria-current','page');
  else servicesLink.removeAttribute('aria-current');
  if (page==='admin') $('sidebar-admin').open = true;
  $('catalog-menu').open = false;
  $('admin-menu').open = false;
  $('sidebar-account').open = false;
  document.querySelectorAll('[data-view]').forEach(button=>{
    if (page!=='agenda') button.setAttribute('aria-current','false');
  });
}

function canAccess(page) {
  if(page==='admin')return signedInUser.role==='admin';
  return page!=='services' || signedInUser.role!=='viewer';
}

function navigate(url, {historyMode='push'}={}) {
  let page = routePage(url);
  if (page==='admin' && url.searchParams.get('modulo')==='gruppi') {
    url = new URL('./gruppi.html',url);
    page = 'groups';
  }
  if (!canAccess(page)) {
    url = new URL('./',url);
    page = 'agenda';
  }
  const previous = currentPage;
  if (historyMode==='pop' && previous) {
    const modals = [...document.querySelectorAll('dialog:modal')];
    const modal = modals.at(-1);
    if (modal) {
      const restoreUrl = previous==='services' && servicesNavigation
        ? servicesNavigation.routeUrl(currentRoute) : currentRoute;
      history.pushState(null,'',restoreUrl);
      // Use the dialog's existing cancellation logic so edits are never discarded by Back.
      if (typeof modal.requestClose==='function') modal.requestClose();
      else if (modal.dispatchEvent(new Event('cancel',{cancelable:true}))) modal.close();
      return;
    }
  }
  if (previous==='services' && page!=='services' && servicesNavigation && !servicesNavigation.confirmLeave()) {
    if (historyMode==='pop') history.pushState(null,'',servicesNavigation.routeUrl(currentRoute));
    return;
  }
  if (previous==='services' && page!=='services') servicesNavigation?.leave();
  if (previous==='admin' && page!=='admin') leaveAdminPage();

  if (historyMode==='push' && location.href!==url.href) history.pushState(null,'',url);
  else if (historyMode==='replace' || (historyMode==='pop' && location.href!==url.href)) history.replaceState(null,'',url);
  currentRoute = new URL(location.href);
  currentPage = page;
  if (page==='agenda') delete document.body.dataset.page;
  else document.body.dataset.page = page;
  document.querySelector('#protected-app > .wrap').hidden = page!=='agenda';
  $('my-services-page').hidden = page!=='my-services';
  $('services-page').hidden = page!=='services';
  $('external-speakers-page').hidden = page!=='external-speakers';
  $('groups-page').hidden = page!=='groups';
  $('admin-workspace').hidden = page!=='admin';
  const groupView=signedInUser.role==='admin' && currentRoute.searchParams.get('vista')==='membri' ? 'members' : 'groups';
  updateNavigation(page,groupView);
  document.title = ({agenda:'Agenda','my-services':'I miei servizi','external-speakers':'Relatori esterni',services:'Programma servizi',groups:groupView==='members'?'Membri di chiesa':'Gruppi Servizi',admin:'Amministrazione'})[page]+' · Christliche Gemeinde Ruchheim';
  if (page==='agenda') {
    agendaModule.selectView();
    if (previous && previous!=='agenda') agendaModule.refreshAgenda();
  } else if (page==='services') {
    if (servicesNavigation) servicesNavigation.activate();
    else if (servicesModule) servicesNavigation = servicesModule.initServices(agendaModule.openServicesEvent);
    else {
      $('services-status').textContent = 'Caricamento del calendario…';
      import('./services.js').then(module=>{
        servicesModule = module;
        if (currentPage==='services' && !servicesNavigation) servicesNavigation = module.initServices(agendaModule.openServicesEvent);
      }).catch(error=>notice(error.message,'error'));
    }
  } else if (page==='my-services') {
    import('./my-services.js').then(module=>{
      if(currentPage==='my-services')module.loadMyServices();
    }).catch(error=>notice(error.message,'error'));
  } else if (page==='external-speakers') {
    if (externalSpeakersModule) externalSpeakersModule.loadExternalSpeakers();
    else import('./external-speakers.js').then(module=>{externalSpeakersModule=module;if(currentPage==='external-speakers') module.loadExternalSpeakers();}).catch(error=>notice(error.message,'error'));
  } else if (page==='groups') {
    if (groupsModule) {
      if (previous==='groups') groupsModule.switchServiceGroupsView(groupView);
      else groupsModule.loadServiceGroups('',groupView);
    }
    else {
      $('sg-status').textContent = 'Caricamento…';
      import('./service-groups.js').then(module=>{
        groupsModule = module;
        if (currentPage==='groups') module.loadServiceGroups('',signedInUser.role==='admin' && currentRoute.searchParams.get('vista')==='membri'?'members':'groups');
      }).catch(error=>notice(error.message,'error'));
    }
  } else {
    initAdminPage();
  }
  if (previous!==page) window.scrollTo(0,0);
}

function bindNavigation() {
  const root = new URL('./',location.href);
  document.addEventListener('click',event=>{
    const link = event.target.closest('a[href]');
    if (!link || event.defaultPrevented || event.button!==0 || event.metaKey ||
        event.ctrlKey || event.shiftKey || event.altKey || link.target || link.hasAttribute('download')) return;
    const url = new URL(link.href,location.href);
    if (url.origin!==root.origin || ![
      root.pathname,root.pathname+'index.html',root.pathname+'servizi.html',
      root.pathname+'i-miei-servizi.html',root.pathname+'relatori-esterni.html',root.pathname+'gruppi.html',root.pathname+'admin.html'
    ].includes(url.pathname) || url.searchParams.has('pdf')) return;
    if (link.dataset.adminSection) return;
    // Preserve in-page jumps such as the people list.
    if (url.pathname===location.pathname && url.search===location.search &&
        url.hash && !['#agenda','#prep','#team'].includes(url.hash)) return;
    event.preventDefault();
    navigate(url);
  });
  window.addEventListener('agenda:navigate',event=>navigate(new URL(event.detail,location.href)));
  window.addEventListener('popstate',()=>navigate(new URL(location.href),{historyMode:'pop'}));
  window.addEventListener('agenda:admin-route',()=>{ currentRoute = new URL(location.href); });
}

async function openAgenda(user) {
  signedInUser = user;
  $('admin-menu').hidden = user.role!=='admin';
  document.querySelectorAll('a[href^="./servizi.html"], [data-catalog="speaker"]').forEach(control=>{
    control.hidden = user.role==='viewer';
  });
  $('service-groups-link').hidden = false;
  $('service-members-link').hidden = user.role!=='admin';
  $('manage-passkeys').hidden = !passkeysSupported;
  $('account-name').textContent = user.email.split('@')[0];
  initDesktopSidebar(user);
  accountMenu.querySelector('summary').setAttribute('aria-label','Menu account di '+user.email);
  agendaModule = await import('./agenda.js');
  document.body.append($('notice'));
  bindNavigation();
  navigate(new URL(location.href),{historyMode:'replace'});
  $('login-shell').hidden = true;
  $('session-loading').hidden = true;
  $('protected-app').hidden = false;
  // Fetch feature code in the background; data is loaded only when its page is opened.
  if(user.role!=='viewer') import('./services.js').then(module=>{servicesModule=module;}).catch(()=>{});
  if (user.role==='admin') import('./service-groups.js').then(module=>{groupsModule=module;}).catch(()=>{});
}

form.onsubmit = async event => {
  event.preventDefault();
  const data = Object.fromEntries(new FormData(form));
  if (mode==='activate' && data.password!==data.confirmation) {
    setLoginMessage('Le password non coincidono.');
    form.elements.confirmation.focus();
    return;
  }
  delete data.confirmation;
  $('login-submit').disabled = passkeyLogin.disabled = true;
  setLoginMessage('');
  try {
    if (mode==='login') {
      const result = await jsonApi('/api/login',data);
      setSession(result.token,result.user,result.expires);
      form.reset();
      await openAgenda(result.user);
    } else {
      if (mode==='activate') data.code = code;
      await jsonApi('/api/'+mode,data);
      form.reset();
      mode = 'login';
      $('setup-toggle').hidden = true;
      renderLogin();
      setLoginMessage(resetCode ? 'Password aggiornata. Accedi con la nuova password.' : 'Account confermato. Accedi con la tua email e password.','success');
    }
  } catch(error) {
    setLoginMessage(error.message);
  } finally { $('login-submit').disabled = passkeyLogin.disabled = false; }
};

$('setup-toggle').onclick = () => {
  mode = mode==='login' ? 'setup' : 'login';
  $('setup-toggle').textContent = mode==='setup' ? 'Torna al login' : 'Configura amministratore';
  renderLogin();
};
$('change-password').onclick = () => {
  $('password-form').reset();
  markDialogFormClean($('password-form'));
  $('password-status').textContent = '';
  $('password-dialog').showModal();
};
$('password-form').onsubmit = async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = $('password-status');
  const {currentPassword,newPassword,confirmation} = Object.fromEntries(new FormData(form));
  if (newPassword!==confirmation) {
    status.textContent = 'Le nuove password non coincidono.';
    form.elements.confirmation.focus();
    return;
  }
  const button = form.querySelector('button[type="submit"]');
  button.disabled = true;
  status.textContent = '';
  try {
    const {token,user,expires} = await jsonApi('/api/account/password',{currentPassword,newPassword});
    setSession(token,user,expires);
    form.reset();
    $('password-dialog').close();
    notice('Password aggiornata.');
  } catch (error) { status.textContent = error.message; }
  finally { button.disabled = false; }
};

$('logout').onclick = async () => {
  if (servicesNavigation && !servicesNavigation.confirmLeave()) return;
  try { await jsonApi('/api/logout',{}); }
  catch (error) { if (error.status!==401) { notice(error.message); return; } }
  setSession(null);
  servicesNavigation?.allowUnload();
  location.reload();
};

const labels = {admin:'Amministratore',editor:'Modifica',viewer:'Lettura'};
let users = [];
let selectedEmail;
let pendingInvite;
let adminBusy = false;

const statusOf = user => {
  if (!user.active) return 'Disattivato';
  if (user.activated) return user.invite_expires > Date.now()/1000 ? 'Confermato · Reset in attesa' : 'Confermato';
  return user.invite_expires <= Date.now()/1000 ? 'Invito scaduto' : 'Invito in attesa';
};

function userIdentity(user) {
  const identity = document.createElement('span');
  identity.className = 'user-identity';
  const email = document.createElement('strong');
  email.textContent = user.email;
  const role = document.createElement('small');
  role.textContent = labels[user.role];
  identity.append(email,role);
  const status = document.createElement('span');
  status.className = 'user-status';
  status.dataset.state = user.active ? (user.activated ? 'active' : 'pending') : 'disabled';
  status.textContent = statusOf(user);
  return [identity,status];
}

async function loadUsers() {
  users = await jsonApi('/api/users');
  $('user-count').textContent = '('+users.length+')';
  const rows = users.map(user=>{
    const row = document.createElement('button');
    row.type = 'button';
    row.className = 'user-list-row';
    const arrow = document.createElementNS('http://www.w3.org/2000/svg','svg');
    arrow.setAttribute('class','action-icon ui-chevron');
    arrow.setAttribute('viewBox','0 0 24 24');
    arrow.setAttribute('fill','none');
    arrow.setAttribute('stroke','currentColor');
    arrow.setAttribute('stroke-width','2');
    arrow.setAttribute('stroke-linecap','round');
    arrow.setAttribute('stroke-linejoin','round');
    arrow.setAttribute('aria-hidden','true');
    const arrowPath = document.createElementNS('http://www.w3.org/2000/svg','path');
    arrowPath.setAttribute('d','m10 6 6 6-6 6');
    arrow.append(arrowPath);
    row.append(...userIdentity(user),arrow);
    row.onclick = () => showUser(user.email);
    return row;
  });
  if (!rows.length) {
    const empty = document.createElement('p');
    empty.className = 'empty';
    empty.textContent = 'Nessun utente disponibile.';
    rows.push(empty);
  }
  $('account-list').replaceChildren(...rows);
}

function showUsers() {
  selectedEmail = undefined;
  $('users-overview').hidden = false;
  $('user-panel').hidden = true;
  $('invite-output').hidden = true;
  pendingInvite = undefined;
  $('invite-link').value = '';
  $('admin-message').textContent = '';
}

function openUserPanel() {
  $('users-overview').hidden = true;
  $('user-panel').hidden = false;
  $('invite-output').hidden = true;
  pendingInvite = undefined;
  $('invite-link').value = '';
  $('admin-message').textContent = '';
}

function showUser(email) {
  const user = users.find(item=>item.email===email);
  if (!user) return;
  selectedEmail = email;
  openUserPanel();
  $('invite-form').hidden = true;
  const details = $('user-details');
  details.hidden = false;
  const heading = document.createElement('div');
  heading.className = 'user-detail-heading';
  heading.append(...userIdentity(user));
  details.replaceChildren(heading);
  if (user.role!=='admin') {
    const actions = document.createElement('div');
    actions.className = 'user-actions';
    const choices = [];
    if (user.active) {
      choices.push(['role',user.role==='editor'?'viewer':'editor',user.role==='editor'?'Imposta sola lettura':'Consenti modifica']);
    }
    choices.push([user.active && user.activated?'reset':'invite',user.role,!user.active?'Invia invito di riattivazione':user.activated?'Invia link di reimpostazione':'Invia un nuovo invito']);
    if (user.active) choices.push(['disable',user.role,'Disattiva accesso']);
    for (const [action,role,label] of choices) {
      const button = document.createElement('button');
      button.type = 'button';
      button.className = action==='disable' ? 'plain user-danger' : 'plain';
      button.textContent = label;
      button.onclick = () => {
        const confirmation = action==='disable' ? 'Disattivare l’accesso di '+email+'?'
          : action==='reset' ? 'Inviare a '+email+' un link per scegliere una nuova password?' : '';
        if (!confirmation || window.confirm(confirmation)) modifyUser({action,email,role},button);
      };
      actions.append(button);
    }
    details.append(actions);
  }
  $('user-back').focus();
}

async function modifyUser(data,button) {
  if (adminBusy || button.disabled) return;
  adminBusy=true;
  button.disabled=true;
  $('user-back').disabled=true;
  $('admin-message').textContent='Aggiornamento in corso…';
  let send = false;
  try {
    const result = await jsonApi('/api/users',data);
    try {
      await loadUsers();
      if (selectedEmail) showUser(selectedEmail);
      else { $('invite-form').reset(); markDialogFormClean($('invite-form')); }
    } catch {
      $('admin-message').textContent='Modifica salvata. Riapri Gestione utenti per aggiornare la lista.';
      if (!result.code) return;
    }
    if (result.code) {
      const link=new URL('./', location.href);
      link.hash=(result.reset?'reset':'invito')+'='+result.code;
      $('invite-link').value=link.href;
      pendingInvite = {action:'invite',to:data.email,code:result.code,id:crypto.randomUUID(),reset:result.reset};
      $('send-invite').disabled=false;
      $('invite-output').hidden=false;
      $('send-invite').textContent = result.reset ? 'Invia link di reimpostazione' : 'Invia invito via email';
      send = true;
    } else $('admin-message').textContent='Utente aggiornato.';
  } catch(error) { $('admin-message').textContent=error.message; }
  finally {
    adminBusy=false;
    button.disabled=false;
    $('user-back').disabled=false;
    if (selectedEmail) $('user-back').focus();
  }
  if (send) await sendInvite();
}
$('user-back').onclick=()=>{
  showUsers();
  $('show-invite').focus();
};
$('show-invite').onclick=()=>{
  openUserPanel();
  $('user-details').hidden=true;
  const invite = $('invite-form');
  invite.reset();
  markDialogFormClean(invite);
  invite.hidden=false;
  invite.elements.email.focus();
};
$('manage-users').onclick=async()=>{
  if ($('admin-menu').hidden) return;
  $('admin-menu').open = false;
  showUsers();
  $('account-list').replaceChildren();
  $('user-count').textContent='';
  $('admin-message').textContent='Caricamento utenti…';
  openAdminPanel($('user-admin'));
  try { await loadUsers(); $('admin-message').textContent=''; }
  catch(error) { $('admin-message').textContent=error.message; }
};
$('user-admin').addEventListener('cancel',event=>{
  if (adminBusy) event.preventDefault();
});
$('user-admin').querySelector('[method="dialog"]').addEventListener('submit',event=>{
  if (adminBusy) event.preventDefault();
});
$('user-admin').addEventListener('close',showUsers);
$('invite-form').onsubmit=event=>{
  event.preventDefault();
  modifyUser({action:'invite',...Object.fromEntries(new FormData(event.currentTarget))},event.submitter);
};
async function sendInvite() {
  if (adminBusy || !pendingInvite || $('send-invite').disabled) return;
  adminBusy = $('send-invite').disabled = true;
  let sent = false;
  $('user-back').disabled = true;
  $('admin-message').textContent = 'Invio email in corso…';
  try {
    const result = await jsonApi('/api/mail',pendingInvite);
    sent = result.status==='sent';
    $('admin-message').textContent = sent ? (pendingInvite.reset?'Link di reimpostazione inviato.':'Invito inviato.')
      : result.status==='failed' ? 'Invio rifiutato da Google. Puoi ancora copiare il link.'
      : 'Esito non confermato. Controlla la posta inviata prima di riprovare.';
    if (result.status==='failed') pendingInvite.id = crypto.randomUUID();
  } catch (error) {
    $('admin-message').textContent = error.message;
  } finally {
    adminBusy = false;
    $('send-invite').disabled = sent;
    $('user-back').disabled = false;
  }
}
$('send-invite').onclick = sendInvite;

$('copy-invite').onclick=async()=>{
  try { await navigator.clipboard.writeText($('invite-link').value); $('admin-message').textContent='Link copiato.'; }
  catch { $('invite-link').select(); }
};

if (API_BASE && new URLSearchParams(location.search).get('pdf')==='programma') {
  location.replace(API_BASE+'/programma');
} else {
  renderLogin();
  if (currentToken() && mode==='login') {
    $('session-loading').hidden = false;
    try {
      const user = await jsonApi('/api/me');
      setSession(currentToken(),user,user.expires);
      await openAgenda(user);
    } catch(error) {
      if (error.status===401) setSession(null);
      else $('login-message').textContent=error.message;
    }
  }
  $('session-loading').hidden = true;
  if ($('protected-app').hidden) $('login-shell').hidden = false;
  if (mode==='login' && !$('login-shell').hidden) {
    try { $('setup-toggle').hidden=!(await jsonApi('/api/setup')).setup; }
    catch(error) { $('login-message').textContent=error.message; }
  }
}
