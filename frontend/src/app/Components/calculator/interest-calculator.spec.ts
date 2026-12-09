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

  it('calculates simple interest and repayment estimates', () => {
    expect(component.estimatedInterest).toBe(6000);
    expect(component.totalRepayment).toBe(56000);
    expect(component.estimatedMonthlyPayment).toBeCloseTo(9333.33, 2);
  });

  it('uses the actual calendar term for daily and weekly rates', () => {
    component.startDate = '2026-01-01';
    component.rateFrequency = 'daily';
    expect(component.interestPeriods).toBe(181);

    component.rateFrequency = 'weekly';
    expect(component.interestPeriods).toBeCloseTo(181 / 7);
  });
});
