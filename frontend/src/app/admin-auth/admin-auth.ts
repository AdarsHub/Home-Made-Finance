import { CommonModule, isPlatformBrowser } from '@angular/common';
import { Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { ActivatedRoute, Router } from '@angular/router';
import { AuthService } from '../auth/auth.service';
import { AdminService } from '../services/admin.service';
import { ThemeService } from '../services/theme.service';

type AuthMode = 'register' | 'login';

@Component({
  selector: 'app-admin-auth',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './admin-auth.html',
  styleUrl: './admin-auth.scss',
})
export class AdminAuthComponent implements OnInit {
  private readonly authService = inject(AuthService);
  private readonly adminService = inject(AdminService);
  readonly themeService = inject(ThemeService);
  private readonly router = inject(Router, { optional: true });
  private readonly route = inject(ActivatedRoute, { optional: true });
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));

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

  readonly authToken = this.authService.authToken;
  readonly currentAdmin = this.authService.adminUser;

  ngOnInit(): void {
    const defaultMode = this.route?.snapshot.data?.['defaultMode'];
    if (defaultMode === 'login' || defaultMode === 'register') {
      this.mode.set(defaultMode);
    }

    if (this.isBrowser) {
      if (this.route?.snapshot.queryParamMap.get('sessionExpired') === '1') {
        this.mode.set('login');
        this.errorMessage.set('Your admin session expired or requires sign-in. Please log in again.');
      }
      const savedToken = this.authService.getToken();
      if (savedToken && !this.currentAdmin()) {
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

  onRegisterAdmin(form?: NgForm): void {
    this.clearMessages();
    form?.control.markAllAsTouched();

    if (!this.adminPassword || !this.name.trim() || !this.email.trim()) {
      this.errorMessage.set('Please fill in all required admin registration fields.');
      return;
    }

    if (this.name.trim().length < 2) {
      this.errorMessage.set('Full name must be at least 2 characters.');
      return;
    }

    if (!this.isValidEmail(this.email.trim())) {
      this.errorMessage.set('Please enter a valid email address.');
      return;
    }

    if (!this.isStrongPassword()) {
      this.errorMessage.set(
        'Please enter a strong password (8+ chars, uppercase, lowercase, number, and special character).'
      );
      return;
    }

    if (form && form.invalid) {
      this.errorMessage.set('Please fix the highlighted fields before continuing.');
      return;
    }

    this.loading.set(true);
    this.authService
      .registerAdmin({
        adminPassword: this.adminPassword,
        name: this.name.trim(),
        email: this.email.trim(),
        password: this.passwordInput(),
      })
      .subscribe({
        next: (res) => {
          this.loading.set(false);
          this.loginIdentifier = res.admin.email;
          this.statusMessage.set(`${res.message} Redirecting to dashboard...`);
          this.resetRegistrationForm();
          this.navigateToApp();
        },
        error: (err) => {
          this.loading.set(false);
          this.errorMessage.set(err?.error?.message || 'Failed to create admin.');
        },
      });
  }

  onLogin(form?: NgForm): void {
    this.clearMessages();
    form?.control.markAllAsTouched();

    const identifier = this.loginIdentifier.trim();
    if (!identifier || !this.loginPassword) {
      this.errorMessage.set('Please enter your email or mobile number and password.');
      return;
    }

    if (!this.isValidIdentifier(identifier)) {
      this.errorMessage.set('Please enter a valid email address or 10–15 digit mobile number.');
      return;
    }

    this.loading.set(true);
    this.authService.login(identifier, this.loginPassword).subscribe({
      next: (res) => {
        this.loading.set(false);
        this.loginPassword = '';
        this.statusMessage.set(res.message);
        this.navigateToApp();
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

  goToDashboard(): void {
    this.navigateToApp();
  }

  onLogout(): void {
    this.authService.logout().subscribe(() => {
      this.statusMessage.set('Logged out.');
      this.errorMessage.set(null);
    });
  }

  onLogAdmins(): void {
    this.clearMessages();
    this.loadAdmins(true);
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
    this.authService.fetchProfile(token).subscribe({
      next: () => {
        this.loading.set(false);
        if (showStatus) {
          this.statusMessage.set('Verified active backend session via GET /api/admin/me.');
        }
      },
      error: () => {
        this.loading.set(false);
        if (showStatus) {
          this.errorMessage.set('Session token is invalid or expired.');
        }
      },
    });
  }

  private navigateToApp(): void {
    if (this.router && this.router.config.length > 0) {
      void this.router.navigateByUrl(this.getReturnUrl());
    }
  }

  private getReturnUrl(): string {
    const returnUrl = this.route?.snapshot.queryParamMap.get('returnUrl');
    if (
      returnUrl?.startsWith('/') &&
      !returnUrl.startsWith('//') &&
      !returnUrl.startsWith('/\\') &&
      !returnUrl.startsWith('/login') &&
      !returnUrl.startsWith('/admin')
    ) {
      return returnUrl;
    }
    return '/dashboard';
  }

  private resetRegistrationForm(): void {
    this.adminPassword = '';
    this.name = '';
    this.email = '';
    this.passwordInput.set('');
  }

  private isValidEmail(email: string): boolean {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email);
  }

  private isValidIdentifier(identifier: string): boolean {
    if (identifier.includes('@')) {
      return this.isValidEmail(identifier);
    }
    const digitsOnly = identifier.replace(/[\s()-]/g, '');
    return /^\+?\d{10,15}$/.test(digitsOnly);
  }

  private clearMessages(): void {
    this.statusMessage.set(null);
    this.errorMessage.set(null);
  }
}
