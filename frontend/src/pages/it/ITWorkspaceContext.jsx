import { createContext, useContext } from 'react';

// Shared data for the IT workspace so deeply nested views (issue view,
// search, links, epics) can see every task/project and open any issue
// without prop-drilling through each screen.
const ITWorkspaceContext = createContext({
  tasks: [],
  projects: [],
  users: [],
  permissions: {},
  currentUser: null,
  presence: null,
  // live.<kind> goes up when that data changes (see utils/itLive.js).
  live: {},
  fetchTasks: () => {},
  fetchProjects: () => {},
  openIssue: () => {},
  patchTask: () => {},
  removeTask: () => {},
  setProjectHeader: () => {},
});

export const ITWorkspaceProvider = ITWorkspaceContext.Provider;

export const useITWorkspace = () => useContext(ITWorkspaceContext);

export default ITWorkspaceContext;
