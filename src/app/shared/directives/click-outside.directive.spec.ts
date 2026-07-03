import { Component } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ClickOutsideDirective } from './click-outside.directive';

@Component({
    standalone: true,
    imports: [ClickOutsideDirective],
    template: `
        <div class="container">
            <div class="target" (appClickOutside)="onClickOutside()">
                <span class="inside">Inside</span>
            </div>
            <div class="outside">Outside</div>
        </div>
    `
})
class TestHostComponent {
    clickedOutside = false;
    onClickOutside() {
        this.clickedOutside = true;
    }
}

describe('ClickOutsideDirective', () => {
    let fixture: ComponentFixture<TestHostComponent>;
    let component: TestHostComponent;

    beforeEach(async () => {
        await TestBed.configureTestingModule({
            imports: [TestHostComponent]
        }).compileComponents();

        fixture = TestBed.createComponent(TestHostComponent);
        component = fixture.componentInstance;
        fixture.detectChanges();
    });

    it('should create', () => {
        expect(component).toBeTruthy();
    });

    it('should emit when clicking outside the host element', () => {
        const outsideElement = fixture.nativeElement.querySelector('.outside');
        outsideElement.click();
        expect(component.clickedOutside).toBe(true);
    });

    it('should not emit when clicking inside the host element', () => {
        const insideElement = fixture.nativeElement.querySelector('.inside');
        insideElement.click();
        expect(component.clickedOutside).toBe(false);
    });

    it('should not emit when clicking the host element itself', () => {
        const targetElement = fixture.nativeElement.querySelector('.target');
        targetElement.click();
        expect(component.clickedOutside).toBe(false);
    });
});
