/**
 * REST API Candlestick Fetching and Symbol Signal Evaluation.
 * Replaces the browser REST logic without DOM updates.
 */
const { runIndicatorSimulation } = require('./engine');
const { sendDiscordAlert } = require('./discord');
const { config } = require('./config');
const logger = require('./logger');

// Store last alerted timestamps to prevent duplicate alerts
// { SYMBOL: timestamp }
const lastAlertedTimestamps = {};

// Active state for rendering in console reports (e.g. status details)
const activeAssetsData = {};

/**
 * Converts standard timeframe (e.g. "15m") to Bybit interval format.
 */
function toBybitInterval(tf) {
    const map = {
        "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30",
        "1h": "60", "2h": "120", "4h": "240", "6h": "360", "8h": "480",
        "12h": "720", "1d": "D", "3d": "D", "1w": "W", "1M": "M"
    };
    return map[tf] || "15";
}

/**
 * Fetches historical candles from Binance (REST API)
 */
async function fetchBinanceCandles(symbol, timeframe, limit = 500) {
    const url = `https://api.binance.com/api/v3/klines?symbol=${symbol}&interval=${timeframe}&limit=${limit}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Binance API returned status ${response.status}`);
    const data = await response.json();
    return data.map(item => ({
        timestamp: parseInt(item[0]),
        open:  parseFloat(item[1]),
        high:  parseFloat(item[2]),
        low:   parseFloat(item[3]),
        close: parseFloat(item[4]),
        volume: parseFloat(item[5]),
        time: new Date(item[0])
    }));
}

/**
 * Fetches historical candles from Bybit (REST API)
 */
async function fetchBybitCandles(symbol, timeframe, limit = 500) {
    const interval = toBybitInterval(timeframe);
    const url = `https://api.bybit.com/v5/market/kline?category=linear&symbol=${symbol}&interval=${interval}&limit=${limit}`;
    const response = await fetch(url);
    if (!response.ok) throw new Error(`Bybit API returned status ${response.status}`);
    const data = await response.json();
    if (data.retCode !== 0) throw new Error(`Bybit API error: ${data.retMsg}`);
    const raw = data.result.list.reverse();
    return raw.map(item => ({
        timestamp: parseInt(item[0]),
        open:   parseFloat(item[1]),
        high:   parseFloat(item[2]),
        low:    parseFloat(item[3]),
        close:  parseFloat(item[4]),
        volume: parseFloat(item[5]),
        time:   new Date(parseInt(item[0]))
    }));
}

/**
 * Evaluates a symbol for Sweep + CISD signals.
 * Runs backtest / historical scan on startup, or live assessment on websocket tick.
 */
async function evaluateSymbol(symbol, timeframe, isLiveTrigger = false, source = "BINANCE", category = "Crypto") {
    try {
        let candles;
        if (source === "BYBIT") {
            candles = await fetchBybitCandles(symbol, timeframe, 500);
        } else {
            candles = await fetchBinanceCandles(symbol, timeframe, 500);
        }

        if (candles.length < 50) {
            activeAssetsData[symbol] = { statusText: "Error: Too few candles (<50)", source, price: 0, change: 0 };
            logger.warning(`Symbol ${symbol} [${source}] has insufficient candles (${candles.length}/50)`);
            return;
        }

        const sim = runIndicatorSimulation(
            candles,
            config.strategyParams.pL,
            config.strategyParams.pR,
            config.strategyParams.piL,
            config.strategyParams.piR,
            config.strategyParams.look
        );

        let status = "Idle";
        if (sim.waitingLong)  status = `Long Sweep (${sim.waitingLongBarsLeft} bars left)`;
        if (sim.waitingShort) status = `Short Sweep (${sim.waitingShortBarsLeft} bars left)`;

        const lastCandle = candles[candles.length - 1];
        const changePercent = ((lastCandle.close - lastCandle.open) / lastCandle.open) * 100;

        activeAssetsData[symbol] = {
            price: lastCandle.close,
            change: changePercent,
            statusText: status,
            source
        };

        // Historical backtest on startup
        if (!isLiveTrigger) {
            let histCount = 0;
            for (let i = 0; i < candles.length; i++) {
                if (sim.hitLongArr[i]) {
                    logger.signal(`[HISTORICAL LONG] ${symbol} [${source}] at $${candles[i].close} (${candles[i].time.toLocaleString()})`);
                    histCount++;
                } else if (sim.hitShortArr[i]) {
                    logger.signal(`[HISTORICAL SHORT] ${symbol} [${source}] at $${candles[i].close} (${candles[i].time.toLocaleString()})`);
                    histCount++;
                }
            }
            const baseCandle = candles[candles.length - 2];
            lastAlertedTimestamps[symbol] = baseCandle.timestamp;
            logger.success(`Initialized ${symbol} [${source}]. Found ${histCount} historical triggers. Base candle synced.`);
            return;
        }

        // Live evaluation — check newly closed candle (candles.length - 2)
        const closedCandleIdx = candles.length - 2;
        const closedCandle = candles[closedCandleIdx];
        const closedTimestamp = closedCandle.timestamp;

        const hitLong  = sim.hitLongArr[closedCandleIdx];
        const hitShort = sim.hitShortArr[closedCandleIdx];

        if (lastAlertedTimestamps[symbol] === closedTimestamp) return;

        logger.debug(`Scanning closed candle for ${symbol} [${source}] at ${closedCandle.time.toLocaleString()}`);

        if (hitLong) {
            logger.signal(`🚀 LONG SIGNAL → ${symbol} [${source}] at $${closedCandle.close}. Sending Discord alert...`);
            sendDiscordAlert(config.discordWebhookUrl, symbol, timeframe, true, closedCandle.close, source, category);
        } else if (hitShort) {
            logger.signal(`🔻 SHORT SIGNAL → ${symbol} [${source}] at $${closedCandle.close}. Sending Discord alert...`);
            sendDiscordAlert(config.discordWebhookUrl, symbol, timeframe, false, closedCandle.close, source, category);
        }

        lastAlertedTimestamps[symbol] = closedTimestamp;

    } catch (e) {
        logger.error(`Error scanning ${symbol} [${source}]: ${e.message || e}`);
        activeAssetsData[symbol] = { statusText: "Error (check log)", source, price: 0, change: 0 };
    }
}

module.exports = {
    toBybitInterval,
    fetchBinanceCandles,
    fetchBybitCandles,
    evaluateSymbol,
    activeAssetsData
};
