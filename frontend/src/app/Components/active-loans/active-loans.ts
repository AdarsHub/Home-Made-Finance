import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { activeLoanSamples, LoanStatus } from '../../active-loan-data';

@Component({
  imports: [CommonModule, FormsModule, RouterLink],
  selector: 'app-active-loans',
  styleUrl: './active-loans.scss',
  templateUrl: './active-loans.html',
})
export class ActiveLoans {
  readonly activeLoans = activeLoanSamples;
  searchTerm = '';
  statusFilter: 'All statuses' | LoanStatus = 'All statuses';

  get filteredLoans() {
    const search = this.searchTerm.trim().toLowerCase();
    return this.activeLoans.filter((loan) => {
      const matchesSearch =
        !search ||
        loan.borrower.toLowerCase().includes(search) ||
        loan.purpose.toLowerCase().includes(search);
      const matchesStatus = this.statusFilter === 'All statuses' || loan.status === this.statusFilter;
      return matchesSearch && matchesStatus;
    });
  }

  get totalPrincipal(): number {
    return this.activeLoans.reduce((total, loan) => total + loan.principal, 0);
  }

  get dueSoonCount(): number {
    return this.activeLoans.filter((loan) => loan.status === 'Due soon').length;
  }

  get overdueCount(): number {
    return this.activeLoans.filter((loan) => loan.status === 'Overdue').length;
  }
}
