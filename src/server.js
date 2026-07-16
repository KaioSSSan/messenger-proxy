const express = require('express');
const http = require('http');
const WebSocket = require('ws');
const path = require('path');
require('dotenv').config();

const logger = require('./utils/logger');
const { handleConnection } = require('./websocket/handler');
const { setupSoapServer } = require('./soap/server');
const { checkSoapHealth } = require('./soap/client');
const { getPool } = require('./db/pool');

// ============================================
// 1. СОЗДАНИЕ ПРИЛОЖЕНИЯ
// ============================================
const app = express();
const server = http.createServer(app);

// ============================================
// 2. НАСТРОЙКА WEBSOCKET СЕРВЕРА
// ============================================
const wss = new WebSocket.Server({ 
    server,
    path: '/ws',
    maxPayload: 1024 * 1024 // 1MB
});

// ============================================
// 3. НАСТРОЙКА SOAP СЕРВЕРА
// ============================================
logger.info('📨 Настройка SOAP-сервера...');
try {
    setupSoapServer(app, '/soap');
    logger.info('✅ SOAP-сервер настроен');
} catch (error) {
    logger.error('❌ Ошибка настройки SOAP:', error.message);
}

// ============================================
// 4. HTTP ЭНДПОИНТЫ
// ============================================

/**
 * Главная страница
 */
app.get('/', (req, res) => {
    res.send(`
        <!DOCTYPE html>
        <html>
        <head>
            <title>🚀 Прокси-сервер мессенджера</title>
            <style>
                body { font-family: Arial, sans-serif; padding: 20px; max-width: 800px; margin: 0 auto; }
                h1 { color: #2c3e50; }
                .status { background: #27ae60; color: white; padding: 10px; border-radius: 5px; display: inline-block; }
                ul { list-style: none; padding: 0; }
                li { padding: 8px; border-bottom: 1px solid #eee; }
                li a { color: #3498db; text-decoration: none; }
                li a:hover { text-decoration: underline; }
                code { background: #f4f4f4; padding: 2px 6px; border-radius: 3px; font-size: 14px; }
                .test-users { background: #f8f9fa; padding: 15px; border-radius: 5px; margin: 10px 0; }
            </style>
        </head>
        <body>
            <h1>🚀 Прокси-сервер мессенджера</h1>
            <p class="status">✅ Сервер работает</p>
            <p>Время запуска: ${new Date().toISOString()}</p>
            
            <h2>📋 Доступные эндпоинты:</h2>
            <ul>
                <li><a href="/health">❤️ Health Check</a> - проверка статуса</li>
                <li><a href="/stats">📊 Статистика</a> - онлайн-пользователи</li>
                <li><a href="/wsdl?wsdl">📄 WSDL</a> - описание SOAP-сервиса</li>
                <li><a href="/soap">📨 SOAP</a> - SOAP-эндпоинт</li>
            </ul>
            
            <h2>🔌 Подключение через WebSocket:</h2>
            <p><code>ws://localhost:${process.env.PORT || 8080}/ws?userId=1</code></p>
            
            <div class="test-users">
                <h3>👥 Тестовые пользователи:</h3>
                <ul>
                    <li>alice (ID: 1)</li>
                    <li>bob (ID: 2)</li>
                    <li>charlie (ID: 3)</li>
                    <li>diana (ID: 4)</li>
                    <li>eve (ID: 5)</li>
                </ul>
            </div>
            
            <h2>📝 Пример подключения в браузере:</h2>
            <pre style="background:#f4f4f4;padding:15px;border-radius:5px;overflow:auto;">
const ws = new WebSocket('ws://localhost:${process.env.PORT || 8080}/ws?userId=1');

ws.onopen = () => {
    console.log('✅ Подключено!');
    ws.send(JSON.stringify({
        type: 'message',
        to: 2,
        payload: 'Привет, Боб!'
    }));
};

ws.onmessage = (event) => {
    console.log('📨 Получено:', JSON.parse(event.data));
};
            </pre>
        </body>
        </html>
    `);
});

/**
 * Health Check - проверка статуса сервера
 */
app.get('/health', (req, res) => {
    const online = require('./websocket/clients').getOnlineUsers();
    res.json({
        status: 'ok',
        uptime: process.uptime(),
        timestamp: new Date().toISOString(),
        connections: wss.clients.size,
        online: online.length,
        onlineUsers: online,
        version: '1.0.0'
    });
});

/**
 * WSDL - описание SOAP-сервиса
 */
app.get('/wsdl', (req, res) => {
    if (req.query.wsdl !== undefined) {
        try {
            res.setHeader('Content-Type', 'text/xml');
            res.sendFile(path.join(__dirname, 'soap', 'wsdl.xml'));
        } catch (error) {
            logger.error('Ошибка отправки WSDL:', error);
            res.status(500).json({ error: 'Ошибка загрузки WSDL' });
        }
    } else {
        res.json({
            message: 'SOAP сервис доступен',
            wsdl: '/wsdl?wsdl',
            soap: '/soap',
            methods: ['storeMessage']
        });
    }
});

/**
 * Статистика - информация об онлайн-пользователях
 */
app.get('/stats', (req, res) => {
    const online = require('./websocket/clients').getOnlineUsers();
    res.json({
        onlineUsers: online,
        onlineCount: online.length,
        totalConnections: wss.clients.size,
        timestamp: new Date().toISOString()
    });
});

/**
 * Проверка SOAP-сервиса
 */
app.get('/soap-status', async (req, res) => {
    try {
        const isAvailable = await checkSoapHealth();
        res.json({
            soap: isAvailable ? 'available' : 'unavailable',
            wsdl: 'http://localhost:' + (process.env.PORT || 8080) + '/wsdl?wsdl',
            endpoint: 'http://localhost:' + (process.env.PORT || 8080) + '/soap'
        });
    } catch (error) {
        res.status(500).json({
            soap: 'error',
            error: error.message
        });
    }
});

// ============================================
// 5. ОБРАБОТКА WEBSOCKET СОЕДИНЕНИЙ
// ============================================
wss.on('connection', (ws, req) => {
    logger.ws(`Новое подключение от ${req.socket.remoteAddress}`);
    handleConnection(ws, req);
});

wss.on('error', (error) => {
    logger.error('Ошибка WebSocket сервера:', error);
});

// ============================================
// 6. ЗАПУСК СЕРВЕРА
// ============================================
const PORT = process.env.PORT || 8080;
const HOST = process.env.HOST || 'localhost';

server.listen(PORT, HOST, async () => {
    logger.info('═══════════════════════════════════════════');
    logger.info('🚀 Прокси-сервер мессенджера');
    logger.info('═══════════════════════════════════════════');
    logger.info(`📡 Порт: ${PORT}`);
    logger.info(`🌐 Хост: ${HOST}`);
    logger.info(`🔌 WebSocket: ws://${HOST}:${PORT}/ws?userId=1`);
    logger.info(`📨 SOAP: http://${HOST}:${PORT}/soap`);
    logger.info(`📄 WSDL: http://${HOST}:${PORT}/wsdl?wsdl`);
    logger.info(`❤️ Health: http://${HOST}:${PORT}/health`);
    logger.info(`📊 Stats: http://${HOST}:${PORT}/stats`);
    logger.info(`🌐 Главная: http://${HOST}:${PORT}/`);
    logger.info('═══════════════════════════════════════════');

    // ===== ПРОВЕРКА БАЗЫ ДАННЫХ =====
    try {
        await getPool();
        logger.info('✅ База данных SQL Server: подключена');
    } catch (error) {
        logger.error('❌ База данных SQL Server: ОШИБКА');
        logger.error(`   ${error.message}`);
        logger.error('   Проверьте настройки в файле .env:');
        logger.error(`   DB_HOST=${process.env.DB_HOST || 'localhost'}`);
        logger.error(`   DB_USER=${process.env.DB_USER || 'sa'}`);
        logger.error(`   DB_NAME=${process.env.DB_NAME || 'messenger_db'}`);
        logger.error('   Убедитесь, что SQL Server запущен');
    }

    // ===== ПРОВЕРКА SOAP С ЗАДЕРЖКОЙ =====
    // Даем время на полный запуск SOAP-сервера
    setTimeout(async () => {
        try {
            logger.info('🔍 Проверка SOAP-сервиса...');
            const soapOk = await checkSoapHealth();
            
            if (soapOk) {
                logger.info('✅ SOAP: доступен');
                logger.info(`   WSDL: http://${HOST}:${PORT}/wsdl?wsdl`);
                logger.info(`   Endpoint: http://${HOST}:${PORT}/soap`);
            } else {
                logger.warn('⚠️ SOAP: НЕДОСТУПЕН');
                logger.warn('   Это не критично, основной функционал работает');
                logger.warn('   Для проверки WSDL откройте:');
                logger.warn(`   http://${HOST}:${PORT}/wsdl?wsdl`);
                logger.warn('   Для проверки SOAP используйте Postman или SoapUI');
            }
        } catch (error) {
            logger.error('❌ Ошибка проверки SOAP:', error.message);
        }
    }, 3000); // Ждем 3 секунды

    // ===== ИНФОРМАЦИЯ О ТЕСТОВЫХ ПОЛЬЗОВАТЕЛЯХ =====
    logger.info('═══════════════════════════════════════════');
    logger.info('👥 Тестовые пользователи:');
    logger.info('   1 - alice    2 - bob');
    logger.info('   3 - charlie  4 - diana');
    logger.info('   5 - eve');
    logger.info('═══════════════════════════════════════════');
    logger.info('💡 Подключитесь как: ws://localhost:' + PORT + '/ws?userId=1');
    logger.info('💡 Для теста отправьте сообщение:');
    logger.info('   {"type":"message","to":2,"payload":"Привет!"}');
    logger.info('═══════════════════════════════════════════');
});

// ============================================
// 7. ОБРАБОТКА ЗАВЕРШЕНИЯ (GRACEFUL SHUTDOWN)
// ============================================

/**
 * Корректное завершение работы
 */
async function gracefulShutdown(signal) {
    logger.info(`\n${signal} получен, завершение работы...`);
    
    // Закрываем все WebSocket соединения
    wss.clients.forEach((ws) => {
        try {
            ws.close(1000, 'Server shutting down');
        } catch (error) {
            // Игнорируем ошибки закрытия
        }
    });

    // Закрываем HTTP сервер
    server.close(() => {
        logger.info('HTTP сервер остановлен');
        
        // Закрываем соединение с БД
        const { closePool } = require('./db/pool');
        closePool().then(() => {
            logger.info('Соединение с БД закрыто');
            process.exit(0);
        }).catch(() => {
            process.exit(0);
        });
    });

    // Принудительное завершение через 5 секунд
    setTimeout(() => {
        logger.warn('Принудительное завершение...');
        process.exit(1);
    }, 5000);
}

// Обработка сигналов
process.on('SIGINT', () => gracefulShutdown('SIGINT'));
process.on('SIGTERM', () => gracefulShutdown('SIGTERM'));

// ============================================
// 8. ОБРАБОТКА ОШИБОК
// ============================================

/**
 * Необработанные исключения
 */
process.on('uncaughtException', (error) => {
    logger.error('💥 Необработанное исключение:');
    logger.error(error.stack || error.message);
    // Продолжаем работу, но логируем
});

/**
 * Необработанные rejections
 */
process.on('unhandledRejection', (reason, promise) => {
    logger.error('💥 Необработанный rejection:');
    logger.error(reason.stack || reason.message || reason);
    // Продолжаем работу, но логируем
});

// ============================================
// 9. ВЫВОД ПОМОЩИ ПРИ ЗАПУСКЕ
// ============================================

logger.info('📖 Для остановки сервера нажмите Ctrl+C');