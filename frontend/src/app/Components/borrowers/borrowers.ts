import { CommonModule } from '@angular/common';
import { Component, inject } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { activeLoanSamples, LoanStatus } from '../../active-loan-data';
import { AuthService } from '../../auth/auth.service';

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-borrowers',
  styleUrl: './borrowers.scss',
  templateUrl: './borrowers.html',
})
export class Borrowers {
  readonly auth = inject(AuthService);
  readonly borrowers = activeLoanSamples;
  searchTerm = '';
  statusFilter: 'All statuses' | LoanStatus = 'All statuses';

  get filteredBorrowers() {
    const search = this.searchTerm.trim().toLowerCase();
    return this.borrowers.filter((borrower) => {
      const matchesSearch =
        !search ||
        borrower.borrower.toLowerCase().includes(search) ||
        borrower.purpose.toLowerCase().includes(search);
      const matchesStatus = this.statusFilter === 'All statuses' || borrower.status === this.statusFilter;
      return matchesSearch && matchesStatus;
    });
  }

  get totalPrincipal(): number {
    return this.borrowers.reduce((total, borrower) => total + borrower.principal, 0);
  }

  get dueSoonCount(): number {
    return this.borrowers.filter((borrower) => borrower.status === 'Due soon').length;
  }

  get overdueCount(): number {
    return this.borrowers.filter((borrower) => borrower.status === 'Overdue').length;
  }
}
