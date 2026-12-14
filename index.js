const express = require('express');
const cron = require('node-cron');
const { startOrJoin, getJob, publicStatus } = require('./lib/sync-jobs');
const path = require('path');
const {
  createUser,
  assignMicrosoftLicense,
  revokeMicrosoftLicense,
} = require('./services/microsoft');
const auth = require('./lib/auth');
const logger = require('./lib/logger');
const { safeErrorDetails } = require('./lib/safe-errors');
const axios = require('axios');

const app = express();

// Helper function to convert LibCal email to Azure AD email
function getAdUserEmail(email) {
  const emailPrefix = email.split('@')[0];
  const verifiedDomain = 'greenburghlib.onmicrosoft.com'; // Your Azure AD domain
  return `${emailPrefix}@${verifiedDomain}`;
}

// Root endpoint
app.get('/', (req, res) => {
  res.send('LibCal Adobe/Microsoft License Sync Service is running.');
});

// Bound upstream requests so an unresponsive API cannot stall a job forever.
axios.defaults.timeout = 45000;

app.use('/sync-assets', express.static(path.join(__dirname, 'public')));

// Browsers get an immediate progress page. Existing non-browser callers retain
// the original blocking plain-text response and HTTP status.
app.get('/sync', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const job = startOrJoin();
  const browser = (req.get('Accept') || '').includes('text/html') && req.query.wait !== '1';
  if (browser) {
    return res.redirect(303, `/sync/view/${job.id}`);
  }
  await job.promise;
  return job.state === 'success'
    ? res.status(200).send('Sync completed successfully.')
    : res.status(500).send('Sync failed.');
});

app.get('/sync/view/:id', (req, res) => {
  res.set('Cache-Control', 'no-store');
  if (!getJob(req.params.id)) return res.status(404).send('This activation session has expired. Visit /sync to start again.');
  return res.sendFile(path.join(__dirname, 'public', 'sync.html'));
});

app.get('/sync/status/:id', (req, res) => {
  res.set('Cache-Control', 'no-store');
  const job = getJob(req.params.id);
  if (!job) return res.status(404).json({ state: 'expired' });
  return res.json(publicStatus(job));
});

// Route to fetch Microsoft subscribed SKUs
app.get('/microsoft/skus', async (req, res) => {
  try {
    const token = await auth.getMicrosoftToken();

    // Fetch subscribed SKUs
    const response = await axios.get('https://graph.microsoft.com/v1.0/subscribedSkus', {
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });

    res.json(response.data);
  } catch (error) {
    logger.error('Error fetching Microsoft SKUs.', safeErrorDetails(error));
    res.status(500).send('Failed to fetch Microsoft SKUs.');
  }
});







// Start the server
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  logger.info(`Server is running on port ${PORT}.`);
});
