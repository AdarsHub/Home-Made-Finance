import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { PaymentCollectionComponent } from './payment-collection';

describe('PaymentCollectionComponent', () => {
  let fixture: ComponentFixture<PaymentCollectionComponent>;
  let component: PaymentCollectionComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [PaymentCollectionComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({ loanId: 'l1' }),
              queryParamMap: convertToParamMap({}),
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(PaymentCollectionComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('previews payment breakdown and records payment with receipt view', () => {
    httpMock.expectOne('http://localhost:3000/api/customers').flush({ count: 0, customers: [] });
    httpMock.expectOne('http://localhost:3000/api/loans').flush({
      count: 1,
      loans: [
        {
          id: 'l1',
          loanCode: 'LN-2026-0001',
          customerId: 'c1',
          customerName: 'Vijay Kumar',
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
            collectionMode: 'partial_anytime',
            interestMandatory: false,
            allowPrincipalInstallments: true,
            defaultAllocation: 'interest_first',
          },
          notes: '',
          createdAt: '',
        },
      ],
    });

    const previewReq = httpMock.expectOne('http://localhost:3000/api/loans/l1/payments/preview');
    previewReq.flush({
      preview: {
        paymentDate: '2026-12-07',
        chargeableDays: 6,
        calculatedNewInterest: 1000,
        previousSnapshotInterest: 0,
        calculatedTotalInterestDue: 1000,
        adjustedInterest: 1000,
        discount: 0,
        additionalCharge: 0,
        roundingDelta: 0,
        finalInterestDue: 1000,
        outstandingPrincipalBefore: 20000,
        totalPayableBeforePayment: 21000,
        amountPaid: 5000,
        allocationMode: 'interest_first',
        interestAllocated: 1000,
        principalAllocated: 4000,
        outstandingPrincipalAfter: 16000,
        outstandingInterestAfter: 0,
        totalOutstandingAfter: 16000,
        nextStatus: 'active',
        nextDueDate: '2026-12-07',
        hasAdminAdjustment: false,
      },
    });
    fixture.detectChanges();

    component.amountPaid.set(5000);
    component.confirmPayment();
    const payReq = httpMock.expectOne('http://localhost:3000/api/loans/l1/payments');
    expect(payReq.request.method).toBe('POST');
    payReq.flush({
      message: 'Payment recorded successfully.',
      loan: { ...component.selectedLoan()!, outstandingPrincipal: 16000, totalPayable: 16000 },
      transaction: {
        id: 'tx1',
        receiptNumber: 'RCPT-2026-9999',
        loanId: 'l1',
        loanCode: 'LN-2026-0001',
        customerId: 'c1',
        type: 'repayment',
        paymentDate: '2026-12-07',
        calculatedInterest: 1000,
        adjustedInterest: 1000,
        discount: 0,
        additionalCharge: 0,
        roundingDelta: 0,
        finalInterestPayable: 1000,
        amountPaid: 5000,
        allocationMode: 'interest_first',
        interestAllocated: 1000,
        principalAllocated: 4000,
        outstandingPrincipalAfter: 16000,
        outstandingInterestAfter: 0,
        adjustmentReason: '',
        adminName: 'Admin',
        adminEmail: 'admin@test.com',
        notes: '',
        createdAt: '',
      },
      risk: {
        riskLevel: 'normal',
        activeLoanCount: 1,
        totalActiveOutstandingPrincipal: 16000,
        totalActiveOutstandingPrincipalPaise: 1600000,
        threshold: 150000,
        excessAmount: 0,
        bannerMessage: null,
      },
    });
    fixture.detectChanges();

    expect(fixture.nativeElement.textContent).toContain('RCPT-2026-9999');
  });
});

describe('PaymentCollectionComponent queryParam prefill', () => {
  it('pre-selects borrower and first active loan when navigated with ?customerId=', async () => {
    await TestBed.configureTestingModule({
      imports: [PaymentCollectionComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: {
            snapshot: {
              paramMap: convertToParamMap({}),
              queryParamMap: convertToParamMap({ customerId: 'c-pref' }),
            },
          },
        },
      ],
    }).compileComponents();

    const localHttp = TestBed.inject(HttpTestingController);
    const localFixture = TestBed.createComponent(PaymentCollectionComponent);
    const localComp = localFixture.componentInstance;
    localFixture.detectChanges();

    localHttp.expectOne('http://localhost:3000/api/customers').flush({ count: 0, customers: [] });
    localHttp.expectOne('http://localhost:3000/api/loans').flush({
      count: 1,
      loans: [
        {
          id: 'l-pref',
          loanCode: 'LN-PREF-1',
          customerId: 'c-pref',
          purpose: 'Shop',
          principal: 10000,
          outstandingPrincipal: 10000,
          principalPaid: 0,
          interestPaid: 0,
          outstandingInterest: 200,
          totalPayable: 10200,
          dailyInterest: 6.67,
          monthlyInterest: 200,
          chargeableDays: 30,
          startDate: '2026-11-15',
          expectedRecoveryDate: null,
          lastInterestCalcDate: '2026-11-15',
          lastPaymentDate: null,
          nextDueDate: '2026-12-15',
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
      ],
    });

    localHttp.expectOne('http://localhost:3000/api/loans/l-pref/payments/preview').flush({
      preview: {
        paymentDate: '2026-12-15',
        chargeableDays: 30,
        calculatedNewInterest: 200,
        previousSnapshotInterest: 0,
        calculatedTotalInterestDue: 200,
        adjustedInterest: 200,
        discount: 0,
        additionalCharge: 0,
        roundingDelta: 0,
        finalInterestDue: 200,
        outstandingPrincipalBefore: 10000,
        totalPayableBeforePayment: 10200,
        amountPaid: 10200,
        allocationMode: 'interest_first',
        interestAllocated: 200,
        principalAllocated: 10000,
        outstandingPrincipalAfter: 0,
        outstandingInterestAfter: 0,
        totalOutstandingAfter: 0,
        nextStatus: 'closed',
        nextDueDate: null,
        hasAdminAdjustment: false,
      },
    });

    expect(localComp.selectedCustomerId()).toBe('c-pref');
    expect(localComp.selectedLoanId()).toBe('l-pref');
    localHttp.verify();
  });
});
