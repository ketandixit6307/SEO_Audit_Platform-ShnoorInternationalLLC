
import { useCallback, useEffect, useState } from 'react';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';

import {
  createPerformanceReport,
  getPerformanceReports,
} from '../services/performanceService';

import './Performance.css';

function formatDate(value) {
  if (!value) return 'Not available';

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? 'Not available'
    : date.toLocaleString();
}

function formatMetric(metric, fallbackUnit = '') {
  if (!metric || metric.value === undefined || metric.value === null) {
    return 'Not available';
  }

  const unit = metric.unit || fallbackUnit;
  return `${metric.value}${unit ? ` ${unit}` : ''}`;
}

function getScoreColor(score) {
  const value = Number(score) || 0;

  if (value >= 90) return '#16a34a';
  if (value >= 50) return '#eab308';
  return '#dc2626';
}

function getScoreLabel(score) {
  const value = Number(score) || 0;

  if (value >= 90) return 'Excellent';
  if (value >= 50) return 'Needs Improvement';
  return 'Poor';
}

function getMetricLabel(key) {
  return key
    .replace(/([A-Z])/g, ' $1')
    .replace(/^./, (letter) => letter.toUpperCase());
}

function getMetricCategory(category) {
  if (!category || category === 'UNKNOWN') return 'Unavailable';
  if (category === 'LAB_DATA') return 'Lab data';
  return category.replaceAll('_', ' ');
}

export default function Performance() {
  const [url, setUrl] = useState('');
  const [strategy, setStrategy] = useState('mobile');
  const [reports, setReports] = useState([]);
  const [selectedReport, setSelectedReport] = useState(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState('');
  const [messageType, setMessageType] = useState('');

  const token = sessionStorage.getItem('rankpilot_token');

  const loadReports = useCallback(async () => {
    if (!token) return;

    try {
      const response = await getPerformanceReports(token);
      const savedReports = response.data || [];

      setReports(savedReports);

      if (savedReports.length > 0) {
        setSelectedReport((current) => current || savedReports[0]);
      }
    } catch (error) {
      setMessage(error.message || 'Unable to load performance reports.');
      setMessageType('error');
    }
  }, [token]);

  useEffect(() => {
    loadReports();
  }, [loadReports]);

  async function handleAnalyze(event) {
    event.preventDefault();

    if (loading) return;

    if (!url.trim()) {
      setMessage('Please enter a website URL.');
      setMessageType('error');
      return;
    }

    if (!token) {
      setMessage('Your session has expired. Please log in again.');
      setMessageType('error');
      return;
    }

    setLoading(true);
    setMessage('Analyzing website performance. This may take a minute...');
    setMessageType('info');

    try {
      const response = await createPerformanceReport(
        url.trim(),
        strategy,
        token
      );

      const report = response.data;

      setReports((previous) => [
        report,
        ...previous.filter((item) => item._id !== report._id),
      ]);

      setSelectedReport(report);
      setUrl('');

      setMessage('Performance analysis completed successfully!');
      setMessageType('success');
    } catch (error) {
      setMessage(
        error.message || 'Performance analysis failed. Please try again.'
      );
      setMessageType('error');
    } finally {
      setLoading(false);
    }
  }

  function downloadPerformancePDF(report) {
    if (!report) return;

    const doc = new jsPDF();
    const pageWidth = doc.internal.pageSize.getWidth();
    const pageHeight = doc.internal.pageSize.getHeight();

    const primary = [30, 41, 59];
    const secondary = [100, 116, 139];
    const accent = [37, 99, 235];

    const score = Number(report.performanceScore) || 0;

    doc.setFillColor(...primary);
    doc.rect(0, 0, pageWidth, 39, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(20);
    doc.setTextColor(255, 255, 255);
    doc.text('RankPilot', 14, 17);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(10);
    doc.text('WEBSITE PERFORMANCE AUDIT REPORT', 14, 27);

    doc.setFontSize(9);
    doc.text(
      `${String(report.strategy || 'mobile').toUpperCase()} ANALYSIS`,
      pageWidth - 14,
      19,
      { align: 'right' }
    );

    doc.setTextColor(...primary);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12);
    doc.text('Website Overview', 14, 52);

    doc.setFont('helvetica', 'normal');
    doc.setFontSize(9);
    doc.setTextColor(...secondary);

    doc.text(`Website: ${report.websiteUrl || 'Not available'}`, 14, 62);
    doc.text(`Device: ${report.strategy || 'Not available'}`, 14, 69);
    doc.text(`Analysis Date: ${formatDate(report.analyzedAt)}`, 14, 76);

    doc.setFillColor(245, 247, 250);
    doc.roundedRect(14, 85, pageWidth - 28, 38, 3, 3, 'F');

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(11);
    doc.setTextColor(...primary);
    doc.text('Performance Score', 22, 98);

    const scoreColor =
      score >= 90
        ? [22, 163, 74]
        : score >= 50
          ? [234, 179, 8]
          : [220, 38, 38];

    doc.setTextColor(...scoreColor);
    doc.setFontSize(23);
    doc.text(`${score}/100`, pageWidth - 22, 105, {
      align: 'right',
    });

    doc.setFontSize(9);
    doc.text(getScoreLabel(score), 22, 112);

    doc.setTextColor(...primary);
    doc.setFontSize(12);
    doc.text('Core Web Vitals', 14, 137);

    autoTable(doc, {
      startY: 143,
      head: [['Metric', 'Measured Value', 'Category']],
      body: [
        [
          'Largest Contentful Paint (LCP)',
          formatMetric(report.coreWebVitals?.lcp, 'ms'),
          getMetricCategory(report.coreWebVitals?.lcp?.category),
        ],
        [
          'Interaction to Next Paint (INP)',
          formatMetric(report.coreWebVitals?.inp, 'ms'),
          getMetricCategory(report.coreWebVitals?.inp?.category),
        ],
        [
          'Cumulative Layout Shift (CLS)',
          formatMetric(report.coreWebVitals?.cls),
          getMetricCategory(report.coreWebVitals?.cls?.category),
        ],
      ],
      theme: 'grid',
      headStyles: {
        fillColor: accent,
        textColor: 255,
        fontStyle: 'bold',
      },
      styles: {
        fontSize: 8,
        cellPadding: 3,
        overflow: 'linebreak',
      },
    });

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 12,
      head: [['Lighthouse Lab Metric', 'Result']],
      body: Object.entries(report.labMetrics || {}).map(
        ([key, metric]) => [
          getMetricLabel(key),
          metric?.displayValue || 'Not available',
        ]
      ),
      theme: 'striped',
      headStyles: {
        fillColor: accent,
        textColor: 255,
      },
      styles: {
        fontSize: 8,
        cellPadding: 3,
      },
    });

    const recommendations = report.recommendations || [];

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 12,
      head: [['Optimization Recommendation', 'Estimated Savings', 'Description']],
      body: recommendations.length
        ? recommendations.map((item) => [
            item.title || item.id || 'Recommendation',
            item.displayValue || 'Not available',
            item.description || 'No description available',
          ])
        : [['No performance opportunities identified', '-', '-']],
      theme: 'grid',
      headStyles: {
        fillColor: accent,
        textColor: 255,
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 3,
        overflow: 'linebreak',
      },
      columnStyles: {
        0: { cellWidth: 48 },
        1: { cellWidth: 30 },
        2: { cellWidth: 'auto' },
      },
    });

    const diagnostics = report.diagnostics || [];

    autoTable(doc, {
      startY: doc.lastAutoTable.finalY + 12,
      head: [['Diagnostic', 'Details']],
      body: diagnostics.length
        ? diagnostics.map((item) => [
            item.title || item.id || 'Diagnostic',
            item.description || 'No description available',
          ])
        : [['No additional diagnostics available', '-']],
      theme: 'striped',
      headStyles: {
        fillColor: accent,
        textColor: 255,
      },
      styles: {
        fontSize: 7.5,
        cellPadding: 3,
        overflow: 'linebreak',
      },
    });

    const totalPages = doc.internal.getNumberOfPages();

    for (let page = 1; page <= totalPages; page++) {
      doc.setPage(page);

      doc.setDrawColor(226, 232, 240);
      doc.line(14, pageHeight - 16, pageWidth - 14, pageHeight - 16);

      doc.setFont('helvetica', 'normal');
      doc.setFontSize(8);
      doc.setTextColor(...secondary);

      doc.text(
        'Generated by RankPilot - SEO Audit Platform',
        14,
        pageHeight - 9
      );

      doc.text(
        `Page ${page} of ${totalPages}`,
        pageWidth - 14,
        pageHeight - 9,
        { align: 'right' }
      );
    }

    doc.save('RankPilot_Performance_Report.pdf');
  }

  const coreVitals = [
    {
      name: 'LCP',
      fullName: 'Largest Contentful Paint',
      description: 'Measures loading performance.',
      metric: selectedReport?.coreWebVitals?.lcp,
      unit: 'ms',
    },
    {
      name: 'INP',
      fullName: 'Interaction to Next Paint',
      description: 'Measures interaction responsiveness.',
      metric: selectedReport?.coreWebVitals?.inp,
      unit: 'ms',
    },
    {
      name: 'CLS',
      fullName: 'Cumulative Layout Shift',
      description: 'Measures visual stability.',
      metric: selectedReport?.coreWebVitals?.cls,
      unit: '',
    },
  ];

  const performanceScore = Number(selectedReport?.performanceScore) || 0;

  const progressWidth = Math.min(
    100,
    Math.max(0, performanceScore)
  );

  return (
    <section className="performance-page">

      <div className="performance-heading">
        <div>
          <span className="performance-eyebrow">
            RANKPILOT ANALYTICS
          </span>

          <h2>Website Performance Analysis</h2>

          <p>
            Measure website speed, Core Web Vitals and optimization
            opportunities using Google PageSpeed Insights.
          </p>
        </div>
      </div>

      <form className="performance-form" onSubmit={handleAnalyze}>
        <div className="performance-input-group">
          <label htmlFor="performance-url">Website URL</label>

          <input
            id="performance-url"
            type="text"
            placeholder="https://example.com"
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            disabled={loading}
          />
        </div>

        <div className="performance-input-group performance-device-group">
          <label htmlFor="performance-strategy">Device</label>

          <select
            id="performance-strategy"
            value={strategy}
            onChange={(event) => setStrategy(event.target.value)}
            disabled={loading}
          >
            <option value="mobile">Mobile</option>
            <option value="desktop">Desktop</option>
          </select>
        </div>

        <button
          type="submit"
          className="performance-analyze-btn"
          disabled={loading}
        >
          {loading ? 'Analyzing Website...' : 'Run Performance Analysis'}
        </button>
      </form>

      {message && (
        <div className={`performance-message ${messageType}`}>
          {message}
        </div>
      )}

      {selectedReport && (
        <div className="performance-results">

          <div className="performance-result-header">
            <div className="performance-report-info">
              <span className="performance-eyebrow">
                AUDIT REPORT
              </span>

              <h3>Performance Results</h3>

              <p className="performance-website-url">
                {selectedReport.websiteUrl}
              </p>

              <div className="performance-report-meta">
                <span>
                  {selectedReport.strategy?.toUpperCase()} ANALYSIS
                </span>

                <span>{formatDate(selectedReport.analyzedAt)}</span>
              </div>
            </div>

            <button
              type="button"
              className="performance-export-btn"
              onClick={() => downloadPerformancePDF(selectedReport)}
            >
              Download PDF
            </button>
          </div>

          <div className="performance-score-card">
            <div className="performance-score-content">
              <div>
                <span className="performance-section-label">
                  OVERALL PERFORMANCE
                </span>

                <h3>Performance Score</h3>

                <p>
                  Your website's Lighthouse performance rating.
                </p>

                <span
                  className="performance-score-status"
                  style={{ color: getScoreColor(performanceScore) }}
                >
                  {getScoreLabel(performanceScore)}
                </span>
              </div>

              <div className="performance-score-display">
                <div
                  className="performance-score-number"
                  style={{ color: getScoreColor(performanceScore) }}
                >
                  {performanceScore}
                  <span>/100</span>
                </div>

                <div className="performance-progress">
                  <div
                    className="performance-progress-fill"
                    style={{
                      width: `${progressWidth}%`,
                      backgroundColor: getScoreColor(performanceScore),
                    }}
                  />
                </div>
              </div>
            </div>
          </div>

          <div className="performance-section">
            <div className="performance-section-heading">
              <div>
                <span className="performance-section-label">
                  REAL-WORLD USER EXPERIENCE
                </span>

                <h3>Core Web Vitals</h3>

                <p>
                  Key indicators of loading speed, responsiveness and
                  visual stability.
                </p>
              </div>
            </div>

            <div className="performance-metrics-grid">
              {coreVitals.map((item) => (
                <div
                  className="performance-metric-card"
                  key={item.name}
                >
                  <div className="performance-metric-top">
                    <span className="performance-metric-abbreviation">
                      {item.name}
                    </span>

                    <span className="performance-metric-category">
                      {getMetricCategory(item.metric?.category)}
                    </span>
                  </div>

                  <h4>{item.fullName}</h4>

                  <div className="performance-metric-value">
                    {formatMetric(item.metric, item.unit)}
                  </div>

                  <p>{item.description}</p>
                </div>
              ))}
            </div>
          </div>

          <div className="performance-section">
            <div className="performance-section-heading">
              <div>
                <span className="performance-section-label">
                  LABORATORY MEASUREMENTS
                </span>

                <h3>Lighthouse Lab Metrics</h3>

                <p>
                  Detailed performance measurements from the Lighthouse
                  analysis.
                </p>
              </div>
            </div>

            <div className="performance-metrics-grid">
              {Object.entries(selectedReport.labMetrics || {}).map(
                ([key, metric]) => (
                  <div
                    className="performance-lab-card"
                    key={key}
                  >
                    <span>{getMetricLabel(key)}</span>

                    <h3>
                      {metric?.displayValue || 'Not available'}
                    </h3>
                  </div>
                )
              )}
            </div>
          </div>

          <div className="performance-section">
            <div className="performance-section-heading">
              <div>
                <span className="performance-section-label">
                  IMPROVEMENT PLAN
                </span>

                <h3>Optimization Recommendations</h3>

                <p>
                  Opportunities identified by the Lighthouse analysis.
                </p>
              </div>
            </div>

            {selectedReport.recommendations?.length ? (
              <div className="performance-details-list">
                {selectedReport.recommendations.map((item, index) => (
                  <div
                    className="performance-detail-card"
                    key={item.id || index}
                  >
                    <div className="performance-detail-number">
                      {String(index + 1).padStart(2, '0')}
                    </div>

                    <div className="performance-detail-content">
                      <h4>{item.title}</h4>
                      <p>{item.description}</p>

                      {item.displayValue && (
                        <span className="performance-saving">
                          Estimated savings: {item.displayValue}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="performance-empty-state">
                <h4>No performance opportunities identified</h4>

                <p>
                  Lighthouse did not return any optimization opportunities
                  for this analysis.
                </p>
              </div>
            )}
          </div>

          <div className="performance-section">
            <div className="performance-section-heading">
              <div>
                <span className="performance-section-label">
                  TECHNICAL REVIEW
                </span>

                <h3>Diagnostics</h3>

                <p>
                  Technical observations from your website analysis.
                </p>
              </div>
            </div>

            {selectedReport.diagnostics?.length ? (
              <div className="performance-details-list">
                {selectedReport.diagnostics.map((item, index) => (
                  <div
                    className="performance-detail-card"
                    key={item.id || index}
                  >
                    <div className="performance-detail-number diagnostic-number">
                      {String(index + 1).padStart(2, '0')}
                    </div>

                    <div className="performance-detail-content">
                      <h4>{item.title}</h4>
                      <p>{item.description}</p>

                      {item.displayValue && (
                        <span className="performance-saving">
                          {item.displayValue}
                        </span>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <div className="performance-empty-state">
                <h4>No additional diagnostics available</h4>

                <p>
                  No additional diagnostic information was returned.
                </p>
              </div>
            )}
          </div>
        </div>
      )}

      <div className="performance-history">
        <div className="performance-history-heading">
          <div>
            <span className="performance-section-label">
              SAVED ANALYSES
            </span>

            <h3>Previous Performance Reports</h3>

            <p>
              Access your previously generated website reports.
            </p>
          </div>

          <span className="performance-report-count">
            {reports.length} Reports
          </span>
        </div>

        {reports.length ? (
          <div className="performance-table-container">
            <table>
              <thead>
                <tr>
                  <th>Website</th>
                  <th>Device</th>
                  <th>Score</th>
                  <th>Analysis Date</th>
                  <th>Action</th>
                </tr>
              </thead>

              <tbody>
                {reports.map((report) => (
                  <tr key={report._id}>
                    <td className="performance-table-website">
                      {report.websiteUrl}
                    </td>

                    <td>
                      <span className="performance-device-badge">
                        {report.strategy}
                      </span>
                    </td>

                    <td>
                      <strong
                        style={{
                          color: getScoreColor(report.performanceScore),
                        }}
                      >
                        {report.performanceScore}/100
                      </strong>
                    </td>

                    <td>{formatDate(report.analyzedAt)}</td>

                    <td>
                      <button
                        type="button"
                        className="performance-view-btn"
                        onClick={() => {
                          setSelectedReport(report);
                          setMessage('');
                        }}
                      >
                        View Report
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="performance-empty-state">
            <h4>No performance reports yet</h4>

            <p>
              Run your first website analysis to see your reports here.
            </p>
          </div>
        )}
      </div>
    </section>
  );
}
