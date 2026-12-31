
const Audit = require('../models/Audit');
const AuditReport = require('../models/AuditReport');
const AuditIssue = require('../models/AuditIssue');

const { normalizeUrl } = require('../services/urlService');
const { analyzeWebsite } = require('../services/seoAnalyzer');

// Create and process a website SEO audit
const createAudit = async (req, res) => {
  let audit;

  try {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({
        success: false,
        message: 'Website URL is required',
      });
    }

    // Validate and normalize submitted URL
    let normalizedUrl;

    try {
      normalizedUrl = await normalizeUrl(url);
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    // Create audit record
    audit = await Audit.create({
      userId: req.user.id,
      submittedUrl: url,
      normalizedUrl,
      status: 'RUNNING',
    });

    // Run actual HTML-based SEO analysis
    const result = await analyzeWebsite(normalizedUrl);

    // Save SEO report in MongoDB
    const report = await AuditReport.create({
      auditId: audit._id,
      seo: result.seoScore,

      seoDetails: {
        pageTitle: result.pageTitle,
        metaDescription: result.metaDescription,
        headings: result.headings,
        images: result.images,
        canonicalUrl: result.canonicalUrl,
        robotsMeta: result.robotsMeta,
        checks: result.checks,
      },

      summary: result.summary,
      scoringVersion: '1.0',
    });

    // Save failed SEO checks as individual issues
    if (result.issues && result.issues.length > 0) {
      const issueDocuments = result.issues.map((issue) => ({
        auditId: audit._id,
        ruleId: issue.ruleId,
        category: 'SEO',
        severity: issue.severity,
        status: 'OPEN',
        recommendation: issue.recommendation,
        auditorRemarks: issue.name,
      }));

      await AuditIssue.insertMany(issueDocuments);
    }

    // Mark audit as completed
    audit.status = 'COMPLETED';
    await audit.save();

    return res.status(201).json({
      success: true,
      message: 'SEO audit completed successfully',

      data: {
        auditId: audit._id,
        submittedUrl: audit.submittedUrl,
        normalizedUrl: audit.normalizedUrl,
        status: audit.status,

        seoScore: report.seo,
        summary: report.summary,
        seoDetails: report.seoDetails,

        issues: result.issues,
      },
    });

  } catch (error) {
    console.error('Create Audit Error:', error);

    // Mark audit as failed if processing fails
    if (audit) {
      try {
        audit.status = 'FAILED';
        await audit.save();
      } catch (saveError) {
        console.error('Failed to update audit status:', saveError);
      }
    }

    return res.status(500).json({
      success: false,
      message: error.message || 'Failed to process SEO audit',
    });
  }
};


// Get all audits with their saved SEO reports and issues
const getAudits = async (req, res) => {
  try {
    const audits = await Audit.find({
      userId: req.user.id,
    }).sort({ createdAt: -1 });

    const auditIds = audits.map((audit) => audit._id);

    const reports = await AuditReport.find({
      auditId: { $in: auditIds },
    });

    const issues = await AuditIssue.find({
      auditId: { $in: auditIds },
    });

    // Map reports to their corresponding audits
    const reportMap = new Map(
      reports.map((report) => [
        report.auditId.toString(),
        report,
      ])
    );

    // Group issues by audit ID
    const issuesMap = new Map();

    for (const issue of issues) {
      const auditId = issue.auditId.toString();

      if (!issuesMap.has(auditId)) {
        issuesMap.set(auditId, []);
      }

      issuesMap.get(auditId).push(issue);
    }

    const auditsWithReports = audits.map((audit) => {
      const auditId = audit._id.toString();
      const report = reportMap.get(auditId);

      return {
        ...audit.toObject(),

        seoScore: report ? report.seo : null,

        summary: report ? report.summary : null,

        seoDetails: report ? report.seoDetails : null,

        issues: issuesMap.get(auditId) || [],
      };
    });

    return res.status(200).json({
      success: true,
      message: 'Audits fetched successfully',
      data: auditsWithReports,
    });

  } catch (error) {
    console.error('Get Audits Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to fetch audits',
    });
  }
};


module.exports = {
  createAudit,
  getAudits,
};
