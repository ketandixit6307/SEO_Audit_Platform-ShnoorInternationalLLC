
const PerformanceReport = require('../models/PerformanceReport');
const { analyzePerformance } = require('../services/performanceAnalyzer');

// Run performance analysis and save the report
const createPerformanceReport = async (req, res) => {
  try {
    const { url, strategy = 'mobile' } = req.body;

    if (!url) {
      return res.status(400).json({
        success: false,
        message: 'Website URL is required',
      });
    }

    if (!['mobile', 'desktop'].includes(strategy)) {
      return res.status(400).json({
        success: false,
        message: 'Strategy must be mobile or desktop',
      });
    }

    // Analyze website performance
    const result = await analyzePerformance(url, strategy);

    // Save performance report in MongoDB
    const report = await PerformanceReport.create({
      userId: req.user.id,
      websiteUrl: result.url,
      strategy: result.strategy,
      performanceScore: result.performanceScore,
      coreWebVitals: result.coreWebVitals,
      labMetrics: result.labMetrics,
      recommendations: result.recommendations,
      diagnostics: result.diagnostics,
      analyzedAt: result.analyzedAt,
    });

    return res.status(201).json({
      success: true,
      message: 'Performance analysis completed successfully',
      data: report,
    });
  } catch (error) {
    console.error('Create Performance Report Error:', error);

    return res.status(500).json({
      success: false,
      message:
        error.message || 'Failed to analyze website performance',
    });
  }
};

// Get performance reports for the logged-in user
const getPerformanceReports = async (req, res) => {
  try {
    const reports = await PerformanceReport.find({
      userId: req.user.id,
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      message: 'Performance reports fetched successfully',
      data: reports,
    });
  } catch (error) {
    console.error('Get Performance Reports Error:', error);

    return res.status(500).json({
      success: false,
      message: 'Failed to fetch performance reports',
    });
  }
};

module.exports = {
  createPerformanceReport,
  getPerformanceReports,
};
