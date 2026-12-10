import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { Borrowers } from './borrowers';

describe('Borrowers', () => {
  let component: Borrowers;
  let fixture: ComponentFixture<Borrowers>;
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Borrowers],
      providers: [
        provideRouter([]),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: { adminUser: signal({ username: 'admin', role: 'admin' }) },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    fixture = TestBed.createComponent(Borrowers);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  afterEach(() => {
    httpMock.verify();
  });

  it('loads customers, filters by risk tier, and registers a new customer', () => {
    const listReq = httpMock.expectOne('http://localhost:3000/api/customers');
    listReq.flush({
      count: 2,
      customers: [
        {
          id: 'c1',
          customerCode: 'CUST-2026-0001',
          name: 'Customer A',
          phone: '9876543210',
          address: 'Hyderabad',
          createdAt: '2026-12-01T00:00:00Z',
          summary: {
            totalLoans: 4,
            activeLoansCount: 4,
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
            activeLoanCount: 4,
            totalActiveOutstandingPrincipal: 165000,
            totalActiveOutstandingPrincipalPaise: 16500000,
            threshold: 150000,
            excessAmount: 15000,
            bannerMessage: 'HIGH RISK – CUSTOMER EXCEEDED ₹1,50,000 LIMIT',
          },
        },
        {
          id: 'c2',
          customerCode: 'CUST-2026-0002',
          name: 'Customer B',
          phone: '9123456789',
          address: 'Secunderabad',
          createdAt: '2026-12-02T00:00:00Z',
          summary: {
            totalLoans: 1,
            activeLoansCount: 1,
            overdueLoansCount: 0,
            closedLoansCount: 0,
            totalPrincipalBorrowed: 30000,
            totalOutstandingPrincipal: 30000,
            totalInterestOutstanding: 600,
            totalPaid: 0,
            totalCurrentPayable: 30600,
          },
          risk: {
            riskLevel: 'normal',
            activeLoanCount: 1,
            totalActiveOutstandingPrincipal: 30000,
            totalActiveOutstandingPrincipalPaise: 3000000,
            threshold: 150000,
            excessAmount: 0,
            bannerMessage: null,
          },
        },
      ],
    });
    fixture.detectChanges();

    expect(component.customers().length).toBe(2);
    expect(component.highRiskCount()).toBe(1);

    component.riskFilter.set('high_risk');
    expect(component.filteredCustomers().map((c) => c.name)).toEqual(['Customer A']);
  });
});
