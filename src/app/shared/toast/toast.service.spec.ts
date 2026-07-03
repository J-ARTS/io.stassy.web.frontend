import { TestBed } from '@angular/core/testing';
import { ToastService } from './toast.service';
import {
    TOAST_DURATION_SUCCESS,
    TOAST_DURATION_ERROR,
    TOAST_DURATION_WARNING,
    TOAST_DURATION_DEFAULT
} from '../utils/timing.constants';

describe('ToastService', () => {
    let service: ToastService;

    beforeEach(() => {
        vi.useFakeTimers();
        TestBed.configureTestingModule({});
        service = TestBed.inject(ToastService);
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('should be created', () => {
        expect(service).toBeTruthy();
    });

    describe('success()', () => {
        it('should add a success toast', () => {
            service.success('Test message');
            expect(service.toasts().length).toBe(1);
            expect(service.toasts()[0].type).toBe('success');
            expect(service.toasts()[0].message).toBe('Test message');
        });

        it('should auto-dismiss after success duration', () => {
            service.success('Test message');
            expect(service.toasts().length).toBe(1);
            vi.advanceTimersByTime(TOAST_DURATION_SUCCESS);
            expect(service.toasts().length).toBe(0);
        });
    });

    describe('error()', () => {
        it('should add an error toast', () => {
            service.error('Error message');
            expect(service.toasts()[0].type).toBe('error');
        });

        it('should use error duration', () => {
            service.error('Error message');
            vi.advanceTimersByTime(TOAST_DURATION_ERROR - 100);
            expect(service.toasts().length).toBe(1);
            vi.advanceTimersByTime(100);
            expect(service.toasts().length).toBe(0);
        });
    });

    describe('warning()', () => {
        it('should add a warning toast', () => {
            service.warning('Warning message');
            expect(service.toasts()[0].type).toBe('warning');
        });

        it('should use warning duration', () => {
            service.warning('Warning message');
            vi.advanceTimersByTime(TOAST_DURATION_WARNING - 100);
            expect(service.toasts().length).toBe(1);
            vi.advanceTimersByTime(100);
            expect(service.toasts().length).toBe(0);
        });
    });

    describe('info()', () => {
        it('should add an info toast', () => {
            service.info('Info message');
            expect(service.toasts()[0].type).toBe('info');
        });

        it('should use default duration', () => {
            service.info('Info message');
            vi.advanceTimersByTime(TOAST_DURATION_DEFAULT - 100);
            expect(service.toasts().length).toBe(1);
            vi.advanceTimersByTime(100);
            expect(service.toasts().length).toBe(0);
        });
    });

    describe('hasToasts()', () => {
        it('should return false when empty', () => {
            expect(service.hasToasts()).toBe(false);
        });

        it('should return true when toasts exist', () => {
            service.info('Test');
            expect(service.hasToasts()).toBe(true);
        });
    });

    describe('dismiss()', () => {
        it('should remove specific toast by id', () => {
            service.success('First', 0);
            service.error('Second', 0);
            const toasts = service.toasts();
            expect(toasts.length).toBe(2);

            service.dismiss(toasts[0].id);
            expect(service.toasts().length).toBe(1);
            expect(service.toasts()[0].message).toBe('Second');
        });
    });

    describe('clearAll()', () => {
        it('should remove all toasts', () => {
            service.success('First', 0);
            service.error('Second', 0);
            service.warning('Third', 0);

            service.clearAll();
            expect(service.toasts().length).toBe(0);
            expect(service.hasToasts()).toBe(false);
        });
    });

    describe('custom duration', () => {
        it('should allow custom duration', () => {
            service.success('Custom', 1000);
            vi.advanceTimersByTime(999);
            expect(service.toasts().length).toBe(1);
            vi.advanceTimersByTime(1);
            expect(service.toasts().length).toBe(0);
        });

        it('should not auto-dismiss with duration 0', () => {
            service.success('Persistent', 0);
            vi.advanceTimersByTime(10000);
            expect(service.toasts().length).toBe(1);
        });
    });

    describe('multiple toasts', () => {
        it('should support multiple simultaneous toasts', () => {
            service.success('First', 0);
            service.error('Second', 0);
            service.info('Third', 0);
            expect(service.toasts().length).toBe(3);
        });

        it('should assign unique ids', () => {
            service.success('First', 0);
            service.success('Second', 0);
            const ids = service.toasts().map(t => t.id);
            expect(ids[0]).not.toBe(ids[1]);
        });
    });
});
