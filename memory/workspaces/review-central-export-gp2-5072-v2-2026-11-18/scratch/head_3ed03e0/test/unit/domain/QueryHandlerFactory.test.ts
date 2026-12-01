import { describe, it, expect, beforeEach } from 'vitest';
import QueryHandlerFactory from '../../../domain/QueryHandlerFactory';

describe('QueryHandlerFactory', () => {
    let factory: QueryHandlerFactory;
    let mainProcessMock: any;

    beforeEach(() => {
        factory = new QueryHandlerFactory();
        mainProcessMock = {
            getModel: () => ({ find: () => ({}) })
        };
    });

    describe('registerHandlers', () => {
        it('should register all query handlers', () => {
            // Act
            factory.registerHandlers(mainProcessMock);

            // Assert
            expect(factory.getHandler('GetAllCollectionDisbursementOrdersExportQuery')).toBeDefined();
            expect(factory.getHandler('GetPaymentBillExportAuxiliaryQuery')).toBeDefined();
            expect(factory.getHandler('GetAllNotificationSMSExportQuery')).toBeDefined();
            expect(factory.getHandler('GetAllPaymentBillExportQuery')).toBeDefined();
            expect(factory.getHandler('GetAllPaymentBillForCurrentMerchantExportQuery')).toBeDefined();
            expect(factory.getHandler('GetAllPaymentHistoryExportQuery')).toBeDefined();
            expect(factory.getHandler('GetAllRefundRequestExportQuery')).toBeDefined();
            expect(factory.getHandler('GetAllRefundRequestForCurrentMerchantExportQuery')).toBeDefined();
            expect(factory.getHandler('GetAllTransHisExportQuery')).toBeDefined();
            expect(factory.getHandler('GetAllExportJobsQuery')).toBeDefined();
            expect(factory.getHandler('GetAllPartnerDisbursementTransExportQuery')).toBeDefined();
        });
    });

    describe('getHandler', () => {
        it('should return undefined for unregistered query', () => {
            // Act
            const handler = factory.getHandler('NonExistentQuery');

            // Assert
            expect(handler).toBeUndefined();
        });

        it('should return handler after registration', () => {
            // Arrange
            factory.registerHandlers(mainProcessMock);

            // Act
            const handler = factory.getHandler('GetAllExportJobsQuery');

            // Assert
            expect(handler).toBeDefined();
            expect(handler).toHaveProperty('execute');
        });
    });
});
