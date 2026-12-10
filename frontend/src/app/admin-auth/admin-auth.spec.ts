import { provideHttpClient } from '@angular/common/http';
import { HttpTestingController, provideHttpClientTesting } from '@angular/common/http/testing';
import { TestBed } from '@angular/core/testing';
import { AdminAuthComponent } from './admin-auth';
import { sha256Hex, sha256HexFallback } from '../utils/hash.util';

describe('AdminAuthComponent', () => {
  let httpMock: HttpTestingController;

  beforeEach(async () => {
    localStorage.clear();
    await TestBed.configureTestingModule({
      imports: [AdminAuthComponent],
      providers: [provideHttpClient(), provideHttpClientTesting()],
    }).compileComponents();
    httpMock = TestBed.inject(HttpTestingController);
  });

  afterEach(() => {
    httpMock.verify();
    localStorage.clear();
  });

  it('produces matching SHA-256 digests in WebCrypto and fallback', async () => {
    const webDigest = await sha256Hex('Adarsh@2002');
    const fallbackDigest = sha256HexFallback('Adarsh@2002');
    expect(webDigest).toBe(fallbackDigest);
    expect(webDigest).toMatch(/^[a-f0-9]{64}$/);
  });

  it('blocks weak passwords on the frontend before calling register', () => {
    const fixture = TestBed.createComponent(AdminAuthComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.adminPassword = 'Adarsh@2002';
    component.name = 'Adarsh';
    component.email = 'adarsh@example.com';
    component.onPasswordChange('weak');
    component.onRegisterAdmin();
    fixture.detectChanges();

    expect(component.isStrongPassword()).toBe(false);
    expect(component.errorMessage()).toContain('strong password');
    httpMock.expectNone('http://localhost:3000/api/admin/register');
  });

  it('validates email and login identifier format before sending requests', () => {
    const fixture = TestBed.createComponent(AdminAuthComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.adminPassword = 'Adarsh@2002';
    component.name = 'Adarsh';
    component.email = 'not-an-email';
    component.onPasswordChange('StrongPass@1');
    component.onRegisterAdmin();
    expect(component.errorMessage()).toContain('valid email');
    httpMock.expectNone('http://localhost:3000/api/admin/register');

    component.switchMode('login');
    component.loginIdentifier = 'bad';
    component.loginPassword = 'StrongPass@1';
    component.onLogin();
    expect(component.errorMessage()).toContain('valid email address or 10');
    httpMock.expectNone('http://localhost:3000/api/admin/login');
  });

  it('hashes credentials on register/login, logs admins via GET /api/admin, and checks /me', async () => {
    const fixture = TestBed.createComponent(AdminAuthComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    const expectedAdminHash = await sha256Hex('Adarsh@2002');
    const expectedPassHash = await sha256Hex('StrongPass@1');

    component.adminPassword = 'Adarsh@2002';
    component.name = 'Adarsh';
    component.email = 'adarsh@example.com';
    component.onPasswordChange('StrongPass@1');
    expect(component.isStrongPassword()).toBe(true);

    component.onRegisterAdmin();
    const regReq = httpMock.expectOne('http://localhost:3000/api/admin/register');
    expect(regReq.request.method).toBe('POST');
    expect(regReq.request.body).toEqual({
      adminPasswordHash: expectedAdminHash,
      name: 'Adarsh',
      email: 'adarsh@example.com',
      passwordHash: expectedPassHash,
    });
    expect(JSON.stringify(regReq.request.body)).not.toContain('Adarsh@2002');
    expect(JSON.stringify(regReq.request.body)).not.toContain('StrongPass@1');

    regReq.flush({
      message: 'Admin created successfully.',
      isAdmin: true,
      token: 'jwt-token-1',
      admin: {
        id: 'admin-1',
        name: 'Adarsh',
        email: 'adarsh@example.com',
        role: 'admin',
        createdAt: '2026-12-08T09:00:00.000Z',
      },
    });
    fixture.detectChanges();

    expect(localStorage.getItem('hmf_admin_token')).toBe('jwt-token-1');
    expect(component.currentAdmin()?.email).toBe('adarsh@example.com');

    component.onLogAdmins();
    const listReq = httpMock.expectOne('http://localhost:3000/api/admin');
    expect(listReq.request.method).toBe('GET');
    listReq.flush({
      count: 1,
      admins: [
        {
          id: 'admin-1',
          name: 'Adarsh',
          email: 'adarsh@example.com',
          role: 'admin',
          createdAt: '2026-12-08T09:00:00.000Z',
        },
      ],
    });
    fixture.detectChanges();
    expect(component.statusMessage()).toContain('Logged 1 admin(s)');

    component.onLogout();
    component.switchMode('login');
    component.loginIdentifier = 'adarsh@example.com';
    component.loginPassword = 'StrongPass@1';
    component.onLogin();

    const loginReq = httpMock.expectOne('http://localhost:3000/api/admin/login');
    expect(loginReq.request.method).toBe('POST');
    expect(loginReq.request.body).toEqual({
      identifier: 'adarsh@example.com',
      passwordHash: expectedPassHash,
    });
    expect(JSON.stringify(loginReq.request.body)).not.toContain('StrongPass@1');

    loginReq.flush({
      message: 'Admin login successful.',
      isAdmin: true,
      token: 'jwt-token-2',
      admin: {
        id: 'admin-1',
        name: 'Adarsh',
        email: 'adarsh@example.com',
        role: 'admin',
        createdAt: '2026-12-08T09:00:00.000Z',
      },
    });
    fixture.detectChanges();

    component.onCheckProfile();
    const meReq = httpMock.expectOne('http://localhost:3000/api/admin/me');
    expect(meReq.request.method).toBe('GET');
    expect(meReq.request.headers.get('Authorization')).toBe('Bearer jwt-token-2');
    meReq.flush({
      admin: {
        id: 'admin-1',
        name: 'Adarsh',
        email: 'adarsh@example.com',
        role: 'admin',
        createdAt: '2026-12-08T09:00:00.000Z',
      },
    });
    fixture.detectChanges();

    expect((fixture.nativeElement as HTMLElement).textContent).toContain('Active Backend Session');
  });

  it('redirects to returnUrl or /dashboard after successful login when router is configured', async () => {
    const { provideRouter, Router } = await import('@angular/router');
    const { Component } = await import('@angular/core');

    @Component({ standalone: true, template: '<p>Dashboard Stub</p>' })
    class DashboardStub {}

    TestBed.resetTestingModule();
    await TestBed.configureTestingModule({
      imports: [AdminAuthComponent],
      providers: [
        provideHttpClient(),
        provideHttpClientTesting(),
        provideRouter([
          { path: 'login', component: AdminAuthComponent },
          { path: 'dashboard', component: DashboardStub },
        ]),
      ],
    }).compileComponents();

    httpMock = TestBed.inject(HttpTestingController);
    const router = TestBed.inject(Router);
    const fixture = TestBed.createComponent(AdminAuthComponent);
    const component = fixture.componentInstance;
    fixture.detectChanges();

    component.switchMode('login');
    component.loginIdentifier = 'adarsh@example.com';
    component.loginPassword = 'StrongPass@1';
    component.onLogin();

    const loginReq = httpMock.expectOne('http://localhost:3000/api/admin/login');
    loginReq.flush({
      message: 'Admin login successful.',
      isAdmin: true,
      token: 'jwt-token-nav',
      admin: {
        id: 'admin-1',
        name: 'Adarsh',
        email: 'adarsh@example.com',
        role: 'admin',
        createdAt: '2026-12-08T09:00:00.000Z',
      },
    });
    await fixture.whenStable();

    expect(router.url).toBe('/dashboard');
  });
});
