
const axios = require('axios');
const cheerio = require('cheerio');
const { normalizeUrl } = require('./urlService');
const dns = require('node:dns').promises;
const http = require('node:http');
const https = require('node:https');
const ipaddr = require('ipaddr.js');

// Fetch HTML safely and validate every redirect.
const fetchWebsiteHtml = async (initialUrl) => {
  let currentUrl = await normalizeUrl(initialUrl);
  const maxRedirects = 5;

  for (let redirectCount = 0; redirectCount <= maxRedirects; redirectCount++) {
    const parsedUrl = new URL(currentUrl);
    const expectedPort = parsedUrl.protocol === 'https:' ? '443' : '80';

    if (parsedUrl.port && parsedUrl.port !== expectedPort) {
      throw new Error('Non-standard website ports are not allowed');
    }

    let addresses;

    try {
      addresses = await dns.lookup(parsedUrl.hostname, {
        all: true,
        verbatim: true,
      });
    } catch (error) {
      throw new Error('Unable to resolve website hostname');
    }

    if (!addresses.length) {
      throw new Error('Website hostname has no valid IP address');
    }

    // Reject private and restricted IP addresses.
    for (const item of addresses) {
      try {
        if (ipaddr.process(item.address).range() !== 'unicast') {
          throw new Error('Restricted IP address detected');
        }
      } catch (error) {
        throw new Error('Website resolves to a restricted IP address');
      }
    }

    // Pin HTTP connection to validated IP addresses.
    const pinnedLookup = (hostname, options, callback) => {
      if (hostname.toLowerCase() !== parsedUrl.hostname.toLowerCase()) {
        return callback(new Error('Unexpected hostname'));
      }

      if (options && options.all) {
        return callback(null, addresses);
      }

      const selectedAddress = addresses[0];

      return callback(
        null,
        selectedAddress.address,
        selectedAddress.family
      );
    };

    const agentOptions = {
      keepAlive: false,
      lookup: pinnedLookup,
    };

    const httpAgent = new http.Agent(agentOptions);
    const httpsAgent = new https.Agent(agentOptions);

    let response;

    try {
      response = await axios.get(currentUrl, {
        timeout: 15000,
        maxRedirects: 0,
        maxContentLength: 2 * 1024 * 1024,
        responseType: 'text',
        validateStatus: () => true,
        proxy: false,
        httpAgent,
        httpsAgent,
        headers: {
          'User-Agent': 'RankPilot SEO Audit Bot/1.0',
          Accept: 'text/html',
        },
      });
    } finally {
      httpAgent.destroy();
      httpsAgent.destroy();
    }

    // Follow redirects manually and validate every destination.
    if ([301, 302, 303, 307, 308].includes(response.status)) {
      const location = response.headers.location;

      if (!location) {
        throw new Error('Redirect response has no destination');
      }

      if (redirectCount === maxRedirects) {
        throw new Error('Maximum redirect limit exceeded');
      }

      const nextUrl = new URL(location, currentUrl).toString();
      currentUrl = await normalizeUrl(nextUrl);
      continue;
    }

    if (response.status < 200 || response.status >= 300) {
      throw new Error(`Website returned HTTP ${response.status}`);
    }

    const contentType = response.headers['content-type'] || '';

    if (!contentType.toLowerCase().includes('text/html')) {
      throw new Error('Website did not return HTML content');
    }

    return {
      html: response.data,
      finalUrl: currentUrl,
    };
  }

  throw new Error('Unable to fetch website');
};

// Analyze website HTML.
const analyzeWebsite = async (url) => {
  try {
    const { html, finalUrl } = await fetchWebsiteHtml(url);
    const $ = cheerio.load(html);

    // Extract page information.
    const title = $('title').first().text().trim();

    const metaDescription =
      $('meta[name="description"]').first().attr('content')?.trim() || '';

    const h1Count = $('h1').length;
    const h2Count = $('h2').length;

    const totalImages = $('img').length;

    const imagesWithoutAlt = $('img').filter((index, image) => {
      const alt = $(image).attr('alt');
      return alt === undefined || alt.trim() === '';
    }).length;

    // Find canonical URL.
    const canonicalUrl =
      $('link[rel]').filter((index, element) => {
        const rel = ($(element).attr('rel') || '').toLowerCase();
        return rel.split(/\s+/).includes('canonical');
      }).first().attr('href')?.trim() || '';

    let canonicalValid = false;

    if (canonicalUrl) {
      try {
        const parsedCanonical = new URL(canonicalUrl, finalUrl);

        canonicalValid =
          ['http:', 'https:'].includes(parsedCanonical.protocol);
      } catch (error) {
        canonicalValid = false;
      }
    }

    // Find robots meta tag.
    const robotsMeta =
      $('meta[name]').filter((index, element) => {
        return ($(element).attr('name') || '').toLowerCase() === 'robots';
      }).first().attr('content')?.trim() || '';

    const robotsDirectives = robotsMeta.toLowerCase();

    const hasNoIndex = /(^|[\s,])noindex([\s,]|$)/.test(robotsDirectives);

    const hasNoFollow = /(^|[\s,])nofollow([\s,]|$)/.test(robotsDirectives);

    // Extract Open Graph metadata.
    const getOpenGraphTag = (property) => {
      return $('meta[property]').filter((index, element) => {
        return ($(element).attr('property') || '').toLowerCase() === property;
      }).first().attr('content')?.trim() || '';
    };

    const openGraph = {
      title: getOpenGraphTag('og:title'),
      description: getOpenGraphTag('og:description'),
      image: getOpenGraphTag('og:image'),
    };

    const hasOpenGraph =
      Boolean(openGraph.title) &&
      Boolean(openGraph.description) &&
      Boolean(openGraph.image);

    // Check final website URL.
    const isHttps = new URL(finalUrl).protocol === 'https:';

    // Perform SEO checks.
    const checks = [
      {
        ruleId: 'SEO_TITLE_PRESENT',
        name: 'Page Title',
        passed: title.length > 0,
        recommendation: 'Add a descriptive page title.',
        severity: 'HIGH',
      },
      {
        ruleId: 'SEO_TITLE_LENGTH',
        name: 'Title Length',
        passed: title.length >= 30 && title.length <= 60,
        recommendation: 'Keep the page title between 30 and 60 characters.',
        severity: 'MEDIUM',
      },
      {
        ruleId: 'SEO_META_DESCRIPTION',
        name: 'Meta Description',
        passed: metaDescription.length > 0,
        recommendation: 'Add a meta description to the page.',
        severity: 'HIGH',
      },
      {
        ruleId: 'SEO_META_DESCRIPTION_LENGTH',
        name: 'Meta Description Length',
        passed:
          metaDescription.length >= 120 &&
          metaDescription.length <= 160,
        recommendation: 'Keep the meta description between 120 and 160 characters.',
        severity: 'MEDIUM',
      },
      {
        ruleId: 'SEO_H1_HEADING',
        name: 'H1 Heading',
        passed: h1Count === 1,
        recommendation: 'Add exactly one main H1 heading.',
        severity: 'HIGH',
      },
      {
        ruleId: 'SEO_IMAGE_ALT',
        name: 'Image Alt Text',
        passed: imagesWithoutAlt === 0,
        recommendation: 'Add descriptive alt text to images.',
        severity: 'MEDIUM',
      },
      {
        ruleId: 'SEO_HTTPS',
        name: 'HTTPS Security',
        passed: isHttps,
        recommendation: 'Secure your website using HTTPS.',
        severity: 'HIGH',
      },
      {
        ruleId: 'SEO_CANONICAL',
        name: 'Canonical URL',
        passed: canonicalValid,
        recommendation: 'Add a valid canonical URL to prevent duplicate content issues.',
        severity: 'MEDIUM',
      },
      {
        ruleId: 'SEO_ROBOTS_INDEXING',
        name: 'Search Engine Indexing',
        passed: !hasNoIndex,
        recommendation: 'Review the robots meta tag and remove noindex if search engines should index this page.',
        severity: 'HIGH',
      },
      {
        ruleId: 'SEO_OPEN_GRAPH',
        name: 'Open Graph Metadata',
        passed: hasOpenGraph,
        recommendation: 'Add og:title, og:description and og:image metadata for better social sharing.',
        severity: 'LOW',
      },
    ];

    const passedChecks = checks.filter((check) => check.passed).length;
    const failedChecks = checks.filter((check) => !check.passed);

    const seoScore = Math.round(
      (passedChecks / checks.length) * 100
    );

    // Return results in a format compatible with the frontend.
    return {
      url: finalUrl,
      seoScore,

      summary: {
        totalChecks: checks.length,
        passedChecks,
        failedChecks: failedChecks.length,
      },

      pageTitle: title,
      metaDescription,

      headings: {
        h1Count,
        h2Count,
      },

      images: {
        total: totalImages,
        withoutAlt: imagesWithoutAlt,
      },

      canonicalUrl,
      robotsMeta,
      openGraph,
      checks,
      issues: failedChecks,
    };

  } catch (error) {
    console.error('SEO Analysis Error:', error.message);
    throw new Error('Unable to analyze website: ' + error.message);
  }
};

module.exports = {
  analyzeWebsite,
};
