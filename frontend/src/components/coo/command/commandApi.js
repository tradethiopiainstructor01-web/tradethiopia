import axiosInstance from '../../../services/axiosInstance';

export const DEPARTMENTS = ['Sales', 'Customer Success', 'Finance', 'HR', 'IT', 'Social Media', 'Tradex TV', 'ENISRA', 'Tessbin'];

const data = (promise) => promise.then((res) => res.data);

export const getOverview = () => data(axiosInstance.get('/coo-command/departments'));
export const getDepartment = (name) => data(axiosInstance.get(`/coo-command/departments/${encodeURIComponent(name)}`));
export const getDirectives = (params = {}) => data(axiosInstance.get('/coo-command/directives', { params }));
export const getTeam = (department) => data(axiosInstance.get('/coo-command/team', { params: department ? { department } : {} }));
export const createDirective = (body) => data(axiosInstance.post('/coo-command/directives', body));
export const updateDirective = (id, body) => data(axiosInstance.patch(`/coo-command/directives/${id}`, body));
export const acknowledgeDirective = (id) => data(axiosInstance.post(`/coo-command/directives/${id}/acknowledge`));
export const addItem = (id, body) => data(axiosInstance.post(`/coo-command/directives/${id}/items`, body));
export const updateItem = (id, itemId, body) => data(axiosInstance.patch(`/coo-command/directives/${id}/items/${itemId}`, body));
export const removeItem = (id, itemId) => data(axiosInstance.delete(`/coo-command/directives/${id}/items/${itemId}`));
export const addUpdate = (id, text) => data(axiosInstance.post(`/coo-command/directives/${id}/updates`, { text }));

export const errorText = (error, fallback = 'Something went wrong') => error?.response?.data?.message || error?.message || fallback;
