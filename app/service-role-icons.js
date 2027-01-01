export const serviceRolePaths = {
  responsible: [
    ['M',9,14],['L',9,5],['C',9,1,15,1,15,5],['L',15,14],['C',15,18,9,18,9,14],['Z'],
    ['M',5,11],['L',5,13],['C',5,22,19,22,19,13],['L',19,11],
    ['M',12,20],['L',12,23],['M',8,23],['L',16,23]
  ],
  speaker: [
    ['M',5,3],['L',20,3],['L',20,18],['L',6,18],['C',3,18,3,22,6,22],['L',20,22],
    ['M',5,3],['C',4,3,3,4,3,6],['L',3,20],['M',12,6],['L',12,15],['M',9,9],['L',15,9]
  ]
};

export function serviceRoleIcon(role) {
  const path = serviceRolePaths[role].map(command=>command.join(' ')).join(' ');
  return '<svg class="action-icon service-role-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="'+path+'"/></svg>';
}
