import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, convertToParamMap, provideRouter } from '@angular/router';
import { CustomerDetailComponent } from './customer-detail';

describe('CustomerDetailComponent', () => {
  let fixture: ComponentFixture<CustomerDetailComponent>;
  let component: CustomerDetailComponent;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [CustomerDetailComponent],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: ActivatedRoute,
          useValue: { snapshot: { paramMap: convertToParamMap({ id: 'c1' }) } },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(CustomerDetailComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('displays high-risk banner, independent loans, and payment receipt', () => {
    const req = httpMock.expectOne('http://localhost:3000/api/customers/c1');
    req.flush({
      customer: {
        id: 'c1',
        customerCode: 'CUST-2026-0001',
        name: 'Customer A',
        phone: '9876543210',
        alternatePhone: '',
        email: '',
        address: 'Hyderabad',
        notes: '',
        createdAt: '2026-12-01T00:00:00Z',
      },
      summary: {
        totalLoans: 2,
        activeLoansCount: 2,
        overdueLoansCount: 0,
        closedLoansCount: 0,
        totalPrincipalBorrowed: 165000,
        totalOutstandingPrincipal: 165000,
        totalInterestOutstanding: 2500,
        totalPaid: 0,
        totalCurrentPayable: 167500,
      },
      risk: {
        riskLevel: 'high_risk',
        activeLoanCount: 2,
        totalActiveOutstandingPrincipal: 165000,
        totalActiveOutstandingPrincipalPaise: 16500000,
        threshold: 150000,
        excessAmount: 15000,
        bannerMessage: 'HIGH RISK – CUSTOMER EXCEEDED ₹1,50,000 LIMIT',
      },
      loans: [
        {
          id: 'l1',
          loanCode: 'LN-2026-0001',
          customerId: 'c1',
          purpose: 'Business',
          principal: 100000,
          outstandingPrincipal: 100000,
          principalPaid: 0,
          interestPaid: 0,
          outstandingInterest: 2000,
          totalPayable: 102000,
          dailyInterest: 66.67,
          monthlyInterest: 2000,
          chargeableDays: 30,
          startDate: '2026-11-01',
          expectedRecoveryDate: '2027-01-01',
          lastInterestCalcDate: '2026-11-01',
          lastPaymentDate: null,
          nextDueDate: '2026-12-01',
          status: 'active',
          interestRuleLabel: '2% / month (Original principal)',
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
          createdAt: '2026-11-01T00:00:00Z',
        },
      ],
      dueEntries: [],
      transactions: [
        {
          id: 'tx1',
          receiptNumber: 'RCPT-2026-0001',
          loanId: 'l1',
          loanCode: 'LN-2026-0001',
          customerId: 'c1',
          type: 'disbursement',
          paymentDate: '2026-11-01',
          calculatedInterest: 0,
          adjustedInterest: 0,
          discount: 0,
          additionalCharge: 0,
          roundingDelta: 0,
          finalInterestPayable: 0,
          amountPaid: 100000,
          allocationMode: 'interest_first',
          interestAllocated: 0,
          principalAllocated: 100000,
          outstandingPrincipalAfter: 100000,
          outstandingInterestAfter: 0,
          adjustmentReason: '',
          adminName: 'Admin',
          adminEmail: 'admin@test.com',
          notes: '',
          createdAt: '2026-11-01T00:00:00Z',
        },
      ],
    });
    fixture.detectChanges();

    const text = fixture.nativeElement.textContent;
    expect(text).toContain('HIGH RISK – CUSTOMER EXCEEDED ₹1,50,000 LIMIT');
    expect(text).toContain('LN-2026-0001');

    component.openReceipt(component.data()!.transactions[0]);
    fixture.detectChanges();
    expect(fixture.nativeElement.textContent).toContain('RCPT-2026-0001');
  });
});
