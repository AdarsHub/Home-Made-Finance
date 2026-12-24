import { CommonModule, isPlatformBrowser } from '@angular/common';
import { ChangeDetectionStrategy, Component, OnInit, PLATFORM_ID, computed, inject, signal } from '@angular/core';
import { FormsModule, NgForm } from '@angular/forms';
import { MatButtonModule } from '@angular/material/button';
import { MatCardModule } from '@angular/material/card';
import { MatDialog, MatDialogModule } from '@angular/material/dialog';
import { MatFormFieldModule } from '@angular/material/form-field';
import { MatInputModule } from '@angular/material/input';
import { MatSelectModule } from '@angular/material/select';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../auth/auth.service';
import { CustomerRecord, LoanApiService } from '../../services/loan-api.service';
import { RiskLevel, formatInr } from '../../utils/loan-calculator.util';
import { DeleteCustomerDialog } from '../loan-dialogs/delete-customer-dialog';

@Component({
  imports: [
    CommonModule,
    FormsModule,
    RouterLink,
    MatCardModule,
    MatButtonModule,
    MatDialogModule,
    MatFormFieldModule,
    MatInputModule,
    MatSelectModule,
  ],
  selector: 'app-borrowers',
  styleUrl: './borrowers.scss',
  templateUrl: './borrowers.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Borrowers implements OnInit {
  private readonly loanApi = inject(LoanApiService);
  private readonly dialog = inject(MatDialog);
  private readonly isBrowser = isPlatformBrowser(inject(PLATFORM_ID));
  readonly auth = inject(AuthService);

  readonly customers = signal<CustomerRecord[]>([]);
  readonly loading = signal(false);
  readonly submitting = signal(false);
  readonly showRegisterForm = signal(false);
  readonly errorMessage = signal('');
  readonly successMessage = signal('');

  searchTerm = signal('');
  riskFilter = signal<'all' | RiskLevel>('all');

  // New customer fields
  name = '';
  phone = '';
  alternatePhone = '';
  email = '';
  address = '';
  notes = '';

  readonly filteredCustomers = computed(() => {
    const q = this.searchTerm().trim().toLowerCase();
    const risk = this.riskFilter();
    return this.customers().filter((c) => {
      const matchesRisk = risk === 'all' || c.risk.riskLevel === risk;
      const matchesSearch =
        !q ||
        c.name.toLowerCase().includes(q) ||
        c.phone.toLowerCase().includes(q) ||
        c.customerCode.toLowerCase().includes(q) ||
        c.address.toLowerCase().includes(q);
      return matchesRisk && matchesSearch;
    });
  });

  readonly totalActivePrincipal = computed(() =>
    this.customers().reduce((sum, c) => sum + c.risk.totalActiveOutstandingPrincipal, 0)
  );

  readonly highRiskCount = computed(
    () => this.customers().filter((c) => c.risk.riskLevel === 'high_risk').length
  );

  readonly warningCount = computed(
    () => this.customers().filter((c) => c.risk.riskLevel === 'warning').length
  );

  ngOnInit(): void {
    if (this.isBrowser) {
      this.loadCustomers();
    }
  }

  loadCustomers(): void {
    this.loading.set(true);
    this.errorMessage.set('');
    this.loanApi.getCustomers().subscribe({
      next: (res) => {
        this.loading.set(false);
        this.customers.set(res.customers);
      },
      error: (err) => {
        this.loading.set(false);
        this.errorMessage.set(err?.error?.message || 'Unable to load customers from backend.');
      },
    });
  }

  toggleRegisterForm(): void {
    this.showRegisterForm.update((v) => !v);
    this.errorMessage.set('');
    this.successMessage.set('');
  }

  registerCustomer(form: NgForm): void {
    form.control.markAllAsTouched();
    this.errorMessage.set('');
    this.successMessage.set('');

    if (form.invalid) {
      this.errorMessage.set('Please complete required customer details.');
      return;
    }

    this.submitting.set(true);
    this.loanApi
      .createCustomer({
        name: this.name.trim(),
        phone: this.phone.trim(),
        alternatePhone: this.alternatePhone.trim() || undefined,
        email: this.email.trim() || undefined,
        address: this.address.trim(),
        notes: this.notes.trim() || undefined,
      })
      .subscribe({
        next: (res) => {
          this.submitting.set(false);
          this.successMessage.set(
            `Customer ${res.customer.name} (${res.customer.customerCode}) registered.`
          );
          this.customers.update((list) => [res.customer, ...list]);
          form.resetForm();
          this.showRegisterForm.set(false);
        },
        error: (err) => {
          this.submitting.set(false);
          this.errorMessage.set(err?.error?.message || 'Failed to register customer.');
        },
      });
  }

  canDeleteCustomer(cust: CustomerRecord): boolean {
    return (
      cust.summary.activeLoansCount === 0 &&
      cust.summary.overdueLoansCount === 0 &&
      cust.summary.totalCurrentPayable <= 0
    );
  }

  openDeleteCustomer(cust: CustomerRecord): void {
    this.errorMessage.set('');
    this.successMessage.set('');
    if (!this.canDeleteCustomer(cust)) {
      this.errorMessage.set(
        `Cannot delete ${cust.name} while active or unsettled loans exist. Settle or close all loans first.`
      );
      return;
    }

    this.dialog
      .open(DeleteCustomerDialog, {
        width: '480px',
        maxWidth: '95vw',
        data: {
          customerId: cust.id,
          customerName: cust.name,
          customerCode: cust.customerCode,
          totalLoans: cust.summary.totalLoans,
        },
      })
      .afterClosed()
      .subscribe((res) => {
        if (res?.deletedCustomerId) {
          this.customers.update((list) =>
            list.filter((c) => c.id !== res.deletedCustomerId)
          );
          this.successMessage.set(res.message);
        }
      });
  }

  formatCurrency(val: number): string {
    return formatInr(val);
  }

  riskLabel(level: RiskLevel): string {
    if (level === 'high_risk') return 'High Risk';
    if (level === 'warning') return 'Warning';
    return 'Normal';
  }
}
