const libcal = require('./libcal');
const microsoft = require('./microsoft');
const logger = require('../lib/logger');
const config = require('../config/config');

async function syncLicenses(onProgress = () => {}) {
  try {
    logger.info('Starting license sync process...');
    onProgress('bookings');
    let hadErrors = false;
    let processedSoftware = false;

    const bookings = await libcal.getBookings({
      locationId: process.env.LIBCAL_LOCATION_ID,
      categoryId: process.env.LIBCAL_CATEGORY_ID,
      days: 7,
    });

    const confirmedBookings = bookings.filter(
      (b) => ['Confirmed', 'Checked Out'].includes(b.status) && b.firstName && b.lastName && b.email
    );

    logger.info('Confirmed bookings:', JSON.stringify(confirmedBookings, null, 2));

    onProgress('licenses');
    for (const software of config.software) {
      if (!software.active || !software.skuId) {
        logger.warn(`Skipping software: ${software.productName}`);
        continue;
      }

      processedSoftware = true;
      let assignmentFailed = false;
      const activeUsers = new Set();
      onProgress('licenses');

      for (const booking of confirmedBookings) {
        const { firstName, lastName, email } = booking;

        try {
          let user = await microsoft.getUserByName(firstName, lastName);
          if (!user) user = await microsoft.createUser(email, firstName, lastName);

          await microsoft.ensureLicenseWithDisabledPlans(
            user.id,
            software.skuId,
            software.disabledPlans,
            software.productName
          );

          activeUsers.add(user.displayName.toUpperCase());
        } catch (err) {
          hadErrors = true;
          assignmentFailed = true;
          logger.error(`Error processing license for ${firstName} ${lastName}: ${err.message}`);
        }
      }

      // If any account or assignment failed, the active-user set may be incomplete.
      // Do not revoke this SKU based on an incomplete set.
      if (assignmentFailed) {
        logger.warn(`Skipping revocation for ${software.productName} after assignment errors.`);
        continue;
      }
      onProgress('cleanup');
      try {
        const assignedUsers = await microsoft.getUsersWithLicense(software.skuId);
        for (const user of assignedUsers) {
          if (!activeUsers.has(user.displayName.toUpperCase())) {
            await microsoft.revokeMicrosoftLicense(user.id, software.skuId);
            logger.info(`Revoked license (${software.productName}) from ${user.displayName}`);
          }
        }
      } catch (err) {
        hadErrors = true;
        logger.error(`Error revoking licenses for ${software.productName}: ${err.message}`);
      }
    }

    onProgress('finalizing');
    if (!processedSoftware) throw new Error('No active software SKU is configured.');
    if (hadErrors) throw new Error('One or more license operations failed.');
    logger.info('License sync process completed successfully.');
  } catch (err) {
    logger.error('Error during license sync:', err);
    throw err;
  }
}

module.exports = { syncLicenses };
