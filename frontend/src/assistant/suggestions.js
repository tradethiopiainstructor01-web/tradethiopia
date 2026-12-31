// Three or four starting prompts that fit the page and the person's role.
const norm = (r) => String(r || '').toLowerCase().replace(/[^a-z0-9]/g, '');
const LEADS = ['admin', 'itmanager', 'itadmin', 'itteamleader', 'itleader'];
const MANAGERS = ['admin', 'itmanager', 'itadmin'];

export function suggestionsFor(role, page) {
  const r = norm(role);
  const lead = LEADS.includes(r);
  if (page?.recordType === 'it_task' && !page.off) {
    return ['Summarise this', 'What is blocking this, and what should happen next?', 'Who is working on this and when is it due?'];
  }
  if (page?.recordType === 'it_project' && !page.off) {
    return lead
      ? ['How is this project going?', 'What is late here, and why?', 'Who has the most open work in this project?']
      : ['How is this project going?', 'What is late here?', 'What are my tasks in this project?'];
  }
  if (MANAGERS.includes(r)) {
    return ['Which projects are slipping, and why?', 'What is waiting for my review?', 'Who has the least open work?', 'Are there new requests to triage?'];
  }
  if (lead) {
    return ['What is waiting for my review?', 'Who has the least open work?', 'Which projects are slipping?', 'Are there new requests to triage?'];
  }
  return ['What should I do first today?', 'What is overdue for me?', 'Where are my IT requests?', 'Any new notices?'];
}
