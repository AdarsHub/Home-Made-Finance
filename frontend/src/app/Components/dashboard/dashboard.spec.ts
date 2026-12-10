import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  let component: Dashboard;
  let fixture: ComponentFixture<Dashboard>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Dashboard],
      providers: [provideRouter([]), provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Dashboard);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads live summary metrics, charts, and dynamic due-date rows from backend', () => {
    httpMock.expectOne('http://localhost:3000/api/dashboard/summary').flush({
      businessDate: '2026-12-10',
      summary: {
        totalCustomers: 1,
        totalLoans: 2,
        activeLoansCount: 2,
        overdueLoansCount: 0,
        closedLoansCount: 0,
        totalPrincipalLent: 70000,
        interestCollected: 1200,
        totalOutstanding: 71500,
        dueThisMonthAmount: 1500,
        dueThisMonthCount: 1,
      },
      chartActivity: [
        { label: 'Jul', principal: 0, interest: 0 },
        { label: 'Aug', principal: 0, interest: 0 },
        { label: 'Sep', principal: 0, interest: 0 },
        { label: 'Oct', principal: 0, interest: 0 },
        { label: 'Nov', principal: 0, interest: 500 },
        { label: 'Dec', principal: 5000, interest: 700 },
      ],
      highRiskCustomers: [],
      recentLoans: [
        {
          id: 'l1',
          loanCode: 'LN-2026-LIVE1',
          customerId: 'c1',
          customerName: 'Suresh Babu',
          purpose: 'Business',
          principal: 20000,
          outstandingPrincipal: 20000,
          capitalizedInterest: 0,
          principalPaid: 0,
          interestPaid: 0,
          outstandingInterest: 1000,
          totalPayable: 21000,
          totalOutstanding: 21000,
          dailyInterest: 166.67,
          monthlyInterest: 5000,
          periodInterest: 1000,
          chargeableDays: 6,
          startDate: '2026-12-08',
          expectedRecoveryDate: '2026-12-14',
          lastInterestCalcDate: '2026-12-08',
          lastPaymentDate: null,
          nextDueDate: '2026-12-14',
          expectedDueDate: '2026-12-14',
          daysRemaining: 4,
          dueAlertLevel: 'notice_4_5d',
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
            allowCapitalizationCompound: false,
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
      ],
      upcomingReminders: [],
    });

    fixture.detectChanges();

    expect(component.summary().totalPrincipalLent).toBe(70000);
    expect(component.chartPoints().length).toBe(6);
    const el = fixture.nativeElement as HTMLElement;
    expect(el.textContent).toContain('LN-2026-LIVE1');
    expect(el.querySelector('tr.due-row.due-light-orange')).toBeTruthy();
  });
});
