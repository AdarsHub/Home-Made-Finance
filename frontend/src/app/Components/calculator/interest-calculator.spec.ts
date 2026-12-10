import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { InterestCalculator } from './interest-calculator';

describe('InterestCalculator', () => {
  let component: InterestCalculator;
  let fixture: ComponentFixture<InterestCalculator>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [InterestCalculator],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(InterestCalculator);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('calculates monthly, daily period, custom, and interest-free cases', () => {
    component.principal.set(10000);
    component.method.set('monthly');
    component.ratePercent.set(2);
    component.startDate.set('2026-01-10');
    component.asOfDate.set('2026-03-10');
    expect(component.preview().accumulatedInterest).toBe(400);
    expect(component.preview().expectedTotalPayable).toBe(10400);

    component.principal.set(20000);
    component.method.set('daily_period');
    component.periodDays.set(6);
    component.periodAmount.set(1000);
    component.startDate.set('2026-05-01');
    component.asOfDate.set('2026-05-07');
    expect(component.preview().accumulatedInterest).toBe(1000);

    component.method.set('custom');
    component.customRule.set('per_day');
    component.customAmount.set(100);
    component.asOfDate.set('2026-05-11');
    expect(component.preview().accumulatedInterest).toBe(1000);

    component.method.set('interest_free');
    expect(component.preview().accumulatedInterest).toBe(0);
  });
});
