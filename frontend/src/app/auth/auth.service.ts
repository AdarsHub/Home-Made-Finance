import { isPlatformBrowser } from '@angular/common';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { Observable, catchError, finalize, map, of, shareReplay, tap, throwError, timeout } from 'rxjs';
import { AdminAuthResponse, AdminService, AdminUser } from '../services/admin.service';

export const ADMIN_TOKEN_STORAGE_KEY = 'hmf_admin_token';

export interface AuthenticatedAdmin {
  id?: string;
  name?: string;
  email?: string;
  phone?: string;
  username: string;
  role: 'admin';
  createdAt?: string;
}

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly adminService = inject(AdminService);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

  readonly authToken = signal<string | null>(this.readStoredToken());
  readonly adminUser = signal<AuthenticatedAdmin | null>(null);

  private pendingSessionCheck$: Observable<boolean> | null = null;

  registerAdmin(payload: {
    adminPassword: string;
    name: string;
    email: string;
    password: string;
  }): Observable<AdminAuthResponse> {
    return this.adminService
      .registerAdmin(payload)
      .pipe(tap((res) => this.saveSession(res.token || res.access_token || '', res.admin)));
  }

  login(identifier: string, password: string): Observable<AdminAuthResponse> {
    return this.adminService
      .loginAdmin({ identifier, password })
      .pipe(tap((res) => this.saveSession(res.token || res.access_token || '', res.admin)));
  }

  fetchProfile(tokenOverride?: string): Observable<AuthenticatedAdmin> {
    const token = tokenOverride ?? this.getToken();
    if (!token) {
      this.clearSession();
      return throwError(() => new Error('No admin session token found.'));
    }

    return this.adminService.getProfile(token).pipe(
      map((res) => this.saveSession(token, res.admin)),
      catchError((err) => {
        this.clearSession();
        return throwError(() => err);
      }),
    );
  }

  checkSession(): Observable<boolean> {
    if (!this.isBrowser) {
      return of(false);
    }

    const token = this.getToken();
    if (!token) {
      this.clearSession();
      return of(false);
    }

    this.authToken.set(token);
    if (this.adminUser()) {
      return of(true);
    }

    if (!this.pendingSessionCheck$) {
      this.pendingSessionCheck$ = this.adminService.getProfile(token).pipe(
        timeout(4000),
        map((res) => {
          this.saveSession(token, res.admin);
          return true;
        }),
        catchError(() => {
          this.clearSession();
          return of(false);
        }),
        finalize(() => {
          this.pendingSessionCheck$ = null;
        }),
        shareReplay(1),
      );
    }

    return this.pendingSessionCheck$;
  }

  logout(): Observable<void> {
    this.clearSession();
    return of(void 0);
  }

  getToken(): string | null {
    const token = this.authToken() ?? this.readStoredToken();
    if (!token) {
      return null;
    }
    if (this.isTokenExpired(token)) {
      this.clearSession();
      return null;
    }
    if (!this.authToken()) {
      this.authToken.set(token);
    }
    return token;
  }

  isTokenExpired(token: string): boolean {
    const parts = token.split('.');
    if (parts.length !== 3) {
      return false;
    }
    try {
      const normalized = parts[1].replace(/-/g, '+').replace(/_/g, '/');
      const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), '=');
      const parsed = JSON.parse(atob(padded)) as { exp?: number };
      if (typeof parsed.exp === 'number') {
        return parsed.exp * 1000 <= Date.now();
      }
      return false;
    } catch {
      return false;
    }
  }

  private saveSession(token: string, admin: AdminUser): AuthenticatedAdmin {
    const authenticatedAdmin: AuthenticatedAdmin = {
      ...admin,
      username: admin.name || admin.email,
    };

    this.authToken.set(token);
    this.adminUser.set(authenticatedAdmin);

    if (this.isBrowser) {
      localStorage.setItem(ADMIN_TOKEN_STORAGE_KEY, token);
    }

    return authenticatedAdmin;
  }

  private clearSession(): void {
    this.authToken.set(null);
    this.adminUser.set(null);
    if (this.isBrowser) {
      localStorage.removeItem(ADMIN_TOKEN_STORAGE_KEY);
    }
  }

  private readStoredToken(): string | null {
    if (!this.isBrowser) {
      return null;
    }
    return localStorage.getItem(ADMIN_TOKEN_STORAGE_KEY);
  }
}
