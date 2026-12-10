import { HttpClient, provideHttpClient, withInterceptors } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { firstValueFrom } from 'rxjs';
import { authInterceptor } from './auth.interceptor';
import { ADMIN_TOKEN_STORAGE_KEY, AuthService } from './auth.service';

const mockAdmin = {
  id: 'admin-1',
  name: 'Adarsh',
  email: 'adarsh@example.com',
  role: 'admin' as const,
  createdAt: '2026-12-08T09:00:00.000Z',
};

describe('AuthService', () => {
  let authService: AuthService;
  let httpMock: HttpTestingController;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        AuthService,
        provideRouter([{ path: 'login', redirectTo: '' }]),
        provideHttpClient(withInterceptors([authInterceptor])),
        provideHttpClientTesting(),
      ],
    });
    authService = TestBed.inject(AuthService);
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('logs in through the backend API, caches the session, and logs out', async () => {
    const loginPromise = firstValueFrom(authService.login('adarsh@example.com', 'StrongPass@1'));
    const loginReq = httpMock.expectOne('http://localhost:3000/api/admin/login');
    expect(loginReq.request.method).toBe('POST');
    loginReq.flush({
      message: 'Admin login successful.',
      isAdmin: true,
      token: 'jwt-token-1',
      admin: mockAdmin,
    });

    const response = await loginPromise;
    expect(response.token).toBe('jwt-token-1');
    expect(localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBe('jwt-token-1');
    expect(authService.adminUser()?.username).toBe('Adarsh');
    await expect(firstValueFrom(authService.checkSession())).resolves.toBe(true);

    await firstValueFrom(authService.logout());
    expect(localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
    expect(authService.adminUser()).toBeNull();
    await expect(firstValueFrom(authService.checkSession())).resolves.toBe(false);
  });

  it('restores session via GET /api/admin/me when a stored token exists and clears invalid tokens', async () => {
    localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, 'saved-jwt');

    const checkPromise = firstValueFrom(authService.checkSession());
    const meReq = httpMock.expectOne('http://localhost:3000/api/admin/me');
    expect(meReq.request.headers.get('Authorization')).toBe('Bearer saved-jwt');
    meReq.flush({ admin: mockAdmin });

    await expect(checkPromise).resolves.toBe(true);
    expect(authService.adminUser()?.email).toBe('adarsh@example.com');

    // Second check uses in-memory hydrated user without repeating /me
    await expect(firstValueFrom(authService.checkSession())).resolves.toBe(true);

    // Simulate reload with expired token
    await firstValueFrom(authService.logout());
    localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, 'expired-jwt');
    const failedCheckPromise = firstValueFrom(authService.checkSession());
    const failMeReq = httpMock.expectOne('http://localhost:3000/api/admin/me');
    failMeReq.flush({ message: 'Invalid or expired admin token' }, { status: 401, statusText: 'Unauthorized' });

    await expect(failedCheckPromise).resolves.toBe(false);
    expect(localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
  });

  it('attaches Authorization Bearer header on protected APIs, rejects expired JWTs, and redirects on 401', async () => {
    const http = TestBed.inject(HttpClient);
    const router = TestBed.inject(Router);
    const navSpy = vi.spyOn(router, 'navigate').mockResolvedValue(true);

    // 1. Valid active token is attached to protected endpoints
    const futureExp = Math.floor(Date.now() / 1000) + 3600;
    const validJwt = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'a1', role: 'admin', exp: futureExp }))}.sig`;
    localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, validJwt);

    const loansPromise = firstValueFrom(http.get('http://localhost:3000/api/loans'));
    const loansReq = httpMock.expectOne('http://localhost:3000/api/loans');
    expect(loansReq.request.headers.get('Authorization')).toBe(`Bearer ${validJwt}`);
    loansReq.flush({ count: 0, loans: [] });
    await expect(loansPromise).resolves.toEqual({ count: 0, loans: [] });

    // 2. 401 Unauthorized clears session and redirects to /login?sessionExpired=1
    const unauthPromise = firstValueFrom(http.get('http://localhost:3000/api/customers')).catch((e) => e);
    const custReq = httpMock.expectOne('http://localhost:3000/api/customers');
    custReq.flush({ message: 'Invalid or expired admin token' }, { status: 401, statusText: 'Unauthorized' });
    await unauthPromise;
    expect(localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
    expect(navSpy).toHaveBeenCalledWith(
      ['/login'],
      expect.objectContaining({ queryParams: expect.objectContaining({ sessionExpired: '1' }) })
    );

    // 3. Already-expired JWT is cleared client-side before sending
    const pastExp = Math.floor(Date.now() / 1000) - 60;
    const expiredJwt = `eyJhbGciOiJIUzI1NiJ9.${btoa(JSON.stringify({ sub: 'a1', role: 'admin', exp: pastExp }))}.sig`;
    localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, expiredJwt);
    expect(authService.getToken()).toBeNull();
    expect(localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY)).toBeNull();
  });
});
