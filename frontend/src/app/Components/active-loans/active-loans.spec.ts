import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { LoanApiService } from '../../services/loan-api.service';
import { computeDynamicDueStatus } from '../../utils/loan-calculator.util';
import { ActiveLoans } from './active-loans';

describe('ActiveLoans', () => {
  let component: ActiveLoans;
  let fixture: ComponentFixture<ActiveLoans>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ActiveLoans],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(ActiveLoans);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads loans from backend and filters by status and search', () => {
    httpMock.expectOne('http://localhost:3000/api/loans').flush({
      count: 2,
      loans: [
        {
          id: 'l1',
          loanCode: 'LN-2026-0001',
          customerId: 'c1',
          customerName: 'Vijay Kumar',
          customerPhone: '9876543210',
          purpose: 'Business',
          principal: 20000,
          outstandingPrincipal: 20000,
          principalPaid: 0,
          interestPaid: 0,
          outstandingInterest: 1000,
          totalPayable: 21000,
          dailyInterest: 166.67,
          monthlyInterest: 5000,
          chargeableDays: 6,
          startDate: '2026-12-01',
          expectedRecoveryDate: '2026-12-07',
          lastInterestCalcDate: '2026-12-01',
          lastPaymentDate: null,
          nextDueDate: '2026-12-07',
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
          id: 'l2',
          loanCode: 'LN-2026-0002',
          customerId: 'c2',
          customerName: 'Aman Singh',
          customerPhone: '9111111111',
          purpose: 'Education',
          principal: 50000,
          outstandingPrincipal: 50000,
          principalPaid: 0,
          interestPaid: 0,
          outstandingInterest: 2000,
          totalPayable: 52000,
          dailyInterest: 33.33,
          monthlyInterest: 1000,
          chargeableDays: 60,
          startDate: '2026-10-01',
          expectedRecoveryDate: '2026-11-01',
          lastInterestCalcDate: '2026-10-01',
          lastPaymentDate: null,
          nextDueDate: '2026-11-01',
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

    expect(component.loans().length).toBe(2);
    expect(component.overdueCount()).toBe(1);

    component.statusFilter.set('overdue');
    expect(component.filteredLoans().map((l) => l.customerName)).toEqual(['Aman Singh']);
  });

  it('computes dynamic due-date row classes accurately across all thresholds', () => {
    httpMock.expectOne('http://localhost:3000/api/loans').flush({ count: 0, loans: [] });

    expect(
      computeDynamicDueStatus({
        status: 'active',
        expectedDueDate: '2026-12-15',
        outstandingInterest: 500,
        totalOutstanding: 20500,
        referenceDate: '2026-12-10',
      }).rowClass
    ).toBe('due-light-orange');

    expect(
      computeDynamicDueStatus({
        status: 'active',
        expectedDueDate: '2026-12-12',
        outstandingInterest: 500,
        totalOutstanding: 20500,
        referenceDate: '2026-12-10',
      }).rowClass
    ).toBe('due-bright-orange');

    expect(
      computeDynamicDueStatus({
        status: 'active',
        expectedDueDate: '2026-12-10',
        outstandingInterest: 500,
        totalOutstanding: 20500,
        referenceDate: '2026-12-10',
      }).rowClass
    ).toBe('due-red');

    expect(
      computeDynamicDueStatus({
        status: 'closed',
        expectedDueDate: '2026-12-01',
        outstandingInterest: 0,
        totalOutstanding: 0,
        referenceDate: '2026-12-10',
      }).rowClass
    ).toBe('due-paid');
  });

  it('sends idempotencyKey when marking interest paid or capitalizing interest', () => {
    httpMock.expectOne('http://localhost:3000/api/loans').flush({ count: 0, loans: [] });
    const api = TestBed.inject(LoanApiService);

    api
      .markInterestPaid('l1', { paymentDate: '2026-12-10', amountPaid: 1000 })
      .subscribe();
    const markReq = httpMock.expectOne('http://localhost:3000/api/loans/l1/interest/mark-paid');
    expect(markReq.request.body.idempotencyKey).toBeTruthy();
    markReq.flush({ message: 'ok', loan: {}, transaction: {} });

    api
      .capitalizeInterest('l1', { asOfDate: '2026-12-10', reason: 'Deferred' })
      .subscribe();
    const capReq = httpMock.expectOne('http://localhost:3000/api/loans/l1/interest/capitalize');
    expect(capReq.request.body.idempotencyKey).toBeTruthy();
    capReq.flush({ message: 'ok', loan: {}, transaction: {} });
  });
});
