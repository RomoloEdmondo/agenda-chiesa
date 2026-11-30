export function serviceTypeKey(value) {
  return String(value ?? '').trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('it');
}

export function shownInServices(type, visibility) {
  const key = serviceTypeKey(type);
  if (Object.hasOwn(visibility, key)) return visibility[key] === true;
  return !/(^|[^\p{L}])(consiglio|donne)(?=$|[^\p{L}])/u.test(key);
}
