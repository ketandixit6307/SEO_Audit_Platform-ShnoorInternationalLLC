
import logo from './assets/logo.png';
import { useEffect, useMemo, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import Performance from './components/Performance';

import {
  loginUser,
  registerUser,
  getCurrentUser,
} from './services/authService';

import {
  createAudit,
  getAudits,
} from './services/auditService';

import './App.css';

const menuItems = [
  'Dashboard',
  'Website Audit',
  'SEO Analysis',
  'Performance',
  'Reports',
  'Audit Comparison',
];

// Format date and time for audit comparison.
function formatAuditTimestamp(dateValue) {
  if (!dateValue) return 'Not available';

  const date = new Date(dateValue);

  if (Number.isNaN(date.getTime())) return 'Not available';

  return date.toLocaleString('en-GB', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });
}

// Convert backend audit records into frontend format.
function formatAudit(audit) {
  const createdAt = audit.createdAt || null;

  return {
    id: audit._id,
    website: audit.normalizedUrl,
    score: audit.seoScore ?? null,

    status:
      audit.status === 'PENDING'
        ? 'Queued'
        : audit.status === 'RUNNING'
        ? 'Running'
        : audit.status === 'COMPLETED'
        ? 'Completed'
        : 'Failed',

    createdAt,

    date: createdAt
      ? new Date(createdAt).toLocaleDateString('en-GB', {
          day: '2-digit',
          month: 'short',
          year: 'numeric',
        })
      : 'Not available',

    dateTime: formatAuditTimestamp(createdAt),

    summary: audit.summary ?? null,
    seoDetails: audit.seoDetails ?? null,
    issues: audit.issues ?? [],
  };
}

function getIssueKey(issue) {
  return String(
    issue.ruleId ||
    issue.name ||
    issue.auditorRemarks ||
    'Unknown SEO Issue'
  ).trim().toLowerCase();
}

function getCheckKey(check) {
  return String(
    check.ruleId ||
    check.name ||
    'Unknown SEO Check'
  ).trim().toLowerCase();
}

function getIssueName(issue) {
  return (
    issue.name ||
    issue.auditorRemarks ||
    issue.ruleId ||
    'SEO Issue'
  );
}

function isActiveIssue(issue) {
  const status = String(issue.status || 'OPEN').toUpperCase();

  return status !== 'RESOLVED' && status !== 'IGNORED';
}

// Check whether an audit score agrees with its saved summary.
function validateAuditScore(audit) {
  const totalChecks = Number(audit.summary?.totalChecks);
  const passedChecks = Number(audit.summary?.passedChecks);

  if (
    !Number.isFinite(totalChecks) ||
    !Number.isFinite(passedChecks) ||
    totalChecks <= 0
  ) {
    return {
      available: false,
      matches: null,
      expectedScore: null,
    };
  }

  const expectedScore = Math.round(
    (passedChecks / totalChecks) * 100
  );

  return {
    available: true,
    matches: expectedScore === audit.score,
    expectedScore,
  };
}

// Compare two audits.
function compareAudits(previousAudit, currentAudit) {
  if (!previousAudit || !currentAudit) return null;

  const previousScore = previousAudit.score ?? 0;
  const currentScore = currentAudit.score ?? 0;

  const previousIssues = (previousAudit.issues || []).filter(
    isActiveIssue
  );

  const currentIssues = (currentAudit.issues || []).filter(
    isActiveIssue
  );

  const currentIssueKeys = new Set(
    currentIssues.map(getIssueKey)
  );

  const previousIssueKeys = new Set(
    previousIssues.map(getIssueKey)
  );

  const fixedIssues = previousIssues.filter(
    (issue) => !currentIssueKeys.has(getIssueKey(issue))
  );

  const newIssues = currentIssues.filter(
    (issue) => !previousIssueKeys.has(getIssueKey(issue))
  );

  const previousChecks = previousAudit.seoDetails?.checks || [];
  const currentChecks = currentAudit.seoDetails?.checks || [];

  const previousCheckMap = new Map(
    previousChecks.map((check) => [
      getCheckKey(check),
      check,
    ])
  );

  const currentCheckMap = new Map(
    currentChecks.map((check) => [
      getCheckKey(check),
      check,
    ])
  );

  const allCheckKeys = new Set([
    ...previousCheckMap.keys(),
    ...currentCheckMap.keys(),
  ]);

  const checkChanges = [];

  allCheckKeys.forEach((key) => {
    const previousCheck = previousCheckMap.get(key);
    const currentCheck = currentCheckMap.get(key);

    const checkName =
      currentCheck?.name ||
      previousCheck?.name ||
      'SEO Check';

    let status = 'Unchanged';

    if (!previousCheck && currentCheck) {
      status = 'New Check';
    } else if (previousCheck && !currentCheck) {
      status = 'Not available in current audit';
    } else if (!previousCheck.passed && currentCheck.passed) {
      status = 'Improved';
    } else if (previousCheck.passed && !currentCheck.passed) {
      status = 'Needs Attention';
    } else if (previousCheck.passed && currentCheck.passed) {
      status = 'Passed';
    } else {
      status = 'Still Failed';
    }

    checkChanges.push({
      key,
      name: checkName,
      status,
      previousCheck: previousCheck || null,
      currentCheck: currentCheck || null,
      previousPassed: previousCheck
        ? previousCheck.passed
        : null,
      currentPassed: currentCheck
        ? currentCheck.passed
        : null,
      recommendation:
        currentCheck?.recommendation ||
        previousCheck?.recommendation ||
        'No recommendation available',
    });
  });

  return {
    previousScore,
    currentScore,
    scoreDifference: currentScore - previousScore,
    fixedIssues,
    newIssues,
    previousChecks,
    currentChecks,
    checkChanges,
    previousScoreValidation: validateAuditScore(previousAudit),
    currentScoreValidation: validateAuditScore(currentAudit),
  };
}

function App() {
  // Authentication states.
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [authMessage, setAuthMessage] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  // Dashboard states.
  const [activePage, setActivePage] = useState('Dashboard');
  const [url, setUrl] = useState('');
  const [audits, setAudits] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedAudit, setSelectedAudit] = useState(null);

  // Audit comparison states.
  const [comparisonAudits, setComparisonAudits] = useState({
    previous: '',
    current: '',
  });

  const [message, setMessage] = useState('');
  const [isSubmittingAudit, setIsSubmittingAudit] = useState(false);
  const [filter, setFilter] = useState('All');

  // Fetch saved audits.
  async function loadAudits(token) {
    const response = await getAudits(token);
    const savedAudits = response.data.map(formatAudit);

    setAudits(savedAudits);
  }

  // Download individual SEO report as PDF.
  const downloadSEOReport = () => {
    if (!selectedAudit) {
      alert('Please select an audit report first.');
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(20);
    doc.setTextColor(30, 41, 59);
    doc.text('RankPilot - SEO Audit Report', 14, 20);

    doc.setFontSize(11);
    doc.setTextColor(100, 116, 139);

    doc.text(`Website: ${selectedAudit.website}`, 14, 32);
    doc.text(`Audit Date: ${selectedAudit.date}`, 14, 39);
    doc.text(`Status: ${selectedAudit.status}`, 14, 46);

    const score = Number(selectedAudit.score) || 0;
    const safeScore = Math.max(0, Math.min(score, 100));

    doc.setFontSize(16);
    doc.setTextColor(30, 41, 59);
    doc.text(`SEO Score: ${safeScore}/100`, 14, 60);

    const barWidth = pageWidth - 28;
    const filledWidth = (barWidth * safeScore) / 100;

    doc.setFillColor(226, 232, 240);
    doc.roundedRect(14, 67, barWidth, 6, 2, 2, 'F');

    if (safeScore >= 70) {
      doc.setFillColor(22, 163, 74);
    } else if (safeScore >= 40) {
      doc.setFillColor(234, 179, 8);
    } else {
      doc.setFillColor(220, 38, 38);
    }

    if (filledWidth > 0) {
      doc.roundedRect(14, 67, filledWidth, 6, 2, 2, 'F');
    }

    autoTable(doc, {
      startY: 82,
      head: [['Total Checks', 'Passed', 'Failed']],
      body: [[
        selectedAudit.summary?.totalChecks ?? 0,
        selectedAudit.summary?.passedChecks ?? 0,
        selectedAudit.summary?.failedChecks ?? 0,
      ]],
      theme: 'grid',
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 12,
      head: [['SEO Check', 'Status', 'Recommendation']],
      body: (selectedAudit.seoDetails?.checks || []).map((check) => [
        check.name || 'SEO Check',
        check.passed ? 'Passed' : 'Failed',
        check.passed
          ? 'No action required'
          : check.recommendation || 'No recommendation',
      ]),
      theme: 'striped',
      styles: {
        fontSize: 9,
        cellPadding: 3,
      },
      columnStyles: {
        0: { cellWidth: 40 },
        1: { cellWidth: 25 },
        2: { cellWidth: 'auto' },
      },
    });

    const issues = selectedAudit.issues || [];

    const severityCounts = {
      Critical: 0,
      High: 0,
      Medium: 0,
      Low: 0,
    };

    issues.forEach((issue) => {
      const severity = (issue.severity || 'Medium').toLowerCase();

      const matchedSeverity = Object.keys(severityCounts).find(
        (level) => level.toLowerCase() === severity
      );

      if (matchedSeverity) {
        severityCounts[matchedSeverity]++;
      }
    });

    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Issue Severity Overview', 14, doc.lastAutoTable.finalY + 15);

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 20,
      head: [['Critical', 'High', 'Medium', 'Low', 'Total Issues']],
      body: [[
        severityCounts.Critical,
        severityCounts.High,
        severityCounts.Medium,
        severityCounts.Low,
        issues.length,
      ]],
      theme: 'grid',
      headStyles: {
        fillColor: [51, 65, 85],
      },
      styles: {
        fontSize: 10,
        halign: 'center',
        cellPadding: 4,
      },
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 12,
      head: [['Issue', 'Severity', 'Recommendation']],
      body: issues.map((issue) => [
        getIssueName(issue),
        issue.severity || 'Medium',
        issue.recommendation || 'No recommendation available',
      ]),
      theme: 'grid',
      styles: {
        fontSize: 9,
        cellPadding: 3,
      },
    });

    const totalPages = doc.internal.getNumberOfPages();

    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);

      const pageHeight = doc.internal.pageSize.getHeight();
      const currentPageWidth = doc.internal.pageSize.getWidth();

      doc.setFontSize(9);
      doc.setTextColor(120, 120, 120);

      doc.text(
        'Generated by RankPilot - SEO Audit Platform',
        14,
        pageHeight - 10
      );

      doc.text(
        `Page ${page} of ${totalPages}`,
        currentPageWidth - 14,
        pageHeight - 10,
        { align: 'right' }
      );
    }

    doc.save('RankPilot_SEO_Report.pdf');
  };

  // Prepare data for audit comparison.
  const completedAudits = audits.filter(
    (audit) =>
      audit.status === 'Completed' &&
      typeof audit.score === 'number'
  );

  const completedAuditsForComparison = completedAudits.filter(
    (audit) => audit.score !== null
  );

  const previousComparisonAudit = completedAuditsForComparison.find(
    (audit) => audit.id === comparisonAudits.previous
  );

  const currentComparisonAudit = completedAuditsForComparison.find(
    (audit) => audit.id === comparisonAudits.current
  );

  const comparisonResult =
    previousComparisonAudit &&
    currentComparisonAudit &&
    previousComparisonAudit.website === currentComparisonAudit.website &&
    previousComparisonAudit.id !== currentComparisonAudit.id
      ? compareAudits(previousComparisonAudit, currentComparisonAudit)
      : null;

  // Download detailed Audit Comparison as PDF.
  const downloadComparisonPDF = () => {
    if (!comparisonResult) {
      alert('Please select two valid audits of the same website.');
      return;
    }

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();

    doc.setFontSize(20);
    doc.setTextColor(30, 41, 59);
    doc.text('RankPilot - SEO Audit Comparison', 14, 20);

    doc.setFontSize(10);
    doc.setTextColor(100, 116, 139);

    doc.text(`Website: ${currentComparisonAudit.website}`, 14, 32);
    doc.text(`Previous Audit: ${previousComparisonAudit.dateTime}`, 14, 40);
    doc.text(`Current Audit: ${currentComparisonAudit.dateTime}`, 14, 48);

    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('SEO Score Comparison', 14, 62);

    const difference = comparisonResult.scoreDifference;

    const differenceLabel =
      difference > 0
        ? `+${difference} - Improved`
        : difference < 0
        ? `${difference} - Declined`
        : '0 - No Change';

    if (difference > 0) {
      doc.setTextColor(22, 163, 74);
    } else if (difference < 0) {
      doc.setTextColor(220, 38, 38);
    } else {
      doc.setTextColor(100, 116, 139);
    }

    doc.setFontSize(12);
    doc.text(`Score Difference: ${differenceLabel}`, 14, 70);
    doc.setTextColor(30, 41, 59);

    autoTable(doc, {
      startY: 76,
      head: [['Previous Score', 'Current Score', 'Difference']],
      body: [[
        `${comparisonResult.previousScore}/100`,
        `${comparisonResult.currentScore}/100`,
        `${difference > 0 ? '+' : ''}${difference}`,
      ]],
      theme: 'grid',
      styles: {
        halign: 'center',
      },
    });

    const previousValidation = comparisonResult.previousScoreValidation;
    const currentValidation = comparisonResult.currentScoreValidation;

    const scoreWarnings = [];

    if (previousValidation.available && !previousValidation.matches) {
      scoreWarnings.push(
        `Previous audit: saved score ${comparisonResult.previousScore}, but its check summary calculates to ${previousValidation.expectedScore}.`
      );
    }

    if (currentValidation.available && !currentValidation.matches) {
      scoreWarnings.push(
        `Current audit: saved score ${comparisonResult.currentScore}, but its check summary calculates to ${currentValidation.expectedScore}.`
      );
    }

    if (scoreWarnings.length > 0) {
      doc.setFontSize(9);
      doc.setTextColor(180, 83, 9);

      doc.text(
        'Scoring consistency notice:',
        14,
        doc.lastAutoTable.finalY + 10
      );

      autoTable(doc, {
        startY: doc.lastAutoTable.finalY + 13,
        body: scoreWarnings.map((warning) => [warning]),
        theme: 'plain',
        styles: {
          fontSize: 9,
          textColor: [180, 83, 9],
          cellPadding: 3,
        },
      });
    }

    let nextY = doc.lastAutoTable.finalY + 12;

    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('SEO Issue Comparison Summary', 14, nextY);

    autoTable(doc, {
      startY: nextY + 5,
      head: [['Fixed Issues', 'New Issues']],
      body: [[
        comparisonResult.fixedIssues.length,
        comparisonResult.newIssues.length,
      ]],
      theme: 'grid',
    });

    nextY = doc.lastAutoTable.finalY + 12;

    doc.setFontSize(13);
    doc.setTextColor(22, 163, 74);
    doc.text('Fixed Issues Details', 14, nextY);

    autoTable(doc, {
      startY: nextY + 5,
      head: [['Issue', 'Severity', 'Recommendation']],
      body: comparisonResult.fixedIssues.length
        ? comparisonResult.fixedIssues.map((issue) => [
            getIssueName(issue),
            issue.severity || 'Medium',
            issue.recommendation || 'No recommendation available',
          ])
        : [['No fixed issues identified.', '-', '-']],
      theme: 'grid',
      styles: {
        fontSize: 9,
        cellPadding: 3,
      },
    });

    nextY = doc.lastAutoTable.finalY + 12;

    doc.setFontSize(13);
    doc.setTextColor(220, 38, 38);
    doc.text('New Issues Details', 14, nextY);

    autoTable(doc, {
      startY: nextY + 5,
      head: [['Issue', 'Severity', 'Recommendation']],
      body: comparisonResult.newIssues.length
        ? comparisonResult.newIssues.map((issue) => [
            getIssueName(issue),
            issue.severity || 'Medium',
            issue.recommendation || 'No recommendation available',
          ])
        : [['No new issues identified.', '-', '-']],
      theme: 'grid',
      styles: {
        fontSize: 9,
        cellPadding: 3,
      },
    });

    nextY = doc.lastAutoTable.finalY + 12;

    doc.setFontSize(14);
    doc.setTextColor(30, 41, 59);
    doc.text('Individual SEO Check Comparison', 14, nextY);

    autoTable(doc, {
      startY: nextY + 5,
      head: [[
        'SEO Check',
        'Previous Status',
        'Current Status',
        'Comparison',
      ]],
      body: comparisonResult.checkChanges.map((check) => [
        check.name,
        check.previousPassed === null
          ? 'Not available'
          : check.previousPassed
          ? 'Passed'
          : 'Failed',
        check.currentPassed === null
          ? 'Not available'
          : check.currentPassed
          ? 'Passed'
          : 'Failed',
        check.status,
      ]),
      theme: 'striped',
      styles: {
        fontSize: 8,
        cellPadding: 3,
      },
    });

    const unavailableChecks = comparisonResult.checkChanges.filter(
      (check) => check.status === 'Not available in current audit'
    );

    if (unavailableChecks.length > 0) {
      nextY = doc.lastAutoTable.finalY + 12;

      doc.setFontSize(12);
      doc.setTextColor(100, 116, 139);
      doc.text('Unavailable Checks Explanation', 14, nextY);

      autoTable(doc, {
        startY: nextY + 5,
        head: [['Check', 'Explanation']],
        body: unavailableChecks.map((check) => [
          check.name,
          'This check existed in the previous report but was not included in the current report. Its result cannot be compared.',
        ]),
        theme: 'grid',
        styles: {
          fontSize: 9,
          cellPadding: 3,
        },
      });
    }

    const totalPages = doc.internal.getNumberOfPages();

    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);

      const pageHeight = doc.internal.pageSize.getHeight();

      doc.setFontSize(9);
      doc.setTextColor(120, 120, 120);

      doc.text(
        'Generated by RankPilot - SEO Audit Platform',
        14,
        pageHeight - 10
      );

      doc.text(
        `Page ${page} of ${totalPages}`,
        pageWidth - 14,
        pageHeight - 10,
        { align: 'right' }
      );
    }

    doc.save('RankPilot_Audit_Comparison.pdf');
  };

  // Login handler.
  async function handleLogin(event) {
    event.preventDefault();

    setAuthMessage('');
    setIsLoggingIn(true);

    try {
      const result = await loginUser({
        email,
        password,
      });

      sessionStorage.setItem('rankpilot_token', result.token);

      setCurrentUser(result.user);
      setIsAuthenticated(true);
      setPassword('');

      await loadAudits(result.token);
    } catch (error) {
      setAuthMessage(
        error.message || 'Login failed. Please try again.'
      );

      setIsAuthenticated(false);
      setCurrentUser(null);
      sessionStorage.removeItem('rankpilot_token');
    } finally {
      setIsLoggingIn(false);
    }
  }

  // Restore saved session.
  useEffect(() => {
    const restoreSession = async () => {
      const token = sessionStorage.getItem('rankpilot_token');

      if (!token) {
        setIsCheckingSession(false);
        return;
      }

      try {
        const response = await getCurrentUser(token);

        setCurrentUser(response.user);
        setIsAuthenticated(true);

        await loadAudits(token);
      } catch (error) {
        console.error(
          'Session restoration failed:',
          error.message
        );

        sessionStorage.removeItem('rankpilot_token');
        setCurrentUser(null);
        setIsAuthenticated(false);
        setAudits([]);
      } finally {
        setIsCheckingSession(false);
      }
    };

    restoreSession();
  }, []);

  // Registration handler.
  async function handleRegister(event) {
    event.preventDefault();

    setAuthMessage('');
    setIsLoggingIn(true);

    try {
      const result = await registerUser({
        name,
        email,
        password,
      });

      setAuthMessage(
        result.message || 'Registration successful! Please log in.'
      );

      setIsRegistering(false);
      setName('');
      setPassword('');
    } catch (error) {
      setAuthMessage(
        error.message || 'Registration failed. Please try again.'
      );
    } finally {
      setIsLoggingIn(false);
    }
  }

  // Logout handler.
  function handleLogout() {
    sessionStorage.removeItem('rankpilot_token');

    setIsAuthenticated(false);
    setCurrentUser(null);
    setEmail('');
    setPassword('');
    setAuthMessage('');
    setAudits([]);
    setSelectedAudit(null);

    setComparisonAudits({
      previous: '',
      current: '',
    });

    setActivePage('Dashboard');
  }

  // Dashboard statistics.
  const totalAudits = audits.length;

  const averageScore = completedAudits.length
    ? Math.round(
        completedAudits.reduce(
          (sum, audit) => sum + audit.score,
          0
        ) / completedAudits.length
      )
    : 0;

  const lowScoringAudits = completedAudits.filter(
    (audit) => audit.score < 60
  ).length;

  const queuedAudits = audits.filter(
    (audit) => audit.status === 'Queued'
  ).length;

  // Search and filter audits.
  const filteredAudits = useMemo(() => {
    return audits.filter((audit) => {
      const matchesSearch = String(audit?.website || '')
        .toLowerCase()
        .includes(search.toLowerCase());

      const matchesFilter =
        filter === 'All' || audit.status === filter;

      return matchesSearch && matchesFilter;
    });
  }, [audits, search, filter]);

  // Start audit handler.
  async function handleStartAudit(event) {
    event.preventDefault();

    if (isSubmittingAudit) return;

    const submittedUrl = url.trim();

    if (!submittedUrl) {
      setMessage('Please enter a website URL.');
      return;
    }

    const token = sessionStorage.getItem('rankpilot_token');

    if (!token) {
      setMessage('Session expired. Please log in again.');
      handleLogout();
      return;
    }

    setIsSubmittingAudit(true);

    try {
      setMessage('Analyzing website SEO...');

      const result = await createAudit(submittedUrl, token);

      const newAudit = formatAudit({
        _id: result.data.auditId,
        submittedUrl: result.data.submittedUrl,
        normalizedUrl: result.data.normalizedUrl,
        status: result.data.status,
        createdAt: new Date().toISOString(),
        seoScore: result.data.seoScore,
        summary: result.data.summary,
        seoDetails: result.data.seoDetails,
        issues: result.data.issues,
      });

      setAudits((previous) => [newAudit, ...previous]);

      setUrl('');
      setMessage('SEO audit completed successfully!');
      setActivePage('Reports');
      setSelectedAudit(newAudit);
    } catch (error) {
      setMessage(
        error.message || 'Failed to complete SEO audit.'
      );
    } finally {
      setIsSubmittingAudit(false);
    }
  }

  // Open individual report.
  function openReport(audit) {
    setSelectedAudit(audit);
    setActivePage('Reports');
  }

  // Export audit history to CSV.
  function exportAuditsToCSV() {
    if (!filteredAudits.length) {
      alert('No audit records available to export.');
      return;
    }

    const headers = [
      'Website',
      'SEO Score',
      'Status',
      'Total Checks',
      'Passed Checks',
      'Failed Checks',
      'Audit Date',
    ];

    const rows = filteredAudits.map((audit) => [
      audit.website,
      audit.score ?? 'Not available',
      audit.status,
      audit.summary?.totalChecks ?? '',
      audit.summary?.passedChecks ?? '',
      audit.summary?.failedChecks ?? '',
      audit.date,
    ]);

    const escapeCSV = (value) =>
      `"${String(value ?? '').replace(/"/g, '""')}"`;

    const csvContent = [
      headers.map(escapeCSV).join(','),
      ...rows.map((row) => row.map(escapeCSV).join(',')),
    ].join('\n');

    const blob = new Blob(
      ['\uFEFF' + csvContent],
      { type: 'text/csv;charset=utf-8;' }
    );

    const link = document.createElement('a');
    const downloadUrl = URL.createObjectURL(blob);

    link.href = downloadUrl;
    link.download = 'RankPilot_Audit_History.csv';

    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);

    URL.revokeObjectURL(downloadUrl);
  }

  // Audit history table.
  function renderAuditTable() {
    return (
      <div className="table-container">
        <div className="table-tools">
          <input
            type="search"
            placeholder="Search website..."
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />

          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
          >
            <option value="All">All statuses</option>
            <option value="Queued">Queued</option>
            <option value="Running">Running</option>
            <option value="Completed">Completed</option>
            <option value="Failed">Failed</option>
          </select>

          <button
            className="export-csv-btn"
            onClick={exportAuditsToCSV}
          >
            Export CSV
          </button>
        </div>

        <table>
          <thead>
            <tr>
              <th>Website</th>
              <th>SEO Score</th>
              <th>Status</th>
              <th>Date</th>
              <th>Action</th>
            </tr>
          </thead>

          <tbody>
            {filteredAudits.length > 0 ? (
              filteredAudits.map((audit) => (
                <tr key={audit.id}>
                  <td>{audit.website}</td>

                  <td>
                    {audit.score === null
                      ? 'Not available'
                      : `${audit.score}/100`}
                  </td>

                  <td>
                    <span
                      className={`status ${
                        audit.status === 'Completed'
                          ? 'good'
                          : audit.status === 'Running'
                          ? 'warning'
                          : audit.status === 'Failed'
                          ? 'danger'
                          : 'pending'
                      }`}
                    >
                      {audit.status}
                    </span>
                  </td>

                  <td>{audit.date}</td>

                  <td>
                    <button
                      className="view-button"
                      onClick={() => openReport(audit)}
                    >
                      View Report
                    </button>
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan="5">No matching audits found.</td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    );
  }

  // Dashboard page.
 // Dashboard page.
function renderDashboard() {
  const successfulAudits = completedAudits.length;

  const failedAudits = audits.filter(
    (audit) => audit.status === 'Failed'
  ).length;

  const successRate = totalAudits
    ? Math.round((successfulAudits / totalAudits) * 100)
    : 0;

  const activeAudits = audits.filter(
    (audit) =>
      audit.status === 'Running' || audit.status === 'Queued'
  ).length;

  const topWebsites = [...completedAudits]
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0))
    .slice(0, 5);

  const issueCategories = [
    { name: 'SEO', count: 0 },
    { name: 'Performance', count: 0 },
    { name: 'Accessibility', count: 0 },
    { name: 'Best Practices', count: 0 },
    { name: 'Other', count: 0 },
  ];

  completedAudits.forEach((audit) => {
    (audit.issues || [])
      .filter(isActiveIssue)
      .forEach((issue) => {
        const category = String(issue.category || '').toLowerCase();

        const matched = issueCategories.find(
          (item) => item.name.toLowerCase() === category
        );

        if (matched) {
          matched.count += 1;
        } else {
          issueCategories[issueCategories.length - 1].count += 1;
        }
      });
  });

  const maxCategoryCount = Math.max(
    1,
    ...issueCategories.map((item) => item.count)
  );

  const recentActivity = [...audits]
    .sort(
      (a, b) =>
        new Date(b.createdAt || 0).getTime() -
        new Date(a.createdAt || 0).getTime()
    )
    .slice(0, 5);

  const monthLabels = [];
  const monthlyAuditCounts = [];
  const today = new Date();

  for (let offset = 5; offset >= 0; offset -= 1) {
    const monthDate = new Date(
      today.getFullYear(),
      today.getMonth() - offset,
      1
    );

    monthLabels.push(
      monthDate.toLocaleDateString('en-US', { month: 'short' })
    );

    monthlyAuditCounts.push(
      audits.filter((audit) => {
        if (!audit.createdAt) return false;

        const auditDate = new Date(audit.createdAt);

        return (
          !Number.isNaN(auditDate.getTime()) &&
          auditDate.getFullYear() === monthDate.getFullYear() &&
          auditDate.getMonth() === monthDate.getMonth()
        );
      }).length
    );
  }

  const maxMonthlyCount = Math.max(1, ...monthlyAuditCounts);

  const totalActiveIssues = issueCategories.reduce(
    (sum, item) => sum + item.count,
    0
  );

  return (
    <>
      <section className="audit-section">
        <div>
          <h1>Improve your website's SEO</h1>
          <p>
            Analyze your website and discover opportunities
            to improve its search engine performance.
          </p>
        </div>

        <form className="audit-form" onSubmit={handleStartAudit}>
          <input
            type="text"
            placeholder="Enter website URL (https://example.com)"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
          />

          <button type="submit" disabled={isSubmittingAudit}>
            {isSubmittingAudit ? 'Submitting...' : 'Start Audit'}
          </button>
        </form>

        {message && (
          <p className="feedback-message">{message}</p>
        )}
      </section>

      <section className="stats-grid">
        <div className="stat-card">
          <p>Total Audits</p>
          <h2>{totalAudits}</h2>
          <small>Recorded audit requests</small>
        </div>

        <div className="stat-card">
          <p>Average SEO Score</p>
          <h2>{averageScore}/100</h2>
          <small>Among completed scored audits</small>
        </div>

        <div className="stat-card">
          <p>Audit Success Rate</p>
          <h2>{successRate}%</h2>
          <small>{successfulAudits} completed successfully</small>
        </div>

        <div className="stat-card">
          <p>Needs Attention</p>
          <h2>{lowScoringAudits}</h2>
          <small>Completed audits below 60</small>
        </div>
      </section>

      <section className="dashboard-insight-grid">
        <div className="dashboard-panel dashboard-chart-panel">
          <div className="dashboard-panel-heading">
            <div>
              <h2>SEO Audit Activity</h2>
              <p>Audit requests over the last six months</p>
            </div>
            <span className="dashboard-panel-icon">↗</span>
          </div>

          {audits.length > 0 ? (
            <div className="dashboard-chart">
              {monthlyAuditCounts.map((count, index) => (
                <div
                  className="dashboard-chart-column"
                  key={monthLabels[index]}
                >
                  <div className="dashboard-chart-track">
                    <div
                      className="dashboard-chart-bar"
                      style={{
                        height: `${Math.max(
                          count > 0 ? 8 : 0,
                          (count / maxMonthlyCount) * 100
                        )}%`,
                      }}
                      title={`${count} audit${count === 1 ? '' : 's'}`}
                    />
                  </div>
                  <strong>{count}</strong>
                  <span>{monthLabels[index]}</span>
                </div>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty-state">
              <span>📊</span>
              <p>Your audit activity will appear here.</p>
              <small>
                Start your first website audit to see the trend.
              </small>
            </div>
          )}
        </div>

        <div className="dashboard-panel dashboard-summary-panel">
          <div className="dashboard-panel-heading">
            <div>
              <h2>Audit Overview</h2>
              <p>Current audit status summary</p>
            </div>
          </div>

          <div className="dashboard-overview-list">
            <div className="dashboard-overview-item">
              <span className="dashboard-status-dot completed-dot" />
              <span>Completed</span>
              <strong>{successfulAudits}</strong>
            </div>

            <div className="dashboard-overview-item">
              <span className="dashboard-status-dot running-dot" />
              <span>Running</span>
              <strong>
                {audits.filter(
                  (audit) => audit.status === 'Running'
                ).length}
              </strong>
            </div>

            <div className="dashboard-overview-item">
              <span className="dashboard-status-dot queued-dot" />
              <span>Queued</span>
              <strong>{queuedAudits}</strong>
            </div>

            <div className="dashboard-overview-item">
              <span className="dashboard-status-dot failed-dot" />
              <span>Failed</span>
              <strong>{failedAudits}</strong>
            </div>
          </div>

          <div className="dashboard-overview-footer">
            <span>Audits in progress</span>
            <strong>{activeAudits}</strong>
          </div>
        </div>
      </section>

      <section className="dashboard-insight-grid dashboard-lower-grid">
        <div className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <h2>Top Performing Websites</h2>
              <p>Highest SEO scores from completed audits</p>
            </div>

            <button
              type="button"
              className="dashboard-text-button"
              onClick={() => setActivePage('Reports')}
            >
              View reports
            </button>
          </div>

          {topWebsites.length > 0 ? (
            <div className="dashboard-website-list">
              {topWebsites.map((audit) => (
                <button
                  type="button"
                  className="dashboard-website-item"
                  key={audit.id}
                  onClick={() => openReport(audit)}
                >
                  <span className="dashboard-website-avatar">
                    {(audit.website || 'W')
                      .replace(/^https?:\/\//, '')
                      .charAt(0)
                      .toUpperCase()}
                  </span>

                  <span className="dashboard-website-name">
                    <strong>{audit.website}</strong>
                    <small>{audit.date}</small>
                  </span>

                  <span className="dashboard-website-score">
                    {audit.score}/100
                  </span>
                </button>
              ))}
            </div>
          ) : (
            <div className="dashboard-empty-state compact-empty-state">
              <p>No completed scored audits yet.</p>
              <small>
                Your best-performing websites will appear here.
              </small>
            </div>
          )}
        </div>

        <div className="dashboard-panel">
          <div className="dashboard-panel-heading">
            <div>
              <h2>SEO Issues by Category</h2>
              <p>Open issues across completed audits</p>
            </div>

            <span className="dashboard-total-issues">
              {totalActiveIssues} total
            </span>
          </div>

          <div className="dashboard-category-list">
            {issueCategories.map((category) => (
              <div
                className="dashboard-category-item"
                key={category.name}
              >
                <div className="dashboard-category-label">
                  <span>{category.name}</span>
                  <strong>{category.count}</strong>
                </div>

                <div className="dashboard-category-track">
                  <div
                    className="dashboard-category-fill"
                    style={{
                      width: `${
                        (category.count / maxCategoryCount) * 100
                      }%`,
                    }}
                  />
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="dashboard-panel dashboard-activity-panel">
        <div className="dashboard-panel-heading">
          <div>
            <h2>Recent Activity</h2>
            <p>Your latest website audit requests</p>
          </div>

          <button
            type="button"
            className="dashboard-text-button"
            onClick={() => setActivePage('Website Audit')}
          >
            All audits
          </button>
        </div>

        {recentActivity.length > 0 ? (
          <div className="dashboard-activity-list">
            {recentActivity.map((audit) => (
              <div
                className="dashboard-activity-item"
                key={audit.id}
              >
                <span
                  className={`dashboard-activity-icon ${
                    audit.status === 'Completed'
                      ? 'activity-completed'
                      : audit.status === 'Failed'
                      ? 'activity-failed'
                      : 'activity-pending'
                  }`}
                >
                  {audit.status === 'Completed'
                    ? '✓'
                    : audit.status === 'Failed'
                    ? '!'
                    : '…'}
                </span>

                <div className="dashboard-activity-copy">
                  <strong>{audit.website}</strong>
                  <small>{audit.dateTime}</small>
                </div>

                <span
                  className={`status ${
                    audit.status === 'Completed'
                      ? 'good'
                      : audit.status === 'Running'
                      ? 'warning'
                      : audit.status === 'Failed'
                      ? 'danger'
                      : 'pending'
                  }`}
                >
                  {audit.status}
                </span>

                <button
                  type="button"
                  className="view-button"
                  onClick={() => openReport(audit)}
                >
                  View
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="dashboard-empty-state compact-empty-state">
            <p>No recent activity available.</p>
            <small>
              Submit a website URL to create your first audit.
            </small>
          </div>
        )}
      </section>

      <section className="dashboard-quick-actions">
        <div>
          <h2>Quick Actions</h2>
          <p>Continue working on your website optimization.</p>
        </div>

        <div className="dashboard-quick-action-buttons">
          <button
            type="button"
            onClick={() => {
              setActivePage('Website Audit');
              setMessage('');
            }}
          >
            + New Website Audit
          </button>

          <button
            type="button"
            onClick={() => setActivePage('Performance')}
          >
            Analyze Performance
          </button>

          <button
            type="button"
            onClick={() => setActivePage('Audit Comparison')}
          >
            Compare Audits
          </button>
        </div>
      </section>

      <section className="recent-section">
        <h2>Website Audit History</h2>
        {renderAuditTable()}
      </section>
    </>
  );
}
  // Render selected page.
  function renderPage() {
    if (activePage === 'Dashboard') {
      return renderDashboard();
    }

    if (activePage === 'Website Audit') {
      return (
        <section className="recent-section">
          <h2>Website Audit</h2>

          <p>Submit a website URL to add an audit request.</p>

          <form className="audit-form" onSubmit={handleStartAudit}>
            <input
              type="text"
              placeholder="Enter website URL"
              value={url}
              onChange={(event) => setUrl(event.target.value)}
            />

            <button type="submit" disabled={isSubmittingAudit}>
              {isSubmittingAudit ? 'Submitting...' : 'Start Audit'}
            </button>
          </form>

          {message && (
            <p className="feedback-message">{message}</p>
          )}

          <h2>Audit History</h2>
          {renderAuditTable()}
        </section>
      );
    }

   if (activePage === 'SEO Analysis') {
  const availableSeoAudits = audits.filter(
    (audit) => audit.status === 'Completed'
  );

  const analysisAudit =
    availableSeoAudits.find(
      (audit) => audit.id === selectedAudit?.id
    ) || availableSeoAudits[0] || null;

  const seoChecks = analysisAudit?.seoDetails?.checks || [];
  const passedSeoChecks = seoChecks.filter((check) => check.passed);
  const failedSeoChecks = seoChecks.filter((check) => !check.passed);
  const activeSeoIssues = (analysisAudit?.issues || []).filter(
    isActiveIssue
  );

  return (
    <section className="recent-section seo-analysis-page">
      <div className="seo-analysis-heading">
        <div>
          <h2>SEO Analysis</h2>
          <p>
            Review on-page SEO information, individual checks,
            and recommendations from your completed website audits.
          </p>
        </div>

        <div className="seo-analysis-selector">
          <label htmlFor="seo-analysis-audit">Select website audit</label>
          <select
            id="seo-analysis-audit"
            value={analysisAudit?.id || ''}
            onChange={(event) => {
              const audit = availableSeoAudits.find(
                (item) => item.id === event.target.value
              );
              setSelectedAudit(audit || null);
            }}
            disabled={availableSeoAudits.length === 0}
          >
            {availableSeoAudits.length === 0 ? (
              <option value="">No completed audits available</option>
            ) : (
              availableSeoAudits.map((audit) => (
                <option key={audit.id} value={audit.id}>
                  {audit.website} — {audit.date}
                </option>
              ))
            )}
          </select>
        </div>
      </div>

      {!analysisAudit ? (
        <div className="seo-analysis-empty">
          <h3>No SEO analysis available yet</h3>
          <p>
            Complete a website audit first. Its SEO checks and
            recommendations will appear here automatically.
          </p>
          <button
            type="button"
            className="download-pdf-btn"
            onClick={() => {
              setActivePage('Website Audit');
              setMessage('');
            }}
          >
            Start Website Audit
          </button>
        </div>
      ) : (
        <>
          <div className="seo-analysis-site-summary">
            <div>
              <span>Analyzed website</span>
              <strong>{analysisAudit.website}</strong>
              <small>Audit date: {analysisAudit.dateTime}</small>
            </div>
            <div className="seo-analysis-score">
              <span>SEO Score</span>
              <strong>
                {analysisAudit.score !== null &&
                analysisAudit.score !== undefined
                  ? `${analysisAudit.score}/100`
                  : 'N/A'}
              </strong>
            </div>
          </div>

          <div className="report-details seo-analysis-stats">
            <div className="report-detail-item">
              <p>Total SEO Checks</p>
              <h3>{seoChecks.length}</h3>
            </div>
            <div className="report-detail-item">
              <p>Passed Checks</p>
              <h3 className="seo-analysis-passed-count">
                {passedSeoChecks.length}
              </h3>
            </div>
            <div className="report-detail-item">
              <p>Failed Checks</p>
              <h3 className="seo-analysis-failed-count">
                {failedSeoChecks.length}
              </h3>
            </div>
            <div className="report-detail-item">
              <p>Open Issues</p>
              <h3>{activeSeoIssues.length}</h3>
            </div>
          </div>

          <div className="seo-analysis-section">
            <h3>On-Page SEO Information</h3>
            <div className="report-details">
              <div className="report-detail-item">
                <p>Page Title</p>
                <h3>{analysisAudit.seoDetails?.pageTitle || 'Not found'}</h3>
              </div>
              <div className="report-detail-item">
                <p>Meta Description</p>
                <p>{analysisAudit.seoDetails?.metaDescription || 'Not found'}</p>
              </div>
              <div className="report-detail-item">
                <p>Canonical URL</p>
                <p>{analysisAudit.seoDetails?.canonicalUrl || 'Not found'}</p>
              </div>
              <div className="report-detail-item">
                <p>Robots Meta</p>
                <p>{analysisAudit.seoDetails?.robotsMeta || 'Not specified'}</p>
              </div>
              <div className="report-detail-item">
                <p>Open Graph Title</p>
                <p>{analysisAudit.seoDetails?.openGraph?.title || 'Not found'}</p>
              </div>
              <div className="report-detail-item">
                <p>Open Graph Description</p>
                <p>{analysisAudit.seoDetails?.openGraph?.description || 'Not found'}</p>
              </div>
            </div>
          </div>

          <div className="seo-analysis-section">
            <div className="seo-analysis-section-heading">
              <div>
                <h3>SEO Check Results</h3>
                <p>Individual checks performed during this audit.</p>
              </div>
              <span>
                {passedSeoChecks.length} of {seoChecks.length} passed
              </span>
            </div>

            {seoChecks.length > 0 ? (
              <div className="seo-analysis-check-list">
                {seoChecks.map((check, index) => (
                  <div
                    className={`seo-check-card ${
                      check.passed
                        ? 'seo-check-passed'
                        : 'seo-check-failed'
                    }`}
                    key={check.ruleId || check.name || index}
                  >
                    <div className="seo-check-header">
                      <strong>{check.name || `SEO Check ${index + 1}`}</strong>
                      <span className="seo-check-status">
                        {check.passed ? '✓ Passed' : '✕ Needs attention'}
                      </span>
                    </div>
                    {!check.passed && (
                      <p>
                        <strong>Recommendation:</strong>{' '}
                        {check.recommendation ||
                          'Review this item and apply the relevant SEO improvement.'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p className="seo-analysis-no-data">
                No individual SEO check details were saved for this audit.
              </p>
            )}
          </div>

          <div className="seo-analysis-section">
            <div className="seo-analysis-section-heading">
              <div>
                <h3>Issues and Recommendations</h3>
                <p>
                  Prioritize open issues to improve this website's SEO.
                </p>
              </div>
              <span>{activeSeoIssues.length} open</span>
            </div>

            {activeSeoIssues.length > 0 ? (
              <div className="seo-analysis-issue-list">
                {activeSeoIssues.map((issue, index) => (
                  <div
                    className="report-detail-item seo-analysis-issue"
                    key={issue._id || getIssueKey(issue) || index}
                  >
                    <div className="seo-analysis-issue-heading">
                      <strong>{getIssueName(issue)}</strong>
                      <span
                        className={`status ${
                          String(issue.severity || 'Medium').toLowerCase() ===
                            'critical' ||
                          String(issue.severity || '').toLowerCase() === 'high'
                            ? 'danger'
                            : String(issue.severity || '').toLowerCase() ===
                              'low'
                            ? 'good'
                            : 'warning'
                        }`}
                      >
                        {issue.severity || 'Medium'}
                      </span>
                    </div>
                    <p>
                      <strong>Recommendation:</strong>{' '}
                      {issue.recommendation || 'No recommendation available.'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p className="seo-analysis-no-data">
                No open SEO issues were recorded for this audit.
              </p>
            )}
          </div>

          <div className="report-actions">
            <button
              type="button"
              className="download-pdf-btn"
              onClick={() => openReport(analysisAudit)}
            >
              View Full SEO Report
            </button>
            <button
              type="button"
              className="view-button"
              onClick={() => setActivePage('Website Audit')}
            >
              Run Another Audit
            </button>
          </div>
        </>
      )}
    </section>
  );
}

    // Website Performance Analysis.
    if (activePage === 'Performance') {
      return <Performance />;
    }

   
   // Reports page.
if (activePage === 'Reports') {
  const reportIssues = selectedAudit?.issues || [];

  const activeIssues = reportIssues.filter(isActiveIssue);

  const resolvedIssues = reportIssues.filter(
    (issue) => !isActiveIssue(issue)
  );

  const reportChecks = selectedAudit?.seoDetails?.checks || [];

  const passedChecks = reportChecks.filter(
    (check) => check.passed
  );

  const failedChecks = reportChecks.filter(
    (check) => !check.passed
  );

  const score = Number(selectedAudit?.score ?? 0);

  const scoreColor =
    score >= 70
      ? '#16a34a'
      : score >= 40
      ? '#d97706'
      : '#dc2626';

  const severityCounts = {
    Critical: 0,
    High: 0,
    Medium: 0,
    Low: 0,
  };

  activeIssues.forEach((issue) => {
    const severity = Object.keys(severityCounts).find(
      (level) =>
        level.toLowerCase() ===
        String(issue.severity || 'Medium').toLowerCase()
    );

    if (severity) {
      severityCounts[severity] += 1;
    }
  });

  return (
    <section className="recent-section reports-page">
      <div className="reports-heading">
        <div>
          <h2>
            {selectedAudit ? 'SEO Audit Report' : 'Website Reports'}
          </h2>
          <p>
            Review your website audit results, SEO checks,
            issues and recommendations.
          </p>
        </div>

        {selectedAudit && (
          <button
            type="button"
            className="view-button"
            onClick={() => setSelectedAudit(null)}
          >
            Back to All Reports
          </button>
        )}
      </div>

      {!selectedAudit ? (
        <>
          <div className="report-details reports-overview-stats">
            <div className="report-detail-item">
              <p>Total Reports</p>
              <h3>{audits.length}</h3>
            </div>

            <div className="report-detail-item">
              <p>Completed Reports</p>
              <h3>{completedAudits.length}</h3>
            </div>

            <div className="report-detail-item">
              <p>Average SEO Score</p>
              <h3>{averageScore}/100</h3>
            </div>

            <div className="report-detail-item">
              <p>Failed Audits</p>
              <h3>{audits.filter(
                (audit) => audit.status === 'Failed'
              ).length}</h3>
            </div>
          </div>

          <div className="reports-list-section">
            <h3>All Website Reports</h3>
            <p>Select a report to view its complete SEO analysis.</p>
            {renderAuditTable()}
          </div>
        </>
      ) : (
        <>
          <div className="report-card reports-main-card">
            <div className="reports-site-header">
              <div>
                <span className="reports-label">Analyzed Website</span>
                <h3>{selectedAudit.website}</h3>
                <p>Audit Date: {selectedAudit.dateTime}</p>
              </div>

              <span
                className={`status ${
                  selectedAudit.status === 'Completed'
                    ? 'good'
                    : selectedAudit.status === 'Failed'
                    ? 'danger'
                    : 'pending'
                }`}
              >
                {selectedAudit.status}
              </span>
            </div>

            <div className="reports-score-overview">
              <div>
                <span>Overall SEO Score</span>
                <h2 style={{ color: scoreColor }}>
                  {selectedAudit.score !== null &&
                  selectedAudit.score !== undefined
                    ? `${selectedAudit.score}/100`
                    : 'Not available'}
                </h2>
                <p>
                  {score >= 70
                    ? 'Good SEO performance'
                    : score >= 40
                    ? 'SEO improvements recommended'
                    : 'Significant SEO improvements needed'}
                </p>
              </div>

              <div className="reports-score-bar">
                <div
                  style={{
                    width: `${
                      selectedAudit.score !== null &&
                      selectedAudit.score !== undefined
                        ? Math.max(0, Math.min(score, 100))
                        : 0
                    }%`,
                    backgroundColor: scoreColor,
                  }}
                />
              </div>
            </div>

            <div className="report-details reports-overview-stats">
              <div className="report-detail-item">
                <p>Total Checks</p>
                <h3>{reportChecks.length}</h3>
              </div>

              <div className="report-detail-item">
                <p>Passed Checks</p>
                <h3 className="seo-analysis-passed-count">
                  {passedChecks.length}
                </h3>
              </div>

              <div className="report-detail-item">
                <p>Failed Checks</p>
                <h3 className="seo-analysis-failed-count">
                  {failedChecks.length}
                </h3>
              </div>

              <div className="report-detail-item">
                <p>Open Issues</p>
                <h3>{activeIssues.length}</h3>
              </div>
            </div>

            <hr />

            <h3>Website SEO Information</h3>

            <div className="report-details reports-information-grid">
              <div className="report-detail-item">
                <p>Page Title</p>
                <h3>
                  {selectedAudit.seoDetails?.pageTitle || 'Not found'}
                </h3>
              </div>

              <div className="report-detail-item">
                <p>Meta Description</p>
                <p>
                  {selectedAudit.seoDetails?.metaDescription || 'Not found'}
                </p>
              </div>

              <div className="report-detail-item">
                <p>Canonical URL</p>
                <p>
                  {selectedAudit.seoDetails?.canonicalUrl || 'Not found'}
                </p>
              </div>

              <div className="report-detail-item">
                <p>Robots Meta</p>
                <p>
                  {selectedAudit.seoDetails?.robotsMeta || 'Not specified'}
                </p>
              </div>

              <div className="report-detail-item">
                <p>Open Graph Title</p>
                <p>
                  {selectedAudit.seoDetails?.openGraph?.title || 'Not found'}
                </p>
              </div>

              <div className="report-detail-item">
                <p>Open Graph Description</p>
                <p>
                  {selectedAudit.seoDetails?.openGraph?.description || 'Not found'}
                </p>
              </div>

              <div className="report-detail-item">
                <p>Open Graph Image</p>
                <p>
                  {selectedAudit.seoDetails?.openGraph?.image || 'Not found'}
                </p>
              </div>
            </div>

            <hr />

            <h3>SEO Check Results</h3>

            {reportChecks.length > 0 ? (
              <div className="reports-check-list">
                {reportChecks.map((check, index) => (
                  <div
                    className={`seo-check-card ${
                      check.passed
                        ? 'seo-check-passed'
                        : 'seo-check-failed'
                    }`}
                    key={check.ruleId || check.name || index}
                  >
                    <div className="seo-check-header">
                      <strong>
                        {check.name || `SEO Check ${index + 1}`}
                      </strong>

                      <span className="seo-check-status">
                        {check.passed ? '✓ Passed' : '✕ Failed'}
                      </span>
                    </div>

                    {!check.passed && (
                      <p>
                        <strong>Recommendation:</strong>{' '}
                        {check.recommendation ||
                          'Review this SEO element and apply the required improvement.'}
                      </p>
                    )}
                  </div>
                ))}
              </div>
            ) : (
              <p>No SEO check details available.</p>
            )}

            <hr />

            <h3>Issue Severity Summary</h3>

            <div className="report-details severity-summary">
              {Object.entries(severityCounts).map(
                ([severity, count]) => (
                  <div
                    className={`report-detail-item severity-${severity.toLowerCase()}`}
                    key={severity}
                  >
                    <p>{severity} Issues</p>
                    <h3>{count}</h3>
                  </div>
                )
              )}
            </div>

            <hr />

            <h3>Active SEO Issues</h3>

            {activeIssues.length > 0 ? (
              <div className="reports-issue-list">
                {activeIssues.map((issue, index) => (
                  <div
                    className="report-detail-item reports-issue-card"
                    key={issue._id || getIssueKey(issue) || index}
                  >
                    <div className="reports-issue-header">
                      <strong>{getIssueName(issue)}</strong>

                      <span
                        className={`status ${
                          ['critical', 'high'].includes(
                            String(issue.severity || 'Medium').toLowerCase()
                          )
                            ? 'danger'
                            : String(issue.severity || '').toLowerCase() ===
                              'low'
                            ? 'good'
                            : 'warning'
                        }`}
                      >
                        {issue.severity || 'Medium'}
                      </span>
                    </div>

                    <p>
                      <strong>Recommendation:</strong>{' '}
                      {issue.recommendation ||
                        'No recommendation available.'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p>No active SEO issues found.</p>
            )}

            <hr />

            <h3>Resolved and Ignored Issues</h3>

            {resolvedIssues.length > 0 ? (
              <div className="reports-issue-list">
                {resolvedIssues.map((issue, index) => (
                  <div
                    className="report-detail-item reports-issue-card"
                    key={issue._id || getIssueKey(issue) || index}
                  >
                    <div className="reports-issue-header">
                      <strong>{getIssueName(issue)}</strong>
                      <span className="status good">
                        {String(issue.status || '').toUpperCase()}
                      </span>
                    </div>

                    <p>
                      {issue.recommendation ||
                        'No recommendation available.'}
                    </p>
                  </div>
                ))}
              </div>
            ) : (
              <p>No resolved or ignored issues recorded.</p>
            )}

            <div className="report-actions">
              <button
                type="button"
                className="download-pdf-btn"
                onClick={downloadSEOReport}
              >
                Download PDF Report
              </button>

              <button
                type="button"
                className="view-button"
                onClick={() => setSelectedAudit(null)}
              >
                Back to All Reports
              </button>
            </div>
          </div>
        </>
      )}
    </section>
  );
}
   
    // Audit Comparison page.
if (activePage === 'Audit Comparison') {
  const previousValidation =
    comparisonResult?.previousScoreValidation;

  const currentValidation =
    comparisonResult?.currentScoreValidation;

  const hasScoreWarning =
    (previousValidation?.available &&
      !previousValidation.matches) ||
    (currentValidation?.available &&
      !currentValidation.matches);

  const getScoreColor = (score) => {
    if (score >= 70) return '#16a34a';
    if (score >= 40) return '#d97706';
    return '#dc2626';
  };

  const getDifferenceLabel = (difference) => {
    if (difference > 0) return 'Improved';
    if (difference < 0) return 'Declined';
    return 'No Change';
  };

  const getCheckStatusClass = (status) => {
    if (status === 'Improved' || status === 'Passed') {
      return 'comparison-improved';
    }

    if (
      status === 'Needs Attention' ||
      status === 'Still Failed'
    ) {
      return 'comparison-failed';
    }

    return 'comparison-neutral';
  };

  return (
    <section className="comparison-page">

      {/* Page Header */}
      <div className="comparison-heading">
        <span className="comparison-eyebrow">
          SEO INSIGHTS
        </span>

        <h1>Audit Comparison</h1>

        <p>
          Compare two audits of the same website to understand
          SEO improvements, newly detected issues, and changes
          in individual SEO checks.
        </p>
      </div>

      {/* Audit Selection */}
      <div className="comparison-selection-card">

        <div className="comparison-selection-heading">
          <div>
            <h2>Select Audits</h2>
            <p>
              Choose two completed audits of the same website.
            </p>
          </div>

          <span className="comparison-available-count">
            {completedAuditsForComparison.length} completed audits
          </span>
        </div>

        {completedAuditsForComparison.length < 2 ? (
          <div className="comparison-empty-message">
            <h3>Not enough completed audits</h3>
            <p>
              At least two completed and scored audits are
              required to compare website performance.
            </p>
          </div>
        ) : (
          <div className="comparison-selectors">

            <div className="comparison-select-field">
              <label htmlFor="previous-audit">
                Previous Audit
              </label>

              <select
                id="previous-audit"
                value={comparisonAudits.previous}
                onChange={(event) =>
                  setComparisonAudits((previous) => ({
                    ...previous,
                    previous: event.target.value,
                  }))
                }
              >
                <option value="">Select previous audit</option>

                {completedAuditsForComparison.map((audit) => (
                  <option key={audit.id} value={audit.id}>
                    {audit.website} - {audit.dateTime}
                  </option>
                ))}
              </select>
            </div>

            <div className="comparison-select-field">
              <label htmlFor="current-audit">
                Current Audit
              </label>

              <select
                id="current-audit"
                value={comparisonAudits.current}
                onChange={(event) =>
                  setComparisonAudits((previous) => ({
                    ...previous,
                    current: event.target.value,
                  }))
                }
              >
                <option value="">Select current audit</option>

                {completedAuditsForComparison.map((audit) => (
                  <option key={audit.id} value={audit.id}>
                    {audit.website} - {audit.dateTime}
                  </option>
                ))}
              </select>
            </div>

          </div>
        )}

        {comparisonAudits.previous &&
          comparisonAudits.current &&
          comparisonAudits.previous === comparisonAudits.current && (
            <div className="comparison-alert">
              Please select two different audits.
            </div>
          )}

        {previousComparisonAudit &&
          currentComparisonAudit &&
          previousComparisonAudit.website !==
            currentComparisonAudit.website && (
            <div className="comparison-alert">
              Both audits must belong to the same website.
            </div>
          )}

      </div>

      {/* Comparison Results */}
      {comparisonResult && (
        <div className="comparison-results">

          {/* Website Information */}
          <div className="comparison-website-card">
            <div>
              <span>Comparing Website</span>
              <h2>{currentComparisonAudit.website}</h2>
            </div>

            <div className="comparison-date-info">
              <div>
                <span>Previous Audit</span>
                <strong>
                  {previousComparisonAudit.dateTime}
                </strong>
              </div>

              <div>
                <span>Current Audit</span>
                <strong>
                  {currentComparisonAudit.dateTime}
                </strong>
              </div>
            </div>
          </div>

          {/* SEO Score Comparison */}
          <div className="comparison-section-heading">
            <div>
              <h2>SEO Score Comparison</h2>
              <p>
                Understand how the website's SEO score has changed.
              </p>
            </div>
          </div>

          <div className="comparison-score-grid">

            {/* Previous Score */}
            <div className="comparison-score-card">
              <span className="comparison-card-label">
                Previous SEO Score
              </span>

              <h2>
                {comparisonResult.previousScore}
                <small>/100</small>
              </h2>

              <div className="comparison-score-track">
                <div
                  className="comparison-score-fill"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(
                        100,
                        comparisonResult.previousScore
                      )
                    )}%`,
                    background: getScoreColor(
                      comparisonResult.previousScore
                    ),
                  }}
                />
              </div>

              <span>
                {previousComparisonAudit.date}
              </span>
            </div>

            {/* Current Score */}
            <div className="comparison-score-card">
              <span className="comparison-card-label">
                Current SEO Score
              </span>

              <h2>
                {comparisonResult.currentScore}
                <small>/100</small>
              </h2>

              <div className="comparison-score-track">
                <div
                  className="comparison-score-fill"
                  style={{
                    width: `${Math.max(
                      0,
                      Math.min(
                        100,
                        comparisonResult.currentScore
                      )
                    )}%`,
                    background: getScoreColor(
                      comparisonResult.currentScore
                    ),
                  }}
                />
              </div>

              <span>
                {currentComparisonAudit.date}
              </span>
            </div>

            {/* Score Difference */}
            <div className="comparison-score-card comparison-difference-card">
              <span className="comparison-card-label">
                Score Difference
              </span>

              <h2
                className={
                  comparisonResult.scoreDifference > 0
                    ? 'comparison-improved'
                    : comparisonResult.scoreDifference < 0
                    ? 'comparison-failed'
                    : 'comparison-neutral'
                }
              >
                {comparisonResult.scoreDifference > 0 ? '+' : ''}
                {comparisonResult.scoreDifference}
              </h2>

              <span
                className={`comparison-difference-badge ${
                  getCheckStatusClass(
                    getDifferenceLabel(
                      comparisonResult.scoreDifference
                    )
                  )
                }`}
              >
                {getDifferenceLabel(
                  comparisonResult.scoreDifference
                )}
              </span>
            </div>

          </div>

          {/* Score Validation Warning */}
          {hasScoreWarning && (
            <div className="comparison-warning">
              <strong>Scoring consistency notice</strong>

              <p>
                The saved SEO score does not match the score
                calculated from the saved SEO check summary.
                Review the audit data before interpreting the
                score difference.
              </p>

              {previousValidation?.available &&
                !previousValidation.matches && (
                  <p>
                    Previous audit: saved score{' '}
                    {comparisonResult.previousScore}, expected{' '}
                    {previousValidation.expectedScore}.
                  </p>
                )}

              {currentValidation?.available &&
                !currentValidation.matches && (
                  <p>
                    Current audit: saved score{' '}
                    {comparisonResult.currentScore}, expected{' '}
                    {currentValidation.expectedScore}.
                  </p>
                )}
            </div>
          )}

          {/* Issue Comparison */}
          <div className="comparison-section-heading">
            <div>
              <h2>SEO Issue Comparison</h2>
              <p>
                Review which issues were fixed and which appeared
                in the latest audit.
              </p>
            </div>
          </div>

          <div className="comparison-issues">

            {/* Fixed Issues */}
            <div className="comparison-issue-section">
              <div className="comparison-issue-section-heading">
                <h3>Fixed Issues</h3>

                <span className="comparison-improved">
                  {comparisonResult.fixedIssues.length}
                </span>
              </div>

              {comparisonResult.fixedIssues.length > 0 ? (
                comparisonResult.fixedIssues.map((issue, index) => (
                  <div
                    className="comparison-issue-card"
                    key={`${getIssueKey(issue)}-${index}`}
                  >
                    <div className="comparison-issue-header">
                      <strong>{getIssueName(issue)}</strong>

                      <span className="comparison-check-badge comparison-improved">
                        Fixed
                      </span>
                    </div>

                    <p>
                      Severity: {issue.severity || 'Medium'}
                    </p>

                    <p>
                      {issue.recommendation ||
                        'This issue is no longer present in the current audit.'}
                    </p>
                  </div>
                ))
              ) : (
                <p className="comparison-no-issues">
                  No fixed issues identified.
                </p>
              )}
            </div>

            {/* New Issues */}
            <div className="comparison-issue-section">
              <div className="comparison-issue-section-heading">
                <h3>New Issues</h3>

                <span className="comparison-failed">
                  {comparisonResult.newIssues.length}
                </span>
              </div>

              {comparisonResult.newIssues.length > 0 ? (
                comparisonResult.newIssues.map((issue, index) => (
                  <div
                    className="comparison-issue-card"
                    key={`${getIssueKey(issue)}-${index}`}
                  >
                    <div className="comparison-issue-header">
                      <strong>{getIssueName(issue)}</strong>

                      <span className="comparison-check-badge comparison-failed">
                        New
                      </span>
                    </div>

                    <p>
                      Severity: {issue.severity || 'Medium'}
                    </p>

                    <p>
                      {issue.recommendation ||
                        'Review this newly detected SEO issue.'}
                    </p>
                  </div>
                ))
              ) : (
                <p className="comparison-no-issues">
                  No new issues identified.
                </p>
              )}
            </div>

          </div>

          {/* Individual SEO Check Comparison */}
          <div className="comparison-check-section">

            <div className="comparison-section-heading">
              <div>
                <h2>Individual SEO Check Comparison</h2>
                <p>
                  See the status of each SEO check across both audits.
                </p>
              </div>

              <span className="comparison-check-count">
                {comparisonResult.checkChanges.length} checks
              </span>
            </div>

            {comparisonResult.checkChanges.length > 0 ? (
              <div className="comparison-check-list">

                {comparisonResult.checkChanges.map((check) => (
                  <div
                    className="comparison-check-item"
                    key={check.key}
                  >

                    <div className="comparison-check-main">
                      <strong>{check.name}</strong>

                      <span
                        className={`comparison-check-badge ${getCheckStatusClass(
                          check.status
                        )}`}
                      >
                        {check.status}
                      </span>
                    </div>

                    <div className="comparison-check-statuses">
                      <div>
                        <span>Previous</span>

                        <strong>
                          {check.previousPassed === null
                            ? 'Not available'
                            : check.previousPassed
                            ? 'Passed'
                            : 'Failed'}
                        </strong>
                      </div>

                      <div>
                        <span>Current</span>

                        <strong>
                          {check.currentPassed === null
                            ? 'Not available'
                            : check.currentPassed
                            ? 'Passed'
                            : 'Failed'}
                        </strong>
                      </div>
                    </div>

                    {!check.currentCheck && (
                      <p className="comparison-check-note">
                        This check was not included in the current
                        audit, so its latest result cannot be verified.
                      </p>
                    )}

                    {check.currentCheck &&
                      !check.currentCheck.passed &&
                      check.recommendation && (
                        <p className="comparison-check-recommendation">
                          <strong>Recommendation:</strong>{' '}
                          {check.recommendation}
                        </p>
                      )}

                  </div>
                ))}

              </div>
            ) : (
              <p className="comparison-no-issues">
                No individual SEO check data is available.
              </p>
            )}

          </div>

          {/* PDF Download */}
          <div className="comparison-footer">
            <div>
              <h3>Export Comparison Report</h3>
              <p>
                Download a PDF containing the score comparison,
                issue changes, and individual SEO check results.
              </p>
            </div>

            <button
              type="button"
              onClick={downloadComparisonPDF}
            >
              Download Comparison PDF
            </button>
          </div>

        </div>
      )}

    </section>
  );
}
// Close renderPage() function
return null;
}
   
    // Verify saved session.
  if (isCheckingSession) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <h2>RankPilot</h2>
          <p>Verifying your session...</p>
        </div>
      </div>
    );
  }

  // Login and registration screen.
  if (!isAuthenticated) {
    return (
      <div className="auth-container">
        <div className="auth-card">
          <div className="auth-brand">
            RankPilot<span>.</span>
          </div>

          <h1>
            {isRegistering ? 'Create Account' : 'Welcome Back!'}
          </h1>

          <p>
            {isRegistering
              ? 'Create your account to get started.'
              : 'Login to access your SEO dashboard.'}
          </p>

          <form
            className="auth-form"
            onSubmit={isRegistering ? handleRegister : handleLogin}
          >
            {isRegistering && (
              <label>
                Full Name

                <input
                  type="text"
                  placeholder="Enter your full name"
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  required
                />
              </label>
            )}

            <label>
              Email Address

              <input
                type="email"
                placeholder="Enter your email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                required
              />
            </label>

            <label>
              Password

              <input
                type="password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                minLength={8}
                required
              />
            </label>

            <button type="submit" disabled={isLoggingIn}>
              {isLoggingIn
                ? 'Please wait...'
                : isRegistering
                ? 'Create Account'
                : 'Login'}
            </button>
          </form>

          {authMessage && (
            <p className="auth-message">{authMessage}</p>
          )}

          <p className="auth-switch">
            {isRegistering
              ? 'Already have an account?'
              : "Don't have an account?"}

            <button
              type="button"
              className="auth-switch-button"
              onClick={() => {
                setIsRegistering(!isRegistering);
                setAuthMessage('');
                setPassword('');
              }}
            >
              {isRegistering ? 'Login' : 'Register'}
            </button>
          </p>
        </div>
      </div>
    );
  }

  // Main application after login.
  return (
    <div className="app-container">
      <aside className="sidebar">
        <h2 className="logo">
          RankPilot<span>.</span>
        </h2>

        <p className="menu-heading">MENU</p>

        <nav>
          {menuItems.map((item) => (
            <button
              key={item}
              className={`nav-link ${
                activePage === item ? 'active' : ''
              }`}
              onClick={() => {
                setActivePage(item);
                setSelectedAudit(null);
                setMessage('');
              }}
            >
              {item}
            </button>
          ))}
        </nav>

        <div className="sidebar-bottom">
          <p>SEO Audit Platform</p>
          <small>Version 1.0.0</small>
        </div>
      </aside>

      <main className="main-content">
        <header className="topbar">
          <div>
            <h2>{activePage}</h2>
            <p>Welcome back! Here's your SEO overview.</p>
          </div>

          <div className="profile">
            <span>
              {currentUser?.name
                ? currentUser.name.slice(0, 2).toUpperCase()
                : 'RP'}
            </span>

            <p>{currentUser?.name || 'User'}</p>

            <button
              type="button"
              className="view-button"
              onClick={handleLogout}
            >
              Logout
            </button>
          </div>
        </header>

        {renderPage()}
      </main>
    </div>
  );
}

export default App;
