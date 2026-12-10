import { Routes } from '@angular/router';
import { AppShell } from './app-shell';
import { adminGuard, guestGuard } from './auth/admin.guard';

export const routes: Routes = [
  {
    path: 'login',
    loadComponent: () => import('./admin-auth/admin-auth').then((m) => m.AdminAuthComponent),
    canActivate: [guestGuard],
    data: { defaultMode: 'login' },
  },
  {
    path: 'admin',
    loadComponent: () => import('./admin-auth/admin-auth').then((m) => m.AdminAuthComponent),
    data: { defaultMode: 'register' },
  },
  {
    path: 'admin-auth',
    loadComponent: () => import('./admin-auth/admin-auth').then((m) => m.AdminAuthComponent),
    data: { defaultMode: 'register' },
  },
  {
    path: '',
    component: AppShell,
    canActivateChild: [adminGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        loadComponent: () =>
          import('./Components/dashboard/dashboard').then((m) => m.Dashboard),
        data: { title: 'Dashboard' },
      },
      {
        path: 'new-loan',
        loadComponent: () => import('./Components/new-loan/new-loan').then((m) => m.NewLoan),
        data: { title: 'New Loan' },
      },
      {
        path: 'active-loans',
        loadComponent: () =>
          import('./Components/active-loans/active-loans').then((m) => m.ActiveLoans),
        data: { title: 'Active Loans' },
      },
      {
        path: 'loans/:id',
        loadComponent: () =>
          import('./Components/loan-detail/loan-detail').then((m) => m.LoanDetailComponent),
        data: { title: 'Loan Details' },
      },
      {
        path: 'customers/:id',
        loadComponent: () =>
          import('./Components/customer-detail/customer-detail').then(
            (m) => m.CustomerDetailComponent
          ),
        data: { title: 'Customer Dashboard' },
      },
      {
        path: 'collect-payment',
        loadComponent: () =>
          import('./Components/payment-collection/payment-collection').then(
            (m) => m.PaymentCollectionComponent
          ),
        data: { title: 'Collect Payment' },
      },
      {
        path: 'collect-payment/:loanId',
        loadComponent: () =>
          import('./Components/payment-collection/payment-collection').then(
            (m) => m.PaymentCollectionComponent
          ),
        data: { title: 'Collect Payment' },
      },
      {
        path: 'profile',
        loadComponent: () => import('./Components/profile/profile').then((m) => m.Profile),
        data: { title: 'Profile' },
      },
      {
        path: 'borrowers',
        loadComponent: () => import('./Components/borrowers/borrowers').then((m) => m.Borrowers),
        data: { title: 'Borrowers / Lenders' },
      },
      {
        path: 'transactions',
        loadComponent: () =>
          import('./Components/transactions/transactions').then((m) => m.Transactions),
        data: { title: 'Transactions' },
      },
      {
        path: 'calculator',
        loadComponent: () =>
          import('./Components/calculator/interest-calculator').then(
            (m) => m.InterestCalculator
          ),
        data: { title: 'Interest Calculator' },
      },
      {
        path: 'reports',
        loadComponent: () => import('./Components/reports/reports').then((m) => m.Reports),
        data: { title: 'Reports' },
      },
      {
        path: 'settings',
        loadComponent: () => import('./Components/settings/settings').then((m) => m.Settings),
        data: { title: 'Settings' },
      },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
