import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { from, Observable, switchMap } from 'rxjs';
import { sha256Hex } from '../utils/hash.util';

export interface AdminUser {
  id: string;
  name: string;
  email: string;
  phone?: string;
  role: 'admin';
  createdAt: string;
}

export interface AdminAuthResponse {
  message: string;
  isAdmin: boolean;
  token: string;
  admin: AdminUser;
}

@Injectable({ providedIn: 'root' })
export class AdminService {
  private readonly baseUrl = 'http://localhost:3000/api/admin';

  constructor(private readonly http: HttpClient) {}

  registerAdmin(payload: {
    adminPassword: string;
    name: string;
    email: string;
    password: string;
  }): Observable<AdminAuthResponse> {
    return from(
      Promise.all([sha256Hex(payload.adminPassword), sha256Hex(payload.password)])
    ).pipe(
      switchMap(([adminPasswordHash, passwordHash]) =>
        this.http.post<AdminAuthResponse>(`${this.baseUrl}/register`, {
          adminPasswordHash,
          name: payload.name,
          email: payload.email,
          passwordHash,
        })
      )
    );
  }

  loginAdmin(payload: { identifier: string; password: string }): Observable<AdminAuthResponse> {
    return from(sha256Hex(payload.password)).pipe(
      switchMap((passwordHash) =>
        this.http.post<AdminAuthResponse>(`${this.baseUrl}/login`, {
          identifier: payload.identifier,
          passwordHash,
        })
      )
    );
  }

  getProfile(token: string): Observable<{ admin: AdminUser }> {
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this.http.get<{ admin: AdminUser }>(`${this.baseUrl}/me`, { headers });
  }

  getAdmins(): Observable<{ count: number; admins: AdminUser[] }> {
    return this.http.get<{ count: number; admins: AdminUser[] }>(this.baseUrl);
  }
}
