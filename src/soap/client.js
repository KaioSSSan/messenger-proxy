const soap = require('soap');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
require('dotenv').config();

const wsdlPath = path.join(__dirname, 'wsdl.xml');
const wsdlXml = fs.readFileSync(wsdlPath, 'utf8');
const soapUrl = process.env.SOAP_URL || 'http://localhost:8080/soap';

let soapClient = null;

/**
 * Создание SOAP-клиента
 */
async function getSoapClient() {
    if (soapClient) return soapClient;

    try {
        soapClient = await soap.createClientAsync(wsdlXml, {
            endpoint: soapUrl
        });
        logger.soap('SOAP-клиент создан');
        return soapClient;
    } catch (error) {
        logger.error('Ошибка создания SOAP-клиента:', error);
        throw error;
    }
}

/**
 * Отправка сообщения в SOAP
 */
async function sendToSoap(senderId, receiverId, content, timestamp) {
    try {
        const client = await getSoapClient();
        
        const args = {
            senderId: senderId,
            receiverId: receiverId,
            content: content,
            timestamp: timestamp || new Date().toISOString()
        };

        const [result] = await client.storeMessageAsync(args);
        
        logger.soap(`SOAP отправлен: ${result.status || 'OK'}`);
        return result;
    } catch (error) {
        logger.error('Ошибка SOAP:', error.message);
        return { status: 'error', message: error.message };
    }
}

/**
 * Проверка доступности SOAP
 */
async function checkSoapHealth() {
    try {
        // Просто проверяем, что WSDL доступен через HTTP
        const response = await fetch('http://localhost:' + (process.env.PORT || 8080) + '/wsdl?wsdl');
        if (response.ok) {
            console.log('[SOAP] WSDL доступен, SOAP-сервис работает');
            return true;
        }
        return false;
    } catch (error) {
        console.log('[SOAP] Ошибка проверки:', error.message);
        return false;
    }
}

module.exports = {
    getSoapClient,
    sendToSoap,
    checkSoapHealth
};