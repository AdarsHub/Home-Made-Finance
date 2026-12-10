import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { of } from 'rxjs';
import { App } from './app';
import { routes } from './app.routes';
import { AuthService, AuthenticatedAdmin } from './auth/auth.service';

describe('App', () => {
  let httpMock: HttpTestingController;
  let isAuthenticated: boolean;
  let adminUserSignal = signal<AuthenticatedAdmin | null>(null);

  beforeEach(async () => {
    isAuthenticated = true;
    adminUserSignal = signal<AuthenticatedAdmin | null>({
      id: 'admin-1',
      name: 'Test Admin',
      username: 'test-admin',
      email: 'admin@example.com',
      role: 'admin',
    });

    await TestBed.configureTestingModule({
      imports: [App],
      providers: [
        provideRouter(routes),
        provideHttpClient(),
        provideHttpClientTesting(),
        {
          provide: AuthService,
          useValue: {
            adminUser: adminUserSignal,
            authToken: signal<string | null>('jwt-token'),
            getToken: () => (isAuthenticated ? 'jwt-token' : null),
            checkSession: () => of(isAuthenticated),
            logout: () => {
              isAuthenticated = false;
              adminUserSignal.set(null);
              return of(void 0);
            },
          },
        },
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.match('http://localhost:3000/api/status').forEach((req) => req.flush({ message: 'ok' }));
    httpMock.match('http://localhost:3000/api/dashboard/summary').forEach((req) =>
      req.flush({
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
      })
    );
    httpMock.match('http://localhost:3000/api/customers').forEach((req) => req.flush({ count: 0, customers: [] }));
    httpMock.match('http://localhost:3000/api/loans').forEach((req) => req.flush({ count: 0, loans: [] }));
    httpMock.match('http://localhost:3000/api/transactions').forEach((req) => req.flush({ count: 0, transactions: [] }));
    httpMock.verify();
  });

  it('should create the app', () => {
    const fixture = TestBed.createComponent(App);
    const app = fixture.componentInstance;
    expect(app).toBeTruthy();
  });

  it('should render router outlet and application sidebar when authenticated', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    await TestBed.inject(Router).navigateByUrl('/dashboard');
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(compiled.querySelector('router-outlet')).toBeTruthy();
    expect(compiled.querySelector('.brand-name')?.textContent).toContain('InterestFlow');
  });

  it('should redirect unauthenticated users to AdminAuthComponent at /login', async () => {
    isAuthenticated = false;
    adminUserSignal.set(null);

    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/dashboard');
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    expect(router.url).toBe('/login?returnUrl=%2Fdashboard');
    expect(compiled.querySelector('app-admin-auth')).toBeTruthy();
  });

  it('should navigate each menu link while rendering the sidebar only once', async () => {
    const fixture = TestBed.createComponent(App);
    fixture.detectChanges();
    const router = TestBed.inject(Router);
    await router.navigateByUrl('/dashboard');
    await fixture.whenStable();

    const compiled = fixture.nativeElement as HTMLElement;
    const links = Array.from(compiled.querySelectorAll<HTMLAnchorElement>('.navigation a'));

    expect(links).toHaveLength(7);
    expect(compiled.querySelectorAll('app-sidebar')).toHaveLength(1);

    for (const link of links) {
      link.click();
      await fixture.whenStable();

      expect(router.url).toBe(link.getAttribute('href'));
      expect(compiled.querySelectorAll('app-sidebar')).toHaveLength(1);
      const expectedTitle =
        link.textContent?.trim() === 'Dashboard' ? 'Dashboard overview' : link.textContent?.trim();
      expect(compiled.querySelector('main h1')?.textContent?.trim()).toBe(expectedTitle);
    }
  });
});
