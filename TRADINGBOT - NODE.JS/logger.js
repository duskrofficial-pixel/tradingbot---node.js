/**
 * Production Logger — Color-coded console + daily file rotation.
 * Zero external dependencies. Uses only Node.js built-ins.
 */
const fs = require('fs');
const path = require('path');

const LOGS_DIR = path.join(__dirname, 'logs');

// Ensure logs directory exists
if (!fs.existsSync(LOGS_DIR)) {
    fs.mkdirSync(LOGS_DIR, { recursive: true });
}

// ANSI color codes
const COLORS = {
    reset:   '\x1b[0m',
    dim:     '\x1b[2m',
    red:     '\x1b[31m',
    green:   '\x1b[32m',
    yellow:  '\x1b[33m',
    blue:    '\x1b[34m',
    magenta: '\x1b[35m',
    cyan:    '\x1b[36m',
    white:   '\x1b[37m',
    bgRed:   '\x1b[41m',
    bgGreen: '\x1b[42m',
    bgYellow:'\x1b[43m',
    bgBlue:  '\x1b[44m',
    bgMagenta:'\x1b[45m',
    bold:    '\x1b[1m'
};

const LEVEL_CONFIG = {
    SYSTEM:  { color: COLORS.cyan,    icon: '⚙️ ', filePrefix: 'SYSTEM ' },
    INFO:    { color: COLORS.blue,    icon: 'ℹ️ ', filePrefix: 'INFO   ' },
    SUCCESS: { color: COLORS.green,   icon: '✅', filePrefix: 'SUCCESS' },
    WARNING: { color: COLORS.yellow,  icon: '⚠️ ', filePrefix: 'WARNING' },
    ERROR:   { color: COLORS.red,     icon: '❌', filePrefix: 'ERROR  ' },
    SIGNAL:  { color: COLORS.magenta, icon: '🎯', filePrefix: 'SIGNAL ' },
    DEBUG:   { color: COLORS.dim,     icon: '🔍', filePrefix: 'DEBUG  ' },
    HEALTH:  { color: COLORS.green,   icon: '💚', filePrefix: 'HEALTH ' }
};

// Log level filtering
const LEVEL_PRIORITY = { debug: 0, info: 1, warn: 2, error: 3 };
const LOG_TYPE_TO_PRIORITY = {
    DEBUG: 0, SYSTEM: 1, INFO: 1, SUCCESS: 1, HEALTH: 1,
    SIGNAL: 1, WARNING: 2, ERROR: 3
};

let currentLogLevel = 'info';
let currentLogDate = '';
let currentLogStream = null;

function setLogLevel(level) {
    currentLogLevel = level.toLowerCase();
}

/**
 * Get or rotate the file write stream for today's log file.
 */
function getLogStream() {
    const today = new Date().toISOString().slice(0, 10); // YYYY-MM-DD
    if (today !== currentLogDate) {
        // Close old stream
        if (currentLogStream) {
            try { currentLogStream.end(); } catch (e) { /* ignore */ }
        }
        currentLogDate = today;
        const logFile = path.join(LOGS_DIR, `bot-${today}.log`);
        currentLogStream = fs.createWriteStream(logFile, { flags: 'a' });
        currentLogStream.on('error', (err) => {
            console.error(`[LOGGER] Failed to write to log file: ${err.message}`);
        });
    }
    return currentLogStream;
}

/**
 * Main logging function — replaces the browser's writeLog().
 * @param {string} type - SYSTEM|INFO|SUCCESS|WARNING|ERROR|SIGNAL|DEBUG|HEALTH
 * @param {string} message - The log message
 */
function log(type, message) {
    const upperType = type.toUpperCase();
    const levelCfg = LEVEL_CONFIG[upperType] || LEVEL_CONFIG.INFO;

    // Filter by log level
    const msgPriority = LOG_TYPE_TO_PRIORITY[upperType] ?? 1;
    const minPriority = LEVEL_PRIORITY[currentLogLevel] ?? 1;
    if (msgPriority < minPriority) return;

    const now = new Date();
    const timeStr = now.toLocaleTimeString('en-US', { hour12: false });
    const fullTimestamp = now.toISOString();

    // Console output (colorized)
    const consoleMsg = `${COLORS.dim}[${timeStr}]${COLORS.reset} ${levelCfg.color}[${upperType}]${COLORS.reset} ${levelCfg.icon} ${message}`;
    console.log(consoleMsg);

    // File output (plain text, no ANSI codes)
    const fileLine = `[${fullTimestamp}] [${levelCfg.filePrefix}] ${message}\n`;
    try {
        const stream = getLogStream();
        if (stream && !stream.destroyed) {
            stream.write(fileLine);
        }
    } catch (e) {
        // Silently fail file logging — don't crash the bot
    }
}

// Convenience aliases
const logger = {
    system:  (msg) => log('SYSTEM', msg),
    info:    (msg) => log('INFO', msg),
    success: (msg) => log('SUCCESS', msg),
    warning: (msg) => log('WARNING', msg),
    warn:    (msg) => log('WARNING', msg),
    error:   (msg) => log('ERROR', msg),
    signal:  (msg) => log('SIGNAL', msg),
    debug:   (msg) => log('DEBUG', msg),
    health:  (msg) => log('HEALTH', msg),
    setLogLevel,
    log
};

module.exports = logger;
