/**
 * Discord Webhook Alert Module.
 * Uses Node.js built-in fetch (Node 18+). Zero external dependencies.
 * Includes retry logic with exponential backoff for rate limits.
 */
const logger = require('./logger');

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 2000;

/**
 * Send a Discord webhook alert with rich embed.
 * Matches the exact embed format from the browser version.
 * 
 * @param {string} webhookUrl - Discord webhook URL
 * @param {string} symbol - Trading pair symbol
 * @param {string} timeframe - Candle timeframe
 * @param {boolean} isLong - true for LONG, false for SHORT
 * @param {number} price - Trigger price
 * @param {string} source - "BINANCE" or "BYBIT"
 * @param {string} category - "Crypto", "Stock", or "Gold"
 * @param {boolean} isTest - true to send test alert
 * @returns {Promise<boolean>} - true if sent successfully
 */
async function sendDiscordAlert(webhookUrl, symbol, timeframe, isLong, price, source = 'BINANCE', category = 'Crypto', isTest = false) {
    if (!webhookUrl) {
        logger.error('Discord Webhook URL is missing.');
        return false;
    }

    const direction = isLong ? 'LONG 🚀' : 'SHORT 🔻';
    const embedColor = isTest ? 5814770 : (isLong ? 3066993 : 15158332);

    // Build TradingView chart link based on source
    let chartUrl;
    if (source === 'BYBIT') {
        if (symbol === 'XAUUSDT') {
            chartUrl = 'https://www.tradingview.com/chart/?symbol=BYBIT:XAUUSDT.P';
        } else {
            chartUrl = `https://www.tradingview.com/chart/?symbol=BYBIT:${symbol}`;
        }
    } else {
        chartUrl = `https://www.tradingview.com/chart/?symbol=BINANCE:${symbol}`;
    }

    // Category emoji
    const catEmoji = category === 'Gold' ? '🏅' : category === 'Stock' ? '📈' : '💎';

    const embed = {
        title: isTest ? '👾 Sweep + CISD Bot Test Alert' : `${catEmoji} ${direction} SIGNAL DETECTED`,
        color: embedColor,
        description: isTest
            ? 'Your Discord webhook configuration is working perfectly! Live trading signals will be sent as rich embeds in this channel.'
            : `A confirmed **Sweep + CISD** pattern completed on the **${timeframe}** timeframe.`,
        fields: [],
        timestamp: new Date().toISOString(),
        footer: { text: `Sweep + CISD Signal Bot • ${source} • ${category}` }
    };

    if (!isTest) {
        const priceStr = price.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 4 });
        embed.fields.push(
            { name: 'Pair / Symbol',  value: `\`${symbol}\``, inline: true },
            { name: 'Category',       value: `${catEmoji} ${category}`, inline: true },
            { name: 'Source',         value: `\`${source}\``, inline: true },
            { name: 'Timeframe',      value: `\`${timeframe}\``, inline: true },
            { name: 'Strategy',       value: '`Sweep + CISD`', inline: true },
            { name: 'Trigger Price',  value: `**$${priceStr}**`, inline: true },
            { name: 'Chart Link',     value: `[Open TradingView Chart](${chartUrl})`, inline: false }
        );
    } else {
        embed.fields.push(
            { name: 'Status',      value: '✅ Online & Connected', inline: true },
            { name: 'Environment', value: '🖥️ Node.js Server (24/7)', inline: true }
        );
    }

    const payload = JSON.stringify({ embeds: [embed] });

    // Retry loop with exponential backoff
    for (let attempt = 1; attempt <= MAX_RETRIES; attempt++) {
        try {
            const response = await fetch(webhookUrl, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: payload
            });

            if (response.ok) {
                logger.success(`Discord alert sent — ${symbol || 'TEST'} (${source} ${category})`);
                return true;
            }

            // Handle rate limiting
            if (response.status === 429) {
                const retryAfter = response.headers.get('retry-after');
                const waitMs = retryAfter ? parseInt(retryAfter, 10) * 1000 : BASE_DELAY_MS * attempt;
                logger.warning(`Discord rate limited. Retrying in ${waitMs}ms (attempt ${attempt}/${MAX_RETRIES})...`);
                await sleep(waitMs);
                continue;
            }

            const errText = await response.text();
            logger.error(`Discord Webhook error ${response.status}: ${errText}`);

            if (attempt < MAX_RETRIES) {
                const backoff = BASE_DELAY_MS * Math.pow(2, attempt - 1);
                logger.info(`Retrying Discord alert in ${backoff}ms (attempt ${attempt}/${MAX_RETRIES})...`);
                await sleep(backoff);
            }
        } catch (e) {
            logger.error(`Failed to send Discord alert (attempt ${attempt}/${MAX_RETRIES}): ${e.message || e}`);
            if (attempt < MAX_RETRIES) {
                const backoff = BASE_DELAY_MS * Math.pow(2, attempt - 1);
                await sleep(backoff);
            }
        }
    }

    logger.error(`Discord alert failed after ${MAX_RETRIES} attempts — ${symbol || 'TEST'}`);
    return false;
}

/**
 * Quick test to verify webhook URL is reachable.
 * @param {string} webhookUrl
 * @returns {Promise<boolean>}
 */
async function testWebhookReachable(webhookUrl) {
    try {
        const response = await fetch(webhookUrl, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ content: '' }) });
        // Discord webhook url responds with 200 or 204 or 400 (if payload invalid/empty but reached)
        return response.status < 500;
    } catch (e) {
        return false;
    }
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

module.exports = { sendDiscordAlert, testWebhookReachable };
