// Only log allowlisted diagnostic fields. Never log an Axios error, request,
// response body, error_description, URL, headers, or stack directly.
const graphCodes = new Set([
  'InvalidAuthenticationToken', 'Authorization_RequestDenied',
  'Request_BadRequest', 'Request_ResourceNotFound', 'TooManyRequests',
  'ServiceUnavailable', 'InternalServerError', 'BadRequest',
  'Forbidden', 'Unauthorized', 'ResourceNotFound', 'InvalidRequest',
  'accessDenied', 'invalidRequest', 'itemNotFound', 'serviceNotAvailable',
]);
const networkCodes = new Set([
  'ECONNABORTED', 'ETIMEDOUT', 'ECONNRESET', 'ECONNREFUSED', 'ENOTFOUND',
  'EAI_AGAIN', 'ERR_NETWORK', 'ERR_BAD_REQUEST', 'ERR_BAD_RESPONSE',
]);
const oauthCodes = new Set(['invalid_client', 'invalid_grant', 'invalid_scope', 'unauthorized_client', 'invalid_request', 'temporarily_unavailable', 'server_error']);
const hints = {
  AADSTS7000222: 'Microsoft client secret expired. Create a new secret and update MICROSOFT_CLIENT_SECRET in Render.',
  AADSTS7000215: 'Microsoft client secret is invalid. Check the secret VALUE, not its ID.',
  AADSTS700016: 'Microsoft application not found. Verify MICROSOFT_CLIENT_ID and MICROSOFT_TENANT_ID.',
  AADSTS90002: 'Microsoft tenant not found. Verify MICROSOFT_TENANT_ID.',
  AADSTS7000218: 'Microsoft client credential is missing. Check the configured client secret.',
};
function safeErrorDetails(error) {
  const details = {};
  const status = error?.response?.status;
  if (Number.isInteger(status) && status >= 100 && status <= 599) details.httpStatus = status;
  if (networkCodes.has(error?.code)) details.networkCode = error.code;
  const data = error?.response?.data;
  if (oauthCodes.has(data?.error)) details.oauthCode = data.error;
  if (graphCodes.has(data?.error?.code)) details.graphCode = data.error.code;
  // Extract only an Entra error identifier, never the original description.
  const match = typeof data?.error_description === 'string' && data.error_description.match(/\bAADSTS\d{3,8}\b/);
  const numericCode = Array.isArray(data?.error_codes) ? data.error_codes[0] : undefined;
  if (match) details.entraCode = match[0];
  else if (Number.isInteger(numericCode) && numericCode >= 100 && numericCode <= 99999999) details.entraCode = `AADSTS${numericCode}`;
  if (Object.hasOwn(hints, details.entraCode)) details.action = hints[details.entraCode];
  else if (status === 401) details.action = 'Authentication rejected. Check credentials and token configuration.';
  else if (status === 403) details.action = 'Authorization rejected. Check API permissions and admin consent.';
  else if (status === 429) details.action = 'API rate limit reached.';
  else if (details.networkCode === 'ECONNABORTED' || details.networkCode === 'ETIMEDOUT') details.action = 'Upstream request timed out.';
  return details;
}
module.exports = { safeErrorDetails };
