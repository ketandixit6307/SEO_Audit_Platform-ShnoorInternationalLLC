
const axios = require('axios');
const { normalizeUrl } = require('./urlService');

const PAGESPEED_API_URL =
  'https://www.googleapis.com/pagespeedonline/v5/runPagespeed';

const analyzePerformance = async (url, strategy = 'mobile') => {
  try {
    if (!process.env.PAGESPEED_API_KEY) {
      throw new Error('PageSpeed API key is not configured');
    }

    if (!['mobile', 'desktop'].includes(strategy)) {
      throw new Error('Strategy must be mobile or desktop');
    }

    const normalizedUrl = await normalizeUrl(url);

    const response = await axios.get(PAGESPEED_API_URL, {
      params: {
        url: normalizedUrl,
        key: process.env.PAGESPEED_API_KEY,
        strategy,
        category: 'performance',
      },
      timeout: 60000,
    });

    const data = response.data;
    const lighthouse = data.lighthouseResult;

    if (!lighthouse) {
      throw new Error('PageSpeed did not return Lighthouse results');
    }

    const audits = lighthouse.audits || {};
    const categories = lighthouse.categories || {};

    const performanceScore = Math.round(
      (categories.performance?.score ?? 0) * 100
    );

    // Extract Core Web Vitals from field data when available.
    const fieldMetrics =
      data.loadingExperience?.metrics || {};

    const originMetrics =
      data.originLoadingExperience?.metrics || {};

    const getFieldMetric = (name) => {
      const metric = fieldMetrics[name] || originMetrics[name];

      return metric
        ? {
            value: metric.percentile,
            category: metric.category,
            unit: metric.unit,
          }
        : null;
    };

    // Extract Lighthouse laboratory metrics.
    const getLabMetric = (id) => {
      const audit = audits[id];

      return audit
        ? {
            value: audit.numericValue,
            displayValue: audit.displayValue || '',
            score: audit.score,
          }
        : null;
    };

    const coreWebVitals = {
      lcp: getFieldMetric('LARGEST_CONTENTFUL_PAINT_MS'),
      inp: getFieldMetric('INTERACTION_TO_NEXT_PAINT'),
      cls: getFieldMetric('CUMULATIVE_LAYOUT_SHIFT_SCORE'),
    };

    const labMetrics = {
      firstContentfulPaint: getLabMetric('first-contentful-paint'),
      largestContentfulPaint: getLabMetric('largest-contentful-paint'),
      totalBlockingTime: getLabMetric('total-blocking-time'),
      cumulativeLayoutShift: getLabMetric('cumulative-layout-shift'),
      speedIndex: getLabMetric('speed-index'),
      timeToInteractive: getLabMetric('interactive'),
    };

    // Extract performance opportunities and recommendations.
    const recommendations = Object.values(audits)
      .filter((audit) => {
        return (
          audit.details?.type === 'opportunity' &&
          audit.score !== null &&
          audit.score < 1
        );
      })
      .map((audit) => ({
        id: audit.id,
        title: audit.title,
        description: audit.description,
        displayValue: audit.displayValue || '',
        score: audit.score,
        savings: audit.details?.overallSavingsMs || 0,
      }));

    // Extract important diagnostic information.
    const diagnostics = Object.values(audits)
      .filter((audit) => {
        return (
          audit.details?.type === 'table' &&
          audit.score !== null &&
          audit.score < 1 &&
          audit.title
        );
      })
      .map((audit) => ({
        id: audit.id,
        title: audit.title,
        description: audit.description,
        displayValue: audit.displayValue || '',
        score: audit.score,
      }));

    return {
      url: lighthouse.finalDisplayedUrl || normalizedUrl,
      strategy,
      performanceScore,
      coreWebVitals,
      labMetrics,
      recommendations,
      diagnostics,
      analyzedAt: new Date(),
    };
  } catch (error) {
    console.error(
      'Performance Analysis Error:',
      error.response?.data || error.message
    );

    if (error.response?.status === 429) {
      throw new Error(
        'Google PageSpeed API quota exceeded. Please try again later.'
      );
    }

    if (error.response?.status === 400) {
      throw new Error(
        'Invalid website URL or PageSpeed API request.'
      );
    }

    if (error.code === 'ECONNABORTED') {
      throw new Error('PageSpeed analysis timed out. Please try again.');
    }

    throw new Error(
      error.message || 'Unable to analyze website performance'
    );
  }
};

module.exports = {
  analyzePerformance,
};
