import { provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { App } from '../app';
import { routes } from '../app.routes';
import { authInterceptor } from './auth.interceptor';
import { ADMIN_TOKEN_STORAGE_KEY } from './auth.service';

describe('App Boot with real AuthService + authInterceptor', () => {
  afterEach(() => {
    localStorage.clear();
  });

  it('boots App and renders all routes cleanly when authenticated', async () => {
    localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, 'valid-jwt');
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    }).compileComponents();

    const httpMock = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();

    const navPromise = router.navigateByUrl('/dashboard');
    await new Promise((r) => setTimeout(r, 10));
    httpMock.expectOne('http://localhost:3000/api/admin/me').flush({
      admin: {
        id: 'admin-1',
        name: 'Adarsh',
        email: 'adarsh@example.com',
        role: 'admin',
        createdAt: '2026-12-08T09:00:00.000Z',
      },
    });
    await navPromise;
    await fixture.whenStable();
    expect(router.url).toBe('/dashboard');

    for (const url of [
      '/borrowers',
      '/new-loan',
      '/active-loans',
      '/collect-payment',
      '/transactions',
      '/calculator',
      '/customers/c1',
    ]) {
      await router.navigateByUrl(url);
      await fixture.whenStable();
      expect(router.url).toBe(url);
    }

    httpMock.match((r) => r.url.startsWith('http://localhost:3000/api/')).forEach((r) => {
      if (r.request.url.includes('/customers/c1')) {
        r.flush({
          customer: { id: 'c1', customerCode: 'CUST-1', name: 'A', phone: '9876543210', alternatePhone: '', email: '', address: 'Hyd', notes: '', createdAt: '' },
          summary: { totalLoans: 0, activeLoansCount: 0, overdueLoansCount: 0, closedLoansCount: 0, totalPrincipalBorrowed: 0, totalOutstandingPrincipal: 0, totalInterestOutstanding: 0, totalPaid: 0, totalCurrentPayable: 0 },
          risk: { riskLevel: 'normal', activeLoanCount: 0, totalActiveOutstandingPrincipal: 0, totalActiveOutstandingPrincipalPaise: 0, threshold: 150000, excessAmount: 0, bannerMessage: null },
          loans: [],
          dueEntries: [],
          transactions: [],
        });
      } else if (r.request.url.includes('/dashboard/summary')) {
        r.flush({
          businessDate: '2026-12-10',
          summary: {
            totalCustomers: 0,
            totalLoans: 0,
            activeLoansCount: 0,
            overdueLoansCount: 0,
            closedLoansCount: 0,
            totalPrincipalLent: 0,
            interestCollected: 0,
            totalOutstanding: 0,
            dueThisMonthAmount: 0,
            dueThisMonthCount: 0,
          },
          chartActivity: [],
          highRiskCustomers: [],
          recentLoans: [],
          upcomingReminders: [],
        });
      } else {
        r.flush({ count: 0, customers: [], loans: [], transactions: [], message: 'ok' });
      }
    });
    httpMock.verify();
  });
});
