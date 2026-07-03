import { TestBed } from '@angular/core/testing';
import { PLATFORM_ID } from '@angular/core';
import { ModalService, ModalConfig } from './modal.service';
import { DURATION_NORMAL } from '../utils/timing.constants';

describe('ModalService', () => {
    let service: ModalService;

    beforeEach(() => {
        vi.useFakeTimers();
        TestBed.configureTestingModule({
            providers: [
                { provide: PLATFORM_ID, useValue: 'browser' }
            ]
        });
        service = TestBed.inject(ModalService);
    });

    afterEach(() => {
        // Clean up any pending timers
        if (service.isOpen()) {
            service.close();
            vi.advanceTimersByTime(DURATION_NORMAL);
        }
        vi.useRealTimers();
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    describe('open()', () => {
        it('should set isOpen to true', () => {
            service.open({ title: 'Test Modal' });
            expect(service.isOpen()).toBe(true);
        });

        it('should set config', () => {
            const config: ModalConfig = { title: 'Test Modal', size: 'lg' };
            service.open(config);
            expect(service.config()?.title).toBe('Test Modal');
            expect(service.config()?.size).toBe('lg');
        });

        it('should reset success state', () => {
            service.open({ title: 'Test' });
            expect(service.showSuccess()).toBe(false);
            expect(service.successConfig()).toBeNull();
        });

        it('should set body overflow to hidden in browser', () => {
            service.open({ title: 'Test' });
            expect(document.body.style.overflow).toBe('hidden');
        });

        it('should reset isClosing', () => {
            service.open({ title: 'Test' });
            expect(service.isClosing()).toBe(false);
        });
    });

    describe('close()', () => {
        it('should set isClosing to true immediately', () => {
            service.open({ title: 'Test' });
            service.close();
            expect(service.isClosing()).toBe(true);
        });

        it('should set isOpen to false after animation delay', () => {
            service.open({ title: 'Test' });
            service.close();
            expect(service.isOpen()).toBe(true);
            vi.advanceTimersByTime(DURATION_NORMAL);
            expect(service.isOpen()).toBe(false);
        });

        it('should call onClose callback', () => {
            const onClose = vi.fn();
            service.open({ title: 'Test', onClose });
            service.close();
            vi.advanceTimersByTime(DURATION_NORMAL);
            expect(onClose).toHaveBeenCalled();
        });

        it('should restore body overflow', () => {
            service.open({ title: 'Test' });
            service.close();
            vi.advanceTimersByTime(DURATION_NORMAL);
            expect(document.body.style.overflow).toBe('');
        });

        it('should reset config to null', () => {
            service.open({ title: 'Test' });
            service.close();
            vi.advanceTimersByTime(DURATION_NORMAL);
            expect(service.config()).toBeNull();
        });

        it('should reset success state', () => {
            service.open({ title: 'Test' });
            service.transformToSuccess({ title: 'Done', message: 'OK' });
            service.close();
            vi.advanceTimersByTime(DURATION_NORMAL);
            expect(service.showSuccess()).toBe(false);
            expect(service.successConfig()).toBeNull();
        });
    });

    describe('transformToSuccess()', () => {
        it('should set success state', () => {
            service.open({ title: 'Test' });
            service.transformToSuccess({
                title: 'Success!',
                message: 'Operation completed'
            });
            expect(service.showSuccess()).toBe(true);
            expect(service.successConfig()?.title).toBe('Success!');
            expect(service.successConfig()?.message).toBe('Operation completed');
        });

        it('should call onDismiss when closing after success', () => {
            const onDismiss = vi.fn();
            service.open({ title: 'Test' });
            service.transformToSuccess({
                title: 'Done',
                message: 'OK',
                onDismiss
            });
            service.close();
            vi.advanceTimersByTime(DURATION_NORMAL);
            expect(onDismiss).toHaveBeenCalled();
        });
    });
});
