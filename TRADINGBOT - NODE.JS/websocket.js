/**
 * WebSockets manager with auto-reconnect, exponential backoff, and heartbeats.
 */
const WebSocket = require('ws');
const logger = require('./logger');
const { evaluateSymbol, activeAssetsData } = require('./scanner');
const { config } = require('./config');

let wsBinance = null;
let wsBybit = null;

let isShuttingDown = false;

// Connection variables for reconnection backoff
const reconnectionState = {
    binance: { retries: 0, timer: null },
    bybit: { retries: 0, timer: null }
};

const BASE_RECONNECT_MS = 5000;
const MAX_RECONNECT_MS = 60000;

function getBackoffDelay(retries) {
    return Math.min(BASE_RECONNECT_MS * Math.pow(2, retries), MAX_RECONNECT_MS);
}

/**
 * Clean up existing sockets
 */
function cleanupSockets() {
    isShuttingDown = true;
    clearTimeout(reconnectionState.binance.timer);
    clearTimeout(reconnectionState.bybit.timer);

    if (wsBinance) {
        try {
            wsBinance.terminate();
        } catch (e) {}
        wsBinance = null;
    }
    if (wsBybit) {
        try {
            wsBybit.terminate();
        } catch (e) {}
        wsBybit = null;
    }
}

/**
 * Handles Binance live stream updates.
 */
function connectBinanceWS(cryptoSymbols, timeframe) {
    if (isShuttingDown) return;
    if (cryptoSymbols.length === 0) return;

    logger.info('Opening Binance WebSocket stream...');
    const streamNames = cryptoSymbols.map(s => `${s.toLowerCase()}@kline_${timeframe}`).join('/');
    const wsUrl = `wss://stream.binance.com:9443/stream?streams=${streamNames}`;

    const ws = new WebSocket(wsUrl);
    wsBinance = ws;

    let pingTimeout = null;

    function heartbeat() {
        clearTimeout(pingTimeout);
        // Binance streams send a ping frame, ws package handles it, or we rely on incoming messages
        pingTimeout = setTimeout(() => {
            logger.warning('Binance WebSocket heartbeat lost. Terminating and reconnecting...');
            ws.terminate();
        }, 30000 + 10000); // 30s ping interval + 10s grace
    }

    ws.on('open', () => {
        logger.success('Binance WebSocket connected! Monitoring live crypto ticks...');
        reconnectionState.binance.retries = 0;
        heartbeat();
    });

    ws.on('message', async (data) => {
        heartbeat();
        try {
            const parsed = JSON.parse(data);
            if (!parsed.data) return;

            const klineData = parsed.data;
            const sym = klineData.s;
            const kline = klineData.k;
            const currentPrice = parseFloat(kline.c);
            const openPrice = parseFloat(kline.o);
            const changePercent = ((currentPrice - openPrice) / openPrice) * 100;
            const isClosed = kline.x;

            if (activeAssetsData[sym]) {
                activeAssetsData[sym].price = currentPrice;
                activeAssetsData[sym].change = changePercent;
            }

            if (isClosed) {
                logger.info(`Binance candle closed for ${sym} [${timeframe}]. Running indicator...`);
                // Let candle settle on server API
                setTimeout(() => evaluateSymbol(sym, timeframe, true, "BINANCE", "Crypto"), 2000);
            }
        } catch (e) {
            logger.error(`Error processing Binance WS message: ${e.message}`);
        }
    });

    ws.on('error', (err) => {
        logger.error(`Binance WebSocket error: ${err.message || err}`);
    });

    ws.on('close', () => {
        clearTimeout(pingTimeout);
        if (isShuttingDown) return;

        const delay = getBackoffDelay(reconnectionState.binance.retries);
        reconnectionState.binance.retries++;
        logger.warning(`Binance WebSocket closed. Reconnecting in ${delay / 1000}s...`);

        reconnectionState.binance.timer = setTimeout(() => {
            connectBinanceWS(cryptoSymbols, timeframe);
        }, delay);
    });
}

/**
 * Handles Bybit live stream updates.
 */
function connectBybitWS(bybitSymbols, timeframe) {
    if (isShuttingDown) return;
    if (bybitSymbols.length === 0) return;

    logger.info('Opening Bybit WebSocket stream for stocks + gold...');
    const ws = new WebSocket('wss://stream.bybit.com/v5/public/linear');
    wsBybit = ws;

    let pingInterval = null;
    let pingTimeout = null;
    const intervalCode = toBybitInterval(timeframe);

    function heartbeat() {
        clearTimeout(pingTimeout);
        pingTimeout = setTimeout(() => {
            logger.warning('Bybit WebSocket heartbeat lost. Terminating and reconnecting...');
            ws.terminate();
        }, 40000); // 20s ping + 20s wait
    }

    ws.on('open', () => {
        logger.success('Bybit WebSocket connected! Subscribing to stock/gold streams...');
        reconnectionState.bybit.retries = 0;
        
        // Subscribe to configured symbols
        const topics = bybitSymbols.map(({ sym }) => `kline.${intervalCode}.${sym}`);
        ws.send(JSON.stringify({ op: 'subscribe', args: topics }));

        // Start sending required ping frames every 20s
        pingInterval = setInterval(() => {
            if (ws.readyState === WebSocket.OPEN) {
                ws.send(JSON.stringify({ op: 'ping' }));
            }
        }, 20000);

        heartbeat();
    });

    ws.on('message', async (message) => {
        const data = JSON.parse(message);
        
        // Handle ping response (pong)
        if (data.op === 'ping' || data.ret_msg === 'pong') {
            heartbeat();
            return;
        }

        if (!data.topic || !data.data) return;
        heartbeat();

        try {
            const topicParts = data.topic.split('.');
            const sym = topicParts[2];
            const klineArr = data.data;
            if (!klineArr || klineArr.length === 0) return;
            const kline = klineArr[0];

            const currentPrice = parseFloat(kline.close);
            const openPrice = parseFloat(kline.open);
            const changePercent = openPrice > 0 ? ((currentPrice - openPrice) / openPrice) * 100 : 0;
            const isClosed = kline.confirm === true;

            if (activeAssetsData[sym]) {
                activeAssetsData[sym].price = currentPrice;
                activeAssetsData[sym].change = changePercent;
            }

            if (isClosed) {
                const target = bybitSymbols.find(x => x.sym === sym);
                const category = target ? target.category : 'Stock';
                logger.info(`Bybit candle closed for ${sym} [${timeframe}]. Running indicator...`);
                setTimeout(() => evaluateSymbol(sym, timeframe, true, 'BYBIT', category), 2000);
            }
        } catch (e) {
            logger.error(`Error processing Bybit WS message: ${e.message}`);
        }
    });

    ws.on('error', (err) => {
        logger.error(`Bybit WebSocket error: ${err.message || err}`);
    });

    ws.on('close', () => {
        clearInterval(pingInterval);
        clearTimeout(pingTimeout);
        if (isShuttingDown) return;

        const delay = getBackoffDelay(reconnectionState.bybit.retries);
        reconnectionState.bybit.retries++;
        logger.warning(`Bybit WebSocket closed. Reconnecting in ${delay / 1000}s...`);

        reconnectionState.bybit.timer = setTimeout(() => {
            connectBybitWS(bybitSymbols, timeframe);
        }, delay);
    });
}

function toBybitInterval(tf) {
    const map = {
        "1m": "1", "3m": "3", "5m": "5", "15m": "15", "30m": "30",
        "1h": "60", "2h": "120", "4h": "240", "6h": "360", "8h": "480",
        "12h": "720", "1d": "D", "3d": "D", "1w": "W", "1M": "M"
    };
    return map[tf] || "15";
}

module.exports = {
    connectBinanceWS,
    connectBybitWS,
    cleanupSockets
};
