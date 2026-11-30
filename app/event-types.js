export const types = ['Culto','Agape','Seminario','Convegno','Uomini','Donne','Bambini','Concerto','Cinema'];
export const statuses = ['Da verificare','Da preparare','In corso','Pronto','Concluso','Annullato'];

export const palette = {blue:'Blu',green:'Verde',yellow:'Giallo',pink:'Rosa',orange:'Arancione',
  gray:'Grigio',purple:'Viola',teal:'Turchese',red:'Rosso',brown:'Marrone'};
const defaultColors = {agape:'yellow',bambini:'pink',concerto:'pink',convegno:'purple',
  culto:'green',donne:'blue',seminario:'purple',uomini:'blue',cinema:'green'};

export function calendarEventColor(event, catalog) {
  const nameKey = value => String(value ?? '').trim().normalize('NFC').replace(/\s+/g,' ').toLocaleLowerCase('it');
  const key = nameKey(event.type);
  const color = catalog.find(entry => entry.kind === 'type' && nameKey([entry.firstName, entry.lastName].filter(Boolean).join(' ')) === key)?.color;
  return event.color || (Object.hasOwn(palette, color) ? color : (Object.hasOwn(defaultColors, key) ? defaultColors[key] : 'gray'));
}
