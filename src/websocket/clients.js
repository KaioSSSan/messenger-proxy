const logger = require('../utils/logger');

// Хранилище активных клиентов: userId -> WebSocket
const clients = new Map();

/**
 * Добавление клиента
 */
function addClient(userId, ws) {
    clients.set(userId, ws);
    logger.ws(`Клиент ${userId} подключен (${clients.size} онлайн)`);
    broadcastStatus(userId, 'online');
}

/**
 * Удаление клиента
 */
function removeClient(userId) {
    const deleted = clients.delete(userId);
    if (deleted) {
        logger.ws(`Клиент ${userId} отключен (${clients.size} онлайн)`);
        broadcastStatus(userId, 'offline');
    }
    return deleted;
}

/**
 * Получение сокета клиента
 */
function getClient(userId) {
    return clients.get(userId);
}

/**
 * Проверка онлайн-статуса
 */
function isOnline(userId) {
    return clients.has(userId);
}

/**
 * Список всех онлайн-пользователей
 */
function getOnlineUsers() {
    return Array.from(clients.keys());
}

/**
 * Отправка сообщения клиенту
 */
function sendToClient(userId, data) {
    const ws = clients.get(userId);
    if (!ws || ws.readyState !== ws.OPEN) {
        return false;
    }
    try {
        ws.send(JSON.stringify(data));
        return true;
    } catch (error) {
        logger.error(`Ошибка отправки клиенту ${userId}:`, error);
        return false;
    }
}

/**
 * Рассылка статуса всем клиентам
 */
function broadcastStatus(userId, status) {
    const message = JSON.stringify({
        type: 'status',
        userId: userId,
        status: status
    });
    
    clients.forEach((ws) => {
        if (ws.readyState === ws.OPEN) {
            try {
                ws.send(message);
            } catch (error) {
                // Игнорируем ошибки отправки статуса
            }
        }
    });
}

module.exports = {
    addClient,
    removeClient,
    getClient,
    isOnline,
    getOnlineUsers,
    sendToClient,
    broadcastStatus
};