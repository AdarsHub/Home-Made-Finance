import { CommonModule } from '@angular/common';
import { Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { activeLoanSamples } from '../../active-loan-data';

@Component({
  imports: [CommonModule, RouterLink],
  selector: 'app-reports',
  styleUrl: './reports.scss',
  templateUrl: './reports.html',
})
export class Reports {
  readonly loans = activeLoanSamples;

  get totalPrincipal(): number {
    return this.loans.reduce((total, loan) => total + loan.principal, 0);
  }

  get onTrackCount(): number {
    return this.loans.filter((loan) => loan.status === 'On track').length;
  }

  get dueSoonCount(): number {
    return this.loans.filter((loan) => loan.status === 'Due soon').length;
  }

  get overdueCount(): number {
    return this.loans.filter((loan) => loan.status === 'Overdue').length;
  }

  get averageProgress(): number {
    return this.loans.length
      ? Math.round(this.loans.reduce((total, loan) => total + loan.progress, 0) / this.loans.length)
      : 0;
  }

  get statusBreakdown() {
    return [
      { label: 'On track', count: this.onTrackCount, className: 'on-track' },
      { label: 'Due soon', count: this.dueSoonCount, className: 'due-soon' },
      { label: 'Overdue', count: this.overdueCount, className: 'overdue' },
    ];
  }
}
