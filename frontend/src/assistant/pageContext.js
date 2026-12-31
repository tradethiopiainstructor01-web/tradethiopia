// What the assistant can see of the current page: route, the open record
// (ids and a label only) and highlighted text. The server loads the record
// again with the person's own permissions.
import { useEffect, useMemo } from 'react';
import { useLocation } from 'react-router-dom';
import { useAssistantStore } from './assistantStore';

// Same groups the server uses. On a Free key these pages are not shared.
const PRIVATE_ROUTES = [
  /^\/(hr|employee|payroll|my-payroll|leave|attendance|candidate|warnings?|employee-warnings|hrprofile|users?)/i,
  /^\/(finance|payments?|costs?|purchase|commission|budget|tax|invoice)/i,
  /^\/(customer|sales|salesmanager|cdashboard|followup|b2b|buyers?|sellers?|tradex|enisra|ensra|tessbin|reception|student)/i,
];

const IT_TABS = {
  dashboard: 'Overview', mywork: 'My work', myday: 'My day', projects: 'Projects', sidetasks: 'Side tasks',
  requests: 'Requests', team: 'Team', performance: 'Performance', reports: 'Reports', kpi: 'Department KPIs',
  templates: 'Templates', duties: 'Recurring duties',
};

const pageLabel = (location) => {
  const path = location.pathname;
  if (path === '/it' || path.startsWith('/it/')) {
    const tab = new URLSearchParams(location.search).get('tab') || 'dashboard';
    return `IT · ${IT_TABS[tab] || tab}`;
  }
  if (path.startsWith('/assistant')) return null;
  const first = path.split('/').filter(Boolean)[0] || 'home';
  return first.replace(/[-_]/g, ' ').replace(/^\w/, (c) => c.toUpperCase());
};

// Pages call this with the record they show, e.g. { type: 'it_task', id, label: 'ECP-12' }.
export function useAssistantRecord(record) {
  const setPageRecord = useAssistantStore((s) => s.setPageRecord);
  const clearPageRecord = useAssistantStore((s) => s.clearPageRecord);
  const id = record?.id;
  const type = record?.type;
  const label = record?.label;
  useEffect(() => {
    if (!id || !type) return undefined;
    setPageRecord({ type, id: String(id), label });
    return () => clearPageRecord(String(id));
  }, [id, type, label, setPageRecord, clearPageRecord]);
}

export function usePageContext() {
  const location = useLocation();
  const pageRecord = useAssistantStore((s) => s.pageRecord);
  const contextOff = useAssistantStore((s) => s.contextOff);
  const lastSelection = useAssistantStore((s) => s.lastSelection);
  const keyTier = useAssistantStore((s) => s.status?.keyTier);

  return useMemo(() => {
    const label = pageLabel(location);
    if (!label && !pageRecord) return null;
    const isPrivate = keyTier !== 'paid' && PRIVATE_ROUTES.some((rx) => rx.test(location.pathname));
    const shown = pageRecord?.label ? `${pageRecord.label}` : label;
    return {
      label: isPrivate ? 'Private page (not shared)' : shown,
      isPrivate,
      off: contextOff,
      hasRecord: Boolean(pageRecord),
      recordType: pageRecord?.type || null,
      route: location.pathname,
      payload: contextOff ? undefined : {
        route: `${location.pathname}${location.search}`,
        pageTitle: label || undefined,
        record: pageRecord || undefined,
        selectedText: lastSelection || undefined,
      },
    };
  }, [location, pageRecord, contextOff, lastSelection, keyTier]);
}
