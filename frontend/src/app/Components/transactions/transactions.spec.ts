import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Transactions } from './transactions';

describe('Transactions', () => {
  let component: Transactions;
  let fixture: ComponentFixture<Transactions>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Transactions],
      providers: [provideRouter([])],
    }).compileComponents();

    fixture = TestBed.createComponent(Transactions);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('summarizes the sample transaction activity', () => {
    expect(component.transactions.length).toBe(5);
    expect(component.totalCollected).toBe(1063);
    expect(component.totalDisbursed).toBe(90000);
    expect(component.pendingCount).toBe(1);
  });

  it('filters sample transactions by status and text', () => {
    component.statusFilter = 'Pending';
    expect(component.filteredTransactions.map((transaction) => transaction.borrower)).toEqual([
      'Suresh Gupta',
    ]);

    component.statusFilter = 'All statuses';
    component.searchTerm = 'TXN-2045';
    expect(component.filteredTransactions.map((transaction) => transaction.type)).toEqual([
      'Loan disbursement',
    ]);
  });
});
