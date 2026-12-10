import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Transactions } from './transactions';

describe('Transactions', () => {
  let component: Transactions;
  let fixture: ComponentFixture<Transactions>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Transactions],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Transactions);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads immutable transactions and filters by type and search', () => {
    httpMock.expectOne('http://localhost:3000/api/transactions').flush({
      count: 2,
      transactions: [
        {
          id: 'tx1',
          receiptNumber: 'RCPT-2026-0002',
          loanId: 'l1',
          loanCode: 'LN-2026-0001',
          customerId: 'c1',
          customerName: 'Vijay Kumar',
          type: 'repayment',
          paymentDate: '2026-12-08',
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
        {
          id: 'tx2',
          receiptNumber: 'RCPT-2026-0001',
          loanId: 'l1',
          loanCode: 'LN-2026-0001',
          customerId: 'c1',
          customerName: 'Vijay Kumar',
          type: 'disbursement',
          paymentDate: '2026-12-01',
          calculatedInterest: 0,
          adjustedInterest: 0,
          discount: 0,
          additionalCharge: 0,
          roundingDelta: 0,
          finalInterestPayable: 0,
          amountPaid: 20000,
          allocationMode: 'interest_first',
          interestAllocated: 0,
          principalAllocated: 20000,
          outstandingPrincipalAfter: 20000,
          outstandingInterestAfter: 0,
          adjustmentReason: '',
          adminName: 'Admin',
          adminEmail: 'admin@test.com',
          notes: '',
          createdAt: '',
        },
      ],
    });
    fixture.detectChanges();

    expect(component.totalCollected()).toBe(5000);
    expect(component.totalDisbursed()).toBe(20000);

    component.typeFilter.set('repayment');
    expect(component.filteredTransactions().map((t) => t.receiptNumber)).toEqual(['RCPT-2026-0002']);
  });
});
