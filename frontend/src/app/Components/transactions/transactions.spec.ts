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

  it('supports filter chips, client-side pagination, and clearing filters', () => {
    const sample = Array.from({ length: 12 }, (_, idx) => ({
      id: `tx-${idx}`,
      receiptNumber: `RCPT-2026-${String(idx + 1).padStart(4, '0')}`,
      loanId: 'l1',
      loanCode: 'LN-2026-0001',
      customerId: 'c1',
      customerName: idx % 2 === 0 ? 'Adarsh' : 'Ravi',
      type: (idx % 3 === 0 ? 'disbursement' : 'repayment') as 'disbursement' | 'repayment',
      paymentMethod: idx % 2 === 0 ? 'cash' : 'upi',
      paymentDate: '2026-12-10',
      calculatedInterest: 0,
      adjustedInterest: 0,
      discount: 0,
      additionalCharge: 0,
      roundingDelta: 0,
      finalInterestPayable: 0,
      amountPaid: 1000 + idx,
      allocationMode: 'interest_first',
      interestAllocated: idx % 3 === 0 ? 0 : 1000,
      principalAllocated: idx % 3 === 0 ? 1000 : 0,
      outstandingPrincipalAfter: 10000,
      outstandingInterestAfter: 0,
      adjustmentReason: '',
      adminName: 'Admin',
      adminEmail: 'admin@test.com',
      notes: '',
      createdAt: '',
    }));

    httpMock.expectOne('http://localhost:3000/api/transactions').flush({
      count: sample.length,
      transactions: sample,
    });
    fixture.detectChanges();

    expect(component.totalPages()).toBe(2);
    expect(component.paginatedTransactions().length).toBe(10);
    expect(component.pageStartItem()).toBe(1);
    expect(component.pageEndItem()).toBe(10);

    component.nextPage();
    expect(component.safePageIndex()).toBe(1);
    expect(component.paginatedTransactions().length).toBe(2);
    expect(component.pageStartItem()).toBe(11);
    expect(component.pageEndItem()).toBe(12);

    component.toggleMethodChip('upi');
    expect(component.methodFilter()).toBe('upi');
    expect(component.filteredTransactions().length).toBe(6);
    expect(component.safePageIndex()).toBe(0);

    component.setTypeChip('disbursement');
    expect(component.typeFilter()).toBe('disbursement');
    expect(component.methodFilter()).toBe('all');
    expect(component.filteredTransactions().length).toBe(4);

    component.toggleMethodChip('upi');
    expect(component.filteredTransactions().length).toBe(2);

    component.clearFilters();
    expect(component.typeFilter()).toBe('all');
    expect(component.methodFilter()).toBe('all');
    expect(component.filteredTransactions().length).toBe(12);
  });
});
