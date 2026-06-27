/**
 * Configuration loader — reads .env and exports validated config object.
 * Zero browser dependencies.
 */
require('dotenv').config();

const VALID_TIMEFRAMES = ['1m','3m','5m','15m','30m','1h','2h','4h','6h','8h','12h','1d','3d','1w','1M'];

function parseList(envVar, defaults = []) {
    if (!envVar || envVar.trim() === '') return defaults;
    return envVar.split(',').map(s => s.trim().toUpperCase()).filter(Boolean);
}

function parseBool(envVar, defaultVal = true) {
    if (envVar === undefined || envVar === null || envVar === '') return defaultVal;
    return ['true', '1', 'yes'].includes(envVar.toLowerCase());
}

function parseIntSafe(envVar, defaultVal) {
    const val = parseInt(envVar, 10);
    return isNaN(val) ? defaultVal : val;
}

const config = {
    // Discord
    discordWebhookUrl: (process.env.DISCORD_WEBHOOK_URL || '').trim(),

    // Timeframe
    timeframe: VALID_TIMEFRAMES.includes(process.env.TIMEFRAME) ? process.env.TIMEFRAME : '15m',

    // Symbols
    cryptoSymbols: parseList(process.env.CRYPTO_SYMBOLS, ['BTCUSDT', 'ETHUSDT', 'SOLUSDT']),
    stockSymbols:  parseList(process.env.STOCK_SYMBOLS, ['AAPLUSDT', 'TSLAAUSDT', 'NVDAUSDT', 'MSFTUSDT', 'AMZNUSDT']),
    goldEnabled:   parseBool(process.env.GOLD_ENABLED, true),

    // Strategy params
    strategyParams: {
        pL:   parseIntSafe(process.env.PIVOT_LEFT, 2),
        pR:   parseIntSafe(process.env.PIVOT_RIGHT, 2),
        piL:  parseIntSafe(process.env.INT_PIVOT_LEFT, 1),
        piR:  parseIntSafe(process.env.INT_PIVOT_RIGHT, 1),
        look: parseIntSafe(process.env.CISD_WINDOW, 5)
    },

    // Logging
    logLevel: process.env.LOG_LEVEL || 'info',

    // Health
    healthIntervalMinutes: parseIntSafe(process.env.HEALTH_INTERVAL_MINUTES, 30),

    // All Bybit stock symbols available as linear CFDs
    ALL_BYBIT_STOCK_SYMBOLS: [
        'AAPLUSDT', 'MSFTUSDT', 'GOOGLUSDT', 'AMZNUSDT', 'NVDAUSDT',
        'METAUSDT', 'TSLAAUSDT', 'NFLXUSDT', 'BRKBUSDT', 'JPMUSDT',
        'VISAUSDT', 'JNJUSDT', 'WMTUSDT', 'PGUSDT', 'UPSUSDT',
        'KOAUSDT', 'PEPUSDT', 'ABNBUSDT', 'CRMAUSDT', 'ORCLUSDT',
        'AMDUSDT', 'INTCUSDT', 'QCOMUSDT', 'TXNUSDT', 'AVGO2USDT',
        'BOEINGUSDT', 'DISUSDT', 'GE2USDT', 'SBUXUSDT', 'MCDUSDT',
        'NIKEUSDT', 'GMUSDT', 'FORDUSDT', 'XOMAUSDT', 'CVXUSDT',
        'PFIZERUSDT', 'MRNA2USDT', 'ABBVUSDT', 'LLYUSDT', 'UNITDUSDT',
        'SHOPUSDT', 'PYPLAUSDT', 'SQUAREUSDT', 'COINUS2USDT', 'ROBINUSDT',
        'SPYUSDT', 'QQQUSDT', 'DIAAUSDT'
    ]
};

/**
 * Validates that all required config values are present and valid.
 * Returns { valid: boolean, errors: string[] }
 */
function validate() {
    const errors = [];

    if (!config.discordWebhookUrl) {
        errors.push('DISCORD_WEBHOOK_URL is required. Set it in your .env file.');
    } else if (!config.discordWebhookUrl.startsWith('https://discord.com/api/webhooks/')) {
        errors.push('DISCORD_WEBHOOK_URL does not look like a valid Discord webhook URL.');
    }

    if (config.cryptoSymbols.length === 0 && config.stockSymbols.length === 0 && !config.goldEnabled) {
        errors.push('No symbols configured. Set CRYPTO_SYMBOLS, STOCK_SYMBOLS, or GOLD_ENABLED=true.');
    }

    const sp = config.strategyParams;
    if (sp.pL < 1 || sp.pR < 1 || sp.piL < 1 || sp.piR < 1 || sp.look < 1) {
        errors.push('Strategy parameters must all be >= 1.');
    }

    return { valid: errors.length === 0, errors };
}

module.exports = { config, validate };
