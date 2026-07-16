/**
 * Логирование с цветами в консоли
 */

const colors = {
    reset: '\x1b[0m',
    red: '\x1b[31m',
    green: '\x1b[32m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m',
    magenta: '\x1b[35m'
};

const logger = {
    info: (...args) => {
        console.log(`${colors.green}[${new Date().toISOString()}] [INFO]${colors.reset}`, ...args);
    },
    error: (...args) => {
        console.error(`${colors.red}[${new Date().toISOString()}] [ERROR]${colors.reset}`, ...args);
    },
    warn: (...args) => {
        console.warn(`${colors.yellow}[${new Date().toISOString()}] [WARN]${colors.reset}`, ...args);
    },
    debug: (...args) => {
        if (process.env.DEBUG === 'true') {
            console.debug(`${colors.cyan}[${new Date().toISOString()}] [DEBUG]${colors.reset}`, ...args);
        }
    },
    ws: (...args) => {
        console.log(`${colors.blue}[WS]${colors.reset}`, ...args);
    },
    db: (...args) => {
        console.log(`${colors.magenta}[DB]${colors.reset}`, ...args);
    },
    soap: (...args) => {
        console.log(`${colors.yellow}[SOAP]${colors.reset}`, ...args);
    }
};

module.exports = logger;