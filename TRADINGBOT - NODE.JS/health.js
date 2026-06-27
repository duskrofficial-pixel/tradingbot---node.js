/**
 * Startup Health Checks for Bot Environment
 */
const { testWebhookReachable, sendDiscordAlert } = require('./discord');
const { fetchBinanceCandles, fetchBybitCandles } = require('./scanner');
const { config } = require('./config');
const logger = require('./logger');

/**
 * Runs a set of verification steps before websocket connection.
 * Returns true if all checks succeed.
 */
async function runHealthCheck() {
    logger.system('Starting pre-flight system health checks...');

    // 1. Check Webhook Reachability
    logger.info('Checking Discord Webhook reachability...');
    const webhookReachable = await testWebhookReachable(config.discordWebhookUrl);
    if (!webhookReachable) {
        logger.error('CRITICAL: Discord Webhook URL is invalid or unreachable. Check your server settings or .env file.');
        return false;
    }
    logger.success('Discord Webhook reachable!');

    // 2. Validate Binance Connection & Candle Fetch
    if (config.cryptoSymbols.length > 0) {
        const testCoin = config.cryptoSymbols[0];
        logger.info(`Validating Binance API connection with historical load for ${testCoin}...`);
        try {
            const candles = await fetchBinanceCandles(testCoin, config.timeframe, 10);
            if (!candles || candles.length === 0) {
                throw new Error('Empty candle response from Binance API');
            }
            logger.success(`Binance connectivity confirmed! Fetched ${candles.length} candles for ${testCoin}.`);
        } catch (e) {
            logger.error(`CRITICAL: Binance REST API check failed: ${e.message}`);
            return false;
        }
    }

    // 3. Validate Bybit Connection & Candle Fetch
    const testBybitSym = config.goldEnabled ? 'XAUUSDT' : (config.stockSymbols.length > 0 ? config.stockSymbols[0] : null);
    if (testBybitSym) {
        logger.info(`Validating Bybit API connection with historical load for ${testBybitSym}...`);
        try {
            const candles = await fetchBybitCandles(testBybitSym, config.timeframe, 10);
            if (!candles || candles.length === 0) {
                throw new Error('Empty candle response from Bybit API');
            }
            logger.success(`Bybit connectivity confirmed! Fetched ${candles.length} candles for ${testBybitSym}.`);
        } catch (e) {
            logger.error(`CRITICAL: Bybit REST API check failed: ${e.message}`);
            return false;
        }
    }

    // 4. Send Startup Notification
    logger.info('Sending bot startup notification embed to Discord...');
    const notifySent = await sendDiscordAlert(
        config.discordWebhookUrl,
        '',
        config.timeframe,
        false,
        0,
        'SYSTEM',
        'SYSTEM',
        true
    );
    if (!notifySent) {
        logger.warning('Failed to dispatch startup notification message to Discord channel (ignoring).');
    }

    logger.success('All pre-flight system health checks passed successfully!');
    return true;
}

module.exports = { runHealthCheck };
