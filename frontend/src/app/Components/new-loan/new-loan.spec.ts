import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { NgForm } from '@angular/forms';
import { provideRouter } from '@angular/router';
import { NewLoan } from './new-loan';

describe('NewLoan', () => {
  let component: NewLoan;
  let fixture: ComponentFixture<NewLoan>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [NewLoan],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(NewLoan);
    component = fixture.componentInstance;
    fixture.detectChanges();
    httpMock.expectOne('http://localhost:3000/api/customers').flush({ count: 0, customers: [] });
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('computes live Case 1 monthly and Case 2 daily period previews', () => {
    component.principal.set(10000);
    component.method.set('monthly');
    component.ratePercent.set(2);
    component.startDate.set('2026-01-10');
    component.expectedRecoveryDate.set('2026-03-10');

    expect(component.preview().monthlyInterest).toBe(200);
    expect(component.preview().accumulatedInterest).toBe(400);
    expect(component.preview().finalPayable).toBe(10400);

    component.principal.set(20000);
    component.onMethodChange('daily_period');
    component.periodDays.set(6);
    component.periodAmount.set(1000);
    component.startDate.set('2026-05-01');
    component.expectedRecoveryDate.set('2026-05-08'); // 7 days

    expect(component.preview().dailyInterest).toBe(166.67);
    expect(component.preview().accumulatedInterest).toBe(1166.67);
  });

  it('shows projected high-risk warning without blocking loan creation', () => {
    component.customers.set([
      {
        id: 'c1',
        customerCode: 'CUST-1',
        name: 'High Risk Cust',
        phone: '9876543210',
        address: 'Hyd',
        createdAt: '',
        summary: {
          totalLoans: 1,
          activeLoansCount: 1,
          overdueLoansCount: 0,
          closedLoansCount: 0,
          totalPrincipalBorrowed: 140000,
          totalOutstandingPrincipal: 140000,
          totalInterestOutstanding: 0,
          totalPaid: 0,
          totalCurrentPayable: 140000,
        },
        risk: {
          riskLevel: 'warning',
          activeLoanCount: 1,
          totalActiveOutstandingPrincipal: 140000,
          totalActiveOutstandingPrincipalPaise: 14000000,
          threshold: 150000,
          excessAmount: 0,
          bannerMessage: 'WARNING',
        },
      },
    ]);
    component.customerId.set('c1');
    component.principal.set(25000);
    fixture.detectChanges();

    expect(component.projectedRiskLevel()).toBe('high_risk');
    expect(fixture.nativeElement.textContent).toContain('HIGH RISK – CUSTOMER EXCEEDED ₹1,50,000 LIMIT');

    const fakeForm = { control: { markAllAsTouched: () => {} } } as unknown as NgForm;
    component.createLoan(fakeForm);

    const postReq = httpMock.expectOne('http://localhost:3000/api/loans');
    expect(postReq.request.method).toBe('POST');
    expect(postReq.request.body.principal).toBe(25000);
    postReq.flush({
      message: 'Loan created successfully.',
      dueEntriesCount: 1,
      risk: {
        riskLevel: 'high_risk',
        activeLoanCount: 2,
        totalActiveOutstandingPrincipal: 165000,
        totalActiveOutstandingPrincipalPaise: 16500000,
        threshold: 150000,
        excessAmount: 15000,
        bannerMessage: 'HIGH RISK – CUSTOMER EXCEEDED ₹1,50,000 LIMIT',
      },
      loan: { id: 'l2', loanCode: 'LN-2026-0002' },
    });
  });
});
