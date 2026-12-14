const libcal = require('./libcal');
const microsoft = require('./microsoft');
const logger = require('../lib/logger');
const { safeErrorDetails } = require('../lib/safe-errors');
const config = require('../config/config');

// Explicitly allowlist operational patron fields; never log the raw booking.
function bookingContext(booking) {
  const card = String(booking.account ?? '');
  return {
    patronName: `${booking.firstName || ''} ${booking.lastName || ''}`.trim(),
    reservationEmail: booking.email,
    bookingId: booking.bookId ?? booking.id,
    reservationStart: booking.fromDate,
    reservationEnd: booking.toDate,
    reservationStatus: booking.status,
    libraryCardLast4: /^\d{4,}$/.test(card) ? card.slice(-4) : undefined,
  };
}

function accountContext(user) {
  return {
    microsoftUserId: user?.id,
    microsoftDisplayName: user?.displayName,
    microsoftEmail: user?.userPrincipalName,
  };
}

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

    logger.info('Eligible bookings selected.', { bookingCount: bookings.length, eligibleCount: confirmedBookings.length });

    for (const booking of bookings) {
      logger.info('LibCal booking evaluated.', { ...bookingContext(booking), eligible: confirmedBookings.includes(booking) });
    }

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

        const context = { ...bookingContext(booking), productName: software.productName, skuId: software.skuId };
        let user;
        try {
          user = await microsoft.getUserByName(firstName, lastName);
          const accountAction = user ? 'matched' : 'created';
          if (!user) user = await microsoft.createUser(email, firstName, lastName);

          const expectedMicrosoftEmail = `${email.split('@')[0]}@greenburghlib.onmicrosoft.com`;
          const identity = { ...context, ...accountContext(user), expectedMicrosoftEmail, accountAction };
          logger.info('Microsoft account selected for reservation.', identity);
          if (user.userPrincipalName && user.userPrincipalName.toLowerCase() !== expectedMicrosoftEmail.toLowerCase()) {
            logger.warn('Selected Microsoft account differs from expected email; review account match.', identity);
          }
          const licenseAction = await microsoft.ensureLicenseWithDisabledPlans(
            user.id,
            software.skuId,
            software.disabledPlans,
            software.productName
          );

          logger.info('Microsoft license processed for reservation.', { ...identity, outcome: licenseAction || 'processed' });
          activeUsers.add(user.displayName.toUpperCase());
        } catch (err) {
          hadErrors = true;
          assignmentFailed = true;
          logger.error('Error processing Microsoft license.', { ...context, ...accountContext(user), outcome: 'failed', ...safeErrorDetails(err) });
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
            const context = { ...accountContext(user), productName: software.productName, skuId: software.skuId };
            try {
              await microsoft.revokeMicrosoftLicense(user.id, software.skuId);
              logger.info('Microsoft license cleanup completed for account.', { ...context, outcome: 'revoked' });
            } catch (err) {
              logger.error('Microsoft license cleanup failed for account.', { ...context, outcome: 'failed', ...safeErrorDetails(err) });
              throw err;
            }
          }
        }
      } catch (err) {
        hadErrors = true;
        logger.error('Error during Microsoft license cleanup.', safeErrorDetails(err));
      }
    }

    onProgress('finalizing');
    if (!processedSoftware) throw new Error('No active software SKU is configured.');
    if (hadErrors) throw new Error('One or more license operations failed.');
    logger.info('License sync process completed successfully.');
  } catch (err) {
    logger.error('License sync failed.', safeErrorDetails(err));
    throw err;
  }
}

module.exports = { syncLicenses };
