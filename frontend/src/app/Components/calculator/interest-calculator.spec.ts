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

  it('returns 0 daily and accumulated interest when dates are empty/incomplete or chargeableDays is 0, and pro-rates 65 days accurately', () => {
    component.principal.set(20000);
    component.method.set('monthly');
    component.ratePercent.set(2);

    // 11-10-2026 to 15-12-2026 => 65 days (2 mo + 4 d): 12.90/day, 851.61 accrued
    component.startDate.set('2026-10-11');
    component.asOfDate.set('2026-12-15');
    expect(component.preview().chargeableDays).toBe(65);
    expect(component.preview().dailyInterest).toBe(12.9);
    expect(component.preview().accumulatedInterest).toBe(851.61);

    // Incomplete / empty date must return ₹0.00 daily interest (not ₹400)
    component.asOfDate.set('');
    expect(component.preview().chargeableDays).toBe(0);
    expect(component.preview().dailyInterest).toBe(0);
    expect(component.preview().accumulatedInterest).toBe(0);

    // Same date (0 chargeable days) must also return ₹0.00 daily interest
    component.asOfDate.set('2026-10-11');
    expect(component.preview().chargeableDays).toBe(0);
    expect(component.preview().dailyInterest).toBe(0);
    expect(component.preview().accumulatedInterest).toBe(0);
  });
});
