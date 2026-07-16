/**
 * Скрипт для добавления тестовых данных в SQL Server
 * Запуск: npm run seed
 */

const logger = require('../src/utils/logger');
const { getPool, closePool } = require('../src/db/pool');
const { createUser, getUserByUsername } = require('../src/db/queries');

const testUsers = ['alice', 'bob', 'charlie', 'diana', 'eve'];

async function seed() {
    logger.info('🌱 Начало добавления тестовых данных...');
    
    try {
        // Проверяем подключение
        await getPool();
        logger.info('✅ Подключение к SQL Server установлено');

        for (const username of testUsers) {
            const existing = await getUserByUsername(username);
            if (existing) {
                logger.info(`ℹ️ Пользователь ${username} уже существует (ID: ${existing.id})`);
            } else {
                const user = await createUser(username);
                logger.info(`✅ Создан пользователь: ${username} (ID: ${user.id})`);
            }
        }

        logger.info('🎉 Тестовые данные успешно добавлены!');
        logger.info('📋 Список пользователей:');
        for (const username of testUsers) {
            const user = await getUserByUsername(username);
            if (user) {
                logger.info(`   - ${username} (ID: ${user.id})`);
            }
        }

    } catch (error) {
        logger.error('❌ Ошибка при добавлении тестовых данных:', error);
        process.exit(1);
    } finally {
        await closePool();
        process.exit(0);
    }
}

// Запуск
seed();