/**
 * Sweep + CISD Trading Signal Bot
 * Main Orchestration Entry Point
 */
const { config, validate } = require('./config');
const logger = require('./logger');
const { runHealthCheck } = require('./health');
const { evaluateSymbol, activeAssetsData } = require('./scanner');
const { connectBinanceWS, connectBybitWS, cleanupSockets } = require('./websocket');

// Global handlers to prevent crashing
process.on('uncaughtException', (err) => {
    logger.error(`Uncaught Exception: ${err.message}`);
    if (err.stack) logger.error(err.stack);
    // Attempt graceful socket cleanup
    try { cleanupSockets(); } catch (e) {}
    logger.warning('Bot encountered an uncaught error but remains running. Recalibrating connections...');
});

process.on('unhandledRejection', (reason, promise) => {
    logger.error(`Unhandled Rejection at Promise: ${promise}, reason: ${reason}`);
});

/**
 * Periodically logs memory and system resource stats to help detect memory leaks
 */
function startPeriodicHealthLogging() {
    const intervalMs = config.healthIntervalMinutes * 60 * 1000;
    
    // Log initial memory
    logSystemMemory();

    setInterval(() => {
        logSystemMemory();
    }, intervalMs);
}

function logSystemMemory() {
    const memory = process.memoryUsage();
    const heapUsedMb = (memory.heapUsed / 1024 / 1024).toFixed(2);
    const heapTotalMb = (memory.heapTotal / 1024 / 1024).toFixed(2);
    const rssMb = (memory.rss / 1024 / 1024).toFixed(2);

    logger.health(`Memory Stats - Heap Used: ${heapUsedMb} MB / Total: ${heapTotalMb} MB (RSS: ${rssMb} MB)`);
    
    // Log active tracked assets count
    const symbols = Object.keys(activeAssetsData);
    logger.health(`System Tracker - Actively monitoring prices for ${symbols.length} symbol(s)`);
}

/**
 * Main application boot loader
 */
async function main() {
    // Console Banner
    console.log(`
┌────────────────────────────────────────────────────────┐
│               SWEEP + CISD SIGNAL BOT                  │
│             Node.js Standalone Daemon                  │
└────────────────────────────────────────────────────────┘
    `);

    logger.system('Booting trading bot client...');
    logger.system(`Working Timeframe: ${config.timeframe}`);

    // Set level from config
    logger.setLogLevel(config.logLevel);

    // 1. Validate variables
    const check = validate();
    if (!check.valid) {
        logger.error('CRITICAL Configuration Validation Failed:');
        check.errors.forEach(err => logger.error(` - ${err}`));
        process.exit(1);
    }
    logger.success('Environment variables validated.');

    // 2. Perform system check
    const healthPassed = await runHealthCheck();
    if (!healthPassed) {
        logger.error('Pre-flight system health checks failed. Process terminating.');
        process.exit(1);
    }

    // Prepare Bybit symbols
    const bybitSymbols = [];
    if (config.goldEnabled) {
        bybitSymbols.push({ sym: 'XAUUSDT', category: 'Gold' });
    }
    config.stockSymbols.forEach(s => {
        bybitSymbols.push({ sym: s, category: 'Stock' });
    });

    // 3. Historical Warmup (Backtest on historical bars)
    logger.system('Initiating historical scanner warmup...');
    
    // Crypto Warmup
    if (config.cryptoSymbols.length > 0) {
        logger.info(`Running historical scanning for ${config.cryptoSymbols.length} Binance crypto pairs...`);
        for (const sym of config.cryptoSymbols) {
            activeAssetsData[sym] = { price: 0, change: 0, statusText: 'Warming up...', source: 'BINANCE' };
            await evaluateSymbol(sym, config.timeframe, false, 'BINANCE', 'Crypto');
        }
    }

    // Stocks/Gold Warmup
    if (bybitSymbols.length > 0) {
        logger.info(`Running historical scanning for ${bybitSymbols.length} Bybit stock/gold pairs...`);
        for (const { sym, category } of bybitSymbols) {
            activeAssetsData[sym] = { price: 0, change: 0, statusText: 'Warming up...', source: 'BYBIT' };
            await evaluateSymbol(sym, config.timeframe, false, 'BYBIT', category);
        }
    }

    logger.success('Daemon warmups successfully completed. Establishing socket pipelines...');

    // 4. Connect WebSockets
    if (config.cryptoSymbols.length > 0) {
        connectBinanceWS(config.cryptoSymbols, config.timeframe);
    }

    if (bybitSymbols.length > 0) {
        connectBybitWS(bybitSymbols, config.timeframe);
    }

    // 5. Start health status reporter daemon
    startPeriodicHealthLogging();

    // 6. Setup Graceful Shutdown signals
    const handleShutdown = (signal) => {
        logger.warning(`Process received ${signal}. Terminating all daemon pipelines...`);
        cleanupSockets();
        logger.system('Clean socket terminations executed. System exiting safely.');
        process.exit(0);
    };

    process.on('SIGINT', () => handleShutdown('SIGINT'));
    process.on('SIGTERM', () => handleShutdown('SIGTERM'));
}

main().catch((err) => {
    logger.error(`Critical start failure: ${err.message}`);
    process.exit(1);
});
