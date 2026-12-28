import { useCallback } from 'react';
import { useITWorkspace } from '../ITWorkspaceContext';
import { isActiveTeamMember } from './itProject';
import { itRoleLabel } from './itSpecialties';

// Who may be picked as an assignee. Only the IT Manager may put work on the IT Manager;
// the server enforces the same rule.
export const useCanAssign = () => {
  const ws = useITWorkspace();
  const mayAssignManagers = Boolean(ws.permissions?.canAssignManagers);
  return useCallback(
    (u) => isActiveTeamMember(u) && (mayAssignManagers || itRoleLabel(u.role) !== 'IT Manager'),
    [mayAssignManagers],
  );
};
