const soap = require('soap');
const fs = require('fs');
const path = require('path');
const logger = require('../utils/logger');
const { saveMessage, markSoapSent } = require('../db/queries');

const wsdlPath = path.join(__dirname, 'wsdl.xml');
const wsdlXml = fs.readFileSync(wsdlPath, 'utf8');

/**
 * Настройка SOAP-сервера
 */
function setupSoapServer(app, path = '/soap') {
    const service = {
        MessengerService: {
            MessengerPort: {
                storeMessage: function(args, callback) {
                    logger.soap('Получен SOAP-запрос');
                    
                    const { senderId, receiverId, content, timestamp } = args;
                    
                    saveMessage(senderId, receiverId, content)
                        .then(savedMessage => {
                            return markSoapSent(savedMessage.id).then(() => savedMessage);
                        })
                        .then(() => {
                            callback(null, {
                                status: 'success',
                                archiveId: `SOAP-${Date.now()}`
                            });
                        })
                        .catch(error => {
                            logger.error('Ошибка SOAP-сервера:', error);
                            callback({
                                status: 'error',
                                message: error.message
                            });
                        });
                }
            }
        }
    };

    soap.listen(app, path, service, wsdlXml);
    logger.soap(`SOAP-сервер запущен на ${path}`);
    logger.soap(`WSDL доступен: ${path}?wsdl`);
}

module.exports = {
    setupSoapServer,
    wsdlXml
};