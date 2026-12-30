const Audit = require('../models/Audit');
const { normalizeUrl } = require('../services/urlService');

// Create a new audit
const createAudit = async (req, res) => {
  try {
    const { url } = req.body;

    if (!url) {
      return res.status(400).json({
        success: false,
        message: 'Website URL is required',
      });
    }

    let normalizedUrl;

    try {
      normalizedUrl = await normalizeUrl(url);
    } catch (error) {
      return res.status(400).json({
        success: false,
        message: error.message,
      });
    }

    const audit = await Audit.create({
      userId: req.user.id,
      submittedUrl: url,
      normalizedUrl,
      status: 'PENDING',
    });

    return res.status(201).json({
      success: true,
      message: 'Audit request created successfully',
      data: {
        auditId: audit._id,
        submittedUrl: audit.submittedUrl,
        normalizedUrl: audit.normalizedUrl,
        status: audit.status,
      },
    });

  } catch (error) {
    console.error('Create Audit Error:', error.message);

    return res.status(500).json({
      success: false,
      message: 'Failed to create audit request',
    });
  }
};

module.exports = { createAudit };
