import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, Inject, OnInit, PLATFORM_ID, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { AdminService, AdminUser } from '../services/admin.service';

type AuthMode = 'register' | 'login';

@Component({
  selector: 'app-admin-auth',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-auth.html',
  styleUrl: './admin-auth.scss',
})
export class AdminAuthComponent implements OnInit {
  private readonly tokenStorageKey = 'hmf_admin_token';

  readonly mode = signal<AuthMode>('register');

  // Registration form fields
  adminPassword = '';
  name = '';
  email = '';
  readonly passwordInput = signal('');

  // Login form fields
  loginIdentifier = '';
  loginPassword = '';

  // Strong password rules
  readonly hasMinLength = computed(() => this.passwordInput().length >= 8);
  readonly hasUppercase = computed(() => /[A-Z]/.test(this.passwordInput()));
  readonly hasLowercase = computed(() => /[a-z]/.test(this.passwordInput()));
  readonly hasNumber = computed(() => /\d/.test(this.passwordInput()));
  readonly hasSpecialChar = computed(() => /[^A-Za-z0-9]/.test(this.passwordInput()));
  readonly isStrongPassword = computed(
    () =>
      this.hasMinLength() &&
      this.hasUppercase() &&
      this.hasLowercase() &&
      this.hasNumber() &&
      this.hasSpecialChar()
  );

  readonly loading = signal(false);
  readonly statusMessage = signal<string | null>(null);
  readonly errorMessage = signal<string | null>(null);

  readonly authToken = signal<string | null>(null);
  readonly currentAdmin = signal<AdminUser | null>(null);

  constructor(
    private readonly adminService: AdminService,
    @Inject(PLATFORM_ID) private readonly platformId: object
  ) {}

  ngOnInit(): void {
    if (isPlatformBrowser(this.platformId)) {
      this.loadAdmins();
      const savedToken = localStorage.getItem(this.tokenStorageKey);
      if (savedToken) {
        this.authToken.set(savedToken);
        this.fetchProfile(savedToken);
      }
    }
  }

  switchMode(nextMode: AuthMode): void {
    this.mode.set(nextMode);
    this.clearMessages();
  }

  onPasswordChange(value: string): void {
    this.passwordInput.set(value);
  }

  onRegisterAdmin(): void {
    this.clearMessages();

    if (!this.isStrongPassword()) {
      this.errorMessage.set(
        'Please enter a strong password (8+ chars, uppercase, lowercase, number, and special character).'
      );
      return;
    }

    this.loading.set(true);
    this.adminService
      .registerAdmin({
        adminPassword: this.adminPassword,
        name: this.name.trim(),
        email: this.email.trim(),
        password: this.passwordInput(),
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.saveSession(res.token, res.admin);
          this.loginIdentifier = res.admin.email;
          this.statusMessage.set(`${res.message} You can now test Login or /api/admin/me.`);
          this.resetRegistrationForm();
          this.loadAdmins();
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message || 'Failed to create admin.');
        },
      });
  }

  onLogin(): void {
    this.clearMessages();
    this.loading.set(true);
    this.adminService
      .loginAdmin({
        identifier: this.loginIdentifier.trim(),
        password: this.loginPassword,
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.saveSession(res.token, res.admin);
          this.loginPassword = '';
          this.statusMessage.set(res.message);
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message || 'Incorrect password.');
        },
      });
  }

  onCheckProfile(): void {
    const token = this.authToken();
    if (!token) {
      return;
    }
    this.clearMessages();
    this.fetchProfile(token, true);
  }

  onLogAdmins(): void {
    this.clearMessages();
    this.loadAdmins(true);
  }

  onLogout(): void {
    this.authToken.set(null);
    this.currentAdmin.set(null);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.removeItem(this.tokenStorageKey);
    }
    this.statusMessage.set('Logged out.');
    this.errorMessage.set(null);
  }

  private loadAdmins(showStatus = false): void {
    this.adminService.getAdmins().subscribe({
      next: (res) => {
        console.log('Admins in DB:', res.admins);
        if (showStatus) {
          this.statusMessage.set(`Logged ${res.count} admin(s) to browser & backend console.`);
        }
      },
      error: (err) => {
        console.error('Failed to load admins:', err);
        if (showStatus) {
          this.errorMessage.set(err?.error?.message || 'Failed to fetch admins.');
        }
      },
    });
  }

  private fetchProfile(token: string, showStatus = false): void {
    this.loading.set(true);
    this.adminService.getProfile(token).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.currentAdmin.set(res.admin);
        if (showStatus) {
          this.statusMessage.set('Verified active backend session via GET /api/admin/me.');
        }
      },
      error: () => {
        this.loading.set(false);
        this.authToken.set(null);
        this.currentAdmin.set(null);
        if (isPlatformBrowser(this.platformId)) {
          localStorage.removeItem(this.tokenStorageKey);
        }
        if (showStatus) {
          this.errorMessage.set('Session token is invalid or expired.');
        }
      },
    });
  }

  private saveSession(token: string, admin: AdminUser): void {
    this.authToken.set(token);
    this.currentAdmin.set(admin);
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.tokenStorageKey, token);
    }
  }

  private resetRegistrationForm(): void {
    this.adminPassword = '';
    this.name = '';
    this.email = '';
    this.passwordInput.set('');
  }

  private clearMessages(): void {
    this.statusMessage.set(null);
    this.errorMessage.set(null);
  }
}
