
import logo from './assets/logo.png';
import { useEffect, useMemo, useState } from 'react';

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
];

// Convert backend audit records into frontend format

function formatAudit(audit) {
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

    date: new Date(audit.createdAt).toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
    }),

    summary: audit.summary ?? null,
    seoDetails: audit.seoDetails ?? null,
  };
}

function App() {
  // Authentication states
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [isRegistering, setIsRegistering] = useState(false);

  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  

  const [authMessage, setAuthMessage] = useState('');
  const [isLoggingIn, setIsLoggingIn] = useState(false);
  const [currentUser, setCurrentUser] = useState(null);
  const [isCheckingSession, setIsCheckingSession] = useState(true);

  // Dashboard states
  const [activePage, setActivePage] = useState('Dashboard');
  const [url, setUrl] = useState('');
  const [audits, setAudits] = useState([]);
  const [search, setSearch] = useState('');
  const [selectedAudit, setSelectedAudit] = useState(null);
  const [message, setMessage] = useState('');
  const [isSubmittingAudit, setIsSubmittingAudit] = useState(false);
  const [filter, setFilter] = useState('All');

  // Fetch saved audits
  async function loadAudits(token) {
    const response = await getAudits(token);
    const savedAudits = response.data.map(formatAudit);

    setAudits(savedAudits);
  }

  // Login handler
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

  // Restore saved session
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

  // Registration handler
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

  // Logout handler
  function handleLogout() {
    sessionStorage.removeItem('rankpilot_token');

    setIsAuthenticated(false);
    setCurrentUser(null);
    setEmail('');
    setPassword('');
    setAuthMessage('');
    setAudits([]);
    setSelectedAudit(null);
    setActivePage('Dashboard');
  }

  // Dashboard statistics
  const totalAudits = audits.length;

  const completedAudits = audits.filter(
    (audit) =>
      audit.status === 'Completed' &&
      typeof audit.score === 'number'
  );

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

  // Search and filter audits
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

  // Start audit handler
 

      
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


  // Open individual report
  function openReport(audit) {
    setSelectedAudit(audit);
    setActivePage('Reports');
  }

  // Audit history table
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
            <option value="Excellent">Excellent</option>
            <option value="Needs Work">Needs Work</option>
            <option value="Poor">Poor</option>
            <option value="Queued">Queued</option>
            <option value="Running">Running</option>
            <option value="Completed">Completed</option>
            <option value="Failed">Failed</option>
          </select>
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
                        audit.status === 'Excellent' ||
                        audit.status === 'Completed'
                          ? 'good'
                          : audit.status === 'Needs Work' ||
                            audit.status === 'Running'
                          ? 'warning'
                          : audit.status === 'Poor' ||
                            audit.status === 'Failed'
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

  // Dashboard page
  function renderDashboard() {
    return (
      <>
        <section className="audit-section">
          <h1>Improve your website's SEO</h1>

          <p>
            Analyze your website and discover opportunities
            to improve its search engine performance.
          </p>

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
            <p>Low-Scoring Audits</p>
            <h2>{lowScoringAudits}</h2>
            <small>Completed audits with scores below 60</small>
          </div>

          <div className="stat-card">
            <p>Queued Audits</p>
            <h2>{queuedAudits}</h2>
            <small>Waiting for audit engine</small>
          </div>
        </section>

        <section className="recent-section">
          <h2>Recent Website Audits</h2>
          {renderAuditTable()}
        </section>
      </>
    );
  }

  // Render selected page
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

            <button type="submit">Start Audit</button>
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
      return (
        <section className="recent-section">
          <h2>SEO Analysis</h2>

          <p>
            This section will show title tags, meta descriptions,
            heading structure, indexing and other SEO checks.
          </p>

          <p>
            Start an audit and connect the SEO analysis engine
            to display actual results here.
          </p>
        </section>
      );
    }

    if (activePage === 'Performance') {
      return (
        <section className="recent-section">
          <h2>Website Performance</h2>

          <p>
            Lighthouse performance metrics will appear here after
            connecting the audit engine.
          </p>

          <p>
            Planned metrics: Performance, Accessibility,
            Best Practices and SEO.
          </p>
        </section>
      );
    }

    
if (activePage === 'Reports') {
  return (
    <section className="recent-section">
      <h2>{selectedAudit ? 'SEO Audit Report' : 'All Reports'}</h2>

      {selectedAudit ? (
        <div className="report-card">
          <h3>{selectedAudit.website}</h3>

          <div className="report-details">
            <div className="report-detail-item">
              <p>Audit Status</p>
              <h3>{selectedAudit.status}</h3>
            </div>

            <div className="report-detail-item">
              <p>SEO Score</p>
              <h3>
                {selectedAudit.score !== null &&
                selectedAudit.score !== undefined
                  ? `${selectedAudit.score}/100`
                  : 'Not available'}
              </h3>
            </div>

            <div className="report-detail-item">
              <p>Audit Date</p>
              <h3>{selectedAudit.date}</h3>
            </div>

            <div className="report-detail-item">
              <p>Total SEO Checks</p>
              <h3>
                {selectedAudit.summary?.totalChecks ?? 0}
              </h3>
            </div>

            <div className="report-detail-item">
              <p>Passed Checks</p>
              <h3>
                {selectedAudit.summary?.passedChecks ?? 0}
              </h3>
            </div>

            <div className="report-detail-item">
              <p>Failed Checks</p>
              <h3>
                {selectedAudit.summary?.failedChecks ?? 0}
              </h3>
            </div>
          </div>

          <hr />

          <h3>SEO Page Information</h3>

          <div className="report-card">
            <p>
              <strong>Page Title:</strong>{' '}
              {selectedAudit.seoDetails?.pageTitle || 'Not found'}
            </p>

            <p>
              <strong>Meta Description:</strong>{' '}
              {selectedAudit.seoDetails?.metaDescription || 'Not found'}
            </p>

            <p>
              <strong>Canonical URL:</strong>{' '}
              {selectedAudit.seoDetails?.canonicalUrl || 'Not found'}
            </p>

            <p>
              <strong>Robots Meta:</strong>{' '}
              {selectedAudit.seoDetails?.robotsMeta || 'Not found'}
            </p>
          </div>

          <hr />

          <h3>SEO Check Results</h3>

          {selectedAudit.seoDetails?.checks?.length > 0 ? (
            selectedAudit.seoDetails.checks.map((check, index) => (
              <div className="report-detail-item" key={index}>
                <p>{check.name || `SEO Check ${index + 1}`}</p>

                <h3>
                  {check.passed ? 'Passed' : 'Failed'}
                </h3>

                {check.recommendation && (
                  <p>{check.recommendation}</p>
                )}
              </div>
            ))
          ) : (
            <p>No SEO check details available.</p>
          )}

          <hr />

          <h3>SEO Issues and Recommendations</h3>

          {selectedAudit.issues?.length > 0 ? (
            selectedAudit.issues.map((issue, index) => (
              <div className="report-detail-item" key={index}>
                <p>
                  <strong>Issue:</strong>{' '}
                  {issue.name || issue.ruleId || 'SEO Issue'}
                </p>

                <p>
                  <strong>Severity:</strong>{' '}
                  {issue.severity || 'Medium'}
                </p>

                <p>
                  <strong>Recommendation:</strong>{' '}
                  {issue.recommendation || 'No recommendation available'}
                </p>
              </div>
            ))
          ) : (
            <p>No SEO issues found or no issue details available.</p>
          )}

          <button
            className="view-button"
            onClick={() => setSelectedAudit(null)}
          >
            Back to Reports
          </button>
        </div>
      ) : (
        renderAuditTable()
      )}
    </section>
  );
}

return null;
  }

  // Verify saved session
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

  // Login and registration screen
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

  // Main application after login
  return (
    <div className="app-container">
      <aside className="sidebar">
        <img
          src={logo}
          alt="RankPilot Logo"
          className="logo-image"
        />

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
