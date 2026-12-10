import { Routes } from '@angular/router';
import { AdminAuthComponent } from './admin-auth/admin-auth';
import { adminGuard, guestGuard } from './auth/admin.guard';
import { ActiveLoans } from './Components/active-loans/active-loans';
import { Borrowers } from './Components/borrowers/borrowers';
import { InterestCalculator } from './Components/calculator/interest-calculator';
import { Dashboard } from './Components/dashboard/dashboard';
import { NewLoan } from './Components/new-loan/new-loan';
import { Profile } from './Components/profile/profile';
import { Reports } from './Components/reports/reports';
import { Settings } from './Components/settings/settings';
import { Transactions } from './Components/transactions/transactions';
import { AppShell } from './app-shell';

export const routes: Routes = [
  {
    path: 'login',
    component: AdminAuthComponent,
    canActivate: [guestGuard],
    data: { defaultMode: 'login' },
  },
  {
    path: 'admin',
    component: AdminAuthComponent,
    data: { defaultMode: 'register' },
  },
  {
    path: 'admin-auth',
    component: AdminAuthComponent,
    data: { defaultMode: 'register' },
  },
  {
    path: '',
    component: AppShell,
    canActivateChild: [adminGuard],
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      { path: 'dashboard', component: Dashboard, data: { title: 'Dashboard' } },
      { path: 'new-loan', component: NewLoan, data: { title: 'New Loan' } },
      { path: 'active-loans', component: ActiveLoans, data: { title: 'Active Loans' } },
      { path: 'profile', component: Profile, data: { title: 'Profile' } },
      { path: 'borrowers', component: Borrowers, data: { title: 'Borrowers / Lenders' } },
      { path: 'transactions', component: Transactions, data: { title: 'Transactions' } },
      { path: 'calculator', component: InterestCalculator, data: { title: 'Interest Calculator' } },
      { path: 'reports', component: Reports, data: { title: 'Reports' } },
      { path: 'settings', component: Settings, data: { title: 'Settings' } },
    ],
  },
  { path: '**', redirectTo: 'dashboard' },
];
