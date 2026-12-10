import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';
import { sha256HexFallback } from '../utils/hash.util';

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
  access_token?: string;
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
    return this.http.post<AdminAuthResponse>(`${this.baseUrl}/register`, {
      adminPasswordHash: sha256HexFallback(payload.adminPassword),
      name: payload.name,
      email: payload.email,
      passwordHash: sha256HexFallback(payload.password),
    });
  }

  loginAdmin(payload: { identifier: string; password: string }): Observable<AdminAuthResponse> {
    return this.http.post<AdminAuthResponse>(`${this.baseUrl}/login`, {
      identifier: payload.identifier,
      passwordHash: sha256HexFallback(payload.password),
    });
  }

  getProfile(token?: string): Observable<{ admin: AdminUser }> {
    const options = token
      ? { headers: new HttpHeaders({ Authorization: `Bearer ${token}` }) }
      : {};
    return this.http.get<{ admin: AdminUser }>(`${this.baseUrl}/me`, options);
  }

  getAdmins(): Observable<{ count: number; admins: AdminUser[] }> {
    return this.http.get<{ count: number; admins: AdminUser[] }>(this.baseUrl);
  }
}
