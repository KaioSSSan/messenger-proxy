const db = require('./pool');
const logger = require('../utils/logger');

/**
 * Получение пользователя по ID
 */
async function getUserById(userId) {
    const result = await db.query(
        'SELECT id, username, created_at, last_active FROM users WHERE id = ?',
        [userId]
    );
    return result.recordset[0];
}

/**
 * Получение пользователя по имени
 */
async function getUserByUsername(username) {
    const result = await db.query(
        'SELECT id, username, created_at, last_active FROM users WHERE username = ?',
        [username]
    );
    return result.recordset[0];
}

/**
 * Создание пользователя
 */
async function createUser(username) {
    const result = await db.query(
        'INSERT INTO users (username) OUTPUT INSERTED.id, INSERTED.username, INSERTED.created_at VALUES (?)',
        [username]
    );
    return result.recordset[0];
}

/**
 * Обновление времени активности
 */
async function updateLastActive(userId) {
    await db.query(
        'UPDATE users SET last_active = GETDATE() WHERE id = ?',
        [userId]
    );
}

/**
 * Сохранение сообщения
 */
async function saveMessage(fromUserId, toUserId, content) {
    const result = await db.query(
        `INSERT INTO messages (from_user_id, to_user_id, content, timestamp, is_delivered) 
         OUTPUT INSERTED.id, INSERTED.from_user_id, INSERTED.to_user_id, 
                INSERTED.content, INSERTED.timestamp, INSERTED.is_delivered
         VALUES (?, ?, ?, GETDATE(), 0)`,
        [fromUserId, toUserId, content]
    );
    return result.recordset[0];
}

/**
 * Получение недоставленных сообщений
 */
async function getUndeliveredMessages(userId) {
    const result = await db.query(
        `SELECT m.id, m.from_user_id, m.to_user_id, m.content, m.timestamp,
                u.username as from_username
         FROM messages m
         INNER JOIN users u ON m.from_user_id = u.id
         WHERE m.to_user_id = ? AND m.is_delivered = 0
         ORDER BY m.timestamp ASC`,
        [userId]
    );
    return result.recordset;
}

/**
 * Отметка сообщения как доставленного
 */
async function markAsDelivered(messageId) {
    await db.query(
        'UPDATE messages SET is_delivered = 1 WHERE id = ?',
        [messageId]
    );
}

/**
 * Отметка сообщения как отправленного в SOAP
 */
async function markSoapSent(messageId) {
    await db.query(
        'UPDATE messages SET soap_sent = 1 WHERE id = ?',
        [messageId]
    );
}

/**
 * Получение истории чата
 */
async function getChatHistory(userId1, userId2, limit = 50) {
    const result = await db.query(
        `SELECT TOP (?) m.id, m.from_user_id, m.to_user_id, m.content, m.timestamp,
                u1.username as from_username, u2.username as to_username
         FROM messages m
         INNER JOIN users u1 ON m.from_user_id = u1.id
         INNER JOIN users u2 ON m.to_user_id = u2.id
         WHERE (m.from_user_id = ? AND m.to_user_id = ?)
            OR (m.from_user_id = ? AND m.to_user_id = ?)
         ORDER BY m.timestamp DESC`,
        [limit, userId1, userId2, userId2, userId1]
    );
    return result.recordset.reverse();
}

module.exports = {
    getUserById,
    getUserByUsername,
    createUser,
    updateLastActive,
    saveMessage,
    getUndeliveredMessages,
    markAsDelivered,
    markSoapSent,
    getChatHistory
};