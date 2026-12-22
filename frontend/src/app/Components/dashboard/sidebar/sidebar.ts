import { Component, inject } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { AuthService } from '../../../auth/auth.service';
import { ThemeService } from '../../../services/theme.service';

@Component({
  imports: [CommonModule, RouterLink, RouterLinkActive],
  selector: 'app-sidebar',
  styleUrl: './sidebar.scss',
  templateUrl: './sidebar.html',
})
export class Sidebar {
  readonly auth = inject(AuthService);
  readonly themeService = inject(ThemeService);
  private readonly router = inject(Router);
  isMobileMenuOpen = false;
  isProfileMenuOpen = false;
  logoutError = '';

  readonly menuItems = [
    { name: 'Dashboard', icon: 'dashboard', route: '/dashboard', exact: true },
    { name: 'Active Loans', icon: 'loans', route: '/active-loans', exact: false },
    { name: 'Borrowers / Lenders', icon: 'users', route: '/borrowers', exact: false },
    { name: 'Transactions', icon: 'transactions', route: '/transactions', exact: false },
    { name: 'Interest Calculator', icon: 'calculator', route: '/calculator', exact: false },
    { name: 'Reports', icon: 'reports', route: '/reports', exact: false },
    { name: 'Settings', icon: 'settings', route: '/settings', exact: false },
  ];

  toggleMobileMenu(): void {
    this.isMobileMenuOpen = !this.isMobileMenuOpen;
  }

  closeMobileMenu(): void {
    this.isMobileMenuOpen = false;
  }

  toggleProfileMenu(): void {
    this.isProfileMenuOpen = !this.isProfileMenuOpen;
  }

  closeProfileMenu(): void {
    this.isProfileMenuOpen = false;
  }

  signOut(): void {
    this.logoutError = '';
    this.auth.logout().subscribe({
      next: () => {
        this.isProfileMenuOpen = false;
        this.closeMobileMenu();
        void this.router.navigateByUrl('/login');
      },
      error: () => {
        this.logoutError = 'Could not sign out. Please try again.';
      },
    });
  }
}
