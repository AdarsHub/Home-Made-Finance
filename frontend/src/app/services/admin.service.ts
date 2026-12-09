import { HttpClient, HttpHeaders } from '@angular/common/http';
import { Injectable } from '@angular/core';
import { Observable } from 'rxjs';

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
    return this.http.post<AdminAuthResponse>(`${this.baseUrl}/register`, payload);
  }

  loginAdmin(payload: { identifier: string; password: string }): Observable<AdminAuthResponse> {
    return this.http.post<AdminAuthResponse>(`${this.baseUrl}/login`, payload);
  }

  getProfile(token: string): Observable<{ admin: AdminUser }> {
    const headers = new HttpHeaders({ Authorization: `Bearer ${token}` });
    return this.http.get<{ admin: AdminUser }>(`${this.baseUrl}/me`, { headers });
  }
}
