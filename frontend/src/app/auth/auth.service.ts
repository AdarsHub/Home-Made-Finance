import { isPlatformBrowser } from '@angular/common';
import { HttpClient } from '@angular/common/http';
import { Injectable, PLATFORM_ID, inject, signal } from '@angular/core';
import { map, Observable, of, tap } from 'rxjs';

export interface AdminUser {
  username: string;
  role: 'admin';
}

interface MockAdminConfig {
  username: string;
  password: string;
}

export type AdminLoginResult =
  | { authenticated: true; user: AdminUser }
  | { authenticated: false; reason: 'invalid-credentials' };

@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly http = inject(HttpClient);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  private readonly sessionKey = 'interestflow.mock-admin';
  readonly adminUser = signal<AdminUser | null>(null);

  login(username: string, password: string): Observable<AdminLoginResult> {
    return this.http.get<MockAdminConfig>('/mock-auth-config.json').pipe(
      map((config): AdminLoginResult => {
        if (config.username !== username || config.password !== password) {
          return { authenticated: false, reason: 'invalid-credentials' };
        }
        return {
          authenticated: true,
          user: { username: config.username, role: 'admin' },
        };
      }),
      tap((result) => {
        if (!result.authenticated) {
          return;
        }
        this.adminUser.set(result.user);
        if (this.isBrowser) {
          sessionStorage.setItem(this.sessionKey, result.user.username);
        }
      }),
    );
  }

  checkSession(): Observable<boolean> {
    if (!this.isBrowser) {
      return of(false);
    }
    const username = sessionStorage.getItem(this.sessionKey);
    this.adminUser.set(username ? { username, role: 'admin' } : null);
    return of(Boolean(username));
  }

  logout(): Observable<void> {
    if (this.isBrowser) {
      sessionStorage.removeItem(this.sessionKey);
    }
    this.adminUser.set(null);
    return of(void 0);
  }
}
