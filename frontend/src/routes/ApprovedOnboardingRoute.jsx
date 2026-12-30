import { useEffect, useState } from 'react';
import PageLoader from '../components/PageLoader';
import { Navigate } from 'react-router-dom';
import axiosInstance from '../services/axiosInstance';
import ProtectedRoute from './ProtectedRoute';

const ApprovalCheck = ({ children }) => {
  const [state, setState] = useState('checking');

  useEffect(() => {
    let active = true;
    axiosInstance.get('/users/personal-information/me')
      .then(({ data }) => {
        if (active) setState(data.data?.record?.status === 'approved' ? 'approved' : 'not-approved');
      })
      .catch(() => {
        if (active) setState('not-approved');
      });
    return () => { active = false; };
  }, []);

  if (state === 'checking') {
    return <PageLoader />;
  }
  if (state !== 'approved') return <Navigate to="/employee-info" replace />;
  return children;
};

const ApprovedOnboardingRoute = ({ children }) => (
  <ProtectedRoute>
    <ApprovalCheck>{children}</ApprovalCheck>
  </ProtectedRoute>
);

export default ApprovedOnboardingRoute;
