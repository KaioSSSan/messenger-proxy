/**
 * Нагрузочное тестирование WebSocket сервера
 * Запуск: npm run test:load
 */

const WebSocket = require('ws');
const { performance } = require('perf_hooks');

// ===== НАСТРОЙКИ ТЕСТА =====
const CONFIG = {
    host: process.env.TEST_HOST || 'localhost',
    port: parseInt(process.env.TEST_PORT) || 8080,
    totalClients: 30,        // Количество клиентов
    messagesPerClient: 10,   // Сообщений от каждого клиента
    delayBetweenMessages: 50 // Задержка между сообщениями (мс)
};

// ===== СТАТИСТИКА =====
const stats = {
    connected: 0,
    messagesSent: 0,
    messagesReceived: 0,
    errors: 0,
    startTime: null,
    endTime: null,
    latency: []
};

// ===== ЦВЕТА ДЛЯ ВЫВОДА =====
const colors = {
    reset: '\x1b[0m',
    green: '\x1b[32m',
    red: '\x1b[31m',
    yellow: '\x1b[33m',
    blue: '\x1b[34m',
    cyan: '\x1b[36m'
};

function log(message, color = colors.reset) {
    console.log(`${color}[${new Date().toISOString()}] ${message}${colors.reset}`);
}

/**
 * Создание WebSocket-клиента
 */
function createClient(userId) {
    return new Promise((resolve, reject) => {
        const ws = new WebSocket(`ws://${CONFIG.host}:${CONFIG.port}/ws?userId=${userId}`);
        const timeout = setTimeout(() => {
            ws.close();
            reject(new Error(`Таймаут подключения для пользователя ${userId}`));
        }, 5000);

        ws.on('open', () => {
            clearTimeout(timeout);
            stats.connected++;
            resolve(ws);
        });

        ws.on('error', (error) => {
            clearTimeout(timeout);
            stats.errors++;
            reject(error);
        });
    });
}

/**
 * Отправка сообщения
 */
function sendMessage(ws, toUserId, content) {
    return new Promise((resolve) => {
        const message = JSON.stringify({
            type: 'message',
            to: toUserId,
            payload: content
        });
        
        const startTime = performance.now();
        
        ws.send(message, (error) => {
            if (error) {
                stats.errors++;
                resolve(false);
            } else {
                stats.messagesSent++;
                stats.latency.push(performance.now() - startTime);
                resolve(true);
            }
        });
    });
}

/**
 * Основной тест
 */
async function runLoadTest() {
    log('═══════════════════════════════════════════', colors.blue);
    log('🚀 ЗАПУСК НАГРУЗОЧНОГО ТЕСТИРОВАНИЯ', colors.blue);
    log('═══════════════════════════════════════════', colors.blue);
    log(`Клиентов: ${CONFIG.totalClients}`, colors.yellow);
    log(`Сообщений на клиента: ${CONFIG.messagesPerClient}`, colors.yellow);
    log(`Всего сообщений: ${CONFIG.totalClients * CONFIG.messagesPerClient}`, colors.yellow);
    log('═══════════════════════════════════════════', colors.blue);

    stats.startTime = new Date();

    // ===== 1. ПОДКЛЮЧЕНИЕ КЛИЕНТОВ =====
    log('📡 Подключение клиентов...', colors.yellow);
    const clients = [];
    const userIds = [];

    for (let i = 1; i <= CONFIG.totalClients; i++) {
        try {
            const ws = await createClient(i);
            clients.push(ws);
            userIds.push(i);
            process.stdout.write(`\rПодключено: ${i}/${CONFIG.totalClients}`);
        } catch (error) {
            log(`Ошибка подключения клиента ${i}: ${error.message}`, colors.red);
        }
    }
    console.log(); // Переход на новую строку

    log(`✅ Подключено: ${stats.connected}/${CONFIG.totalClients} клиентов`, colors.green);

    if (stats.connected < 2) {
        log('❌ Недостаточно клиентов для теста. Минимум 2.', colors.red);
        return;
    }

    // ===== 2. НАСТРОЙКА ОБРАБОТЧИКОВ =====
    const receivedMessages = {};
    clients.forEach((ws, index) => {
        const userId = userIds[index];
        receivedMessages[userId] = 0;

        ws.on('message', (data) => {
            try {
                const message = JSON.parse(data.toString());
                if (message.type === 'message') {
                    stats.messagesReceived++;
                    receivedMessages[userId] = (receivedMessages[userId] || 0) + 1;
                }
            } catch (error) {
                // Игнорируем ошибки парсинга
            }
        });

        ws.on('close', () => {
            log(`Клиент ${userId} отключился`, colors.yellow);
        });

        ws.on('error', (error) => {
            log(`Ошибка клиента ${userId}: ${error.message}`, colors.red);
        });
    });

    // Ждем инициализации
    await new Promise(resolve => setTimeout(resolve, 1000));

    // ===== 3. ОТПРАВКА СООБЩЕНИЙ =====
    log('📤 Отправка сообщений...', colors.yellow);
    let totalSent = 0;
    const sendStartTime = Date.now();

    for (let i = 0; i < clients.length; i++) {
        const sender = clients[i];
        const senderId = userIds[i];
        
        for (let j = 0; j < CONFIG.messagesPerClient; j++) {
            // Отправляем следующему пользователю (по кругу)
            const receiverId = userIds[(i + j + 1) % userIds.length];
            const content = `Сообщение ${j+1} от ${senderId} к ${receiverId} (${Date.now()})`;
            
            const sent = await sendMessage(sender, receiverId, content);
            if (sent) totalSent++;
            
            // Задержка между сообщениями
            if (j < CONFIG.messagesPerClient - 1) {
                await new Promise(resolve => setTimeout(resolve, CONFIG.delayBetweenMessages));
            }
        }
        
        process.stdout.write(`\rОтправлено: ${totalSent}/${CONFIG.totalClients * CONFIG.messagesPerClient}`);
    }
    console.log(); // Переход на новую строку

    stats.endTime = new Date();

    // ===== 4. ОЖИДАНИЕ ДОСТАВКИ =====
    log('⏳ Ожидание доставки сообщений...', colors.yellow);
    await new Promise(resolve => setTimeout(resolve, 3000));

    // ===== 5. ЗАКРЫТИЕ СОЕДИНЕНИЙ =====
    log('🔌 Закрытие соединений...', colors.yellow);
    clients.forEach(ws => {
        try {
            ws.close();
        } catch (error) {
            // Игнорируем ошибки закрытия
        }
    });

    // ===== 6. ВЫВОД РЕЗУЛЬТАТОВ =====
    log('═══════════════════════════════════════════', colors.blue);
    log('📊 РЕЗУЛЬТАТЫ ТЕСТИРОВАНИЯ', colors.blue);
    log('═══════════════════════════════════════════', colors.blue);
    
    const duration = (stats.endTime - stats.startTime) / 1000;
    log(`⏱️ Длительность: ${duration.toFixed(2)} секунд`, colors.yellow);
    log(`👥 Подключено клиентов: ${stats.connected}`, colors.yellow);
    log(`📤 Отправлено сообщений: ${stats.messagesSent}`, colors.yellow);
    log(`📥 Получено сообщений: ${stats.messagesReceived}`, colors.yellow);
    
    const deliveryRate = stats.messagesSent > 0 
        ? ((stats.messagesReceived / stats.messagesSent) * 100).toFixed(2)
        : 0;
    log(`📬 Доставлено: ${deliveryRate}%`, deliveryRate > 90 ? colors.green : colors.red);
    
    log(`❌ Ошибок: ${stats.errors}`, stats.errors > 0 ? colors.red : colors.green);

    // Статистика задержек
    if (stats.latency.length > 0) {
        const sorted = [...stats.latency].sort((a, b) => a - b);
        const avg = sorted.reduce((a, b) => a + b, 0) / sorted.length;
        const p50 = sorted[Math.floor(sorted.length * 0.5)];
        const p95 = sorted[Math.floor(sorted.length * 0.95)];
        const p99 = sorted[Math.floor(sorted.length * 0.99)];
        
        log('\n📊 Статистика задержек (мс):', colors.cyan);
        log(`   Средняя: ${avg.toFixed(2)} мс`, colors.cyan);
        log(`   Медиана (p50): ${p50.toFixed(2)} мс`, colors.cyan);
        log(`   p95: ${p95.toFixed(2)} мс`, colors.cyan);
        log(`   p99: ${p99.toFixed(2)} мс`, colors.cyan);
    }

    // Статистика по клиентам
    log('\n📋 Статистика по клиентам:', colors.cyan);
    for (const [userId, count] of Object.entries(receivedMessages)) {
        const status = count > 0 ? '✅' : '⚠️';
        log(`   ${status} Клиент ${userId}: ${count} сообщений получено`, colors.cyan);
    }

    log('═══════════════════════════════════════════', colors.blue);
    log('✅ ТЕСТ ЗАВЕРШЕН', colors.green);
    log('═══════════════════════════════════════════', colors.blue);
}

// Запуск теста
runLoadTest().catch(error => {
    log(`💥 Критическая ошибка: ${error.message}`, colors.red);
    console.error(error);
});