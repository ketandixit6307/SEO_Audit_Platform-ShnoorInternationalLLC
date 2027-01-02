
import apiRequest from './api';

// Create a new performance report
export const createPerformanceReport = async (url, strategy, token) => {
  return apiRequest('/performance', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({
      url,
      strategy,
    }),
  });
};

// Get saved performance reports
export const getPerformanceReports = async (token) => {
  return apiRequest('/performance', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
    },
  });
};
