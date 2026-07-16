const sql = require('mssql');
require('dotenv').config();

// Конфигурация подключения к SQL Server
const config = {
    user: process.env.DB_USER || 'sa',
    password: process.env.DB_PASSWORD || '',
    server: process.env.DB_HOST || 'localhost',
    port: parseInt(process.env.DB_PORT) || 1433,
    database: process.env.DB_NAME || 'messenger_db',
    options: {
        encrypt: false, // Для локальной разработки
        trustServerCertificate: true,
        enableArithAbort: true
    },
    pool: {
        max: 20,
        min: 0,
        idleTimeoutMillis: 30000
    }
};

// Создаем пул соединений
let pool = null;
let poolConnected = false;

/**
 * Получение пула соединений
 */
async function getPool() {
    if (poolConnected && pool) {
        return pool;
    }

    try {
        pool = await sql.connect(config);
        poolConnected = true;
        console.log('[DB] Подключено к SQL Server');
        return pool;
    } catch (error) {
        console.error('[DB] Ошибка подключения к SQL Server:', error.message);
        throw error;
    }
}

/**
 * Выполнение запроса
 */
async function query(sqlQuery, params = []) {
    const pool = await getPool();
    const request = pool.request();
    
    // Добавляем параметры
    params.forEach((param, index) => {
        request.input(`p${index}`, param);
    });
    
    // Заменяем ? на @p0, @p1, ...
    let preparedQuery = sqlQuery;
    let paramIndex = 0;
    while (preparedQuery.includes('?')) {
        preparedQuery = preparedQuery.replace('?', `@p${paramIndex}`);
        paramIndex++;
    }
    
    const result = await request.query(preparedQuery);
    return result;
}

/**
 * Закрытие соединения
 */
async function closePool() {
    if (pool) {
        await pool.close();
        pool = null;
        poolConnected = false;
        console.log('[DB] Соединение с SQL Server закрыто');
    }
}

module.exports = {
    getPool,
    query,
    closePool,
    sql
};