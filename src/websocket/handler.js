const logger = require('../utils/logger');
const clients = require('./clients');
const db = require('../db/queries');
const soapClient = require('../soap/client');

/**
 * Обработка WebSocket-соединения
 */
async function handleConnection(ws, req) {
    // 1. Извлекаем userId из URL
    const url = new URL(req.url, `http://${req.headers.host}`);
    const userId = parseInt(url.searchParams.get('userId'));
    
    // 2. Проверяем userId
    if (!userId || isNaN(userId)) {
        ws.send(JSON.stringify({ type: 'error', message: 'Не указан userId' }));
        ws.close();
        return;
    }

    // 3. Проверяем пользователя в БД
    try {
        const user = await db.getUserById(userId);
        if (!user) {
            ws.send(JSON.stringify({ type: 'error', message: 'Пользователь не найден' }));
            ws.close();
            return;
        }
        logger.info(`Пользователь ${user.username} (ID: ${userId}) подключился`);
    } catch (error) {
        logger.error('Ошибка проверки пользователя:', error);
        ws.close();
        return;
    }

    // 4. Если пользователь уже онлайн - закрываем старое соединение
    if (clients.isOnline(userId)) {
        const oldWs = clients.getClient(userId);
        if (oldWs) {
            oldWs.send(JSON.stringify({ type: 'system', message: 'Новое подключение' }));
            oldWs.close();
        }
        clients.removeClient(userId);
    }

    // 5. Добавляем клиента
    clients.addClient(userId, ws);
    await db.updateLastActive(userId);

    // 6. Приветственное сообщение
    ws.send(JSON.stringify({
        type: 'system',
        message: 'Подключение установлено',
        userId: userId,
        onlineUsers: clients.getOnlineUsers()
    }));

    // 7. Отправляем недоставленные сообщения
    try {
        const undelivered = await db.getUndeliveredMessages(userId);
        for (const msg of undelivered) {
            ws.send(JSON.stringify({
                type: 'message',
                from: msg.from_user_id,
                fromUsername: msg.from_username,
                payload: msg.content,
                timestamp: msg.timestamp
            }));
            await db.markAsDelivered(msg.id);
        }
        if (undelivered.length > 0) {
            logger.info(`Отправлено ${undelivered.length} недоставленных сообщений`);
        }
    } catch (error) {
        logger.error('Ошибка отправки недоставленных:', error);
    }

    // 8. Обработка входящих сообщений
    ws.on('message', async (data) => {
        try {
            const message = JSON.parse(data.toString());
            
            switch (message.type) {
                case 'message':
                    await handlePrivateMessage(userId, message, ws);
                    break;
                case 'ping':
                    ws.send(JSON.stringify({ type: 'pong', timestamp: Date.now() }));
                    break;
                case 'get_history':
                    await handleGetHistory(userId, message, ws);
                    break;
                default:
                    ws.send(JSON.stringify({ type: 'error', message: 'Неизвестный тип' }));
            }
        } catch (error) {
            logger.error('Ошибка обработки сообщения:', error);
        }
    });

    // 9. Закрытие соединения
    ws.on('close', () => {
        clients.removeClient(userId);
    });

    ws.on('error', (error) => {
        logger.error(`Ошибка клиента ${userId}:`, error);
    });
}

/**
 * Обработка личного сообщения
 */
async function handlePrivateMessage(senderId, message, ws) {
    const receiverId = parseInt(message.to);
    const content = message.payload || message.content || '';
    
    // Валидация
    if (!receiverId || isNaN(receiverId)) {
        ws.send(JSON.stringify({ type: 'error', message: 'Не указан получатель' }));
        return;
    }
    if (!content || content.length === 0) {
        ws.send(JSON.stringify({ type: 'error', message: 'Пустое сообщение' }));
        return;
    }
    if (content.length > 10000) {
        ws.send(JSON.stringify({ type: 'error', message: 'Слишком длинное сообщение' }));
        return;
    }

    try {
        // Проверяем получателя
        const receiver = await db.getUserById(receiverId);
        if (!receiver) {
            ws.send(JSON.stringify({ type: 'error', message: 'Получатель не найден' }));
            return;
        }

        // Сохраняем в БД
        const savedMessage = await db.saveMessage(senderId, receiverId, content);
        logger.info(`Сообщение ${savedMessage.id} сохранено`);

        // Формируем данные для отправки
        const messageData = {
            type: 'message',
            from: senderId,
            payload: content,
            timestamp: savedMessage.timestamp
        };

        // Отправляем получателю, если онлайн
        let delivered = false;
        if (clients.isOnline(receiverId)) {
            delivered = clients.sendToClient(receiverId, messageData);
            if (delivered) {
                await db.markAsDelivered(savedMessage.id);
                logger.info(`Сообщение доставлено ${receiverId}`);
            }
        }

        // Подтверждение отправителю
        ws.send(JSON.stringify({
            type: 'delivery_status',
            messageId: savedMessage.id,
            to: receiverId,
            delivered: delivered
        }));

        // Отправляем в SOAP (асинхронно)
        soapClient.sendToSoap(senderId, receiverId, content, savedMessage.timestamp)
            .then(() => db.markSoapSent(savedMessage.id))
            .catch(error => logger.error('SOAP ошибка:', error));

    } catch (error) {
        logger.error('Ошибка отправки:', error);
        ws.send(JSON.stringify({ type: 'error', message: 'Ошибка сервера' }));
    }
}

/**
 * Обработка запроса истории
 */
async function handleGetHistory(userId, message, ws) {
    const otherUserId = parseInt(message.with);
    const limit = parseInt(message.limit) || 50;
    
    if (!otherUserId || isNaN(otherUserId)) {
        ws.send(JSON.stringify({ type: 'error', message: 'Не указан собеседник' }));
        return;
    }

    try {
        const history = await db.getChatHistory(userId, otherUserId, limit);
        ws.send(JSON.stringify({
            type: 'history',
            with: otherUserId,
            messages: history
        }));
    } catch (error) {
        logger.error('Ошибка истории:', error);
        ws.send(JSON.stringify({ type: 'error', message: 'Ошибка получения истории' }));
    }
}

module.exports = { handleConnection };