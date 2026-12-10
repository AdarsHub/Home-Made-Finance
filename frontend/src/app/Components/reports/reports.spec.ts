import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Reports } from './reports';

describe('Reports', () => {
  let component: Reports;
  let fixture: ComponentFixture<Reports>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Reports],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Reports);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('summarizes live backend loans and highlights follow-ups dynamically', () => {
    httpMock.expectOne('http://localhost:3000/api/loans').flush({
      count: 3,
      loans: [
        {
          id: 'l1',
          loanCode: 'LN-1',
          customerId: 'c1',
          customerName: 'Asha',
          purpose: 'Home',
          principal: 100000,
          outstandingPrincipal: 50000,
          principalPaid: 50000,
          interestPaid: 2000,
          outstandingInterest: 500,
          totalPayable: 50500,
          totalOutstanding: 50500,
          dailyInterest: 33.33,
          monthlyInterest: 1000,
          chargeableDays: 15,
          startDate: '2026-11-01',
          expectedRecoveryDate: '2026-12-30',
          lastInterestCalcDate: '2026-11-01',
          lastPaymentDate: null,
          nextDueDate: '2026-12-30',
          expectedDueDate: '2026-12-30',
          dueStatusLabel: 'Upcoming',
          status: 'active',
          interestRuleLabel: '2% / month',
          interestConfig: {
            method: 'monthly',
            ratePercent: 2,
            periodDays: 1,
            periodAmount: 0,
            customRule: null,
            customAmount: 0,
            principalBasis: 'original_principal',
          },
          repaymentConfig: {
            collectionMode: 'mandatory_monthly',
            interestMandatory: true,
            allowPrincipalInstallments: true,
            defaultAllocation: 'interest_first',
          },
          notes: '',
          createdAt: '',
        },
        {
          id: 'l2',
          loanCode: 'LN-2',
          customerId: 'c2',
          customerName: 'Ravi',
          purpose: 'Shop',
          principal: 50000,
          outstandingPrincipal: 50000,
          principalPaid: 0,
          interestPaid: 0,
          outstandingInterest: 1000,
          totalPayable: 51000,
          totalOutstanding: 51000,
          dailyInterest: 166.67,
          monthlyInterest: 5000,
          chargeableDays: 6,
          startDate: '2026-12-01',
          expectedRecoveryDate: '2026-12-12',
          lastInterestCalcDate: '2026-12-01',
          lastPaymentDate: null,
          nextDueDate: '2026-12-12',
          expectedDueDate: '2026-12-12',
          dueStatusLabel: 'Due Soon',
          status: 'active',
          interestRuleLabel: '₹1,000 per 6 days',
          interestConfig: {
            method: 'daily_period',
            ratePercent: 0,
            periodDays: 6,
            periodAmount: 1000,
            customRule: null,
            customAmount: 0,
            principalBasis: 'original_principal',
          },
          repaymentConfig: {
            collectionMode: 'mandatory_periodic',
            interestMandatory: true,
            allowPrincipalInstallments: true,
            defaultAllocation: 'interest_first',
          },
          notes: '',
          createdAt: '',
        },
        {
          id: 'l3',
          loanCode: 'LN-3',
          customerId: 'c3',
          customerName: 'Kiran',
          purpose: 'Vehicle',
          principal: 40000,
          outstandingPrincipal: 40000,
          principalPaid: 0,
          interestPaid: 0,
          outstandingInterest: 2400,
          totalPayable: 42400,
          totalOutstanding: 42400,
          dailyInterest: 26.67,
          monthlyInterest: 800,
          chargeableDays: 90,
          startDate: '2026-09-01',
          expectedRecoveryDate: '2026-11-01',
          lastInterestCalcDate: '2026-09-01',
          lastPaymentDate: null,
          nextDueDate: '2026-11-01',
          expectedDueDate: '2026-11-01',
          dueStatusLabel: 'Overdue',
          status: 'overdue',
          interestRuleLabel: '2% / month',
          interestConfig: {
            method: 'monthly',
            ratePercent: 2,
            periodDays: 1,
            periodAmount: 0,
            customRule: null,
            customAmount: 0,
            principalBasis: 'original_principal',
          },
          repaymentConfig: {
            collectionMode: 'mandatory_monthly',
            interestMandatory: true,
            allowPrincipalInstallments: true,
            defaultAllocation: 'interest_first',
          },
          notes: '',
          createdAt: '',
        },
      ],
    });

    fixture.detectChanges();

    expect(component.totalPrincipal()).toBe(140000);
    expect(component.onTrackCount()).toBe(1);
    expect(component.dueSoonCount()).toBe(1);
    expect(component.overdueCount()).toBe(1);
    expect(component.averageProgress()).toBe(17);

    const items = (fixture.nativeElement as HTMLElement).querySelectorAll('.follow-up-item');
    expect(items).toHaveLength(2);
  });
});
