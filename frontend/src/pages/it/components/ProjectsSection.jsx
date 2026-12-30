import React, { useCallback, useEffect, useRef, useState } from 'react';
import axios from 'axios';
import { useUserStore } from '../../../store/user';
import { useITWorkspace } from '../ITWorkspaceContext';
import { keepUnchanged } from '../utils/itLive';
import ProjectsListView from './ProjectsListView';
import ProjectBoardView from './ProjectBoardView';

export default function ProjectsSection({
  tasks,
  users,
  loadingTasks,
  fetchTasks,
  permissions,
  selectedProjectId: controlledProjectId,
  onSelectProjectId,
  onProjectsChanged,
}) {
  const { currentUser } = useUserStore();
  const token = currentUser?.token;
  const { live = {} } = useITWorkspace();

  const [projects, setProjects] = useState([]);
  const [loadingProjects, setLoadingProjects] = useState(true);
  const [internalProjectId, setInternalProjectId] = useState(null);
  const [sprints, setSprints] = useState([]);
  const [loadingSprints, setLoadingSprints] = useState(false);
  const hasLoadedProjectsRef = useRef(false);

  const selectedProjectId = controlledProjectId !== undefined ? controlledProjectId : internalProjectId;
  const setSelectedProjectId = (id) => {
    if (onSelectProjectId) {
      onSelectProjectId(id);
    } else {
      setInternalProjectId(id);
    }
  };

  const fetchProjects = useCallback(async () => {
    if (!token) return;
    if (!hasLoadedProjectsRef.current) setLoadingProjects(true);
    try {
      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/it-projects`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setProjects((prev) => keepUnchanged(prev, response.data.data || response.data || []));
      hasLoadedProjectsRef.current = true;
    } catch (err) {
      console.error('Failed to fetch projects', err);
    } finally {
      setLoadingProjects(false);
    }
  }, [token]);

  const fetchSprints = useCallback(async (projectId) => {
    if (!token || !projectId) return;
    setLoadingSprints(true);
    try {
      const response = await axios.get(`${import.meta.env.VITE_API_URL}/api/it-projects/${projectId}/sprints`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      setSprints((prev) => keepUnchanged(prev, response.data.data || response.data || []));
    } catch (err) {
      console.error('Failed to fetch sprints', err);
    } finally {
      setLoadingSprints(false);
    }
  }, [token]);

  useEffect(() => {
    fetchProjects();
  }, [fetchProjects, live.projects, live.sprints]);

  useEffect(() => {
    if (selectedProjectId) {
      fetchSprints(selectedProjectId);
    } else {
      setSprints([]);
    }
  }, [selectedProjectId, fetchSprints, live.sprints]);

  const handleProjectsRefresh = () => {
    fetchProjects();
    onProjectsChanged?.();
  };

  const selectedProject = projects.find((project) => project._id === selectedProjectId) || null;

  if (selectedProject) {
    return (
      <ProjectBoardView
        project={selectedProject}
        sprints={sprints}
        sprintsLoading={loadingSprints}
        tasks={tasks}
        users={users}
        loadingTasks={loadingTasks}
        fetchTasks={fetchTasks}
        permissions={permissions}
        onBack={() => setSelectedProjectId(null)}
        onProjectUpdated={handleProjectsRefresh}
        onProjectDeleted={() => { setSelectedProjectId(null); handleProjectsRefresh(); fetchTasks?.(); }}
        onSprintsChanged={() => fetchSprints(selectedProjectId)}
      />
    );
  }

  return (
    <ProjectsListView
      projects={projects}
      tasks={tasks}
      loading={loadingProjects}
      canCreate={Boolean(permissions?.canCreateProjects)}
      onOpenProject={(project) => setSelectedProjectId(project._id)}
      onRefresh={handleProjectsRefresh}
    />
  );
}
