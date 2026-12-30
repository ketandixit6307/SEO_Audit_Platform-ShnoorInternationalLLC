
const dns = require('node:dns').promises;
const ipaddr = require('ipaddr.js');

// Check whether an IP address is publicly routable
const isPublicIP = (address) => {
  try {
    const parsedIP = ipaddr.process(address);
    return parsedIP.range() === 'unicast';
  } catch (error) {
    return false;
  }
};

// Validate and normalize website URL
const normalizeUrl = async (inputUrl) => {
  if (!inputUrl || typeof inputUrl !== 'string') {
    throw new Error('A valid URL is required');
  }

  let url = inputUrl.trim();

  if (!/^https?:\/\//i.test(url)) {
    url = `https://${url}`;
  }

  let parsedUrl;

  try {
    parsedUrl = new URL(url);
  } catch (error) {
    throw new Error('Invalid website URL');
  }

  if (!['http:', 'https:'].includes(parsedUrl.protocol)) {
    throw new Error('Only HTTP and HTTPS URLs are allowed');
  }

  if (parsedUrl.username || parsedUrl.password) {
    throw new Error('URLs containing credentials are not allowed');
  }

  const hostname = parsedUrl.hostname
    .replace(/^\[|\]$/g, '')
    .toLowerCase();

  if (
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    hostname.endsWith('.internal')
  ) {
    throw new Error('Private or local addresses are not allowed');
  }

  let addresses;

  // Check IP address directly or resolve domain through DNS
  if (ipaddr.isValid(hostname)) {
    addresses = [{ address: hostname }];
  } else {
    try {
      addresses = await dns.lookup(hostname, {
        all: true,
        verbatim: true,
      });
    } catch (error) {
      throw new Error('Unable to resolve website hostname');
    }
  }

  if (!addresses.length) {
    throw new Error('Website hostname has no valid IP address');
  }

  // Reject if ANY resolved address is not public
  for (const item of addresses) {
    if (!isPublicIP(item.address)) {
      throw new Error('Website resolves to a restricted IP address');
    }
  }

  parsedUrl.hash = '';

  return parsedUrl.toString();
};

module.exports = { normalizeUrl };
