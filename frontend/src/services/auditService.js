
import apiRequest from './api';

// Create a new website audit
export const createAudit = async (url, token) => {
  return await apiRequest('/audits', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ url }),
  });
};

// Get all saved audits
export const getAudits = async (token) => {
  return await apiRequest('/audits', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
};
