import { Routes } from '@angular/router';
import { AdminAuthComponent } from './admin-auth/admin-auth';

export const routes: Routes = [
  { path: '', component: AdminAuthComponent },
  { path: 'admin', component: AdminAuthComponent },
];
